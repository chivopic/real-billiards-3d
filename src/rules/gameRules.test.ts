import { describe, expect, it } from 'vitest';
import { BilliardsPhysicsEngine, createBall } from '../physics/engine';
import { createEightBallRack, createNineBallRack } from '../physics/racks';
import { ShotSummary } from '../physics/types';
import { computeAIShot } from '../ai/billiardsAI';
import { createInitialMatchState, evaluateShot, getLegalTargetBallIds } from './gameRules';

function makeSummary(partial: Partial<ShotSummary>): ShotSummary {
  return {
    firstContactBallId: null,
    pocketedBallIds: [],
    cushionContactBallIds: [],
    cushionContactAfterFirstHit: false,
    cueBallScratched: false,
    miscue: false,
    events: [],
    ...partial,
  };
}

describe('Game Rules Engine & AI', () => {
  it('enforces 8-ball group assignment, fouls, and legal 8-ball victory', () => {
    const state = createInitialMatchState('8ball', 'ai');
    const balls = createEightBallRack();

    // 1) Legal break pocketing ball 2 keeps table open and keeps Player 1's turn
    const b2 = balls.find((b) => b.id === 2)!;
    b2.state = 'pocketed';
    const breakOut = evaluateShot(
      state,
      makeSummary({
        firstContactBallId: 1,
        pocketedBallIds: [2],
        cushionContactBallIds: [1, 3, 4, 5, 9],
        cushionContactAfterFirstHit: true,
      }),
      balls
    );
    expect(breakOut.foul).toBe(false);
    expect(breakOut.continueTurn).toBe(true);
    expect(state.tableOpen).toBe(true);
    expect(state.currentPlayer).toBe(0);

    // 2) Next legal shot pockets solid #1 -> Player 1 claims Solids, Player 2 gets Stripes
    const b1 = balls.find((b) => b.id === 1)!;
    b1.state = 'pocketed';
    const claimOut = evaluateShot(
      state,
      makeSummary({
        firstContactBallId: 1,
        pocketedBallIds: [1],
        cushionContactAfterFirstHit: true,
      }),
      balls
    );
    expect(claimOut.foul).toBe(false);
    expect(claimOut.continueTurn).toBe(true);
    expect(state.tableOpen).toBe(false);
    expect(state.players[0].group).toBe('solids');
    expect(state.players[1].group).toBe('stripes');

    // 3) Hitting stripe #9 first is a foul -> AI gets ball in hand
    const foulOut = evaluateShot(
      state,
      makeSummary({
        firstContactBallId: 9,
        cushionContactAfterFirstHit: true,
      }),
      balls
    );
    expect(foulOut.foul).toBe(true);
    expect(foulOut.ballInHand).toBe(true);
    expect(state.currentPlayer).toBe(1);

    // 4) Clear all stripes so Player 2 shoots for 8-ball and wins!
    for (const b of balls) {
      if (b.id >= 9 && b.id <= 15) b.state = 'pocketed';
    }
    expect(getLegalTargetBallIds(state, balls)).toEqual([8]);
    const b8 = balls.find((b) => b.id === 8)!;
    b8.state = 'pocketed';
    const winOut = evaluateShot(
      state,
      makeSummary({
        firstContactBallId: 8,
        pocketedBallIds: [8],
        cushionContactAfterFirstHit: true,
      }),
      balls
    );
    expect(winOut.foul).toBe(false);
    expect(winOut.winner).toBe(1);
    expect(state.winner).toBe(1);
  });

  it('enforces 9-ball lowest-ball-first rule and early 9-ball combo win', () => {
    const state = createInitialMatchState('9ball', 'local');
    const balls = createNineBallRack();
    state.isBreakShot = false;

    expect(getLegalTargetBallIds(state, balls)).toEqual([1]);

    // Hitting 2-ball instead of 1-ball is a foul, even if 9-ball drops (9-ball must spot!)
    const b9 = balls.find((b) => b.id === 9)!;
    b9.state = 'pocketed';
    const foul9 = evaluateShot(
      state,
      makeSummary({
        firstContactBallId: 2,
        pocketedBallIds: [9],
        cushionContactAfterFirstHit: true,
      }),
      balls
    );
    expect(foul9.foul).toBe(true);
    expect(foul9.ballsToSpot).toEqual([9]);
    expect(foul9.winner).toBeNull();
    expect(state.currentPlayer).toBe(1);

    // Legal 1-9 combo wins immediately!
    const win9 = evaluateShot(
      state,
      makeSummary({
        firstContactBallId: 1,
        pocketedBallIds: [9],
        cushionContactAfterFirstHit: true,
      }),
      balls
    );
    expect(win9.foul).toBe(false);
    expect(win9.winner).toBe(1);
  });

  it('Pro AI accurately pots a clean straight-in shot', () => {
    const engine = new BilliardsPhysicsEngine();
    const pocket = engine.geometry.pockets[2]; // Top-right corner
    const objX = 0.85;
    const objZ = -0.30;
    const angle = Math.atan2(pocket.z - objZ, pocket.x - objX);
    engine.setBalls([
      createBall(0, objX - Math.cos(angle) * 0.35, objZ - Math.sin(angle) * 0.35),
      createBall(1, objX, objZ),
    ]);

    const match = createInitialMatchState('9ball', 'ai');
    match.isBreakShot = false;
    match.currentPlayer = 1;

    const shot = computeAIShot(engine, match, 'pro');
    engine.strikeCueBall(shot);
    const summary = engine.simulateUntilRest();
    expect(summary.pocketedBallIds).toContain(1);
  });
});
