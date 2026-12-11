import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { RotateCcw, Shuffle, Crosshair, Shield, RotateCw, Flame, Waves } from 'lucide-react';
import { GameComponentProps } from './types';
import { MultiplayerLobby, RoomView } from '../components/MultiplayerLobby';
import { GameMoment, MomentSubtitleBar, MomentTone } from '../components/MomentSubtitle';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { soundFx } from '../lib/sound';
import {
  applyBattleshipShot,
  BattleshipServerState,
  createInitialBattleshipState,
  FLEET_SHIPS,
  generateRandomFleet,
  getSunkShips,
  PlacedShip,
} from '../shared/battleshipEngine';

type Mode = 'ai' | 'online';

interface OnlineBsClientState {
  phase: 'setup' | 'battle';
  turn: 1 | 2;
  myShips: PlacedShip[] | null;
  readyDeployed: { 1: boolean; 2: boolean };
  myShotsFired: number[];
  myHitsLanded: number[];
  oppShotsFired: number[];
  oppHitsLanded: number[];
  opponentSunkShips: PlacedShip[];
  lastAction: string;
}

const COLS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'];
const ROWS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

export const BattleshipArmadaGame: React.FC<GameComponentProps> = ({
  onComplete,
  initialRoomCode,
  initialMode,
}) => {
  const { user } = useAuth();
  const { socket } = useSocket();

  const [mode, setMode] = useState<Mode>(
    initialRoomCode || initialMode === 'friends' ? 'online' : 'ai'
  );
  const [draftFleet, setDraftFleet] = useState<PlacedShip[]>(() => generateRandomFleet());
  const [selectedShipId, setSelectedShipId] = useState<string>('carrier');
  const [orientation, setOrientation] = useState<'H' | 'V'>('H');
  const [hoverCell, setHoverCell] = useState<number | null>(null);
  const [localState, setLocalState] = useState<BattleshipServerState>(() =>
    createInitialBattleshipState()
  );
  const [winnerSlot, setWinnerSlot] = useState<1 | 2 | null>(null);
  const [room, setRoom] = useState<RoomView | null>(null);
  const [hitStreak, setHitStreak] = useState(0);
  const [moment, setMoment] = useState<GameMoment | null>(null);

  const startRef = useRef<number>(Date.now());
  const submittedRef = useRef(false);
  const hitStreakRef = useRef(0);
  const missStreakRef = useRef(0);
  const momentIdRef = useRef(1);
  const prevShotsRef = useRef(0);
  const prevHitsRef = useRef(0);
  const prevSunkRef = useRef(0);
  const prevOppHitsRef = useRef(0);

  const pushMoment = useCallback(
    (headline: string, subtitle: string, tone: MomentTone = 'good') => {
      momentIdRef.current += 1;
      setMoment({ id: momentIdRef.current, headline, subtitle, tone });
    },
    []
  );

  const resetLocal = () => {
    const newFleet = generateRandomFleet();
    setDraftFleet(newFleet);
    setLocalState(createInitialBattleshipState());
    setWinnerSlot(null);
    setHitStreak(0);
    hitStreakRef.current = 0;
    missStreakRef.current = 0;
    prevShotsRef.current = 0;
    prevHitsRef.current = 0;
    prevSunkRef.current = 0;
    prevOppHitsRef.current = 0;
    setMoment(null);
    startRef.current = Date.now();
    submittedRef.current = false;
  };

  // Solo AI turns (Hunt & Target strategy)
  useEffect(() => {
    if (mode !== 'ai' || winnerSlot || localState.phase !== 'battle' || localState.turn !== 2) return;
    const timer = setTimeout(() => {
      const firedSet = new Set(localState.shotsFired[2]);
      const hitSet = new Set(localState.hitsLanded[2]);

      const sunkCells = new Set(
        getSunkShips(localState.ships[1], localState.hitsLanded[2]).flatMap((s) => s.cells)
      );
      const activeHits = localState.hitsLanded[2].filter((c) => !sunkCells.has(c));
      const candidates: number[] = [];

      for (const h of activeHits) {
        const r = Math.floor(h / 10);
        const c = h % 10;
        const neighbors = [
          r > 0 ? (r - 1) * 10 + c : -1,
          r < 9 ? (r + 1) * 10 + c : -1,
          c > 0 ? r * 10 + (c - 1) : -1,
          c < 9 ? r * 10 + (c + 1) : -1,
        ];
        for (const n of neighbors) {
          if (n >= 0 && !firedSet.has(n) && !hitSet.has(n)) candidates.push(n);
        }
      }

      let target = -1;
      if (candidates.length > 0) {
        target = candidates[Math.floor(Math.random() * candidates.length)];
      } else {
        const open: number[] = [];
        for (let i = 0; i < 100; i++) {
          if (!firedSet.has(i)) open.push(i);
        }
        target = open[Math.floor(Math.random() * open.length)] ?? 0;
      }

      const res = applyBattleshipShot(localState, 2, target);
      if (!('error' in res)) {
        res.hit ? soundFx.score() : soundFx.move();
        setLocalState(res.nextState);
        if (res.winner) {
          setWinnerSlot(res.winner);
          if (!submittedRef.current) {
            submittedRef.current = true;
            const dur = Math.max(4, Math.round((Date.now() - startRef.current) / 1000));
            soundFx.lose();
            onComplete({
              score: 120 + res.nextState.hitsLanded[1].length * 25,
              durationSec: dur,
              difficulty: 'Medium',
              outcome: 'loss',
            });
          }
        }
      }
    }, 550);
    return () => clearTimeout(timer);
  }, [mode, localState, winnerSlot, onComplete]);

  const mySlot =
    mode === 'online'
      ? room?.players.find((p) => p.userId === user?.id)?.slot ?? 1
      : 1;

  const onlineState =
    mode === 'online' && room?.state ? (room.state as OnlineBsClientState) : null;

  const phase = onlineState ? onlineState.phase : localState.phase;
  const turn = onlineState ? onlineState.turn : localState.turn;
  const myDeployedShips = onlineState
    ? onlineState.myShips || draftFleet
    : localState.ships[1] || draftFleet;
  const hasDeployed = onlineState
    ? onlineState.readyDeployed[mySlot]
    : Boolean(localState.ships[1]);
  const myShotsFired = onlineState ? onlineState.myShotsFired : localState.shotsFired[1];
  const myHitsLanded = onlineState ? onlineState.myHitsLanded : localState.hitsLanded[1];
  const oppShotsFired = onlineState ? onlineState.oppShotsFired : localState.shotsFired[2];
  const oppHitsLanded = onlineState ? onlineState.oppHitsLanded : localState.hitsLanded[2];
  const opponentSunkShips = onlineState
    ? onlineState.opponentSunkShips
    : getSunkShips(localState.ships[2], localState.hitsLanded[1]);
  const lastAction = onlineState ? onlineState.lastAction : localState.lastAction;

  const isMyTurn =
    mode === 'online'
      ? room?.status === 'playing' && phase === 'battle' && turn === mySlot
      : !winnerSlot && phase === 'battle' && turn === 1;

  const accuracyPct =
    myShotsFired.length > 0 ? Math.round((myHitsLanded.length / myShotsFired.length) * 100) : 0;

  // Detect live salvo hits, misses, sunk warships, and incoming damage across Solo & Online
  useEffect(() => {
    if (phase !== 'battle') return;

    if (winnerSlot) {
      if (winnerSlot === mySlot) soundFx.win();
      else soundFx.lose();
      pushMoment(
        winnerSlot === mySlot ? 'ARMADA VICTORY!' : 'FLEET SUNK!',
        winnerSlot === mySlot
          ? `All 5 enemy warships sunk with ${accuracyPct}% radar accuracy!`
          : 'Enemy armada overwhelmed your fleet — regroup and strike back!',
        winnerSlot === mySlot ? 'great' : 'danger'
      );
      return;
    }

    if (opponentSunkShips.length > prevSunkRef.current) {
      prevSunkRef.current = opponentSunkShips.length;
      const latest = opponentSunkShips[opponentSunkShips.length - 1];
      hitStreakRef.current += 1;
      missStreakRef.current = 0;
      setHitStreak(hitStreakRef.current);
      prevShotsRef.current = myShotsFired.length;
      prevHitsRef.current = myHitsLanded.length;
      soundFx.shipSunk();
      setTimeout(() => soundFx.brilliantMove(), 180);
      pushMoment(
        'BRILLIANT SALVO! WARSHIP SUNK',
        `Enemy ${latest ? latest.name : 'vessel'} destroyed (${opponentSunkShips.length}/5 sunk)!`,
        'great'
      );
      return;
    }

    if (myShotsFired.length > prevShotsRef.current) {
      const landed = myHitsLanded.length > prevHitsRef.current;
      const lastShot = myShotsFired[myShotsFired.length - 1];
      prevShotsRef.current = myShotsFired.length;
      prevHitsRef.current = myHitsLanded.length;
      if (landed) {
        hitStreakRef.current += 1;
        missStreakRef.current = 0;
        setHitStreak(hitStreakRef.current);
        soundFx.cannonHit();
        setTimeout(() => soundFx.goodMove(), 110);
        pushMoment(
          hitStreakRef.current >= 2 ? `GOOD SHOT! ${hitStreakRef.current}X HOT STREAK` : 'GOOD SHOT! DIRECT HIT',
          hitStreakRef.current >= 2
            ? 'Locked onto enemy hull — sweep adjacent tiles!'
            : 'Direct naval strike confirmed on Enemy Radar!',
          hitStreakRef.current >= 2 ? 'clutch' : 'good'
        );
      } else {
        hitStreakRef.current = 0;
        missStreakRef.current += 1;
        setHitStreak(0);
        soundFx.waterSplash();

        const sunkCells = new Set(opponentSunkShips.flatMap((s) => s.cells));
        const activeHits = myHitsLanded.filter((c) => !sunkCells.has(c));
        const nearActiveHit =
          lastShot !== undefined &&
          activeHits.some((h) => {
            const dr = Math.abs(Math.floor(h / 10) - Math.floor(lastShot / 10));
            const dc = Math.abs((h % 10) - (lastShot % 10));
            return dr + dc === 1;
          });

        if (activeHits.length > 0 && !nearActiveHit) {
          setTimeout(() => soundFx.badMove(), 110);
          pushMoment(
            'BAD SHOT! IGNORED ACTIVE HIT',
            'An unsunk enemy hull is already damaged — target its adjacent tiles!',
            'danger'
          );
        } else if (missStreakRef.current >= 2) {
          setTimeout(() => soundFx.badMove(), 110);
          pushMoment(
            `BAD SALVO! ${missStreakRef.current} MISSES`,
            'Cold radar streak — tighten your search grid!',
            'danger'
          );
        } else {
          pushMoment('SPLASH — MISS', 'Open water — adjust grid coordinates on your next salvo.', 'info');
        }
      }
      return;
    }

    if (oppHitsLanded.length > prevOppHitsRef.current) {
      prevOppHitsRef.current = oppHitsLanded.length;
      soundFx.cannonHit();
      soundFx.moment('danger');
      pushMoment('HULL BREACH!', 'Enemy artillery hit one of your warships!', 'danger');
    }
  }, [
    phase,
    winnerSlot,
    mySlot,
    accuracyPct,
    myShotsFired.length,
    myHitsLanded.length,
    opponentSunkShips,
    oppHitsLanded.length,
    pushMoment,
  ]);

  // Compute interactive preview cells when hovering during setup
  const selectedDef = FLEET_SHIPS.find((s) => s.id === selectedShipId);
  const previewPlacement = (() => {
    if (phase !== 'setup' || hasDeployed || hoverCell === null || !selectedDef) {
      return { cells: new Set<number>(), valid: false };
    }
    const r = Math.floor(hoverCell / 10);
    const c = hoverCell % 10;
    const cells: number[] = [];
    for (let k = 0; k < selectedDef.size; k++) {
      const nr = orientation === 'H' ? r : r + k;
      const nc = orientation === 'H' ? c + k : c;
      if (nr >= 10 || nc >= 10) return { cells: new Set<number>(), valid: false };
      cells.push(nr * 10 + nc);
    }
    const otherOccupied = new Set(
      draftFleet.filter((s) => s.id !== selectedShipId).flatMap((s) => s.cells)
    );
    const valid = cells.every((cell) => !otherOccupied.has(cell));
    return { cells: new Set(cells), valid };
  })();

  const handlePlaceDraftShip = (cellIdx: number) => {
    if (phase !== 'setup' || hasDeployed || !selectedDef) return;
    const r = Math.floor(cellIdx / 10);
    const c = cellIdx % 10;
    const cells: number[] = [];
    for (let k = 0; k < selectedDef.size; k++) {
      const nr = orientation === 'H' ? r : r + k;
      const nc = orientation === 'H' ? c + k : c;
      if (nr >= 10 || nc >= 10) return;
      cells.push(nr * 10 + nc);
    }
    const otherOccupied = new Set(
      draftFleet.filter((s) => s.id !== selectedShipId).flatMap((s) => s.cells)
    );
    if (!cells.every((cell) => !otherOccupied.has(cell))) return;

    soundFx.move();
    setDraftFleet((prev) =>
      prev.map((s) => (s.id === selectedShipId ? { ...s, cells } : s))
    );
  };

  const handleDeploy = () => {
    if (mode === 'online') {
      if (!room || room.status !== 'playing' || !socket) return;
      soundFx.sonarPing();
      pushMoment('FLEET LOCKED!', 'Deployment confirmed — waiting for battle stations!', 'info');
      socket.emit('game:move', {
        code: room.code,
        move: { action: 'deploy', ships: draftFleet },
      });
      return;
    }

    soundFx.sonarPing();
    pushMoment('BATTLE STATIONS!', 'Armada deployed — fire your opening salvo on Enemy Radar!', 'good');
    setLocalState({
      phase: 'battle',
      turn: 1,
      ships: { 1: draftFleet, 2: generateRandomFleet() },
      shotsFired: { 1: [], 2: [] },
      hitsLanded: { 1: [], 2: [] },
      lastAction: 'Armada deployed! Target Enemy Radar coordinates to fire.',
    });
  };

  const handleFire = (cellIdx: number) => {
    if (!isMyTurn || myShotsFired.includes(cellIdx)) return;
    if (mode === 'online') {
      if (!room || !socket) return;
      soundFx.move();
      socket.emit('game:move', {
        code: room.code,
        move: { action: 'fire', cellIdx },
      });
      return;
    }

    const res = applyBattleshipShot(localState, 1, cellIdx);
    if ('error' in res) return;
    setLocalState(res.nextState);
    if (res.winner) {
      setWinnerSlot(res.winner);
      if (!submittedRef.current) {
        submittedRef.current = true;
        const dur = Math.max(4, Math.round((Date.now() - startRef.current) / 1000));
        const accuracyBonus = Math.max(0, 60 - res.nextState.shotsFired[1].length) * 15;
        onComplete({
          score: 700 + accuracyBonus,
          durationSec: dur,
          difficulty: 'Medium',
          outcome: 'win',
        });
      }
    }
  };

  const myShipCellSet = new Set(myDeployedShips.flatMap((s) => s.cells));
  const myFiredSet = new Set(myShotsFired);
  const myHitSet = new Set(myHitsLanded);
  const oppFiredSet = new Set(oppShotsFired);
  const oppHitSet = new Set(oppHitsLanded);
  const sunkEnemyIds = new Set(opponentSunkShips.map((s) => s.id));
  const sunkEnemyCellSet = new Set(opponentSunkShips.flatMap((s) => s.cells));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#060913] border border-white/10">
          {(
            [
              ['ai', 'Play Solo – Computer'],
              ['online', 'Play With Friends (Code / Link)'],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              onClick={() => {
                setMode(m);
                resetLocal();
              }}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === m ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {mode === 'ai' && (
          <button
            onClick={resetLocal}
            className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-semibold text-white flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" /> New Battle
          </button>
        )}
      </div>

      {mode === 'online' && (
        <MultiplayerLobby
          gameSlug="battleship-armada"
          initialRoomCode={initialRoomCode}
          room={room}
          onRoomChange={setRoom}
        />
      )}

      {/* Command Status & Manual Ship Placement Bar */}
      <div className="rounded-xl bg-[#060913] border border-white/10 px-4 py-3 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="font-bold text-white">
              {mode === 'online' && room?.status === 'finished'
                ? room.resultSummary
                : winnerSlot
                ? winnerSlot === 1
                  ? 'Victory! All 5 Enemy Warships Sunk!'
                  : 'Defeat! Your Armada Was Sunk.'
                : mode === 'online' && (!room || room.status !== 'playing')
                ? 'Create or join a friend room above to deploy fleets.'
                : phase === 'setup'
                ? hasDeployed
                  ? 'Fleet Deployed — Waiting for opponent...'
                  : 'Select a warship below and click Your Armada grid to place, or Randomize.'
                : isMyTurn
                ? 'Your Turn — Click Enemy Radar Coordinates to Fire!'
                : mode === 'ai'
                ? 'Enemy Admiral firing salvo...'
                : "Friend's Turn to Fire..."}
            </div>
            <p className="text-[11px] text-slate-400">{lastAction}</p>
          </div>

          {phase === 'setup' && !hasDeployed && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setOrientation((o) => (o === 'H' ? 'V' : 'H'))}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-sky-300 flex items-center gap-1.5"
              >
                <RotateCw className="w-3.5 h-3.5" /> Axis: {orientation === 'H' ? 'Horizontal' : 'Vertical'}
              </button>
              <button
                type="button"
                onClick={() => setDraftFleet(generateRandomFleet())}
                className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-200 flex items-center gap-1.5"
              >
                <Shuffle className="w-3.5 h-3.5" /> Randomize
              </button>
              <button
                type="button"
                onClick={handleDeploy}
                disabled={mode === 'online' && room?.status !== 'playing'}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-bold text-white"
              >
                Confirm Deployment
              </button>
            </div>
          )}
        </div>

        {phase === 'setup' && !hasDeployed && (
          <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-2">
            <span className="text-slate-400">Move Ship:</span>
            {FLEET_SHIPS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedShipId(s.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                  selectedShipId === s.id
                    ? 'bg-blue-600/30 border-blue-400 text-white'
                    : 'bg-slate-900 border-white/10 text-slate-400 hover:text-white'
                }`}
              >
                {s.name} ({s.size})
              </button>
            ))}
          </div>
        )}

        {phase === 'battle' && (
          <div className="flex flex-wrap items-center gap-5 border-t border-white/10 pt-2 text-[11px] text-slate-300 tabular-nums">
            <span>
              Shots Fired: <strong className="font-mono text-white">{myShotsFired.length}</strong>
            </span>
            <span>
              Radar Accuracy:{' '}
              <strong className="font-mono text-emerald-300">{accuracyPct}%</strong>
            </span>
            <span>
              Hit Streak:{' '}
              <strong className={`font-mono ${hitStreak >= 2 ? 'text-amber-300' : 'text-white'}`}>
                {hitStreak}x
              </strong>
            </span>
          </div>
        )}
      </div>

      {/* Live Moment Subtitle Bar */}
      <MomentSubtitleBar
        moment={moment}
        fallback="Position your 5 warships, lock deployment, and sweep Enemy Radar!"
      />

      {/* Dual 10x10 Naval Radar Grids */}
      <div className="grid md:grid-cols-2 gap-6">
        {/* Friendly Fleet Grid */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-sky-300 flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5" /> Your Armada
            </span>
            <span className="font-mono text-slate-400 tabular-nums">
              Hull Hits: {oppHitsLanded.length} / 17
            </span>
          </div>

          <div
            onMouseLeave={() => setHoverCell(null)}
            className="p-2.5 rounded-xl bg-[#04111F] border border-sky-500/25 shadow-xl"
          >
            <div className="grid grid-cols-11 gap-1 mb-1 text-[9px] font-mono text-slate-500 text-center">
              <span />
              {COLS.map((c) => (
                <span key={c}>{c}</span>
              ))}
            </div>
            <div className="space-y-1">
              {ROWS.map((rowLabel, rIdx) => (
                <div key={rowLabel} className="grid grid-cols-11 gap-1 items-center">
                  <span className="text-[9px] font-mono text-slate-500 text-center">{rowLabel}</span>
                  {COLS.map((_, cIdx) => {
                    const idx = rIdx * 10 + cIdx;
                    const hasShip = myShipCellSet.has(idx);
                    const hit = oppHitSet.has(idx);
                    const miss = oppFiredSet.has(idx) && !hit;
                    const isPreview = previewPlacement.cells.has(idx);
                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={phase !== 'setup' || hasDeployed}
                        onMouseEnter={() => setHoverCell(idx)}
                        onClick={() => handlePlaceDraftShip(idx)}
                        className={`aspect-square rounded-sm flex items-center justify-center text-[10px] font-bold transition-colors ${
                          hit
                            ? 'bg-rose-600/90 text-white border border-rose-300'
                            : isPreview
                            ? previewPlacement.valid
                              ? 'bg-emerald-500/60 border border-emerald-300'
                              : 'bg-rose-500/50 border border-rose-300'
                            : hasShip
                            ? 'bg-slate-600 border border-sky-300/60 shadow-inner'
                            : miss
                            ? 'bg-sky-950/70 text-sky-400/70'
                            : 'bg-[#081D35] border border-sky-500/10'
                        }`}
                      >
                        {hit ? (
                          <Flame className="w-3 h-3 text-amber-200" />
                        ) : miss ? (
                          <Waves className="w-2.5 h-2.5 opacity-60" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Enemy Sonar Radar Grid */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-emerald-300 flex items-center gap-1.5">
              <Crosshair className="w-3.5 h-3.5" /> Enemy Sonar Radar
            </span>
            <span className="font-mono text-slate-400 tabular-nums">
              Sunk: {opponentSunkShips.length} / 5 Ships
            </span>
          </div>

          <div className="relative overflow-hidden p-2.5 rounded-xl bg-[#03130F] border border-emerald-500/30 shadow-xl">
            {/* Subtle Rotating Sonar Sweep Beam during active battle */}
            {phase === 'battle' && !winnerSlot && (
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ repeat: Infinity, duration: 5.5, ease: 'linear' }}
                style={{
                  background:
                    'conic-gradient(from 0deg, rgba(16,185,129,0.22) 0deg, rgba(16,185,129,0) 65deg, transparent 360deg)',
                }}
                className="pointer-events-none absolute -inset-12 z-0"
              />
            )}

            <div className="relative z-10">
              <div className="grid grid-cols-11 gap-1 mb-1 text-[9px] font-mono text-emerald-500/70 text-center">
                <span />
                {COLS.map((c) => (
                  <span key={c}>{c}</span>
                ))}
              </div>
              <div className="space-y-1">
                {ROWS.map((rowLabel, rIdx) => (
                  <div key={rowLabel} className="grid grid-cols-11 gap-1 items-center">
                    <span className="text-[9px] font-mono text-emerald-500/70 text-center">
                      {rowLabel}
                    </span>
                    {COLS.map((_, cIdx) => {
                      const idx = rIdx * 10 + cIdx;
                      const hit = myHitSet.has(idx);
                      const sunk = sunkEnemyCellSet.has(idx);
                      const fired = myFiredSet.has(idx);
                      const miss = fired && !hit;
                      const canShoot = isMyTurn && !fired;

                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={!canShoot}
                          onClick={() => handleFire(idx)}
                          className={`aspect-square rounded-sm flex items-center justify-center transition-colors ${
                            sunk
                              ? 'bg-rose-700 border border-amber-300 text-white'
                              : hit
                              ? 'bg-rose-600 border border-rose-300 text-white'
                              : miss
                              ? 'bg-slate-800/80 text-sky-400/70'
                              : canShoot
                              ? 'bg-[#07261E]/85 hover:bg-emerald-500/40 border border-emerald-500/20 cursor-crosshair'
                              : 'bg-[#061C16]/85 border border-emerald-500/10'
                          }`}
                        >
                          {hit ? (
                            <Flame className="w-3 h-3 text-amber-200" />
                          ) : miss ? (
                            <span className="w-1.5 h-1.5 rounded-full bg-sky-400/60" />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Enemy Fleet Sunk Tracker */}
      <div className="flex flex-wrap items-center gap-4 px-4 py-2.5 rounded-lg bg-[#060913] border border-white/10 text-xs">
        <span className="text-slate-400 font-medium">Enemy Armada:</span>
        {FLEET_SHIPS.map((s) => (
          <span
            key={s.id}
            className={
              sunkEnemyIds.has(s.id) ? 'text-rose-400 line-through font-semibold' : 'text-slate-200'
            }
          >
            {s.name} ({s.size})
          </span>
        ))}
      </div>
    </div>
  );
};
