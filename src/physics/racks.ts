import { BALL, TABLE } from './constants';
import { createBall } from './engine';
import { BallState } from './types';

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Standard WPA 8-Ball 15-ball triangular rack:
 * - Apex ball on foot spot (+FOOT_SPOT_X, 0)
 * - 8-ball in center of 3rd row (index 4)
 * - Back corners (indices 10 and 14) contain one solid and one stripe
 * - Tiny micro-gap (0.15 mm) prevents solver jitter while preserving tight break transfer
 */
export function createEightBallRack(): BallState[] {
  const solids = shuffle([1, 2, 3, 4, 5, 6, 7]);
  const stripes = shuffle([9, 10, 11, 12, 13, 14, 15]);

  const cornerA = solids.pop()!;
  const cornerB = stripes.pop()!;
  const remaining = shuffle([...solids, ...stripes]);

  // 15 slots in triangle:
  // row 0: [0]
  // row 1: [1, 2]
  // row 2: [3, 4 (8-ball), 5]
  // row 3: [6, 7, 8, 9]
  // row 4: [10 (cornerA), 11, 12, 13, 14 (cornerB)]
  const slots: number[] = new Array(15);
  slots[4] = 8;
  slots[10] = Math.random() < 0.5 ? cornerA : cornerB;
  slots[14] = slots[10] === cornerA ? cornerB : cornerA;

  let remIdx = 0;
  for (let i = 0; i < 15; i++) {
    if (slots[i] === undefined) {
      slots[i] = remaining[remIdx++];
    }
  }

  const balls: BallState[] = [createBall(0, TABLE.HEAD_STRING_X, 0)];
  const d = BALL.DIAMETER + 0.00035;
  const rowDx = d * Math.sqrt(3) * 0.5;

  let slotIdx = 0;
  for (let row = 0; row < 5; row++) {
    const x = TABLE.FOOT_SPOT_X + row * rowDx;
    for (let col = 0; col <= row; col++) {
      const z = (col - row * 0.5) * d;
      balls.push(createBall(slots[slotIdx++], x, z));
    }
  }

  return balls;
}

/**
 * Standard WPA 9-Ball diamond rack:
 * - 1-ball at apex (foot spot)
 * - 9-ball in center of diamond
 * - Balls 2-8 randomized in remaining 7 diamond positions
 */
export function createNineBallRack(): BallState[] {
  const middleBalls = shuffle([2, 3, 4, 5, 6, 7, 8]);
  // Diamond rows: counts [1, 2, 3, 2, 1]
  // Index 0 = 1-ball, Index 4 = 9-ball
  const slots = [
    1,
    middleBalls[0],
    middleBalls[1],
    middleBalls[2],
    9,
    middleBalls[3],
    middleBalls[4],
    middleBalls[5],
    middleBalls[6],
  ];

  const balls: BallState[] = [createBall(0, TABLE.HEAD_STRING_X, 0)];
  const d = BALL.DIAMETER + 0.00035;
  const rowDx = d * Math.sqrt(3) * 0.5;
  const rowCounts = [1, 2, 3, 2, 1];

  let idx = 0;
  for (let row = 0; row < rowCounts.length; row++) {
    const count = rowCounts[row];
    const x = TABLE.FOOT_SPOT_X + row * rowDx;
    for (let col = 0; col < count; col++) {
      const z = (col - (count - 1) * 0.5) * d;
      balls.push(createBall(slots[idx++], x, z));
    }
  }

  return balls;
}

/**
 * Curated Practice / Training Lab setup:
 * Straight shot, cut shots, rail bank, draw/follow drills!
 */
export function createPracticeRack(): BallState[] {
  return [
    createBall(0, -0.58, 0.05),
    createBall(1, 0.25, -0.05),   // Nice medium cut to top-right corner
    createBall(2, 0.72, -0.26),   // Short corner cut
    createBall(3, 0.05, -0.34),   // Side pocket drill
    createBall(4, 0.62, 0.30),    // Bottom-right corner drill
    createBall(5, -0.15, 0.28),   // Bottom side pocket drill
    createBall(8, 0.92, 0.02),    // Deep corner test
  ];
}
