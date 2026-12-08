import { BALL } from './constants';
import { BilliardsPhysicsEngine } from './engine';
import { BallState } from './types';

export interface AimPreviewResult {
  cueStartX: number;
  cueStartZ: number;
  ghostX: number;
  ghostZ: number;
  hitType: 'ball' | 'cushion' | 'none';
  targetBallId: number | null;
  /** Direction unit vector of target ball after impact (if hitType === 'ball') */
  targetDirX: number;
  targetDirZ: number;
  /** Direction unit vector of cue ball stun/tangent line after impact (if hitType === 'ball') */
  cueDeflectDirX: number;
  cueDeflectDirZ: number;
  /** Cushion rebound direction (if hitType === 'cushion') */
  reboundDirX: number;
  reboundDirZ: number;
  /** Cut angle in degrees (0 = dead straight, 90 = whisper thin) */
  cutAngleDeg: number;
  /** Distance from cue ball to ghost ball */
  distance: number;
}

/**
 * Swept-circle raycast from the cue ball along aimAngle to compute:
 * - Exact ghost-ball impact position
 * - First object ball hit (or first cushion hit)
 * - Target ball travel line & cue ball 90-degree tangent line (stun line)
 */
export function computeAimPreview(
  engine: BilliardsPhysicsEngine,
  aimAngle: number
): AimPreviewResult | null {
  const cue = engine.getCueBall();
  if (!cue || cue.state === 'pocketed' || cue.state === 'dropping') return null;

  const ox = cue.pos.x;
  const oz = cue.pos.z;
  const dx = Math.cos(aimAngle);
  const dz = Math.sin(aimAngle);
  const R = BALL.RADIUS;
  const twoR = BALL.DIAMETER;

  let bestT = Infinity;
  let hitType: 'ball' | 'cushion' | 'none' = 'none';
  let hitBall: BallState | null = null;
  let hitNormalX = 0;
  let hitNormalZ = 0;

  // 1) Ray-circle sweep against all active object balls (radius = 2R)
  for (const b of engine.balls) {
    if (b.id === 0 || b.state === 'pocketed' || b.state === 'dropping') continue;
    const fx = ox - b.pos.x;
    const fz = oz - b.pos.z;
    const proj = fx * dx + fz * dz;
    if (proj > 0) continue; // ball is behind ray

    const c = fx * fx + fz * fz - twoR * twoR;
    const disc = proj * proj - c;
    if (disc < 0) continue;

    const t = -proj - Math.sqrt(disc);
    if (t >= 0 && t < bestT) {
      bestT = t;
      hitType = 'ball';
      hitBall = b;
    }
  }

  // 2) Ray-segment sweep against cushions (offset by R)
  for (const seg of engine.geometry.cushions) {
    // Only consider front-facing cushion segments
    const denom = dx * seg.nx + dz * seg.nz;
    if (denom >= -1e-6) continue;

    // Offset segment inward by R along normal
    const pAx = seg.ax + seg.nx * R;
    const pAz = seg.az + seg.nz * R;
    const t = ((pAx - ox) * seg.nx + (pAz - oz) * seg.nz) / denom;
    if (t < 0 || t >= bestT) continue;

    const hx = ox + dx * t;
    const hz = oz + dz * t;
    // Check projection onto segment AB
    const abx = seg.bx - seg.ax;
    const abz = seg.bz - seg.az;
    const abLenSq = abx * abx + abz * abz;
    const u = ((hx - pAx) * abx + (hz - pAz) * abz) / abLenSq;
    if (u >= -0.02 && u <= 1.02) {
      bestT = t;
      hitType = 'cushion';
      hitBall = null;
      hitNormalX = seg.nx;
      hitNormalZ = seg.nz;
    }
  }

  if (!Number.isFinite(bestT)) {
    bestT = 2.6;
  }

  const ghostX = ox + dx * bestT;
  const ghostZ = oz + dz * bestT;

  let targetDirX = 0;
  let targetDirZ = 0;
  let cueDeflectDirX = 0;
  let cueDeflectDirZ = 0;
  let reboundDirX = 0;
  let reboundDirZ = 0;
  let cutAngleDeg = 0;

  if (hitType === 'ball' && hitBall) {
    const nx = (hitBall.pos.x - ghostX) / twoR;
    const nz = (hitBall.pos.z - ghostZ) / twoR;
    targetDirX = nx;
    targetDirZ = nz;

    const dot = Math.max(0, Math.min(1, dx * nx + dz * nz));
    cutAngleDeg = (Math.acos(dot) * 180) / Math.PI;

    // Tangent direction (90-degree stun line) = incoming dir minus normal component
    const tx = dx - dot * nx;
    const tz = dz - dot * nz;
    const tLen = Math.hypot(tx, tz);
    if (tLen > 1e-4) {
      cueDeflectDirX = tx / tLen;
      cueDeflectDirZ = tz / tLen;
    }
  } else if (hitType === 'cushion') {
    const vn = dx * hitNormalX + dz * hitNormalZ;
    reboundDirX = dx - 2 * vn * hitNormalX;
    reboundDirZ = dz - 2 * vn * hitNormalZ;
  }

  return {
    cueStartX: ox,
    cueStartZ: oz,
    ghostX,
    ghostZ,
    hitType,
    targetBallId: hitBall ? hitBall.id : null,
    targetDirX,
    targetDirZ,
    cueDeflectDirX,
    cueDeflectDirZ,
    reboundDirX,
    reboundDirZ,
    cutAngleDeg,
    distance: bestT,
  };
}
