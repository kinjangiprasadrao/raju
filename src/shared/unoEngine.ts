export type UnoColor = 'red' | 'blue' | 'green' | 'yellow' | 'wild';
export type UnoActiveColor = 'red' | 'blue' | 'green' | 'yellow';
export type UnoValue =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | 'skip'
  | 'reverse'
  | 'draw2'
  | 'wild'
  | 'wild4';

export interface UnoCard {
  id: string;
  color: UnoColor;
  value: UnoValue;
}

export interface UnoServerState {
  deck: UnoCard[];
  discard: UnoCard[];
  hands: {
    1: UnoCard[];
    2: UnoCard[];
  };
  activeColor: UnoActiveColor;
  turn: 1 | 2;
  unoCalled: { 1: boolean; 2: boolean };
  lastAction: string;
}

const COLORS: UnoActiveColor[] = ['red', 'blue', 'green', 'yellow'];

export function createUnoDeck(): UnoCard[] {
  const deck: UnoCard[] = [];
  let seq = 1;
  for (const color of COLORS) {
    deck.push({ id: `u_${seq++}`, color, value: '0' });
    const nums: UnoValue[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'skip', 'reverse', 'draw2'];
    for (const v of nums) {
      deck.push({ id: `u_${seq++}`, color, value: v });
      deck.push({ id: `u_${seq++}`, color, value: v });
    }
  }
  for (let i = 0; i < 4; i++) {
    deck.push({ id: `u_${seq++}`, color: 'wild', value: 'wild' });
    deck.push({ id: `u_${seq++}`, color: 'wild', value: 'wild4' });
  }
  // Fisher-Yates shuffle
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export function createInitialUnoState(): UnoServerState {
  const deck = createUnoDeck();
  const hand1 = deck.splice(0, 7);
  const hand2 = deck.splice(0, 7);

  // Pick a non-wild starting top card
  let firstIdx = deck.findIndex((c) => c.color !== 'wild' && !['skip', 'reverse', 'draw2'].includes(c.value));
  if (firstIdx < 0) firstIdx = 0;
  const [topCard] = deck.splice(firstIdx, 1);

  return {
    deck,
    discard: [topCard],
    hands: { 1: hand1, 2: hand2 },
    activeColor: topCard.color === 'wild' ? 'red' : topCard.color,
    turn: 1,
    unoCalled: { 1: false, 2: false },
    lastAction: 'Cards dealt! Match color, number, or drop an Action card.',
  };
}

export function canPlayUnoCard(
  card: UnoCard,
  topCard: UnoCard,
  activeColor: UnoActiveColor
): boolean {
  if (card.color === 'wild') return true;
  if (card.color === activeColor) return true;
  if (card.value === topCard.value) return true;
  return false;
}

function drawFromDeck(state: UnoServerState, count: number): UnoCard[] {
  const drawn: UnoCard[] = [];
  for (let i = 0; i < count; i++) {
    if (state.deck.length === 0) {
      if (state.discard.length <= 1) break;
      const top = state.discard.pop()!;
      const recycled = state.discard.splice(0, state.discard.length);
      for (let k = recycled.length - 1; k > 0; k--) {
        const j = Math.floor(Math.random() * (k + 1));
        [recycled[k], recycled[j]] = [recycled[j], recycled[k]];
      }
      state.deck.push(...recycled);
      state.discard.push(top);
    }
    const card = state.deck.pop();
    if (card) drawn.push(card);
  }
  return drawn;
}

export function applyUnoPlay(
  state: UnoServerState,
  slot: 1 | 2,
  cardId: string,
  chosenColor?: UnoActiveColor
): { nextState: UnoServerState; winner: 1 | 2 | null } | { error: string } {
  if (state.turn !== slot) return { error: 'Not your turn.' };
  const hand = state.hands[slot];
  const idx = hand.findIndex((c) => c.id === cardId);
  if (idx < 0) return { error: 'Card not in hand.' };

  const card = hand[idx];
  const topCard = state.discard[state.discard.length - 1];
  if (!canPlayUnoCard(card, topCard, state.activeColor)) {
    return { error: 'Card does not match active color or value.' };
  }

  const nextState: UnoServerState = {
    deck: [...state.deck],
    discard: [...state.discard, card],
    hands: {
      1: [...state.hands[1]],
      2: [...state.hands[2]],
    },
    activeColor: card.color === 'wild' ? chosenColor || 'red' : card.color,
    turn: slot === 1 ? 2 : 1,
    unoCalled: { ...state.unoCalled },
    lastAction: '',
  };

  nextState.hands[slot].splice(idx, 1);
  if (nextState.hands[slot].length > 1) {
    nextState.unoCalled[slot] = false;
  }

  if (nextState.hands[slot].length === 0) {
    nextState.lastAction = `Player ${slot} emptied their hand and won!`;
    return { nextState, winner: slot };
  }

  const opp: 1 | 2 = slot === 1 ? 2 : 1;

  if (card.value === 'skip' || card.value === 'reverse') {
    nextState.turn = slot;
    nextState.lastAction = `Player ${slot} played ${card.value.toUpperCase()} — takes another turn!`;
  } else if (card.value === 'draw2') {
    const drawn = drawFromDeck(nextState, 2);
    nextState.hands[opp].push(...drawn);
    nextState.unoCalled[opp] = false;
    nextState.turn = slot;
    nextState.lastAction = `Player ${slot} played +2! Rival drew 2 cards and skipped.`;
  } else if (card.value === 'wild4') {
    const drawn = drawFromDeck(nextState, 4);
    nextState.hands[opp].push(...drawn);
    nextState.unoCalled[opp] = false;
    nextState.turn = slot;
    nextState.lastAction = `Player ${slot} played Wild +4 (${nextState.activeColor.toUpperCase()})!`;
  } else if (card.value === 'wild') {
    nextState.lastAction = `Player ${slot} switched color to ${nextState.activeColor.toUpperCase()}.`;
  } else {
    nextState.lastAction = `Player ${slot} played ${card.color.toUpperCase()} ${card.value}.`;
  }

  return { nextState, winner: null };
}

export function applyUnoDraw(state: UnoServerState, slot: 1 | 2): UnoServerState | null {
  if (state.turn !== slot) return null;
  const nextState: UnoServerState = {
    deck: [...state.deck],
    discard: [...state.discard],
    hands: {
      1: [...state.hands[1]],
      2: [...state.hands[2]],
    },
    activeColor: state.activeColor,
    turn: slot === 1 ? 2 : 1,
    unoCalled: { ...state.unoCalled, [slot]: false },
    lastAction: `Player ${slot} drew a card.`,
  };

  const drawn = drawFromDeck(nextState, 1);
  if (drawn.length > 0) {
    const c = drawn[0];
    nextState.hands[slot].push(c);
  }
  return nextState;
}

export function pickAiUnoMove(
  state: UnoServerState,
  aiSlot: 1 | 2 = 2
): { type: 'play'; cardId: string; chosenColor: UnoActiveColor } | { type: 'draw' } {
  const hand = state.hands[aiSlot];
  const top = state.discard[state.discard.length - 1];
  const playable = hand.filter((c) => canPlayUnoCard(c, top, state.activeColor));
  if (playable.length === 0) return { type: 'draw' };

  // Prefer action/colored cards first before burning wilds
  const sorted = [...playable].sort((a, b) => {
    const score = (c: UnoCard) => {
      if (c.value === 'draw2' || c.value === 'skip' || c.value === 'reverse') return 30;
      if (c.color !== 'wild') return 20;
      if (c.value === 'wild') return 10;
      return 5;
    };
    return score(b) - score(a);
  });

  const colorCounts: Record<UnoActiveColor, number> = { red: 0, blue: 0, green: 0, yellow: 0 };
  for (const c of hand) {
    if (c.color !== 'wild') colorCounts[c.color] += 1;
  }
  const bestColor = (Object.entries(colorCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ||
    'red') as UnoActiveColor;

  return { type: 'play', cardId: sorted[0].id, chosenColor: bestColor };
}
