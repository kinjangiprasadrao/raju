// Shared 15x15 Classic Ludo Engine (Supports 2, 3, or 4 Players, Difficulty Levels, and Configurable Rules)

export type LudoSlot = 1 | 2 | 3 | 4;
export type LudoDifficulty = 'easy' | 'medium' | 'hard';

export interface LudoRulesConfig {
  bonusOnSix: boolean;
  bonusOnCapture: boolean;
  bonusOnHome: boolean;
  tripleSixForfeit: boolean;
  safeStars: boolean;
}

export const DEFAULT_LUDO_RULES: LudoRulesConfig = {
  bonusOnSix: true,
  bonusOnCapture: true,
  bonusOnHome: true,
  tripleSixForfeit: true,
  safeStars: true,
};

export const LUDO_SEAT_META: Record<
  LudoSlot,
  {
    name: string;
    shortName: string;
    primary: string;
    light: string;
    dark: string;
    ringClass: string;
    bgClass: string;
    textClass: string;
    corner: 'Top-Left' | 'Bottom-Right' | 'Top-Right' | 'Bottom-Left';
  }
> = {
  1: {
    name: 'Red',
    shortName: 'RED',
    primary: '#E11D48',
    light: '#FB7185',
    dark: '#9F1239',
    ringClass: 'ring-rose-500',
    bgClass: 'bg-rose-600',
    textClass: 'text-rose-400',
    corner: 'Top-Left',
  },
  3: {
    name: 'Green',
    shortName: 'GRN',
    primary: '#10B981',
    light: '#34D399',
    dark: '#047857',
    ringClass: 'ring-emerald-500',
    bgClass: 'bg-emerald-600',
    textClass: 'text-emerald-400',
    corner: 'Top-Right',
  },
  2: {
    name: 'Blue',
    shortName: 'BLU',
    primary: '#2563EB',
    light: '#60A5FA',
    dark: '#1E40AF',
    ringClass: 'ring-blue-500',
    bgClass: 'bg-blue-600',
    textClass: 'text-blue-400',
    corner: 'Bottom-Right',
  },
  4: {
    name: 'Yellow',
    shortName: 'YLW',
    primary: '#F59E0B',
    light: '#FCD34D',
    dark: '#B45309',
    ringClass: 'ring-amber-400',
    bgClass: 'bg-amber-500',
    textClass: 'text-amber-300',
    corner: 'Bottom-Left',
  },
};

export const LUDO_CLOCKWISE_ORDER: LudoSlot[] = [1, 3, 2, 4];

export function getSeatsForPlayerCount(playerCount: number): LudoSlot[] {
  if (playerCount <= 2) return [1, 2]; // Diagonal Red vs Blue
  if (playerCount === 3) return [1, 3, 2]; // Clockwise Red -> Green -> Blue
  return [1, 3, 2, 4]; // Full 4-player clockwise
}

// 52 outer track coordinates [row, col] clockwise starting at Red's exit square (6, 1)
export const LUDO_OUTER_RING: [number, number][] = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7], [0, 8],
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  [7, 14], [8, 14],
  [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7], [14, 6],
  [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0], [6, 0],
];

export const LUDO_START_RING_INDEX: Record<LudoSlot, number> = {
  1: 0,  // Red: [6, 1]
  3: 13, // Green: [1, 8]
  2: 26, // Blue: [8, 13]
  4: 39, // Yellow: [13, 6]
};

// Safe star squares on the 52-square ring (4 colored start squares + 4 star squares 8 steps ahead)
export const LUDO_SAFE_RING_INDICES = new Set<number>([0, 8, 13, 21, 26, 34, 39, 47]);
export const LUDO_STAR_ONLY_INDICES = new Set<number>([8, 21, 34, 47]);

export const LUDO_HOME_STRETCH: Record<LudoSlot, [number, number][]> = {
  1: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  3: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  2: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  4: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
};

export const LUDO_GOAL_CELL: Record<LudoSlot, [number, number]> = {
  1: [7, 6],
  3: [6, 7],
  2: [7, 8],
  4: [8, 7],
};

// Base home-yard visual coordinates [row, col] for the 4 tokens of each player
export const LUDO_BASE_SLOTS: Record<LudoSlot, [number, number][]> = {
  1: [[1.8, 1.8], [1.8, 3.2], [3.2, 1.8], [3.2, 3.2]],       // Top-Left Red
  3: [[1.8, 10.8], [1.8, 12.2], [3.2, 10.8], [3.2, 12.2]],   // Top-Right Green
  2: [[10.8, 10.8], [10.8, 12.2], [12.2, 10.8], [12.2, 12.2]], // Bottom-Right Blue
  4: [[10.8, 1.8], [10.8, 3.2], [12.2, 1.8], [12.2, 3.2]],   // Bottom-Left Yellow
};

export interface LudoPlayerStats {
  rolls: number;
  sixes: number;
  captures: number;
  capturedCount: number;
  homeCount: number;
}

export interface LudoLastMoveMeta {
  id: number;
  slot: LudoSlot;
  tokenIdx: number;
  fromProg: number;
  toProg: number;
  capturedSlots: { slot: LudoSlot; tokenIdx: number; ringIndex: number }[];
  reachedHome: boolean;
  bonusTurn: boolean;
  kind: 'deploy' | 'move' | 'capture' | 'home' | 'no-move' | 'triple-six' | 'win';
}

export interface LudoState {
  activeSeats: LudoSlot[];
  turn: LudoSlot;
  dice: number | null;
  phase: 'roll' | 'move';
  tokens: Record<LudoSlot, [number, number, number, number]>;
  rules: LudoRulesConfig;
  lastEvent: string;
  consecutiveSixes: number;
  turnSeq: number;
  stats: Record<LudoSlot, LudoPlayerStats>;
  lastMoveMeta: LudoLastMoveMeta | null;
}

function emptyStats(): LudoPlayerStats {
  return { rolls: 0, sixes: 0, captures: 0, capturedCount: 0, homeCount: 0 };
}

export function createInitialLudoState(
  activeSeats: LudoSlot[] = [1, 2],
  rules: Partial<LudoRulesConfig> = {}
): LudoState {
  const ordered = LUDO_CLOCKWISE_ORDER.filter((s) => activeSeats.includes(s));
  const seats: LudoSlot[] = ordered.length >= 2 ? ordered : [1, 2];
  const mergedRules: LudoRulesConfig = { ...DEFAULT_LUDO_RULES, ...rules };
  const firstSeat = seats[0];

  return {
    activeSeats: seats,
    turn: firstSeat,
    dice: null,
    phase: 'roll',
    tokens: {
      1: [-1, -1, -1, -1],
      2: [-1, -1, -1, -1],
      3: [-1, -1, -1, -1],
      4: [-1, -1, -1, -1],
    },
    rules: mergedRules,
    lastEvent: `${LUDO_SEAT_META[firstSeat].name} rolls first. Roll a 6 to deploy a token!`,
    consecutiveSixes: 0,
    turnSeq: 0,
    stats: {
      1: emptyStats(),
      2: emptyStats(),
      3: emptyStats(),
      4: emptyStats(),
    },
    lastMoveMeta: null,
  };
}

export function getNextTurnSeat(activeSeats: LudoSlot[], current: LudoSlot): LudoSlot {
  const idx = activeSeats.indexOf(current);
  if (idx < 0) return activeSeats[0] ?? 1;
  return activeSeats[(idx + 1) % activeSeats.length];
}

// Progress: -1 = in yard, 0..50 = outer track steps, 51..55 = home stretch, 56 = finished
export function progressToRingIndex(slot: LudoSlot, progress: number): number | null {
  if (progress < 0 || progress > 50) return null;
  return (LUDO_START_RING_INDEX[slot] + progress) % 52;
}

export function progressToBoardCoords(
  slot: LudoSlot,
  tokenIdx: number,
  progress: number
): [number, number] {
  if (progress < 0) return LUDO_BASE_SLOTS[slot][tokenIdx];
  if (progress <= 50) {
    const ringIdx = (LUDO_START_RING_INDEX[slot] + progress) % 52;
    return LUDO_OUTER_RING[ringIdx];
  }
  if (progress <= 55) {
    return LUDO_HOME_STRETCH[slot][progress - 51];
  }
  return LUDO_GOAL_CELL[slot];
}

export function getLegalLudoTokens(
  state: LudoState,
  slot: LudoSlot,
  dice: number
): number[] {
  if (!state.activeSeats.includes(slot)) return [];
  const arr = state.tokens[slot];
  const legal: number[] = [];
  for (let i = 0; i < 4; i++) {
    const p = arr[i];
    if (p === 56) continue;
    if (p === -1) {
      if (dice === 6) legal.push(i);
    } else if (p + dice <= 56) {
      legal.push(i);
    }
  }
  return legal;
}

export function applyLudoRoll(
  state: LudoState,
  diceVal: number
): {
  nextState: LudoState;
  rolled: number;
} {
  const safeDice = Math.max(1, Math.min(6, Math.floor(diceVal)));
  const slot = state.turn;
  const seatName = LUDO_SEAT_META[slot].name;
  const nextSixes = safeDice === 6 ? state.consecutiveSixes + 1 : 0;

  const nextStats: Record<LudoSlot, LudoPlayerStats> = {
    1: { ...state.stats[1] },
    2: { ...state.stats[2] },
    3: { ...state.stats[3] },
    4: { ...state.stats[4] },
  };
  nextStats[slot].rolls += 1;
  if (safeDice === 6) nextStats[slot].sixes += 1;

  // Triple 6 rule: forfeit turn
  if (state.rules.tripleSixForfeit && nextSixes >= 3) {
    const nextSeat = getNextTurnSeat(state.activeSeats, slot);
    return {
      rolled: safeDice,
      nextState: {
        ...state,
        turn: nextSeat,
        dice: safeDice,
        phase: 'roll',
        consecutiveSixes: 0,
        turnSeq: state.turnSeq + 1,
        stats: nextStats,
        lastEvent: `${seatName} rolled three 6s in a row — turn forfeited!`,
        lastMoveMeta: {
          id: state.turnSeq + 1,
          slot,
          tokenIdx: -1,
          fromProg: -1,
          toProg: -1,
          capturedSlots: [],
          reachedHome: false,
          bonusTurn: false,
          kind: 'triple-six',
        },
      },
    };
  }

  const legal = getLegalLudoTokens(state, slot, safeDice);
  if (legal.length === 0) {
    const nextSeat = getNextTurnSeat(state.activeSeats, slot);
    return {
      rolled: safeDice,
      nextState: {
        ...state,
        turn: nextSeat,
        dice: safeDice,
        phase: 'roll',
        consecutiveSixes: 0,
        turnSeq: state.turnSeq + 1,
        stats: nextStats,
        lastEvent: `${seatName} rolled ${safeDice} — no valid moves available.`,
        lastMoveMeta: {
          id: state.turnSeq + 1,
          slot,
          tokenIdx: -1,
          fromProg: -1,
          toProg: -1,
          capturedSlots: [],
          reachedHome: false,
          bonusTurn: false,
          kind: 'no-move',
        },
      },
    };
  }

  return {
    rolled: safeDice,
    nextState: {
      ...state,
      dice: safeDice,
      phase: 'move',
      consecutiveSixes: nextSixes,
      turnSeq: state.turnSeq + 1,
      stats: nextStats,
      lastEvent: `${seatName} rolled ${safeDice}. Select a highlighted token.`,
    },
  };
}

export function applyLudoMove(
  state: LudoState,
  tokenIdx: number
): { nextState: LudoState; winner: LudoSlot | null } | null {
  if (state.phase !== 'move' || state.dice === null) return null;
  if (!Number.isInteger(tokenIdx) || tokenIdx < 0 || tokenIdx > 3) return null;

  const slot = state.turn;
  const seatName = LUDO_SEAT_META[slot].name;
  const dice = state.dice;
  const legal = getLegalLudoTokens(state, slot, dice);
  if (!legal.includes(tokenIdx)) return null;

  const nextTokens: Record<LudoSlot, [number, number, number, number]> = {
    1: [...state.tokens[1]] as [number, number, number, number],
    2: [...state.tokens[2]] as [number, number, number, number],
    3: [...state.tokens[3]] as [number, number, number, number],
    4: [...state.tokens[4]] as [number, number, number, number],
  };

  const nextStats: Record<LudoSlot, LudoPlayerStats> = {
    1: { ...state.stats[1] },
    2: { ...state.stats[2] },
    3: { ...state.stats[3] },
    4: { ...state.stats[4] },
  };

  const prevProg = nextTokens[slot][tokenIdx];
  const nextProg = prevProg === -1 ? 0 : prevProg + dice;
  nextTokens[slot][tokenIdx] = nextProg;

  const capturedList: { slot: LudoSlot; tokenIdx: number; ringIndex: number }[] = [];

  if (nextProg >= 0 && nextProg <= 50) {
    const myRing = progressToRingIndex(slot, nextProg)!;
    const isProtected = state.rules.safeStars && LUDO_SAFE_RING_INDICES.has(myRing);
    if (!isProtected) {
      for (const other of state.activeSeats) {
        if (other === slot) continue;
        for (let j = 0; j < 4; j++) {
          const oppProg = nextTokens[other][j];
          if (oppProg >= 0 && oppProg <= 50) {
            const oppRing = progressToRingIndex(other, oppProg);
            if (oppRing === myRing) {
              nextTokens[other][j] = -1;
              capturedList.push({ slot: other, tokenIdx: j, ringIndex: myRing });
              nextStats[slot].captures += 1;
              nextStats[other].capturedCount += 1;
            }
          }
        }
      }
    }
  }

  const captured = capturedList.length > 0;
  const reachedHome = nextProg === 56;
  nextStats[slot].homeCount = nextTokens[slot].filter((p) => p === 56).length;

  const allHome = nextTokens[slot].every((p) => p === 56);
  const nextSeq = state.turnSeq + 1;

  if (allHome) {
    return {
      winner: slot,
      nextState: {
        ...state,
        tokens: nextTokens,
        phase: 'roll',
        dice: null,
        consecutiveSixes: 0,
        turnSeq: nextSeq,
        stats: nextStats,
        lastEvent: `${seatName} brought all 4 tokens home and wins Ludo King!`,
        lastMoveMeta: {
          id: nextSeq,
          slot,
          tokenIdx,
          fromProg: prevProg,
          toProg: nextProg,
          capturedSlots: capturedList,
          reachedHome: true,
          bonusTurn: false,
          kind: 'win',
        },
      },
    };
  }

  const bonusRoll =
    (dice === 6 && state.rules.bonusOnSix) ||
    (captured && state.rules.bonusOnCapture) ||
    (reachedHome && state.rules.bonusOnHome);

  const nextTurn = bonusRoll ? slot : getNextTurnSeat(state.activeSeats, slot);
  const deployed = prevProg === -1 && nextProg === 0;
  const reason = captured
    ? `Captured ${LUDO_SEAT_META[capturedList[0].slot].name}! ${bonusRoll ? 'Bonus roll!' : ''}`
    : reachedHome
    ? `Token reached Home Crown! ${bonusRoll ? 'Bonus roll!' : ''}`
    : deployed
    ? `Token #${tokenIdx + 1} deployed to board! ${bonusRoll ? 'Bonus roll!' : ''}`
    : dice === 6 && bonusRoll
    ? `Rolled a 6! Moved token #${tokenIdx + 1} — Bonus roll!`
    : `Moved token #${tokenIdx + 1} +${dice}.`;

  const kind: LudoLastMoveMeta['kind'] = captured
    ? 'capture'
    : reachedHome
    ? 'home'
    : deployed
    ? 'deploy'
    : 'move';

  return {
    winner: null,
    nextState: {
      ...state,
      turn: nextTurn,
      phase: 'roll',
      dice: null,
      tokens: nextTokens,
      consecutiveSixes: bonusRoll && dice === 6 ? state.consecutiveSixes : 0,
      turnSeq: nextSeq,
      stats: nextStats,
      lastEvent: `${seatName}: ${reason.trim()}`,
      lastMoveMeta: {
        id: nextSeq,
        slot,
        tokenIdx,
        fromProg: prevProg,
        toProg: nextProg,
        capturedSlots: capturedList,
        reachedHome,
        bonusTurn: bonusRoll,
        kind,
      },
    },
  };
}

export function removeLudoSlot(state: LudoState, seatToRemove: LudoSlot): LudoState {
  const remaining = state.activeSeats.filter((s) => s !== seatToRemove);
  const nextTurn =
    state.turn === seatToRemove
      ? getNextTurnSeat(state.activeSeats, seatToRemove)
      : state.turn;
  const validTurn = remaining.includes(nextTurn) ? nextTurn : (remaining[0] ?? 1);
  return {
    ...state,
    activeSeats: remaining,
    turn: validTurn,
    phase: state.turn === seatToRemove ? 'roll' : state.phase,
    dice: state.turn === seatToRemove ? null : state.dice,
    consecutiveSixes: state.turn === seatToRemove ? 0 : state.consecutiveSixes,
    turnSeq: state.turnSeq + 1,
    lastEvent: `${LUDO_SEAT_META[seatToRemove].name} left the match.`,
  };
}

export function chooseAiLudoToken(
  state: LudoState,
  aiSlot: LudoSlot,
  difficulty: LudoDifficulty = 'medium'
): number {
  const dice = state.dice ?? 1;
  const legal = getLegalLudoTokens(state, aiSlot, dice);
  if (legal.length === 0) return -1;
  if (legal.length === 1) return legal[0];

  if (difficulty === 'easy') {
    // Easy AI picks randomly with slight preference for exiting home
    const deployIdx = legal.find((i) => state.tokens[aiSlot][i] === -1);
    if (deployIdx !== undefined && Math.random() < 0.65) return deployIdx;
    return legal[Math.floor(Math.random() * legal.length)];
  }

  let bestIdx = legal[0];
  let bestScore = -9999;

  for (const idx of legal) {
    const cur = state.tokens[aiSlot][idx];
    const next = cur === -1 ? 0 : cur + dice;
    let score = next * 1.1;

    if (cur === -1) score += 85;
    if (next === 56) score += 160;
    if (cur <= 50 && next > 50 && next < 56) score += 70; // safely entering home stretch

    const curRing = progressToRingIndex(aiSlot, cur);
    const nextRing = progressToRingIndex(aiSlot, next);

    if (nextRing !== null) {
      const nextIsSafe = state.rules.safeStars && LUDO_SAFE_RING_INDICES.has(nextRing);
      if (nextIsSafe) score += 48;

      if (!nextIsSafe) {
        for (const other of state.activeSeats) {
          if (other === aiSlot) continue;
          for (let j = 0; j < 4; j++) {
            const oppProg = state.tokens[other][j];
            const oppRing = progressToRingIndex(other, oppProg);
            if (oppRing === nextRing) {
              score += 185 + oppProg * 1.5; // high value capture!
            }
          }
        }
      }

      if (difficulty === 'hard') {
        // Penalize leaving a safe square if opponents are right behind within 1..6 steps
        const curIsSafe =
          curRing !== null && state.rules.safeStars && LUDO_SAFE_RING_INDICES.has(curRing);
        if (curIsSafe && !nextIsSafe) {
          score -= 18;
        }
        if (!nextIsSafe) {
          for (const other of state.activeSeats) {
            if (other === aiSlot) continue;
            for (let j = 0; j < 4; j++) {
              const oppProg = state.tokens[other][j];
              const oppRing = progressToRingIndex(other, oppProg);
              if (oppRing !== null) {
                const dist = (nextRing - oppRing + 52) % 52;
                if (dist >= 1 && dist <= 6) {
                  score -= 42; // danger zone behind us
                }
              }
            }
          }
        }
        // Slightly discourage stacking own tokens on unsafe squares unnecessarily
        const sameSquareAlly = state.tokens[aiSlot].some(
          (p, j) => j !== idx && progressToRingIndex(aiSlot, p) === nextRing
        );
        if (sameSquareAlly && nextIsSafe) score += 10;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  }

  return bestIdx;
}
