import { BALL, PHYSICS, TABLE } from './constants';
import { buildTableGeometry, TableGeometry } from './tableGeometry';
import {
  BallState,
  CueShotParams,
  PhysicsEvent,
  Quat,
  ShotSummary,
  ShotTelemetry,
} from './types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function createIdentityQuat(): Quat {
  return { x: 0, y: 0, z: 0, w: 1 };
}

/**
 * Left-multiplies orientation quaternion q by incremental world-space rotation omega * dt.
 */
function integrateQuaternion(q: Quat, wx: number, wy: number, wz: number, dt: number): void {
  const wMag = Math.hypot(wx, wy, wz);
  if (wMag < 1e-6) return;

  const halfAngle = 0.5 * wMag * dt;
  const s = Math.sin(halfAngle) / wMag;
  const dqX = wx * s;
  const dqY = wy * s;
  const dqZ = wz * s;
  const dqW = Math.cos(halfAngle);

  // q' = dq * q
  const nx = dqW * q.x + dqX * q.w + dqY * q.z - dqZ * q.y;
  const ny = dqW * q.y - dqX * q.z + dqY * q.w + dqZ * q.x;
  const nz = dqW * q.z + dqX * q.y - dqY * q.x + dqZ * q.w;
  const nw = dqW * q.w - dqX * q.x - dqY * q.y - dqZ * q.z;

  const invLen = 1 / (Math.hypot(nx, ny, nz, nw) || 1);
  q.x = nx * invLen;
  q.y = ny * invLen;
  q.z = nz * invLen;
  q.w = nw * invLen;
}

export function createBall(id: number, x: number, z: number): BallState {
  // Give each object ball a slightly distinct initial orientation so numbers look natural on the rack
  const angle = (id * 1.13) % (Math.PI * 2);
  const quat = createIdentityQuat();
  if (id > 0) {
    integrateQuaternion(quat, 0.25, Math.sin(angle), Math.cos(angle), 0.7);
  }
  return {
    id,
    pos: { x, y: BALL.RADIUS, z },
    vel: { x: 0, y: 0, z: 0 },
    omega: { x: 0, y: 0, z: 0 },
    quat,
    state: 'stationary',
    pocketIndex: -1,
  };
}

/**
 * Converts normalized UI power [0..1] to realistic initial cue ball speed (m/s)
 * using a subtle nonlinear curve so soft finesse shots have generous control.
 */
export function powerToSpeed(power: number): number {
  const p = clamp(power, 0.02, 1.0);
  const curved = Math.pow(p, 1.38);
  return PHYSICS.MIN_SHOT_SPEED + curved * (PHYSICS.MAX_SHOT_SPEED - PHYSICS.MIN_SHOT_SPEED);
}

/**
 * Core deterministic 3D rigid-body billiards physics engine.
 */
export class BilliardsPhysicsEngine {
  public readonly geometry: TableGeometry;
  public balls: BallState[] = [];
  public simTime = 0;

  private accumulator = 0;
  private shotInProgress = false;
  private shotEvents: PhysicsEvent[] = [];
  private firstContactBallId: number | null = null;
  private pocketedThisShot: number[] = [];
  private cushionContactBalls = new Set<number>();
  private cushionContactAfterFirstHit = false;
  private cueBallScratched = false;
  private lastShotMiscue = false;
  private frameEvents: PhysicsEvent[] = [];

  constructor() {
    this.geometry = buildTableGeometry();
  }

  public setBalls(balls: BallState[]): void {
    this.balls = balls;
    this.accumulator = 0;
    this.shotInProgress = false;
    this.frameEvents = [];
    this.resetShotTracker();
  }

  public getBall(id: number): BallState | undefined {
    return this.balls.find((b) => b.id === id);
  }

  public getCueBall(): BallState | undefined {
    return this.getBall(0);
  }

  public isMoving(): boolean {
    for (const b of this.balls) {
      if (b.state !== 'stationary' && b.state !== 'pocketed') {
        return true;
      }
    }
    return false;
  }

  public isShotInProgress(): boolean {
    return this.shotInProgress;
  }

  /**
   * Consumes physics events generated since the last call (used by audio & VFX).
   */
  public drainFrameEvents(): PhysicsEvent[] {
    if (this.frameEvents.length === 0) return [];
    const copy = this.frameEvents;
    this.frameEvents = [];
    return copy;
  }

  /**
   * Checks whether a ball placed at (x, z) is legally inside the playing area and non-overlapping.
   */
  public isValidBallPosition(x: number, z: number, ignoreBallId = 0, behindHeadString = false): boolean {
    const R = BALL.RADIUS;
    const margin = R + 0.002;
    if (x < -TABLE.HALF_LENGTH + margin || x > TABLE.HALF_LENGTH - margin) return false;
    if (z < -TABLE.HALF_WIDTH + margin || z > TABLE.HALF_WIDTH - margin) return false;
    if (behindHeadString && x > TABLE.HEAD_STRING_X) return false;

    // Must not overlap any pocket drop zone
    for (const p of this.geometry.pockets) {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < p.dropRadius + R * 0.55) return false;
    }

    // Must not overlap any active ball
    const minSep = BALL.DIAMETER + 0.0015;
    for (const b of this.balls) {
      if (b.id === ignoreBallId || b.state === 'pocketed' || b.state === 'dropping') continue;
      if (Math.hypot(x - b.pos.x, z - b.pos.z) < minSep) return false;
    }
    return true;
  }

  /**
   * Places (or respawns) the cue ball at (x, z) with zero velocity and spin.
   */
  public placeCueBall(x: number, z: number): void {
    const cue = this.getCueBall();
    if (!cue) return;
    cue.pos.x = x;
    cue.pos.y = BALL.RADIUS;
    cue.pos.z = z;
    cue.vel.x = 0;
    cue.vel.y = 0;
    cue.vel.z = 0;
    cue.omega.x = 0;
    cue.omega.y = 0;
    cue.omega.z = 0;
    cue.state = 'stationary';
    cue.pocketIndex = -1;
  }

  /**
   * Resets a specific object ball onto the foot spot (or nearest clear spot behind it along the long string).
   */
  public spotBall(ballId: number): void {
    const ball = this.getBall(ballId);
    if (!ball) return;
    let x = TABLE.FOOT_SPOT_X;
    const z = 0;
    while (!this.isValidBallPosition(x, z, ballId, false) && x < TABLE.HALF_LENGTH - BALL.RADIUS * 1.5) {
      x += BALL.DIAMETER + 0.002;
    }
    ball.pos.x = x;
    ball.pos.y = BALL.RADIUS;
    ball.pos.z = z;
    ball.vel.x = 0;
    ball.vel.y = 0;
    ball.vel.z = 0;
    ball.omega.x = 0;
    ball.omega.y = 0;
    ball.omega.z = 0;
    ball.state = 'stationary';
    ball.pocketIndex = -1;
  }

  private resetShotTracker(): void {
    this.shotEvents = [];
    this.firstContactBallId = null;
    this.pocketedThisShot = [];
    this.cushionContactBalls.clear();
    this.cushionContactAfterFirstHit = false;
    this.cueBallScratched = false;
    this.lastShotMiscue = false;
  }

  /**
   * Applies a physically modeled 3D cue strike to the cue ball.
   * Returns telemetry about speed, spin RPM, squirt deflection, and miscue status.
   */
  public strikeCueBall(params: CueShotParams): ShotTelemetry | null {
    const cue = this.getCueBall();
    if (!cue || cue.state === 'pocketed' || cue.state === 'dropping') return null;

    this.resetShotTracker();
    this.shotInProgress = true;

    const R = BALL.RADIUS;
    const rawSpeed = powerToSpeed(params.power);
    const elevRad = clamp(params.elevationDeg, 0, 55) * (Math.PI / 180);

    // Clamp tip offset inside circle of radius 1.0
    let tipX = clamp(params.tipX, -1, 1);
    let tipY = clamp(params.tipY, -1, 1);
    const tipMag = Math.hypot(tipX, tipY);
    if (tipMag > 1) {
      tipX /= tipMag;
      tipY /= tipMag;
    }

    const offsetRatio = tipMag * PHYSICS.MAX_TIP_OFFSET_RATIO;
    const chalk = clamp(params.chalkLevel ?? 1.0, 0, 1);
    const miscueLimit = PHYSICS.MISCUE_THRESHOLD_CHALKED * (0.62 + 0.38 * chalk);
    const miscue = offsetRatio > miscueLimit && rawSpeed > 2.2;
    this.lastShotMiscue = miscue;

    // Physical contact offsets (meters)
    const a = tipX * PHYSICS.MAX_TIP_OFFSET_RATIO * R; // + = right English
    const b = tipY * PHYSICS.MAX_TIP_OFFSET_RATIO * R; // + = topspin

    // Cue ball deflection (squirt): right English squirts slightly left (-angle)
    let deflectionRad = -tipX * PHYSICS.SQUIRT_RAD_PER_UNIT;
    let effectiveSpeed = rawSpeed * Math.cos(elevRad);

    if (miscue) {
      // Miscue loses significant energy and deflects erratically off-axis
      effectiveSpeed *= 0.36;
      deflectionRad += (tipX >= 0 ? -1 : 1) * 0.14;
    }

    const launchAngle = params.aimAngle + deflectionRad;
    const ux = Math.cos(launchAngle);
    const uz = Math.sin(launchAngle);
    // Shooter's right unit vector r = u x y = (-uz, 0, ux)
    const rx = -uz;
    const rz = ux;

    // Linear horizontal velocity
    cue.vel.x = ux * effectiveSpeed;
    cue.vel.y = 0;
    cue.vel.z = uz * effectiveSpeed;

    // Angular velocity from off-center impulse: omega = (5 / (2 R^2)) * (r_hit x v0_d)
    // Topspin/backspin (b): produces rotation around -r (verified: b > 0 -> omega along -r)
    // Right/left English (a): produces rotation around +t = +sin(elev)*u + cos(elev)*y
    const spinScale = miscue ? 0.35 : 1.0;
    const factor = (2.5 / (R * R)) * rawSpeed * spinScale;

    const omegaTop = -b * factor; // along r: b > 0 -> negative along r -> forward topspin
    const omegaSide = a * factor * Math.cos(elevRad); // around +Y (CCW from above = right English)
    const omegaSwerve = a * factor * Math.sin(elevRad); // around +u (curves right for right English!)

    cue.omega.x = omegaTop * rx + omegaSwerve * ux;
    cue.omega.y = omegaSide;
    cue.omega.z = omegaTop * rz + omegaSwerve * uz;

    cue.state = 'sliding';

    this.emitEvent({
      type: 'cue_strike',
      time: this.simTime,
      ballA: 0,
      speed: effectiveSpeed,
      x: cue.pos.x,
      z: cue.pos.z,
      miscue,
    });

    const radToRpm = 60 / (2 * Math.PI);
    return {
      initialSpeedMs: effectiveSpeed,
      topspinRpm: -omegaTop * radToRpm, // positive = topspin/follow, negative = backspin/draw
      sidespinRpm: omegaSide * radToRpm, // positive = right English, negative = left English
      swerveSpinRpm: omegaSwerve * radToRpm,
      deflectionDeg: (deflectionRad * 180) / Math.PI,
      miscue,
      elevationDeg: params.elevationDeg,
    };
  }

  /**
   * Advances simulation by real delta time (seconds).
   * Returns a ShotSummary on the exact frame a shot comes to a complete rest, otherwise null.
   */
  public step(dtSeconds: number): ShotSummary | null {
    // Fast O(1) idle skip when all balls are resting
    if (!this.shotInProgress && !this.isMoving()) {
      this.accumulator = 0;
      return null;
    }

    const clampedDt = Math.min(dtSeconds, 0.08);
    this.accumulator += clampedDt;

    const fixedDt = PHYSICS.FIXED_DT;
    while (this.accumulator >= fixedDt) {
      this.stepFixed(fixedDt);
      this.accumulator -= fixedDt;
      this.simTime += fixedDt;
      if (!this.isMoving()) {
        this.accumulator = 0;
        break;
      }
    }

    if (this.shotInProgress && !this.isMoving()) {
      this.shotInProgress = false;
      return this.buildShotSummary();
    }
    return null;
  }

  /**
   * Advances simulation synchronously until all balls stop (useful for unit tests & fast simulation).
   */
  public simulateUntilRest(maxSeconds = 30): ShotSummary {
    const maxSteps = Math.ceil(maxSeconds / PHYSICS.FIXED_DT);
    for (let i = 0; i < maxSteps; i++) {
      this.stepFixed(PHYSICS.FIXED_DT);
      this.simTime += PHYSICS.FIXED_DT;
      if (!this.isMoving()) break;
    }
    this.shotInProgress = false;
    return this.buildShotSummary();
  }

  private buildShotSummary(): ShotSummary {
    return {
      firstContactBallId: this.firstContactBallId,
      pocketedBallIds: [...this.pocketedThisShot],
      cushionContactBallIds: Array.from(this.cushionContactBalls),
      cushionContactAfterFirstHit: this.cushionContactAfterFirstHit,
      cueBallScratched: this.cueBallScratched,
      miscue: this.lastShotMiscue,
      events: [...this.shotEvents],
    };
  }

  private emitEvent(ev: PhysicsEvent): void {
    this.shotEvents.push(ev);
    this.frameEvents.push(ev);
  }

  private stepFixed(dt: number): void {
    // 1) Integrate ball cloth dynamics & pocket drop gravity
    for (const ball of this.balls) {
      if (ball.state === 'pocketed' || ball.state === 'stationary') continue;
      if (ball.state === 'dropping') {
        this.stepDroppingBall(ball, dt);
      } else {
        this.stepClothBall(ball, dt);
      }
    }

    // 2) Iterative collision resolution (handles tight break racks and multi-ball kisses cleanly)
    for (let iter = 0; iter < PHYSICS.COLLISION_ITERATIONS; iter++) {
      this.resolveBallBallCollisions();
      this.resolveBallCushionCollisions();
    }

    // 3) Check pocket drop shelf transitions
    this.checkPocketDrops();
  }

  private stepClothBall(ball: BallState, dt: number): void {
    const R = BALL.RADIUS;
    const g = PHYSICS.GRAVITY;

    // Contact point slip velocity: v_c = v_horiz + omega x (0, -R, 0) = (vx + R*wz, 0, vz - R*wx)
    let vcx = ball.vel.x + R * ball.omega.z;
    let vcz = ball.vel.z - R * ball.omega.x;
    let vcMag = Math.hypot(vcx, vcz);

    let remainingDt = dt;

    if (vcMag > PHYSICS.SLIP_EPSILON) {
      ball.state = 'sliding';
      const aSlide = PHYSICS.MU_SLIDE * g;
      // Analytical time until slip velocity reaches zero: dv_c / dt = -(7/2) * mu_s * g
      const timeToRoll = vcMag / (3.5 * aSlide);
      const dtSlide = Math.min(remainingDt, timeToRoll);

      // Move position with mid-step velocity for 2nd-order accuracy
      const fx = -vcx / vcMag;
      const fz = -vcz / vcMag;
      const dvx = fx * aSlide * dtSlide;
      const dvz = fz * aSlide * dtSlide;

      ball.pos.x += (ball.vel.x + 0.5 * dvx) * dtSlide;
      ball.pos.z += (ball.vel.z + 0.5 * dvz) * dtSlide;
      ball.vel.x += dvx;
      ball.vel.z += dvz;

      // Torque tau = (0, -R, 0) x F => tau_x = -R*Fz, tau_z = +R*Fx
      // alpha = tau / ((2/5) m R^2) = (5 / (2 R)) * (F / m)
      const alphaScale = (2.5 / R) * aSlide * dtSlide;
      ball.omega.x += -fz * alphaScale;
      ball.omega.z += +fx * alphaScale;

      remainingDt -= dtSlide;

      // If we crossed into pure rolling within this substep, lock exact rolling condition
      if (timeToRoll <= dt) {
        ball.omega.x = ball.vel.z / R;
        ball.omega.z = -ball.vel.x / R;
        vcx = 0;
        vcz = 0;
        vcMag = 0;
      }
    }

    if (remainingDt > 0 && vcMag <= PHYSICS.SLIP_EPSILON) {
      const speed = Math.hypot(ball.vel.x, ball.vel.z);
      if (speed > PHYSICS.STOP_VEL_EPSILON) {
        ball.state = 'rolling';
        const aRoll = PHYSICS.MU_ROLL * g;
        const nextSpeed = Math.max(0, speed - aRoll * remainingDt);
        const avgScale = (0.5 * (speed + nextSpeed)) / speed;
        ball.pos.x += ball.vel.x * avgScale * remainingDt;
        ball.pos.z += ball.vel.z * avgScale * remainingDt;

        const scale = nextSpeed / speed;
        ball.vel.x *= scale;
        ball.vel.z *= scale;
        ball.omega.x = ball.vel.z / R;
        ball.omega.z = -ball.vel.x / R;
      } else {
        ball.vel.x = 0;
        ball.vel.z = 0;
        ball.omega.x = 0;
        ball.omega.z = 0;
      }
    }

    // Vertical spin (sidespin / English) decays smoothly on cloth
    if (Math.abs(ball.omega.y) > 0) {
      const spinDecel = (PHYSICS.MU_SPIN * g) / R; // ~7.55 rad/s^2 -> realistic 3-5s spin sustain
      const dSpin = spinDecel * dt;
      if (Math.abs(ball.omega.y) <= dSpin) {
        ball.omega.y = 0;
      } else {
        ball.omega.y -= Math.sign(ball.omega.y) * dSpin;
      }
    }

    // Update 3D orientation quaternion for realistic visual spin
    integrateQuaternion(ball.quat, ball.omega.x, ball.omega.y, ball.omega.z, dt);

    // Keep resting on slate
    ball.pos.y = R;

    // Check stop condition
    const speedNow = Math.hypot(ball.vel.x, ball.vel.z);
    const omegaHoriz = Math.hypot(ball.omega.x, ball.omega.z);
    if (speedNow <= PHYSICS.STOP_VEL_EPSILON && omegaHoriz <= PHYSICS.STOP_OMEGA_EPSILON) {
      ball.vel.x = 0;
      ball.vel.z = 0;
      ball.omega.x = 0;
      ball.omega.z = 0;
      if (Math.abs(ball.omega.y) > PHYSICS.STOP_OMEGA_EPSILON) {
        ball.state = 'spinning';
      } else {
        ball.omega.y = 0;
        ball.state = 'stationary';
      }
    }
  }

  private stepDroppingBall(ball: BallState, dt: number): void {
    const pocket = this.geometry.pockets[ball.pocketIndex];
    if (!pocket) {
      ball.state = 'pocketed';
      return;
    }

    // Gravity pulls ball down into pocket well
    ball.vel.y -= PHYSICS.GRAVITY * dt;
    // Slight centering pull from pocket funnel
    const toCenterX = pocket.x - ball.pos.x;
    const toCenterZ = pocket.z - ball.pos.z;
    ball.vel.x += toCenterX * 12 * dt;
    ball.vel.z += toCenterZ * 12 * dt;
    ball.vel.x *= Math.max(0, 1 - 3.5 * dt);
    ball.vel.z *= Math.max(0, 1 - 3.5 * dt);

    ball.pos.x += ball.vel.x * dt;
    ball.pos.y += ball.vel.y * dt;
    ball.pos.z += ball.vel.z * dt;

    // Keep inside pocket liner cylinder (bounces off leather pocket back)
    const maxOffset = Math.max(0.004, pocket.linerRadius - BALL.RADIUS * 0.72);
    const dx = ball.pos.x - pocket.x;
    const dz = ball.pos.z - pocket.z;
    const dist = Math.hypot(dx, dz);
    if (dist > maxOffset) {
      const nx = dx / dist;
      const nz = dz / dist;
      ball.pos.x = pocket.x + nx * maxOffset;
      ball.pos.z = pocket.z + nz * maxOffset;
      const vn = ball.vel.x * nx + ball.vel.z * nz;
      if (vn > 0) {
        ball.vel.x -= 1.35 * vn * nx;
        ball.vel.z -= 1.35 * vn * nz;
      }
    }

    integrateQuaternion(ball.quat, ball.omega.x, ball.omega.y, ball.omega.z, dt);

    // Once dropped below pocket bottom, mark pocketed
    if (ball.pos.y <= -BALL.RADIUS * 3.6) {
      ball.pos.y = -BALL.RADIUS * 3.6;
      ball.vel.x = 0;
      ball.vel.y = 0;
      ball.vel.z = 0;
      ball.omega.x = 0;
      ball.omega.y = 0;
      ball.omega.z = 0;
      ball.state = 'pocketed';

      this.emitEvent({
        type: 'ball_pocketed',
        time: this.simTime,
        ballA: ball.id,
        pocketId: ball.pocketIndex,
        speed: 1.0,
        x: pocket.x,
        z: pocket.z,
      });
    }
  }

  private resolveBallBallCollisions(): void {
    const R = BALL.RADIUS;
    const minDist = BALL.DIAMETER;
    const minDistSq = minDist * minDist;
    const count = this.balls.length;

    for (let i = 0; i < count; i++) {
      const a = this.balls[i];
      if (a.state === 'pocketed' || a.state === 'dropping') continue;
      const aStatic = a.state === 'stationary';

      for (let j = i + 1; j < count; j++) {
        const b = this.balls[j];
        if (b.state === 'pocketed' || b.state === 'dropping') continue;
        // Skip pairs where both balls are stationary (huge savings after break!)
        if (aStatic && b.state === 'stationary') continue;

        const dx = b.pos.x - a.pos.x;
        if (dx >= minDist || dx <= -minDist) continue;
        const dz = b.pos.z - a.pos.z;
        if (dz >= minDist || dz <= -minDist) continue;
        const distSq = dx * dx + dz * dz;
        if (distSq >= minDistSq || distSq < 1e-12) continue;

        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const nz = dz / dist;

        // Positional overlap correction
        const overlap = minDist - dist;
        const halfOverlap = 0.5 * overlap + 1e-6;
        a.pos.x -= nx * halfOverlap;
        a.pos.z -= nz * halfOverlap;
        b.pos.x += nx * halfOverlap;
        b.pos.z += nz * halfOverlap;

        // Relative velocity of B w.r.t A along normal
        const rvx = b.vel.x - a.vel.x;
        const rvz = b.vel.z - a.vel.z;
        const vn = rvx * nx + rvz * nz;
        if (vn >= 0) continue;

        // Record first cue-ball contact for rules validation
        if (this.firstContactBallId === null) {
          if (a.id === 0) this.firstContactBallId = b.id;
          else if (b.id === 0) this.firstContactBallId = a.id;
        }

        // Normal impulse (equal mass m = 1 normalized)
        const jn = -(1 + PHYSICS.RESTITUTION_BALL) * vn * 0.5;
        a.vel.x -= jn * nx;
        a.vel.z -= jn * nz;
        b.vel.x += jn * nx;
        b.vel.z += jn * nz;

        // Tangential friction (cut-induced throw + spin-induced throw / gearing)
        const tx = -nz;
        const tz = nx;
        const vtLin = rvx * tx + rvz * tz;
        // Surface velocity of B minus surface velocity of A along t:
        // (omegaB x (-R*n))·t - (omegaA x (+R*n))·t = +R*(omegaB.y + omegaA.y)
        const vtSurf = vtLin + R * (a.omega.y + b.omega.y);

        if (Math.abs(vtSurf) > 1e-5) {
          // Effective tangential inertia factor for two equal solid spheres: 1 / (2 + 2*(5/2)) = 1/7
          const jtIdeal = -vtSurf / 7;
          const jtMax = PHYSICS.MU_BALL_BALL * jn;
          const jt = clamp(jtIdeal, -jtMax, jtMax);

          // Apply tangential impulse to linear velocities
          b.vel.x += jt * tx;
          b.vel.z += jt * tz;
          a.vel.x -= jt * tx;
          a.vel.z -= jt * tz;

          // Apply resulting vertical spin transfer (gearing English!)
          // tau_y on B = (-R*n) x (jt*t) = +R*jt => dOmegaY_B = (2.5 / R) * jt
          // tau_y on A = (+R*n) x (-jt*t) = +R*jt => dOmegaY_A = (2.5 / R) * jt
          const dOmegaY = (2.5 / R) * jt;
          a.omega.y += dOmegaY;
          b.omega.y += dOmegaY;
        }

        // Wake both balls into sliding state so cloth friction resolves spin/velocity cleanly
        a.state = 'sliding';
        b.state = 'sliding';

        const impactSpeed = -vn;
        if (impactSpeed > 0.03) {
          this.emitEvent({
            type: 'ball_ball',
            time: this.simTime,
            ballA: a.id,
            ballB: b.id,
            speed: impactSpeed,
            x: 0.5 * (a.pos.x + b.pos.x),
            z: 0.5 * (a.pos.z + b.pos.z),
          });
        }
      }
    }
  }

  private resolveBallCushionCollisions(): void {
    const R = BALL.RADIUS;
    const segments = this.geometry.cushions;
    // Safe inner playfield rectangle: balls well inside cannot contact any cushion segment
    const safeInnerX = TABLE.HALF_LENGTH - R - 0.015;
    const safeInnerZ = TABLE.HALF_WIDTH - R - 0.015;

    for (const ball of this.balls) {
      if (ball.state === 'pocketed' || ball.state === 'dropping' || ball.state === 'stationary') {
        continue;
      }
      if (
        ball.pos.x > -safeInnerX &&
        ball.pos.x < safeInnerX &&
        ball.pos.z > -safeInnerZ &&
        ball.pos.z < safeInnerZ
      ) {
        continue;
      }

      for (const seg of segments) {
        // Closest point on segment AB to ball center (x, z)
        const abx = seg.bx - seg.ax;
        const abz = seg.bz - seg.az;
        const abLenSq = abx * abx + abz * abz;
        if (abLenSq < 1e-12) continue;

        let t = ((ball.pos.x - seg.ax) * abx + (ball.pos.z - seg.az) * abz) / abLenSq;
        t = clamp(t, 0, 1);
        const qx = seg.ax + t * abx;
        const qz = seg.az + t * abz;

        const dx = ball.pos.x - qx;
        const dz = ball.pos.z - qz;
        const distSq = dx * dx + dz * dz;
        if (distSq >= R * R || distSq < 1e-12) continue;

        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const nz = dz / dist;

        // Only collide if on the playfield side or hitting a rounded knuckle
        const overlap = R - dist;
        ball.pos.x += nx * (overlap + 1e-6);
        ball.pos.z += nz * (overlap + 1e-6);

        const vn = ball.vel.x * nx + ball.vel.z * nz;
        if (vn >= 0) continue;

        // Cushion restitution (jaws are slightly softer than rail nose)
        const e = seg.isJaw ? PHYSICS.RESTITUTION_JAW : PHYSICS.RESTITUTION_CUSHION;
        const jn = -(1 + e) * vn;
        ball.vel.x += jn * nx;
        ball.vel.z += jn * nz;

        // Tangential spin-coupled cushion grip (English / running & check spin!)
        const tx = -nz;
        const tz = nx;
        const vtLin = ball.vel.x * tx + ball.vel.z * tz;
        // Surface velocity at contact point (-R*n) along t is vtLin + R * omega.y
        const vtSurf = vtLin + R * ball.omega.y;

        if (Math.abs(vtSurf) > 1e-5) {
          // Cushion rubber grips ball with tangential impulse bounded by MU_CUSHION * jn
          const jtIdeal = -vtSurf / 3.5; // 1 / (1 + 5/2) = 2/7
          const jtMax = PHYSICS.MU_CUSHION * jn;
          const jt = clamp(jtIdeal, -jtMax, jtMax);

          ball.vel.x += jt * tx;
          ball.vel.z += jt * tz;
          // Torque around Y: tau_y = (-R*n) x (jt*t) = +R*jt
          ball.omega.y += (2.5 / R) * jt;
        }

        // Subtle topspin/backspin effect against raised cushion nose:
        // Contact with nose slightly above center converts some forward/back roll
        // Topspin aligns with (omega x n)_y? Actually horizontal spin axis parallel to rail (t)
        const omegaAlongT = ball.omega.x * tx + ball.omega.z * tz;
        ball.omega.x -= 0.15 * omegaAlongT * tx;
        ball.omega.z -= 0.15 * omegaAlongT * tz;

        ball.state = 'sliding';

        // Track rail contacts for legal shot rules (straight rails always count; jaws count on clear hits)
        const impactSpeed = -vn;
        if (impactSpeed > 0.04) {
          this.cushionContactBalls.add(ball.id);
          if (this.firstContactBallId !== null) {
            this.cushionContactAfterFirstHit = true;
          }
          this.emitEvent({
            type: 'ball_cushion',
            time: this.simTime,
            ballA: ball.id,
            railId: seg.railId,
            speed: impactSpeed,
            x: qx,
            z: qz,
          });
        }
      }
    }
  }

  private checkPocketDrops(): void {
    const pockets = this.geometry.pockets;
    const safeX = TABLE.HALF_LENGTH - 0.14;
    const safeZ = TABLE.HALF_WIDTH - 0.14;

    for (const ball of this.balls) {
      if (ball.state === 'pocketed' || ball.state === 'dropping' || ball.state === 'stationary') continue;
      // Broadphase skip: balls in middle of table cannot be near any of the 6 pockets
      if (
        ball.pos.x > -safeX &&
        ball.pos.x < safeX &&
        ball.pos.z > -safeZ &&
        ball.pos.z < safeZ
      ) {
        continue;
      }

      for (const pocket of pockets) {
        const dx = ball.pos.x - pocket.x;
        const dz = ball.pos.z - pocket.z;
        if (dx * dx + dz * dz < pocket.dropRadius * pocket.dropRadius) {
          const entrySpeed = Math.hypot(ball.vel.x, ball.vel.z);
          ball.state = 'dropping';
          ball.pocketIndex = pocket.id;
          ball.vel.y = -0.35; // Initial tip over the slate edge

          if (ball.id === 0) {
            this.cueBallScratched = true;
          } else if (!this.pocketedThisShot.includes(ball.id)) {
            this.pocketedThisShot.push(ball.id);
          }

          this.emitEvent({
            type: 'ball_pocket_drop',
            time: this.simTime,
            ballA: ball.id,
            pocketId: pocket.id,
            speed: Math.max(0.4, entrySpeed),
            x: pocket.x,
            z: pocket.z,
          });
          break;
        }
      }
    }
  }
}
