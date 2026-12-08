import { BALL_INFO } from '../physics/constants';
import { BallState, ShotSummary } from '../physics/types';

export type GameMode = '8ball' | '9ball' | 'practice';
export type OpponentMode = 'ai' | 'local';
export type BallGroup = 'solids' | 'stripes' | null;

export interface PlayerState {
  id: 0 | 1;
  name: string;
  zhName: string;
  isAI: boolean;
  group: BallGroup;
  score: number;
}

export interface TurnOutcome {
  foul: boolean;
  foulReason?: string;
  foulReasonZh?: string;
  continueTurn: boolean;
  ballInHand: boolean;
  behindHeadString: boolean;
  ballsToSpot: number[];
  winner: 0 | 1 | null;
  statusMessage: string;
  statusMessageZh: string;
}

export interface MatchState {
  mode: GameMode;
  opponentMode: OpponentMode;
  players: [PlayerState, PlayerState];
  currentPlayer: 0 | 1;
  isBreakShot: boolean;
  tableOpen: boolean;
  ballInHand: boolean;
  behindHeadString: boolean;
  winner: 0 | 1 | null;
  shotCount: number;
  practiceStreak: number;
  practiceTotalPocketed: number;
  lastOutcome: TurnOutcome | null;
}

export function createInitialMatchState(
  mode: GameMode,
  opponentMode: OpponentMode
): MatchState {
  return {
    mode,
    opponentMode,
    players: [
      {
        id: 0,
        name: mode === 'practice' ? 'Player' : 'Player 1',
        zhName: mode === 'practice' ? '练习者' : '玩家 1',
        isAI: false,
        group: null,
        score: 0,
      },
      {
        id: 1,
        name: opponentMode === 'ai' ? 'CueCraft AI' : 'Player 2',
        zhName: opponentMode === 'ai' ? 'AI 对手' : '玩家 2',
        isAI: mode !== 'practice' && opponentMode === 'ai',
        group: null,
        score: 0,
      },
    ],
    currentPlayer: 0,
    isBreakShot: mode !== 'practice',
    tableOpen: true,
    ballInHand: mode === 'practice',
    behindHeadString: false,
    winner: null,
    shotCount: 0,
    practiceStreak: 0,
    practiceTotalPocketed: 0,
    lastOutcome: null,
  };
}

export function getRemainingBalls(balls: BallState[]): BallState[] {
  return balls.filter((b) => b.id > 0 && b.state !== 'pocketed');
}

export function getLowestRemainingBallId(balls: BallState[]): number | null {
  let lowest = Infinity;
  for (const b of balls) {
    if (b.id > 0 && b.state !== 'pocketed' && b.id < lowest) {
      lowest = b.id;
    }
  }
  return Number.isFinite(lowest) ? lowest : null;
}

export function getLegalTargetBallIds(state: MatchState, balls: BallState[]): number[] {
  const remaining = getRemainingBalls(balls);
  if (remaining.length === 0) return [];

  if (state.mode === 'practice') {
    return remaining.map((b) => b.id);
  }

  if (state.mode === '9ball') {
    const lowest = getLowestRemainingBallId(balls);
    return lowest !== null ? [lowest] : [];
  }

  // 8-ball
  if (state.isBreakShot) {
    return remaining.map((b) => b.id);
  }

  const player = state.players[state.currentPlayer];
  if (state.tableOpen || player.group === null) {
    const nonEight = remaining.filter((b) => b.id !== 8).map((b) => b.id);
    return nonEight.length > 0 ? nonEight : [8];
  }

  const ownGroup = remaining
    .filter((b) => (player.group === 'solids' ? b.id >= 1 && b.id <= 7 : b.id >= 9 && b.id <= 15))
    .map((b) => b.id);

  return ownGroup.length > 0 ? ownGroup : [8];
}

function isSolid(id: number): boolean {
  return id >= 1 && id <= 7;
}

function isStripe(id: number): boolean {
  return id >= 9 && id <= 15;
}

function ballMatchesGroup(id: number, group: BallGroup): boolean {
  if (group === 'solids') return isSolid(id);
  if (group === 'stripes') return isStripe(id);
  return false;
}

/**
 * Evaluates a completed shot according to WPA 8-Ball, 9-Ball, or Practice rules,
 * mutating and returning the updated MatchState and detailed TurnOutcome.
 */
export function evaluateShot(
  state: MatchState,
  summary: ShotSummary,
  ballsAfterShot: BallState[]
): TurnOutcome {
  state.shotCount += 1;
  const activeIdx = state.currentPlayer;
  const otherIdx: 0 | 1 = activeIdx === 0 ? 1 : 0;

  if (state.mode === 'practice') {
    return evaluatePracticeShot(state, summary);
  }
  if (state.mode === '9ball') {
    return evaluateNineBallShot(state, summary, ballsAfterShot, activeIdx, otherIdx);
  }
  return evaluateEightBallShot(state, summary, ballsAfterShot, activeIdx, otherIdx);
}

function evaluatePracticeShot(state: MatchState, summary: ShotSummary): TurnOutcome {
  const potted = summary.pocketedBallIds.filter((id) => id !== 0);
  if (summary.cueBallScratched) {
    state.practiceStreak = 0;
    state.ballInHand = true;
    state.behindHeadString = false;
    const outcome: TurnOutcome = {
      foul: true,
      foulReason: 'Scratch — Cue ball in hand',
      foulReasonZh: '母球落袋 — 可自由摆放母球',
      continueTurn: true,
      ballInHand: true,
      behindHeadString: false,
      ballsToSpot: [],
      winner: null,
      statusMessage: 'Scratch! Place the cue ball anywhere to continue practicing.',
      statusMessageZh: '母球洗袋！点击桌面任意空位摆放母球继续练习。',
    };
    state.lastOutcome = outcome;
    return outcome;
  }

  if (potted.length > 0) {
    state.practiceStreak += potted.length;
    state.practiceTotalPocketed += potted.length;
    state.players[0].score = state.practiceTotalPocketed;
    const names = potted.map((id) => `#${id}`).join(', ');
    const outcome: TurnOutcome = {
      foul: false,
      continueTurn: true,
      ballInHand: false,
      behindHeadString: false,
      ballsToSpot: [],
      winner: null,
      statusMessage: `Pocketed ${names} — Run streak: ${state.practiceStreak}`,
      statusMessageZh: `进袋 ${names} — 连进 ${state.practiceStreak} 颗！`,
    };
    state.lastOutcome = outcome;
    return outcome;
  }

  state.practiceStreak = 0;
  const outcome: TurnOutcome = {
    foul: false,
    continueTurn: true,
    ballInHand: false,
    behindHeadString: false,
    ballsToSpot: [],
    winner: null,
    statusMessage: summary.miscue ? 'Miscue! Chalk your cue or reduce tip offset.' : 'Ready for next shot.',
    statusMessageZh: summary.miscue ? '滑杆了！请擦巧粉或减小打点偏心。' : '准备下一杆。',
  };
  state.lastOutcome = outcome;
  return outcome;
}

function evaluateEightBallShot(
  state: MatchState,
  summary: ShotSummary,
  ballsAfterShot: BallState[],
  activeIdx: 0 | 1,
  otherIdx: 0 | 1
): TurnOutcome {
  const active = state.players[activeIdx];
  const other = state.players[otherIdx];
  const potted = summary.pocketedBallIds.filter((id) => id !== 0);
  const pottedEight = potted.includes(8);
  const wasBreak = state.isBreakShot;

  // Determine how many balls of active player's group remained BEFORE this shot
  const remainingNow = getRemainingBalls(ballsAfterShot);
  const ownRemainingNow =
    active.group === null
      ? remainingNow.filter((b) => b.id !== 8)
      : remainingNow.filter((b) => ballMatchesGroup(b.id, active.group));
  const ownPottedNow =
    active.group === null ? [] : potted.filter((id) => ballMatchesGroup(id, active.group));
  const wasShootingForEight = !wasBreak && !state.tableOpen && active.group !== null && ownRemainingNow.length === 0 && ownPottedNow.length === 0;

  let foul = false;
  let foulReason = '';
  let foulReasonZh = '';

  if (summary.cueBallScratched) {
    foul = true;
    foulReason = 'Cue ball scratched';
    foulReasonZh = '母球落袋犯规';
  } else if (summary.firstContactBallId === null) {
    foul = true;
    foulReason = 'No object ball hit';
    foulReasonZh = '未击中任何目标球';
  } else if (wasBreak) {
    // Break shot: must pocket an object ball or drive 4+ object balls to rails
    const objectBallsHitRail = summary.cushionContactBallIds.filter((id) => id !== 0).length;
    if (potted.length === 0 && objectBallsHitRail < 4) {
      foul = true;
      foulReason = 'Illegal break (< 4 rails & no ball pocketed)';
      foulReasonZh = '开球犯规（未进球且少于4颗球碰库）';
    }
  } else {
    // Standard non-break first-contact legality
    const firstId = summary.firstContactBallId;
    if (state.tableOpen) {
      if (firstId === 8) {
        foul = true;
        foulReason = 'Hit 8-ball first on open table';
        foulReasonZh = '开放球局不可先击中黑八';
      }
    } else if (wasShootingForEight) {
      if (firstId !== 8) {
        foul = true;
        foulReason = 'Must hit the 8-ball first';
        foulReasonZh = '必须先击中黑八';
      }
    } else if (!ballMatchesGroup(firstId, active.group)) {
      foul = true;
      foulReason = `Wrong ball hit first (#${firstId})`;
      foulReasonZh = `先击中了对方球（${BALL_INFO[firstId]?.zhName ?? firstId}）`;
    }

    // Rail-after-contact rule
    if (!foul && potted.length === 0 && !summary.cushionContactAfterFirstHit) {
      foul = true;
      foulReason = 'No rail after contact';
      foulReasonZh = '击球后无进球且无球碰库';
    }
  }

  state.isBreakShot = false;

  // Handle 8-ball pocketed cases
  if (pottedEight) {
    if (wasBreak) {
      // Standard friendly WPA rule: 8-ball on break with scratch -> spot 8-ball & foul; clean break -> spot 8-ball & continue
      if (foul) {
        state.currentPlayer = otherIdx;
        state.ballInHand = true;
        state.behindHeadString = true;
        const outcome: TurnOutcome = {
          foul: true,
          foulReason,
          foulReasonZh,
          continueTurn: false,
          ballInHand: true,
          behindHeadString: true,
          ballsToSpot: [8],
          winner: null,
          statusMessage: `${foulReason}! 8-ball spotted. ${other.name} gets ball in hand behind the line.`,
          statusMessageZh: `${foulReasonZh}！黑八重置，${other.zhName}获得开球线后自由球。`,
        };
        state.lastOutcome = outcome;
        return outcome;
      } else {
        state.ballInHand = false;
        state.behindHeadString = false;
        const outcome: TurnOutcome = {
          foul: false,
          continueTurn: true,
          ballInHand: false,
          behindHeadString: false,
          ballsToSpot: [8],
          winner: null,
          statusMessage: `8-ball pocketed on break — spotted back on foot spot! ${active.name} continues.`,
          statusMessageZh: `开球进黑八！黑八放回置球点，${active.zhName}继续击球。`,
        };
        state.lastOutcome = outcome;
        return outcome;
      }
    }

    // Non-break 8-ball pocketed
    if (wasShootingForEight && !foul) {
      state.winner = activeIdx;
      state.ballInHand = false;
      const outcome: TurnOutcome = {
        foul: false,
        continueTurn: false,
        ballInHand: false,
        behindHeadString: false,
        ballsToSpot: [],
        winner: activeIdx,
        statusMessage: `${active.name} legally pockets the 8-ball and WINS!`,
        statusMessageZh: `${active.zhName}成功打进黑八，赢得比赛！`,
      };
      state.lastOutcome = outcome;
      return outcome;
    } else {
      // Early 8-ball or foul on 8-ball -> opponent wins!
      state.winner = otherIdx;
      state.ballInHand = false;
      const reasonEn = !wasShootingForEight ? 'Pocketed 8-ball early' : `${foulReason} on the 8-ball`;
      const reasonZh = !wasShootingForEight ? '提前打进黑八' : `打黑八时${foulReasonZh}`;
      const outcome: TurnOutcome = {
        foul: true,
        foulReason: reasonEn,
        foulReasonZh: reasonZh,
        continueTurn: false,
        ballInHand: false,
        behindHeadString: false,
        ballsToSpot: [],
        winner: otherIdx,
        statusMessage: `${reasonEn}! ${other.name} WINS!`,
        statusMessageZh: `${reasonZh}！${other.zhName}获胜！`,
      };
      state.lastOutcome = outcome;
      return outcome;
    }
  }

  // Normal foul (no 8-ball pocketed)
  if (foul) {
    state.currentPlayer = otherIdx;
    state.ballInHand = true;
    state.behindHeadString = wasBreak && summary.cueBallScratched;
    const outcome: TurnOutcome = {
      foul: true,
      foulReason,
      foulReasonZh,
      continueTurn: false,
      ballInHand: true,
      behindHeadString: state.behindHeadString,
      ballsToSpot: [],
      winner: null,
      statusMessage: `Foul (${foulReason})! ${other.name} gets ball in hand.`,
      statusMessageZh: `犯规（${foulReasonZh}）！${other.zhName}获得自由球。`,
    };
    state.lastOutcome = outcome;
    return outcome;
  }

  // Legal shot! Assign groups if table is open and it wasn't the break shot
  let continueTurn = false;
  let extraMsgEn = '';
  let extraMsgZh = '';

  if (wasBreak) {
    // WPA: table stays open after break; pocketing any ball keeps turn
    continueTurn = potted.length > 0;
  } else if (state.tableOpen) {
    const pottedSolids = potted.filter(isSolid);
    const pottedStripes = potted.filter(isStripe);
    if (pottedSolids.length > 0 || pottedStripes.length > 0) {
      // Assign group based on first pocketed solid/stripe (or majority)
      const chosenGroup: BallGroup =
        pottedSolids.length >= pottedStripes.length ? 'solids' : 'stripes';
      active.group = chosenGroup;
      other.group = chosenGroup === 'solids' ? 'stripes' : 'solids';
      state.tableOpen = false;
      continueTurn = true;
      extraMsgEn =
        chosenGroup === 'solids'
          ? ` ${active.name} takes Solids (1-7)!`
          : ` ${active.name} takes Stripes (9-15)!`;
      extraMsgZh =
        chosenGroup === 'solids'
          ? ` ${active.zhName}确定全色球（1-7）！`
          : ` ${active.zhName}确定花色球（9-15）！`;
    }
  } else {
    // Table is closed: continue turn if at least one of active player's group balls was pocketed
    continueTurn = potted.some((id) => ballMatchesGroup(id, active.group));
  }

  // Update scores (count of group balls pocketed)
  if (!state.tableOpen) {
    for (const p of state.players) {
      if (p.group === 'solids') {
        p.score = 7 - remainingNow.filter((b) => isSolid(b.id)).length;
      } else if (p.group === 'stripes') {
        p.score = 7 - remainingNow.filter((b) => isStripe(b.id)).length;
      }
    }
  }

  state.ballInHand = false;
  state.behindHeadString = false;

  if (continueTurn) {
    const outcome: TurnOutcome = {
      foul: false,
      continueTurn: true,
      ballInHand: false,
      behindHeadString: false,
      ballsToSpot: [],
      winner: null,
      statusMessage: `Nice shot!${extraMsgEn} ${active.name} shoots again.`,
      statusMessageZh: `好球！${extraMsgZh}${active.zhName}继续击球。`,
    };
    state.lastOutcome = outcome;
    return outcome;
  }

  state.currentPlayer = otherIdx;
  const outcome: TurnOutcome = {
    foul: false,
    continueTurn: false,
    ballInHand: false,
    behindHeadString: false,
    ballsToSpot: [],
    winner: null,
    statusMessage: `Turn passes to ${other.name}.`,
    statusMessageZh: `轮到${other.zhName}击球。`,
  };
  state.lastOutcome = outcome;
  return outcome;
}

function evaluateNineBallShot(
  state: MatchState,
  summary: ShotSummary,
  ballsAfterShot: BallState[],
  activeIdx: 0 | 1,
  otherIdx: 0 | 1
): TurnOutcome {
  const active = state.players[activeIdx];
  const other = state.players[otherIdx];
  const potted = summary.pocketedBallIds.filter((id) => id !== 0);
  const pottedNine = potted.includes(9);
  const wasBreak = state.isBreakShot;

  // Compute lowest ball that was on table BEFORE this shot (remaining + pocketed this shot)
  const remainingIds = getRemainingBalls(ballsAfterShot).map((b) => b.id);
  const preShotIds = [...new Set([...remainingIds, ...potted])];
  const lowestBeforeShot = preShotIds.length > 0 ? Math.min(...preShotIds) : 9;

  let foul = false;
  let foulReason = '';
  let foulReasonZh = '';

  if (summary.cueBallScratched) {
    foul = true;
    foulReason = 'Cue ball scratched';
    foulReasonZh = '母球落袋犯规';
  } else if (summary.firstContactBallId === null) {
    foul = true;
    foulReason = 'No object ball hit';
    foulReasonZh = '未击中任何目标球';
  } else if (summary.firstContactBallId !== lowestBeforeShot) {
    foul = true;
    foulReason = `Must hit #${lowestBeforeShot} first (hit #${summary.firstContactBallId})`;
    foulReasonZh = `必须先击中 ${lowestBeforeShot} 号球（击中了 ${summary.firstContactBallId} 号）`;
  } else if (wasBreak) {
    const objectBallsHitRail = summary.cushionContactBallIds.filter((id) => id !== 0).length;
    if (potted.length === 0 && objectBallsHitRail < 4) {
      foul = true;
      foulReason = 'Illegal break (< 4 rails & no ball pocketed)';
      foulReasonZh = '开球犯规（未进球且少于4颗球碰库）';
    }
  } else if (potted.length === 0 && !summary.cushionContactAfterFirstHit) {
    foul = true;
    foulReason = 'No rail after contact';
    foulReasonZh = '击球后无进球且无球碰库';
  }

  state.isBreakShot = false;

  if (!foul && pottedNine) {
    state.winner = activeIdx;
    active.score += 1;
    state.ballInHand = false;
    const outcome: TurnOutcome = {
      foul: false,
      continueTurn: false,
      ballInHand: false,
      behindHeadString: false,
      ballsToSpot: [],
      winner: activeIdx,
      statusMessage: `${active.name} legally pockets the 9-ball and WINS!`,
      statusMessageZh: `${active.zhName}合法打进9号球，赢得比赛！`,
    };
    state.lastOutcome = outcome;
    return outcome;
  }

  if (foul) {
    state.currentPlayer = otherIdx;
    state.ballInHand = true;
    state.behindHeadString = false; // WPA 9-ball: ball in hand anywhere even after break foul
    const ballsToSpot = pottedNine ? [9] : [];
    const outcome: TurnOutcome = {
      foul: true,
      foulReason,
      foulReasonZh,
      continueTurn: false,
      ballInHand: true,
      behindHeadString: false,
      ballsToSpot,
      winner: null,
      statusMessage: `Foul (${foulReason})!${pottedNine ? ' 9-ball spotted.' : ''} ${other.name} gets ball in hand.`,
      statusMessageZh: `犯规（${foulReasonZh}）！${pottedNine ? '9号球复位。' : ''}${other.zhName}获得自由球。`,
    };
    state.lastOutcome = outcome;
    return outcome;
  }

  state.ballInHand = false;
  state.behindHeadString = false;

  if (potted.length > 0) {
    active.score += potted.length;
    const outcome: TurnOutcome = {
      foul: false,
      continueTurn: true,
      ballInHand: false,
      behindHeadString: false,
      ballsToSpot: [],
      winner: null,
      statusMessage: `Pocketed ${potted.map((id) => `#${id}`).join(', ')}! ${active.name} shoots again.`,
      statusMessageZh: `进袋 ${potted.map((id) => `${id}号`).join('、')}！${active.zhName}继续击球。`,
    };
    state.lastOutcome = outcome;
    return outcome;
  }

  state.currentPlayer = otherIdx;
  const outcome: TurnOutcome = {
    foul: false,
    continueTurn: false,
    ballInHand: false,
    behindHeadString: false,
    ballsToSpot: [],
    winner: null,
    statusMessage: `Turn passes to ${other.name}.`,
    statusMessageZh: `轮到${other.zhName}击球。`,
  };
  state.lastOutcome = outcome;
  return outcome;
}
