import { BALL, TABLE } from '../physics/constants';
import { BilliardsPhysicsEngine } from '../physics/engine';
import { BallState, CueShotParams } from '../physics/types';
import { getLegalTargetBallIds, MatchState } from '../rules/gameRules';

export type AIDifficulty = 'easy' | 'medium' | 'pro';

interface CandidateShot {
  targetBallId: number;
  pocketId: number;
  aimAngle: number;
  power: number;
  tipX: number;
  tipY: number;
  score: number;
}

/**
 * Checks whether a straight circular path of radius BALL.RADIUS from (x1,z1) to (x2,z2)
 * is clear of all active balls except those listed in ignoreIds.
 */
function isPathClear(
  balls: BallState[],
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  ignoreIds: number[]
): boolean {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-8) return true;

  const clearance = BALL.DIAMETER * 0.99;
  const clearanceSq = clearance * clearance;

  for (const b of balls) {
    if (b.state === 'pocketed' || b.state === 'dropping') continue;
    if (ignoreIds.includes(b.id)) continue;

    const t = ((b.pos.x - x1) * dx + (b.pos.z - z1) * dz) / lenSq;
    if (t <= 0.02 || t >= 0.98) continue;

    const px = x1 + t * dx;
    const pz = z1 + t * dz;
    const distSq = (b.pos.x - px) ** 2 + (b.pos.z - pz) ** 2;
    if (distSq < clearanceSq) {
      return false;
    }
  }
  return true;
}

function gaussianJitter(stdDev: number): number {
  const u1 = Math.max(1e-6, Math.random());
  const u2 = Math.random();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2) * stdDev;
}

/**
 * Computes an intelligent Ball-in-Hand placement for the AI, lining up an easy shot
 * on a legal target ball toward an unobstructed pocket.
 */
export function chooseAIBallInHandPosition(
  engine: BilliardsPhysicsEngine,
  matchState: MatchState
): { x: number; z: number } {
  const legalIds = getLegalTargetBallIds(matchState, engine.balls);
  const behindLine = matchState.behindHeadString;

  let bestPos: { x: number; z: number } | null = null;
  let bestScore = -Infinity;

  for (const targetId of legalIds) {
    const target = engine.getBall(targetId);
    if (!target || target.state === 'pocketed') continue;

    for (const pocket of engine.geometry.pockets) {
      const toPocketX = pocket.x - target.pos.x;
      const toPocketZ = pocket.z - target.pos.z;
      const distTP = Math.hypot(toPocketX, toPocketZ);
      if (distTP < 0.05) continue;

      const dirX = toPocketX / distTP;
      const dirZ = toPocketZ / distTP;

      if (!isPathClear(engine.balls, target.pos.x, target.pos.z, pocket.x, pocket.z, [0, targetId])) {
        continue;
      }

      // Try placing cue ball 0.30 m - 0.55 m directly behind the target ball along pocket line
      for (const offset of [0.34, 0.48, 0.24]) {
        const cx = target.pos.x - dirX * offset;
        const cz = target.pos.z - dirZ * offset;
        if (!engine.isValidBallPosition(cx, cz, 0, behindLine)) continue;
        if (!isPathClear(engine.balls, cx, cz, target.pos.x, target.pos.z, [0, targetId])) continue;

        const score = 100 - distTP * 25 + (pocket.isCorner ? 6 : 0);
        if (score > bestScore) {
          bestScore = score;
          bestPos = { x: cx, z: cz };
        }
      }
    }
  }

  if (bestPos) return bestPos;

  // Fallback: scan clean grid behind head string or center
  const minX = -TABLE.HALF_LENGTH + 0.14;
  const maxX = behindLine ? TABLE.HEAD_STRING_X - 0.05 : TABLE.HALF_LENGTH - 0.2;
  for (let x = TABLE.HEAD_STRING_X - 0.05; x >= minX; x -= 0.08) {
    for (let z = 0; Math.abs(z) <= TABLE.HALF_WIDTH - 0.14; z = z <= 0 ? -z + 0.08 : -z) {
      if (engine.isValidBallPosition(x, z, 0, behindLine)) {
        return { x, z };
      }
    }
  }
  for (let x = minX; x <= maxX; x += 0.12) {
    for (let z = -0.45; z <= 0.45; z += 0.12) {
      if (engine.isValidBallPosition(x, z, 0, behindLine)) {
        return { x, z };
      }
    }
  }
  return { x: TABLE.HEAD_STRING_X, z: 0 };
}

/**
 * Computes the AI's shot parameters using ghost-ball geometry, occlusion checks,
 * cut-angle scoring, spin selection, and difficulty-calibrated humanlike precision.
 */
export function computeAIShot(
  engine: BilliardsPhysicsEngine,
  matchState: MatchState,
  difficulty: AIDifficulty
): CueShotParams {
  const cue = engine.getCueBall();
  if (!cue) {
    return { aimAngle: 0, power: 0.5, tipX: 0, tipY: 0, elevationDeg: 0, chalkLevel: 1 };
  }

  const jitterRad =
    difficulty === 'pro' ? 0.0045 : difficulty === 'medium' ? 0.015 : 0.036;

  // Break shot
  if (matchState.isBreakShot) {
    const apexTarget = matchState.mode === '9ball' ? engine.getBall(1) : engine.balls.find((b) => b.id > 0 && Math.abs(b.pos.x - TABLE.FOOT_SPOT_X) < 0.05);
    const angle = apexTarget
      ? Math.atan2(apexTarget.pos.z - cue.pos.z, apexTarget.pos.x - cue.pos.x)
      : 0;
    return {
      aimAngle: angle + gaussianJitter(jitterRad * 0.5),
      power: difficulty === 'easy' ? 0.82 : 0.96,
      tipX: 0,
      tipY: 0.18,
      elevationDeg: 0,
      chalkLevel: 1,
    };
  }

  const legalIds = getLegalTargetBallIds(matchState, engine.balls);
  const candidates: CandidateShot[] = [];

  for (const targetId of legalIds) {
    const target = engine.getBall(targetId);
    if (!target || target.state === 'pocketed' || target.state === 'dropping') continue;

    for (const pocket of engine.geometry.pockets) {
      // Aim slightly inside pocket mouth center for higher acceptance
      const aimPocketX = pocket.x * 0.985;
      const aimPocketZ = pocket.z * 0.985;

      const tpX = aimPocketX - target.pos.x;
      const tpZ = aimPocketZ - target.pos.z;
      const distTP = Math.hypot(tpX, tpZ);
      if (distTP < 0.04) continue;

      const dirTPX = tpX / distTP;
      const dirTPZ = tpZ / distTP;

      // Exact ghost ball position behind target
      const ghostX = target.pos.x - dirTPX * BALL.DIAMETER;
      const ghostZ = target.pos.z - dirTPZ * BALL.DIAMETER;

      const cgX = ghostX - cue.pos.x;
      const cgZ = ghostZ - cue.pos.z;
      const distCG = Math.hypot(cgX, cgZ);
      if (distCG < 0.02) continue;

      const dirCGX = cgX / distCG;
      const dirCGZ = cgZ / distCG;

      // Cosine of cut angle (1 = straight in, 0 = 90 deg impossible)
      const cosCut = dirCGX * dirTPX + dirCGZ * dirTPZ;
      if (cosCut < 0.28) continue; // Cuts thinner than ~74 deg are low percentage

      // Check both path segments are clear of obstructing balls
      if (!isPathClear(engine.balls, cue.pos.x, cue.pos.z, ghostX, ghostZ, [0, targetId])) {
        continue;
      }
      if (!isPathClear(engine.balls, target.pos.x, target.pos.z, aimPocketX, aimPocketZ, [0, targetId])) {
        continue;
      }

      // Compute appropriate shot speed based on distance and cut angle
      const cutFactor = 1 / Math.max(0.38, cosCut);
      const rawPower = 0.24 + (distCG * 0.11 + distTP * 0.14) * Math.min(1.65, cutFactor);
      const power = Math.max(0.24, Math.min(0.84, rawPower));

      // Subtle positional spin for medium/pro AI
      let tipY = 0;
      if (difficulty !== 'easy') {
        if (cosCut > 0.92 && distTP > 0.65) {
          tipY = -0.35; // gentle draw to prevent following into the pocket!
        } else if (cosCut > 0.75) {
          tipY = 0.22; // smooth natural roll
        }
      }

      // Score candidate: prefer straighter cuts, shorter distances, corner pockets
      const cutAngleDeg = (Math.acos(Math.min(1, cosCut)) * 180) / Math.PI;
      let score = 120 - cutAngleDeg * 1.45 - distTP * 24 - distCG * 14;
      if (pocket.isCorner) score += 6;
      if (cutAngleDeg < 22) score += 12;

      candidates.push({
        targetBallId: targetId,
        pocketId: pocket.id,
        aimAngle: Math.atan2(dirCGZ, dirCGX),
        power,
        tipX: 0,
        tipY,
        score,
      });
    }
  }

  if (candidates.length > 0) {
    candidates.sort((a, b) => b.score - a.score);
    // Easy AI occasionally picks 2nd best shot for natural variety
    const pickIdx =
      difficulty === 'easy' && candidates.length > 1 && Math.random() < 0.35 ? 1 : 0;
    const chosen = candidates[pickIdx];

    return {
      aimAngle: chosen.aimAngle + gaussianJitter(jitterRad),
      power: Math.max(0.2, Math.min(0.95, chosen.power + gaussianJitter(0.03))),
      tipX: chosen.tipX,
      tipY: chosen.tipY,
      elevationDeg: 0,
      chalkLevel: 1,
    };
  }

  // Fallback defensive / contact shot: hit a visible legal target ball firmly to satisfy rail rule
  for (const targetId of legalIds) {
    const target = engine.getBall(targetId);
    if (!target || target.state === 'pocketed') continue;
    if (isPathClear(engine.balls, cue.pos.x, cue.pos.z, target.pos.x, target.pos.z, [0, targetId])) {
      const angle = Math.atan2(target.pos.z - cue.pos.z, target.pos.x - cue.pos.x);
      return {
        aimAngle: angle + gaussianJitter(jitterRad),
        power: 0.56,
        tipX: 0,
        tipY: 0,
        elevationDeg: 0,
        chalkLevel: 1,
      };
    }
  }

  // Final fallback: shoot toward nearest legal target ball (attempting a cluster/kick hit)
  const fallbackTarget = engine.getBall(legalIds[0] ?? 1);
  const angle = fallbackTarget
    ? Math.atan2(fallbackTarget.pos.z - cue.pos.z, fallbackTarget.pos.x - cue.pos.x)
    : 0;
  return {
    aimAngle: angle + gaussianJitter(jitterRad),
    power: 0.65,
    tipX: 0,
    tipY: 0,
    elevationDeg: 0,
    chalkLevel: 1,
  };
}
