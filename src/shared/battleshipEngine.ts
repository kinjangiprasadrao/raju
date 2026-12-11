export interface BattleshipShipDef {
  id: string;
  name: string;
  size: number;
}

export const FLEET_SHIPS: BattleshipShipDef[] = [
  { id: 'carrier', name: 'Carrier', size: 5 },
  { id: 'battleship', name: 'Battleship', size: 4 },
  { id: 'cruiser', name: 'Cruiser', size: 3 },
  { id: 'submarine', name: 'Submarine', size: 3 },
  { id: 'destroyer', name: 'Destroyer', size: 2 },
];

export interface PlacedShip {
  id: string;
  name: string;
  cells: number[]; // 0..99 on 10x10 grid
}

export interface BattleshipServerState {
  phase: 'setup' | 'battle';
  turn: 1 | 2;
  ships: {
    1: PlacedShip[] | null;
    2: PlacedShip[] | null;
  };
  shotsFired: {
    1: number[]; // indices fired by player 1
    2: number[];
  };
  hitsLanded: {
    1: number[]; // indices hit by player 1 on player 2's fleet
    2: number[];
  };
  lastAction: string;
}

export function generateRandomFleet(): PlacedShip[] {
  const occupied = new Set<number>();
  const placed: PlacedShip[] = [];

  for (const def of FLEET_SHIPS) {
    let ok = false;
    for (let attempt = 0; attempt < 200 && !ok; attempt++) {
      const horiz = Math.random() < 0.5;
      const r = Math.floor(Math.random() * (horiz ? 10 : 11 - def.size));
      const c = Math.floor(Math.random() * (horiz ? 11 - def.size : 10));
      const cells: number[] = [];
      let collision = false;
      for (let k = 0; k < def.size; k++) {
        const idx = horiz ? r * 10 + (c + k) : (r + k) * 10 + c;
        if (occupied.has(idx)) {
          collision = true;
          break;
        }
        cells.push(idx);
      }
      if (!collision) {
        cells.forEach((idx) => occupied.add(idx));
        placed.push({ id: def.id, name: def.name, cells });
        ok = true;
      }
    }
  }
  return placed;
}

export function validateFleetPlacement(ships: PlacedShip[]): boolean {
  if (!Array.isArray(ships) || ships.length !== FLEET_SHIPS.length) return false;
  const seen = new Set<number>();
  for (let i = 0; i < FLEET_SHIPS.length; i++) {
    const def = FLEET_SHIPS[i];
    const ship = ships.find((s) => s.id === def.id);
    if (!ship || !Array.isArray(ship.cells) || ship.cells.length !== def.size) return false;
    for (const cell of ship.cells) {
      if (!Number.isInteger(cell) || cell < 0 || cell >= 100 || seen.has(cell)) return false;
      seen.add(cell);
    }
  }
  return seen.size === 17;
}

export function createInitialBattleshipState(): BattleshipServerState {
  return {
    phase: 'setup',
    turn: 1,
    ships: { 1: null, 2: null },
    shotsFired: { 1: [], 2: [] },
    hitsLanded: { 1: [], 2: [] },
    lastAction: 'Deploy your 5-ship armada to begin naval warfare.',
  };
}

export function getSunkShips(fleet: PlacedShip[] | null, hits: number[]): PlacedShip[] {
  if (!fleet) return [];
  const hitSet = new Set(hits);
  return fleet.filter((s) => s.cells.every((c) => hitSet.has(c)));
}

export function applyBattleshipShot(
  state: BattleshipServerState,
  slot: 1 | 2,
  cellIdx: number
): { nextState: BattleshipServerState; hit: boolean; sunkName: string | null; winner: 1 | 2 | null } | { error: string } {
  if (state.phase !== 'battle') return { error: 'Wait until both fleets deploy.' };
  if (state.turn !== slot) return { error: 'Not your turn.' };
  if (!Number.isInteger(cellIdx) || cellIdx < 0 || cellIdx >= 100) return { error: 'Invalid coordinate.' };
  if (state.shotsFired[slot].includes(cellIdx)) return { error: 'Already targeted this sector.' };

  const opp: 1 | 2 = slot === 1 ? 2 : 1;
  const oppFleet = state.ships[opp];
  if (!oppFleet) return { error: 'Opponent fleet missing.' };

  const targetShip = oppFleet.find((s) => s.cells.includes(cellIdx));
  const hit = Boolean(targetShip);

  const nextShots = {
    1: [...state.shotsFired[1]],
    2: [...state.shotsFired[2]],
  };
  const nextHits = {
    1: [...state.hitsLanded[1]],
    2: [...state.hitsLanded[2]],
  };

  nextShots[slot].push(cellIdx);
  if (hit) nextHits[slot].push(cellIdx);

  let sunkName: string | null = null;
  if (targetShip && targetShip.cells.every((c) => nextHits[slot].includes(c))) {
    sunkName = targetShip.name;
  }

  const allSunk = nextHits[slot].length >= 17;
  const coordLabel = `${String.fromCharCode(65 + Math.floor(cellIdx / 10))}${(cellIdx % 10) + 1}`;

  const nextState: BattleshipServerState = {
    ...state,
    shotsFired: nextShots,
    hitsLanded: nextHits,
    turn: allSunk ? slot : hit ? slot : opp,
    lastAction: allSunk
      ? `Player ${slot} sunk the final warship at ${coordLabel}!`
      : sunkName
      ? `Player ${slot} fired at ${coordLabel} — HIT & SUNK ${sunkName}! Bonus salvo!`
      : hit
      ? `Player ${slot} fired at ${coordLabel} — DIRECT HIT! Bonus salvo!`
      : `Player ${slot} fired at ${coordLabel} — Miss.`,
  };

  return { nextState, hit, sunkName, winner: allSunk ? slot : null };
}
