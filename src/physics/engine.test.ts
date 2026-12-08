import { describe, expect, it } from 'vitest';
import { BALL, PHYSICS, TABLE } from './constants';
import { BilliardsPhysicsEngine, createBall } from './engine';
import { createEightBallRack, createNineBallRack } from './racks';

describe('BilliardsPhysicsEngine — Realistic 3D Pool Physics', () => {
  it('converges stun shot sliding velocity to exact (5/7) v0 rolling speed', () => {
    const engine = new BilliardsPhysicsEngine();
    engine.setBalls([createBall(0, -1.0, 0)]);

    const tel = engine.strikeCueBall({
      aimAngle: 0,
      power: 0.45,
      tipX: 0,
      tipY: 0,
      elevationDeg: 0,
    });
    expect(tel).not.toBeNull();
    const v0 = tel!.initialSpeedMs;

    // Step until pure rolling begins
    let rollSpeed = 0;
    for (let i = 0; i < 4000; i++) {
      engine.step(PHYSICS.FIXED_DT);
      const cue = engine.getCueBall()!;
      if (cue.state === 'rolling') {
        rollSpeed = Math.hypot(cue.vel.x, cue.vel.z);
        break;
      }
    }

    // Classic analytical pool physics result: v_roll = (5/7) * v0
    const expected = (5 / 7) * v0;
    expect(rollSpeed).toBeGreaterThan(expected * 0.96);
    expect(rollSpeed).toBeLessThan(expected * 1.03);
  });

  it('produces immediate pure roll at center of percussion (b = 0.4 R)', () => {
    const engine = new BilliardsPhysicsEngine();
    engine.setBalls([createBall(0, -0.8, 0)]);

    const naturalTipY = 0.4 / PHYSICS.MAX_TIP_OFFSET_RATIO;
    engine.strikeCueBall({
      aimAngle: 0,
      power: 0.4,
      tipX: 0,
      tipY: naturalTipY,
      elevationDeg: 0,
    });

    const cue = engine.getCueBall()!;
    const slipX = cue.vel.x + BALL.RADIUS * cue.omega.z;
    expect(Math.abs(slipX)).toBeLessThan(0.01);
  });

  it('produces real Follow (topspin) and Draw (backspin) on straight ball-ball impact', () => {
    // Place object ball aligned toward top-right corner pocket so it pockets cleanly and doesn't rebound into cue ball
    const runShot = (tipY: number) => {
      const engine = new BilliardsPhysicsEngine();
      const pocket = engine.geometry.pockets[2]; // Top-Right Corner
      const objX = 0.65;
      const objZ = -0.22;
      const angle = Math.atan2(pocket.z - objZ, pocket.x - objX);
      const cueStartX = objX - Math.cos(angle) * 0.45;
      const cueStartZ = objZ - Math.sin(angle) * 0.45;

      engine.setBalls([createBall(0, cueStartX, cueStartZ), createBall(1, objX, objZ)]);
      engine.strikeCueBall({
        aimAngle: angle,
        power: 0.48,
        tipX: 0,
        tipY,
        elevationDeg: 0,
      });
      const summary = engine.simulateUntilRest();
      const cue = engine.getCueBall()!;
      // Signed distance traveled by cue ball past the impact ghost point along shot direction
      const ghostX = objX - Math.cos(angle) * BALL.DIAMETER;
      const ghostZ = objZ - Math.sin(angle) * BALL.DIAMETER;
      const signedPastImpact =
        (cue.pos.x - ghostX) * Math.cos(angle) + (cue.pos.z - ghostZ) * Math.sin(angle);
      return { signedPastImpact, pocketed: summary.pocketedBallIds.includes(1) };
    };

    const follow = runShot(0.72);
    const stun = runShot(0.0);
    const draw = runShot(-0.78);

    expect(follow.pocketed).toBe(true);
    expect(stun.pocketed).toBe(true);
    expect(draw.pocketed).toBe(true);

    // Follow travels well past impact; Draw reverses cleanly behind impact!
    expect(follow.signedPastImpact).toBeGreaterThan(0.22);
    expect(draw.signedPastImpact).toBeLessThan(-0.18);
    expect(follow.signedPastImpact).toBeGreaterThan(stun.signedPastImpact);
    expect(stun.signedPastImpact).toBeGreaterThan(draw.signedPastImpact);
  });

  it('changes cushion rebound angle symmetrically with Right vs Left English', () => {
    // Shoot straight up toward the top-left straight rail at x = -0.635 and measure velocity right after cushion rebound
    const runEnglish = (tipX: number) => {
      const engine = new BilliardsPhysicsEngine();
      engine.setBalls([createBall(0, -0.635, 0.25)]);
      engine.strikeCueBall({
        aimAngle: -Math.PI / 2,
        power: 0.35,
        tipX,
        tipY: 0,
        elevationDeg: 0,
      });

      // Step until just after first cushion contact
      let rebounded = false;
      for (let i = 0; i < 4000; i++) {
        engine.step(PHYSICS.FIXED_DT);
        const events = engine.drainFrameEvents();
        if (events.some((e) => e.type === 'ball_cushion')) {
          rebounded = true;
          break;
        }
      }
      expect(rebounded).toBe(true);
      const cue = engine.getCueBall()!;
      const reboundAngleDeg = (Math.atan2(cue.vel.x, cue.vel.z) * 180) / Math.PI;
      return { vx: cue.vel.x, vz: cue.vel.z, reboundAngleDeg };
    };

    const rightEng = runEnglish(0.75); // Looking toward -Z, shooter's RIGHT is +X!
    const leftEng = runEnglish(-0.75); // Shooter's LEFT is -X!

    // Realistic heavy English rebounds 12-30 degrees off perpendicular
    expect(rightEng.reboundAngleDeg).toBeGreaterThan(12);
    expect(rightEng.reboundAngleDeg).toBeLessThan(32);
    expect(leftEng.reboundAngleDeg).toBeLessThan(-12);
    expect(leftEng.reboundAngleDeg).toBeGreaterThan(-32);
    // Exact mirror symmetry between right and left English
    expect(Math.abs(rightEng.reboundAngleDeg + leftEng.reboundAngleDeg)).toBeLessThan(0.1);
  });

  it('curves cue ball laterally (Massé swerve) when cue is elevated with English', () => {
    const engine = new BilliardsPhysicsEngine();
    engine.setBalls([createBall(0, -0.9, 0)]);
    engine.strikeCueBall({
      aimAngle: 0, // shooting +X, shooter's right is +Z
      power: 0.42,
      tipX: 0.78,  // right English
      tipY: -0.15,
      elevationDeg: 38,
    });
    engine.simulateUntilRest();

    const cue = engine.getCueBall()!;
    // Elevated right English curves noticeably to the right (+Z)
    expect(cue.pos.z).toBeGreaterThan(0.05);
  });

  it('reliably pockets object balls into corner and side pockets', () => {
    // Corner pocket (Top-Right: +HALF_LENGTH, -HALF_WIDTH)
    const cornerEngine = new BilliardsPhysicsEngine();
    const cornerTarget = cornerEngine.geometry.pockets[2];
    const objX = 0.85;
    const objZ = -0.30;
    const angleToCorner = Math.atan2(cornerTarget.z - objZ, cornerTarget.x - objX);
    cornerEngine.setBalls([
      createBall(0, objX - Math.cos(angleToCorner) * 0.25, objZ - Math.sin(angleToCorner) * 0.25),
      createBall(1, objX, objZ),
    ]);
    cornerEngine.strikeCueBall({
      aimAngle: angleToCorner,
      power: 0.42,
      tipX: 0,
      tipY: 0,
      elevationDeg: 0,
    });
    const cornerSummary = cornerEngine.simulateUntilRest();
    expect(cornerSummary.pocketedBallIds).toContain(1);
    expect(cornerEngine.getBall(1)!.state).toBe('pocketed');

    // Side pocket (Top Side: x=0, z=-HALF_WIDTH)
    const sideEngine = new BilliardsPhysicsEngine();
    sideEngine.setBalls([createBall(0, 0, 0.25), createBall(2, 0, -0.25)]);
    sideEngine.strikeCueBall({
      aimAngle: -Math.PI / 2,
      power: 0.40,
      tipX: 0,
      tipY: 0,
      elevationDeg: 0,
    });
    const sideSummary = sideEngine.simulateUntilRest();
    expect(sideSummary.pocketedBallIds).toContain(2);
    expect(sideEngine.getBall(2)!.state).toBe('pocketed');
  });

  it('handles full-power 8-ball and 9-ball break shots cleanly with zero tunneling or NaNs', () => {
    for (const makeRack of [createEightBallRack, createNineBallRack]) {
      const engine = new BilliardsPhysicsEngine();
      engine.setBalls(makeRack());

      engine.strikeCueBall({
        aimAngle: 0.004,
        power: 1.0,
        tipX: 0,
        tipY: 0.25,
        elevationDeg: 0,
      });

      const summary = engine.simulateUntilRest(35);
      expect(summary.firstContactBallId).not.toBeNull();
      expect(summary.cushionContactBallIds.length).toBeGreaterThanOrEqual(4);

      for (const b of engine.balls) {
        expect(Number.isFinite(b.pos.x)).toBe(true);
        expect(Number.isFinite(b.pos.y)).toBe(true);
        expect(Number.isFinite(b.pos.z)).toBe(true);
        if (b.state !== 'pocketed') {
          expect(b.state).toBe('stationary');
          expect(Math.abs(b.pos.x)).toBeLessThanOrEqual(TABLE.HALF_LENGTH + 0.02);
          expect(Math.abs(b.pos.z)).toBeLessThanOrEqual(TABLE.HALF_WIDTH + 0.02);
        }
      }
    }
  });
});
