import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  BookOpen,
  Bot,
  Crown,
  Dices,
  LogOut,
  MonitorSmartphone,
  Music,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Star,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { GameComponentProps } from './types';
import { MultiplayerLobby, RoomView } from '../components/MultiplayerLobby';
import { GameMoment, MomentSubtitleBar, MomentTone } from '../components/MomentSubtitle';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { ludoAudio } from '../lib/ludoAudio';
import {
  applyLudoMove,
  applyLudoRoll,
  chooseAiLudoToken,
  createInitialLudoState,
  DEFAULT_LUDO_RULES,
  getLegalLudoTokens,
  getSeatsForPlayerCount,
  LUDO_BASE_SLOTS,
  LUDO_HOME_STRETCH,
  LUDO_OUTER_RING,
  LUDO_SAFE_RING_INDICES,
  LUDO_SEAT_META,
  LUDO_STAR_ONLY_INDICES,
  LudoDifficulty,
  LudoRulesConfig,
  LudoSlot,
  LudoState,
  progressToBoardCoords,
  progressToRingIndex,
} from '../shared/ludoEngine';

type GameMode = 'ai' | 'local' | 'online';
type MatchPhase = 'setup' | 'playing' | 'finished';

interface MatchHistoryItem {
  id: number;
  winnerName: string;
  winnerSlot: LudoSlot;
  modeLabel: string;
  durationSec: number;
  captures: number;
}

const PIP_LAYOUTS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

const SEAT_LOBBY_LABELS: Record<number, { name: string; dotClass: string; badgeClass: string }> = {
  1: { name: 'Red', dotClass: 'bg-rose-500', badgeClass: 'text-rose-300' },
  3: { name: 'Green', dotClass: 'bg-emerald-500', badgeClass: 'text-emerald-300' },
  2: { name: 'Blue', dotClass: 'bg-blue-500', badgeClass: 'text-blue-300' },
  4: { name: 'Yellow', dotClass: 'bg-amber-400', badgeClass: 'text-amber-300' },
};

const Dice3D: React.FC<{
  value: number | null;
  rolling: boolean;
  active: boolean;
  accentColor: string;
}> = ({ value, rolling, active, accentColor }) => {
  const [tumbleFace, setTumbleFace] = useState<number>(value ?? 6);

  useEffect(() => {
    if (!rolling) {
      setTumbleFace(value ?? 6);
      return;
    }
    const id = setInterval(() => {
      setTumbleFace((prev) => ((prev % 6) + 1));
    }, 65);
    return () => clearInterval(id);
  }, [rolling, value]);

  const shown = rolling ? tumbleFace : value;
  const pips = shown ? PIP_LAYOUTS[shown] || [] : [];

  return (
    <div style={{ perspective: '420px' }} className="relative">
      <motion.div
        animate={
          rolling
            ? {
                rotateX: [0, 180, 360],
                rotateY: [0, 220, 420],
                rotateZ: [0, -18, 12, 0],
                scale: [1, 1.16, 0.96, 1.05, 1],
              }
            : { rotateX: 0, rotateY: 0, rotateZ: 0, scale: 1 }
        }
        transition={{ duration: 0.42, ease: 'easeOut' }}
        style={{
          boxShadow: active
            ? `0 0 0 2px ${accentColor}, 0 12px 24px -6px rgba(0,0,0,0.65), inset 0 -4px 8px rgba(15,23,42,0.18)`
            : '0 8px 18px -6px rgba(0,0,0,0.55), inset 0 -4px 8px rgba(15,23,42,0.18)',
        }}
        className="w-14 h-14 rounded-2xl bg-gradient-to-br from-white via-slate-50 to-slate-200 border border-slate-300 flex items-center justify-center p-2.5 select-none"
      >
        {shown ? (
          <div className="grid grid-cols-3 grid-rows-3 w-full h-full place-items-center">
            {Array.from({ length: 9 }).map((_, idx) => (
              <span
                key={idx}
                className={`w-2 h-2 rounded-full transition-colors ${
                  pips.includes(idx)
                    ? shown === 6 || shown === 1
                      ? 'bg-rose-600 shadow-[inset_0_1px_2px_rgba(0,0,0,0.35)]'
                      : 'bg-slate-900 shadow-[inset_0_1px_2px_rgba(0,0,0,0.35)]'
                    : 'bg-transparent'
                }`}
              />
            ))}
          </div>
        ) : (
          <Dices className="w-6 h-6 text-slate-400" />
        )}
      </motion.div>
    </div>
  );
};

const LudoPawnSvg: React.FC<{
  slot: LudoSlot;
  label: string;
  selectable: boolean;
  isHovered: boolean;
}> = ({ slot, label, selectable, isHovered }) => {
  const meta = LUDO_SEAT_META[slot];
  return (
    <div className="relative w-full h-full flex items-center justify-center">
      {selectable && (
        <span
          style={{ borderColor: '#FACC15' }}
          className={`absolute -inset-1 rounded-full border-2 bg-amber-300/35 pointer-events-none ${
            isHovered ? 'scale-110' : 'animate-ping'
          }`}
        />
      )}
      <svg viewBox="0 0 38 44" className="w-full h-full drop-shadow-[0_4px_5px_rgba(0,0,0,0.6)]">
        <ellipse cx="19" cy="40" rx="11.5" ry="3.4" fill="rgba(15,23,42,0.42)" />
        <path
          d="M19 3.5 C12 3.5 7 9 7 15.5 C7 23.2 14.4 31 19 39 C23.6 31 31 23.2 31 15.5 C31 9 26 3.5 19 3.5 Z"
          fill={meta.primary}
          stroke="#FFFFFF"
          strokeWidth="2.3"
        />
        <path
          d="M18.8 6 C14 6 10.2 10 10.2 14.8 C10.2 19.6 13.8 25 18.8 33.5"
          fill="none"
          stroke={meta.light}
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <circle cx="19" cy="15" r="6.8" fill={meta.dark} stroke="#FFFFFF" strokeWidth="1.6" />
        <text
          x="19"
          y="18"
          textAnchor="middle"
          fill="#FFFFFF"
          fontSize="8.8"
          fontWeight="900"
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        >
          {label}
        </text>
      </svg>
    </div>
  );
};

export const LudoKingGame: React.FC<GameComponentProps> = ({
  onComplete,
  initialRoomCode,
  initialMode,
}) => {
  const { user } = useAuth();
  const { socket } = useSocket();

  const [mode, setMode] = useState<GameMode>(
    initialRoomCode || initialMode === 'friends' ? 'online' : 'ai'
  );
  const [matchPhase, setMatchPhase] = useState<MatchPhase>(
    initialRoomCode || initialMode === 'friends' ? 'playing' : 'setup'
  );
  const [playerCount, setPlayerCount] = useState<2 | 3 | 4>(4);
  const [difficulty, setDifficulty] = useState<LudoDifficulty>('medium');
  const [rules, setRules] = useState<LudoRulesConfig>(() => ({ ...DEFAULT_LUDO_RULES }));
  const [localNames, setLocalNames] = useState<Record<LudoSlot, string>>({
    1: 'Player 1 (Red)',
    3: 'Player 2 (Green)',
    2: 'Player 3 (Blue)',
    4: 'Player 4 (Yellow)',
  });

  const [localState, setLocalState] = useState<LudoState>(() =>
    createInitialLudoState(getSeatsForPlayerCount(4), DEFAULT_LUDO_RULES)
  );
  const [displayTokens, setDisplayTokens] = useState<LudoState['tokens']>(() => ({
    1: [-1, -1, -1, -1],
    2: [-1, -1, -1, -1],
    3: [-1, -1, -1, -1],
    4: [-1, -1, -1, -1],
  }));

  const [winnerSlot, setWinnerSlot] = useState<LudoSlot | null>(null);
  const [room, setRoom] = useState<RoomView<LudoSlot> | null>(null);
  const [rollingAnim, setRollingAnim] = useState(false);
  const [isHopping, setIsHopping] = useState(false);
  const [hoveredTokenIdx, setHoveredTokenIdx] = useState<number | null>(null);
  const [captureBurstCoords, setCaptureBurstCoords] = useState<[number, number] | null>(null);
  const [moment, setMoment] = useState<GameMoment | null>(null);
  const [eventLog, setEventLog] = useState<string[]>([]);
  const [matchHistory, setMatchHistory] = useState<MatchHistoryItem[]>([]);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const [musicEnabled, setMusicEnabled] = useState(false);

  const startRef = useRef<number>(Date.now());
  const submittedRef = useRef(false);
  const rollPendingRef = useRef(false);
  const movePendingRef = useRef(false);
  const displayTokensRef = useRef<LudoState['tokens']>(displayTokens);
  displayTokensRef.current = displayTokens;
  const momentIdRef = useRef(1);
  const prevSeqRef = useRef<number>(-1);
  const prevTurnRef = useRef<LudoSlot>(1);

  const activeState: LudoState =
    mode === 'online' && room?.state
      ? (room.state as LudoState)
      : localState;

  const activeSeats = useMemo(
    () => activeState.activeSeats || [1, 2],
    [activeState.activeSeats]
  );

  const mySlot: LudoSlot =
    mode === 'online'
      ? room?.players.find((p) => p.userId === user?.id)?.slot ?? 1
      : mode === 'local'
      ? activeState.turn
      : 1;

  const effectiveWinner: LudoSlot | null =
    mode === 'online'
      ? room?.status === 'finished' && room.winnerSlot && (room.winnerSlot as number) !== 0
        ? (room.winnerSlot as LudoSlot)
        : null
      : winnerSlot;

  const pushMoment = useCallback(
    (headline: string, subtitle: string, tone: MomentTone = 'good') => {
      momentIdRef.current += 1;
      setMoment({ id: momentIdRef.current, headline, subtitle, tone });
    },
    []
  );

  // Sync audio toggles cleanly
  useEffect(() => {
    ludoAudio.setSfx(sfxEnabled);
  }, [sfxEnabled]);

  useEffect(() => {
    ludoAudio.setMusic(musicEnabled);
    return () => {
      ludoAudio.stopMusic();
    };
  }, [musicEnabled]);

  // Keep online phase synced cleanly with server room
  useEffect(() => {
    if (mode !== 'online') return;
    if (!room) {
      setMatchPhase('setup');
      return;
    }
    if (room.status === 'finished') {
      setMatchPhase('finished');
    } else if (room.status === 'playing') {
      setMatchPhase('playing');
    } else {
      setMatchPhase('setup');
    }
  }, [mode, room]);

  const getSeatDisplayName = useCallback(
    (slot: LudoSlot): string => {
      if (mode === 'online' && room) {
        const p = room.players.find((pl) => pl.slot === slot);
        if (p) return p.userId === user?.id ? `${p.username} (You)` : p.username;
      }
      if (mode === 'ai') {
        if (slot === 1) return user?.username ? `${user.username} (You)` : 'You';
        return `${LUDO_SEAT_META[slot].name} Bot`;
      }
      if (mode === 'local') {
        return localNames[slot]?.trim() || LUDO_SEAT_META[slot].name;
      }
      return LUDO_SEAT_META[slot].name;
    },
    [mode, room, user?.id, user?.username, localNames]
  );

  const getSeatAvatar = useCallback(
    (slot: LudoSlot): string | undefined => {
      if (mode === 'online' && room) {
        return room.players.find((p) => p.slot === slot)?.avatarUrl;
      }
      return undefined;
    },
    [mode, room]
  );

  const startLocalOrAiMatch = useCallback(
    (targetMode: GameMode = mode) => {
      const seats = getSeatsForPlayerCount(playerCount);
      const fresh = createInitialLudoState(seats, rules);
      setLocalState(fresh);
      setDisplayTokens({
        1: [-1, -1, -1, -1],
        2: [-1, -1, -1, -1],
        3: [-1, -1, -1, -1],
        4: [-1, -1, -1, -1],
      });
      setWinnerSlot(null);
      setMatchPhase('playing');
      setIsHopping(false);
      setRollingAnim(false);
      setHoveredTokenIdx(null);
      setCaptureBurstCoords(null);
      setEventLog([fresh.lastEvent]);
      setMoment(null);
      prevSeqRef.current = -1;
      prevTurnRef.current = fresh.turn;
      rollPendingRef.current = false;
      movePendingRef.current = false;
      startRef.current = Date.now();
      submittedRef.current = false;
      if (targetMode === 'ai') {
        pushMoment('MATCH READY', `4-token Ludo vs ${playerCount - 1} ${difficulty.toUpperCase()} AI Bot${playerCount > 2 ? 's' : ''}`, 'info');
      } else {
        pushMoment('PASS & PLAY READY', `${playerCount} players on classic 15x15 board`, 'info');
      }
    },
    [mode, playerCount, rules, difficulty, pushMoment]
  );

  const handleExitGame = useCallback(() => {
    if (mode === 'online' && room && socket) {
      socket.emit('room:leave', { code: room.code });
      setRoom(null);
    }
    setWinnerSlot(null);
    setMatchPhase('setup');
    setIsHopping(false);
    rollPendingRef.current = false;
    movePendingRef.current = false;
  }, [mode, room, socket]);

  // Step-by-step animated token hopping + audio sync
  useEffect(() => {
    const target = activeState.tokens;
    const current = displayTokensRef.current;

    let hopSlot: LudoSlot | null = null;
    let hopIdx = -1;

    for (const s of [1, 2, 3, 4] as const) {
      for (let i = 0; i < 4; i++) {
        if (target[s][i] > current[s][i] && current[s][i] >= 0) {
          hopSlot = s;
          hopIdx = i;
          break;
        }
      }
      if (hopSlot) break;
    }

    if (!hopSlot || hopIdx < 0) {
      // Check if a pawn deployed from -1 -> 0 for sound cue
      for (const s of [1, 2, 3, 4] as const) {
        for (let i = 0; i < 4; i++) {
          if (current[s][i] === -1 && target[s][i] === 0) {
            ludoAudio.playTokenDeploy();
          }
        }
      }
      setDisplayTokens({
        1: [...target[1]] as [number, number, number, number],
        2: [...target[2]] as [number, number, number, number],
        3: [...target[3]] as [number, number, number, number],
        4: [...target[4]] as [number, number, number, number],
      });
      setIsHopping(false);
      return;
    }

    setIsHopping(true);
    let stepVal = current[hopSlot][hopIdx];
    const destVal = target[hopSlot][hopIdx];
    let hopStepCount = 0;

    const interval = setInterval(() => {
      stepVal += 1;
      hopStepCount += 1;
      ludoAudio.playTokenHop(hopStepCount);

      setDisplayTokens((prev) => {
        const next: LudoState['tokens'] = {
          1: [...prev[1]] as [number, number, number, number],
          2: [...prev[2]] as [number, number, number, number],
          3: [...prev[3]] as [number, number, number, number],
          4: [...prev[4]] as [number, number, number, number],
        };
        next[hopSlot!][hopIdx] = Math.min(stepVal, destVal);
        if (stepVal >= destVal) {
          // Sync any captured rival tokens cleanly upon landing
          for (const s of [1, 2, 3, 4] as const) {
            if (s !== hopSlot) {
              next[s] = [...target[s]] as [number, number, number, number];
            }
          }
        }
        return next;
      });

      if (stepVal >= destVal) {
        clearInterval(interval);
        setIsHopping(false);
      }
    }, 95);

    return () => clearInterval(interval);
  }, [activeState.tokens]);

  // Translate server/local turnSeq + move metadata into audio SFX, capture bursts, event logs, and moments
  useEffect(() => {
    const seq = activeState.turnSeq ?? 0;
    if (seq === prevSeqRef.current) return;
    prevSeqRef.current = seq;

    const ev = activeState.lastEvent;
    if (ev) {
      setEventLog((prev) => [ev, ...prev].slice(0, 14));
    }

    const meta = activeState.lastMoveMeta;
    if (meta) {
      const actorName = getSeatDisplayName(meta.slot);
      if (meta.kind === 'capture' && meta.capturedSlots.length > 0) {
        ludoAudio.playCapture();
        setTimeout(() => ludoAudio.playGoodMove(), 140);
        const ringIdx = meta.capturedSlots[0].ringIndex;
        const coords = LUDO_OUTER_RING[ringIdx];
        if (coords) {
          setCaptureBurstCoords(coords);
          setTimeout(() => setCaptureBurstCoords(null), 700);
        }
        pushMoment('GOOD MOVE! RIVAL CAPTURED', ev, 'great');
      } else if (meta.kind === 'win') {
        ludoAudio.playWinFanfare();
        pushMoment(
          effectiveWinner === mySlot ? 'LUDO KING CROWNED!' : `${actorName} WINS!`,
          ev,
          effectiveWinner === mySlot ? 'great' : 'danger'
        );
      } else if (meta.kind === 'home') {
        ludoAudio.playHomeCrown();
        pushMoment('BRILLIANT MOVE! HOME CROWN', ev, 'great');
      } else if (meta.kind === 'triple-six') {
        ludoAudio.playBadMove();
        pushMoment('BAD BREAK! TRIPLE-6 FORFEIT', ev, 'danger');
      } else if (meta.kind === 'no-move') {
        ludoAudio.playNoMove();
        pushMoment('NO VALID MOVES', ev, 'info');
      } else if (meta.kind === 'deploy') {
        ludoAudio.playTokenDeploy();
        setTimeout(() => ludoAudio.playGoodMove(), 110);
        pushMoment('GOOD MOVE! TOKEN DEPLOYED', ev, 'good');
      } else if (meta.kind === 'move') {
        const enteredStretch = meta.fromProg <= 50 && meta.toProg >= 51 && meta.toProg < 56;
        const landedRing = progressToRingIndex(meta.slot, meta.toProg);
        const onSafeStar =
          landedRing !== null &&
          activeState.rules.safeStars &&
          LUDO_SAFE_RING_INDICES.has(landedRing);

        let minChaserDist = 99;
        if (landedRing !== null && !onSafeStar) {
          for (const other of activeState.activeSeats) {
            if (other === meta.slot) continue;
            for (let j = 0; j < 4; j++) {
              const oppRing = progressToRingIndex(other, activeState.tokens[other][j]);
              if (oppRing !== null) {
                const dist = (landedRing - oppRing + 52) % 52;
                if (dist >= 1 && dist <= 6 && dist < minChaserDist) {
                  minChaserDist = dist;
                }
              }
            }
          }
        }

        if (enteredStretch) {
          ludoAudio.playGoodMove();
          pushMoment(
            'GOOD MOVE! HOME STRETCH',
            `${actorName} entered the protected home lane!`,
            'good'
          );
        } else if (onSafeStar) {
          ludoAudio.playGoodMove();
          pushMoment(
            'GOOD MOVE! SAFE STAR',
            `${actorName} landed securely on a protected Star square!`,
            'good'
          );
        } else if (minChaserDist <= 6) {
          ludoAudio.playBadMove();
          pushMoment(
            'BAD MOVE! EXPOSED TARGET',
            `${actorName} left token #${meta.tokenIdx + 1} within ${minChaserDist} step${minChaserDist === 1 ? '' : 's'} of a rival!`,
            'danger'
          );
        } else if (meta.bonusTurn) {
          ludoAudio.playBonusSix();
          pushMoment('GOOD ROLL! BONUS 6', ev, 'clutch');
        } else {
          pushMoment('TRACK ADVANCE', ev, 'info');
        }
      } else if (meta.bonusTurn) {
        ludoAudio.playBonusSix();
        pushMoment('ROLLED A 6! BONUS ROLL', ev, 'clutch');
      }
    }

    if (prevTurnRef.current !== activeState.turn && !effectiveWinner) {
      prevTurnRef.current = activeState.turn;
      if (!meta || (meta.kind !== 'capture' && meta.kind !== 'no-move' && meta.kind !== 'triple-six')) {
        ludoAudio.playTurnChange();
      }
    }
  }, [activeState.turnSeq, activeState.lastEvent, activeState.lastMoveMeta, activeState.turn, activeState.activeSeats, activeState.tokens, activeState.rules.safeStars, effectiveWinner, mySlot, getSeatDisplayName, pushMoment]);

  // Complete AI or Local match recording
  const recordMatchOutcome = useCallback(
    (winner: LudoSlot, finalState: LudoState) => {
      setWinnerSlot(winner);
      setMatchPhase('finished');
      const dur = Math.max(5, Math.round((Date.now() - startRef.current) / 1000));
      const totalCaptures = Object.values(finalState.stats || {}).reduce(
        (sum, st) => sum + (st?.captures || 0),
        0
      );
      setMatchHistory((prev) => [
        {
          id: Date.now(),
          winnerName: getSeatDisplayName(winner),
          winnerSlot: winner,
          modeLabel: mode === 'ai' ? `vs AI (${difficulty})` : 'Local Pass & Play',
          durationSec: dur,
          captures: totalCaptures,
        },
        ...prev.slice(0, 4),
      ]);

      if (mode === 'ai' && !submittedRef.current) {
        submittedRef.current = true;
        const myHome = finalState.tokens[1].filter((t) => t === 56).length;
        const myCaptures = finalState.stats?.[1]?.captures ?? 0;
        const diffLabel =
          difficulty === 'hard' ? 'Hard' : difficulty === 'easy' ? 'Easy' : 'Medium';
        onComplete({
          score: winner === 1 ? 850 + myCaptures * 50 : 140 + myHome * 90 + myCaptures * 40,
          durationSec: dur,
          difficulty: diffLabel,
          outcome: winner === 1 ? 'win' : 'loss',
        });
      }
    },
    [mode, difficulty, getSeatDisplayName, onComplete]
  );

  // Automated AI Bot turns in AI mode (supports 2, 3, or 4 player bots)
  useEffect(() => {
    if (
      mode !== 'ai' ||
      matchPhase !== 'playing' ||
      effectiveWinner ||
      localState.turn === 1 ||
      isHopping
    ) {
      return;
    }

    const botSlot = localState.turn;
    if (localState.phase === 'roll') {
      const timer = setTimeout(() => {
        setRollingAnim(true);
        ludoAudio.playDiceRoll();
        setTimeout(() => {
          setRollingAnim(false);
          const diceVal = Math.floor(Math.random() * 6) + 1;
          setLocalState((prev) => applyLudoRoll(prev, diceVal).nextState);
        }, 380);
      }, 540);
      return () => clearTimeout(timer);
    } else {
      const timer = setTimeout(() => {
        const tokenIdx = chooseAiLudoToken(localState, botSlot, difficulty);
        if (tokenIdx < 0) return;
        const res = applyLudoMove(localState, tokenIdx);
        if (res) {
          setLocalState(res.nextState);
          if (res.winner) {
            recordMatchOutcome(res.winner, res.nextState);
          }
        }
      }, 520);
      return () => clearTimeout(timer);
    }
  }, [mode, matchPhase, effectiveWinner, localState, isHopping, difficulty, recordMatchOutcome]);

  const handleRoll = useCallback(() => {
    if (isHopping || rollingAnim || rollPendingRef.current) return;
    if (effectiveWinner) return;

    if (mode === 'online') {
      if (!room || room.status !== 'playing' || !socket) return;
      if (activeState.turn !== mySlot || activeState.phase !== 'roll') return;
      rollPendingRef.current = true;
      setRollingAnim(true);
      ludoAudio.playDiceRoll();
      socket.emit(
        'game:move',
        { code: room.code, move: { action: 'roll' } },
        () => {
          setTimeout(() => {
            setRollingAnim(false);
            rollPendingRef.current = false;
          }, 340);
        }
      );
      return;
    }

    if (matchPhase !== 'playing' || localState.phase !== 'roll') return;
    if (mode === 'ai' && localState.turn !== 1) return;

    rollPendingRef.current = true;
    setRollingAnim(true);
    ludoAudio.playDiceRoll();
    setTimeout(() => {
      setRollingAnim(false);
      rollPendingRef.current = false;
      const diceVal = Math.floor(Math.random() * 6) + 1;
      setLocalState((prev) => applyLudoRoll(prev, diceVal).nextState);
    }, 380);
  }, [
    isHopping,
    rollingAnim,
    effectiveWinner,
    mode,
    room,
    socket,
    activeState.turn,
    activeState.phase,
    mySlot,
    matchPhase,
    localState.phase,
    localState.turn,
  ]);

  const handleTokenClick = useCallback(
    (slot: LudoSlot, tokenIdx: number) => {
      if (isHopping || rollingAnim || movePendingRef.current || effectiveWinner) return;
      if (activeState.phase !== 'move' || activeState.turn !== slot || activeState.dice === null) {
        return;
      }
      const legal = getLegalLudoTokens(activeState, slot, activeState.dice);
      if (!legal.includes(tokenIdx)) return;

      if (mode === 'online') {
        if (!room || room.status !== 'playing' || !socket || slot !== mySlot) return;
        movePendingRef.current = true;
        setHoveredTokenIdx(null);
        socket.emit(
          'game:move',
          { code: room.code, move: { action: 'move', tokenIndex: tokenIdx } },
          () => {
            movePendingRef.current = false;
          }
        );
        return;
      }

      if (matchPhase !== 'playing') return;
      if (mode === 'ai' && slot !== 1) return;

      const res = applyLudoMove(localState, tokenIdx);
      if (!res) return;
      setHoveredTokenIdx(null);
      setLocalState(res.nextState);
      if (res.winner) {
        recordMatchOutcome(res.winner, res.nextState);
      }
    },
    [
      isHopping,
      rollingAnim,
      effectiveWinner,
      activeState,
      mode,
      room,
      socket,
      mySlot,
      matchPhase,
      localState,
      recordMatchOutcome,
    ]
  );

  const isMyTurn =
    mode === 'online'
      ? room?.status === 'playing' && activeState.turn === mySlot
      : matchPhase === 'playing' && !effectiveWinner && (mode === 'local' || activeState.turn === 1);

  const legalMoves =
    !isHopping &&
    !rollingAnim &&
    activeState.phase === 'move' &&
    activeState.dice !== null &&
    activeState.turn === mySlot &&
    isMyTurn
      ? getLegalLudoTokens(activeState, mySlot, activeState.dice)
      : [];

  // Keyboard accessibility: Spacebar rolls dice, keys 1-4 select legal token
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        rulesOpen
      ) {
        return;
      }
      if (e.code === 'Space') {
        if (isMyTurn && activeState.phase === 'roll') {
          e.preventDefault();
          handleRoll();
        }
      } else if (['1', '2', '3', '4'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (legalMoves.includes(idx)) {
          e.preventDefault();
          handleTokenClick(mySlot, idx);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rulesOpen, isMyTurn, activeState.phase, handleRoll, legalMoves, handleTokenClick, mySlot]);

  // Board geometry helpers
  const ringMap = useMemo(() => {
    const map = new Map<string, number>();
    LUDO_OUTER_RING.forEach(([r, c], idx) => map.set(`${r},${c}`, idx));
    return map;
  }, []);

  const stretchSets = useMemo(
    () => ({
      red: new Set(LUDO_HOME_STRETCH[1].map(([r, c]) => `${r},${c}`)),
      green: new Set(LUDO_HOME_STRETCH[3].map(([r, c]) => `${r},${c}`)),
      blue: new Set(LUDO_HOME_STRETCH[2].map(([r, c]) => `${r},${c}`)),
      yellow: new Set(LUDO_HOME_STRETCH[4].map(([r, c]) => `${r},${c}`)),
    }),
    []
  );

  // Destination preview marker when hovering a legal token
  const previewCoords = useMemo(() => {
    if (hoveredTokenIdx === null || !legalMoves.includes(hoveredTokenIdx) || activeState.dice === null) {
      return null;
    }
    const curProg = activeState.tokens[mySlot][hoveredTokenIdx];
    const destProg = curProg === -1 ? 0 : curProg + activeState.dice;
    return progressToBoardCoords(mySlot, hoveredTokenIdx, destProg);
  }, [hoveredTokenIdx, legalMoves, activeState.dice, activeState.tokens, mySlot]);

  const tokenCoords: { slot: LudoSlot; idx: number; r: number; c: number; prog: number }[] = [];
  activeSeats.forEach((s) => {
    displayTokens[s].forEach((prog, idx) => {
      const [r, c] = progressToBoardCoords(s, idx, prog);
      tokenCoords.push({ slot: s, idx, r, c, prog });
    });
  });

  const activeTurnMeta = LUDO_SEAT_META[activeState.turn];

  return (
    <div className="space-y-4">
      {/* Top Toolbar: Mode Switch + Rules + Audio Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#060913] border border-white/10">
          {(
            [
              ['ai', 'Computer AI', Bot],
              ['local', 'Local Pass & Play', MonitorSmartphone],
              ['online', 'Online Friends', Users],
            ] as const
          ).map(([m, label, Icon]) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMode(m);
                setWinnerSlot(null);
                setMatchPhase(m === 'online' && room?.status === 'playing' ? 'playing' : 'setup');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                mode === m
                  ? 'bg-violet-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setRulesOpen(true)}
            className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5 text-amber-400" />
            Rules
          </button>
          <button
            type="button"
            onClick={() => setSfxEnabled((v) => !v)}
            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap ${
              sfxEnabled
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : 'bg-white/5 border-white/10 text-slate-400'
            }`}
          >
            {sfxEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            SFX {sfxEnabled ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            onClick={() => setMusicEnabled((v) => !v)}
            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap ${
              musicEnabled
                ? 'bg-violet-500/20 border-violet-500/40 text-violet-200'
                : 'bg-white/5 border-white/10 text-slate-400'
            }`}
          >
            <Music className="w-3.5 h-3.5" />
            Music {musicEnabled ? 'On' : 'Off'}
          </button>
          {(matchPhase !== 'setup' || room) && (
            <>
              {mode !== 'online' && (
                <button
                  type="button"
                  onClick={() => startLocalOrAiMatch(mode)}
                  className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restart
                </button>
              )}
              <button
                type="button"
                onClick={handleExitGame}
                className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-semibold text-rose-200 flex items-center gap-1.5 whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                Exit
              </button>
            </>
          )}
        </div>
      </div>

      {/* Mode: Online Private Room Lobby */}
      {mode === 'online' && (
        <MultiplayerLobby<LudoSlot>
          gameSlug="ludo-king"
          initialRoomCode={initialRoomCode}
          room={room}
          onRoomChange={setRoom}
          roomSizeOptions={[2, 3, 4]}
          defaultMaxPlayers={4}
          extraCreatePayload={{ ludoRules: rules }}
          seatLabels={SEAT_LOBBY_LABELS}
        />
      )}

      {/* Pre-Match Lobby / Configuration Card */}
      {matchPhase === 'setup' && (
        <div className="rounded-2xl border border-white/10 bg-[#0D1324] p-5 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-white">
                {mode === 'ai'
                  ? 'Solo Match Setup (vs AI Bots)'
                  : mode === 'local'
                  ? 'Local Pass & Play Setup'
                  : 'Room Match Rules Preview'}
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                {mode === 'online'
                  ? 'Configure house rules below before creating your online room above.'
                  : 'Pick player count, AI skill level, and house rules before starting.'}
              </p>
            </div>
            {mode !== 'online' && (
              <button
                type="button"
                onClick={() => startLocalOrAiMatch(mode)}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-xs font-black text-slate-950 flex items-center gap-2 shadow-lg whitespace-nowrap"
              >
                <Play className="w-4 h-4 fill-current" />
                Start Ludo Match
              </button>
            )}
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            {mode !== 'online' && (
              <div className="rounded-xl bg-[#060913] border border-white/10 p-4 space-y-3">
                <div className="text-xs font-semibold text-slate-200">Players & Seats</div>
                <div className="flex items-center gap-2">
                  {([2, 3, 4] as const).map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setPlayerCount(cnt)}
                      className={`flex-1 py-2 rounded-lg text-xs font-bold border transition-colors ${
                        playerCount === cnt
                          ? 'bg-violet-600 border-violet-400 text-white'
                          : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
                      }`}
                    >
                      {cnt} Players
                    </button>
                  ))}
                </div>

                {mode === 'ai' ? (
                  <div className="space-y-2 pt-2">
                    <div className="text-xs font-semibold text-slate-300">Bot Difficulty</div>
                    <div className="flex items-center gap-2">
                      {(['easy', 'medium', 'hard'] as const).map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => setDifficulty(lvl)}
                          className={`flex-1 py-1.5 rounded-lg text-xs font-semibold capitalize border transition-colors ${
                            difficulty === lvl
                              ? 'bg-amber-500 border-amber-400 text-slate-950 font-bold'
                              : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
                          }`}
                        >
                          {lvl}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2 pt-2">
                    {getSeatsForPlayerCount(playerCount).map((s) => (
                      <label key={s} className="block space-y-1">
                        <span className={`text-[11px] font-semibold ${LUDO_SEAT_META[s].textClass}`}>
                          {LUDO_SEAT_META[s].name} ({LUDO_SEAT_META[s].corner})
                        </span>
                        <input
                          type="text"
                          maxLength={18}
                          value={localNames[s]}
                          onChange={(e) =>
                            setLocalNames((prev) => ({ ...prev, [s]: e.target.value }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-md bg-[#0D1324] border border-white/10 text-xs text-white focus:outline-none focus:border-violet-500"
                        />
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div
              className={`rounded-xl bg-[#060913] border border-white/10 p-4 space-y-2.5 ${
                mode === 'online' ? 'md:col-span-2' : ''
              }`}
            >
              <div className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-emerald-400" />
                Active Match Rules
              </div>
              <div className="grid sm:grid-cols-2 gap-2 text-xs">
                {(
                  [
                    ['bonusOnSix', 'Bonus roll on rolling 6'],
                    ['bonusOnCapture', 'Bonus roll on capturing opponent'],
                    ['bonusOnHome', 'Bonus roll on reaching Home'],
                    ['tripleSixForfeit', 'Triple-6 forfeits turn'],
                    ['safeStars', 'Safe Star squares protect tokens'],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#0D1324] border border-white/10 cursor-pointer"
                  >
                    <span className="text-slate-300">{label}</span>
                    <input
                      type="checkbox"
                      checked={rules[key]}
                      onChange={(e) =>
                        setRules((prev) => ({ ...prev, [key]: e.target.checked }))
                      }
                      className="accent-violet-500 w-4 h-4"
                    />
                  </label>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Arena: Board + Sidebar */}
      {(matchPhase !== 'setup' || (mode === 'online' && room)) && (
        <div className="grid lg:grid-cols-[minmax(0,1fr)_310px] gap-5 items-start">
          {/* Left Column: Turn Console + Moment Bar + 15x15 Classic Board */}
          <div className="space-y-3.5">
            {/* Turn & 3D Dice Console */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#060913] border border-white/10 text-xs">
              <div className="space-y-0.5 min-w-0 flex-1">
                <div className="font-bold text-white flex items-center gap-2">
                  <span
                    style={{ backgroundColor: activeTurnMeta.primary }}
                    className="w-3 h-3 rounded-full shrink-0 border border-white/70"
                  />
                  <span className="truncate">
                    {mode === 'online' && room?.status === 'finished'
                      ? room.resultSummary
                      : effectiveWinner
                      ? `${getSeatDisplayName(effectiveWinner)} Wins Ludo King!`
                      : mode === 'online' && (!room || room.status !== 'playing')
                      ? 'Waiting for players to mark Ready in lobby above.'
                      : isMyTurn
                      ? `${getSeatDisplayName(activeState.turn)} Turn — ${
                          activeState.phase === 'roll'
                            ? 'Tap Roll Dice (or Space)'
                            : `Select a Glowing Token (${activeState.dice})`
                        }`
                      : `${getSeatDisplayName(activeState.turn)} is playing...`}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 truncate">{activeState.lastEvent}</p>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <Dice3D
                  value={activeState.dice}
                  rolling={rollingAnim}
                  active={isMyTurn && activeState.phase === 'roll' && !effectiveWinner}
                  accentColor={activeTurnMeta.primary}
                />
                <button
                  type="button"
                  onClick={handleRoll}
                  disabled={!isMyTurn || activeState.phase !== 'roll' || isHopping || rollingAnim || Boolean(effectiveWinner)}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-40 text-xs font-black text-slate-950 flex items-center gap-1.5 shadow-lg transition-transform active:scale-95 whitespace-nowrap"
                >
                  <Dices className="w-4 h-4" />
                  {rollingAnim ? 'ROLLING...' : 'ROLL DICE'}
                </button>
              </div>
            </div>

            <MomentSubtitleBar
              moment={moment}
              fallback="Roll a 6 to deploy a token · Capture rivals & reach Home Crown for bonus rolls!"
            />

            {/* Classic 15x15 Ludo Board */}
            <div className="flex justify-center">
              <div className="relative w-full max-w-[540px] aspect-square rounded-2xl overflow-hidden border-[6px] border-[#C98A2C] bg-[#FAF8F2] shadow-[0_24px_60px_rgba(0,0,0,0.72)] select-none">
                <div className="grid grid-cols-[repeat(15,minmax(0,1fr))] grid-rows-[repeat(15,minmax(0,1fr))] w-full h-full">
                  {Array.from({ length: 225 }).map((_, idx) => {
                    const r = Math.floor(idx / 15);
                    const c = idx % 15;
                    const key = `${r},${c}`;

                    const inTopLeft = r < 6 && c < 6;
                    const inTopRight = r < 6 && c > 8;
                    const inBottomLeft = r > 8 && c < 6;
                    const inBottomRight = r > 8 && c > 8;
                    const inCenter = r >= 6 && r <= 8 && c >= 6 && c <= 8;

                    const ringIdx = ringMap.get(key);
                    const isSafeStar =
                      activeState.rules.safeStars &&
                      ringIdx !== undefined &&
                      LUDO_STAR_ONLY_INDICES.has(ringIdx);

                    const inRedStretch = stretchSets.red.has(key);
                    const inGreenStretch = stretchSets.green.has(key);
                    const inBlueStretch = stretchSets.blue.has(key);
                    const inYellowStretch = stretchSets.yellow.has(key);

                    let bg = 'bg-[#FAF8F2]';
                    if (inTopLeft) bg = 'bg-[#E11D48]';
                    else if (inTopRight) bg = 'bg-[#10B981]';
                    else if (inBottomLeft) bg = 'bg-[#F59E0B]';
                    else if (inBottomRight) bg = 'bg-[#2563EB]';
                    else if (inCenter) bg = 'bg-transparent';
                    else if (inRedStretch || ringIdx === 0) bg = 'bg-[#E11D48]';
                    else if (inGreenStretch || ringIdx === 13) bg = 'bg-[#10B981]';
                    else if (inBlueStretch || ringIdx === 26) bg = 'bg-[#2563EB]';
                    else if (inYellowStretch || ringIdx === 39) bg = 'bg-[#F59E0B]';
                    else if (isSafeStar) bg = 'bg-slate-200';

                    const isYardCell = inTopLeft || inTopRight || inBottomLeft || inBottomRight;

                    return (
                      <div
                        key={idx}
                        className={`flex items-center justify-center relative ${bg} ${
                          !isYardCell && !inCenter ? 'border border-slate-300/95' : ''
                        }`}
                      >
                        {isSafeStar && (
                          <Star className="w-3.5 h-3.5 text-slate-600 fill-slate-300" />
                        )}
                        {ringIdx === 0 && (
                          <span className="text-[11px] font-black text-white">→</span>
                        )}
                        {ringIdx === 13 && (
                          <span className="text-[11px] font-black text-white">↓</span>
                        )}
                        {ringIdx === 26 && (
                          <span className="text-[11px] font-black text-white">←</span>
                        )}
                        {ringIdx === 39 && (
                          <span className="text-[11px] font-black text-white">↑</span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Four Home Yards with Circular Pads */}
                {(
                  [
                    {
                      slot: 1 as LudoSlot,
                      name: 'Red',
                      pos: 'top-[6.67%] left-[6.67%]',
                      border: 'border-rose-300',
                      labelColor: 'text-rose-600',
                      padBg: 'bg-rose-100 border-rose-500',
                    },
                    {
                      slot: 3 as LudoSlot,
                      name: 'Green',
                      pos: 'top-[6.67%] right-[6.67%]',
                      border: 'border-emerald-300',
                      labelColor: 'text-emerald-700',
                      padBg: 'bg-emerald-100 border-emerald-500',
                    },
                    {
                      slot: 4 as LudoSlot,
                      name: 'Yellow',
                      pos: 'bottom-[6.67%] left-[6.67%]',
                      border: 'border-amber-300',
                      labelColor: 'text-amber-700',
                      padBg: 'bg-amber-100 border-amber-500',
                    },
                    {
                      slot: 2 as LudoSlot,
                      name: 'Blue',
                      pos: 'bottom-[6.67%] right-[6.67%]',
                      border: 'border-blue-300',
                      labelColor: 'text-blue-700',
                      padBg: 'bg-blue-100 border-blue-600',
                    },
                  ] as const
                ).map((yard) => {
                  const isActiveSeat = activeSeats.includes(yard.slot);
                  const isTurn = activeState.turn === yard.slot && !effectiveWinner;
                  return (
                    <React.Fragment key={yard.slot}>
                      <div
                        className={`pointer-events-none absolute ${yard.pos} w-[26.67%] h-[26.67%] rounded-2xl bg-white shadow-inner border-2 ${
                          yard.border
                        } transition-opacity ${
                          isActiveSeat ? (isTurn ? 'ring-4 ring-amber-300' : 'opacity-100') : 'opacity-45'
                        }`}
                      >
                        <span
                          className={`absolute top-1 inset-x-0 text-center text-[9px] font-extrabold uppercase tracking-wider ${yard.labelColor}`}
                        >
                          {yard.name}
                        </span>
                      </div>
                      {LUDO_BASE_SLOTS[yard.slot].map(([r, c], i) => (
                        <div
                          key={`pad-${yard.slot}-${i}`}
                          style={{
                            top: `${((r + 0.5) / 15) * 100}%`,
                            left: `${((c + 0.5) / 15) * 100}%`,
                          }}
                          className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-[5.8%] h-[5.8%] rounded-full border-2 shadow-inner ${
                            yard.padBg
                          } ${isActiveSeat ? 'opacity-100' : 'opacity-40'}`}
                        />
                      ))}
                    </React.Fragment>
                  );
                })}

                {/* Center Home Pinwheel & Crown */}
                <div className="pointer-events-none absolute top-[40%] left-[40%] w-[20%] h-[20%] border border-slate-500/80 shadow-inner">
                  <svg viewBox="0 0 100 100" className="w-full h-full">
                    <polygon points="0,0 100,0 50,50" fill="#10B981" stroke="#FFF" strokeWidth="1.5" />
                    <polygon points="100,0 100,100 50,50" fill="#2563EB" stroke="#FFF" strokeWidth="1.5" />
                    <polygon points="0,100 100,100 50,50" fill="#F59E0B" stroke="#FFF" strokeWidth="1.5" />
                    <polygon points="0,0 0,100 50,50" fill="#E11D48" stroke="#FFF" strokeWidth="1.5" />
                  </svg>
                  <Crown className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-6 h-6 text-amber-200 drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)] fill-amber-400" />
                </div>

                {/* Hovered Token Destination Ring Preview */}
                {previewCoords && (
                  <div
                    style={{
                      top: `${((previewCoords[0] + 0.5) / 15) * 100}%`,
                      left: `${((previewCoords[1] + 0.5) / 15) * 100}%`,
                    }}
                    className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-[6.4%] h-[6.4%] rounded-full border-[3px] border-dashed border-amber-400 bg-amber-400/25 z-10 animate-pulse"
                  />
                )}

                {/* Capture Burst Particle Effect */}
                <AnimatePresence>
                  {captureBurstCoords && (
                    <motion.div
                      initial={{ scale: 0.4, opacity: 1 }}
                      animate={{ scale: 2.2, opacity: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.55 }}
                      style={{
                        top: `${((captureBurstCoords[0] + 0.5) / 15) * 100}%`,
                        left: `${((captureBurstCoords[1] + 0.5) / 15) * 100}%`,
                      }}
                      className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-[8%] h-[8%] rounded-full bg-rose-500/60 border-2 border-amber-300 z-40"
                    />
                  )}
                </AnimatePresence>

                {/* Animated Interactive Tokens */}
                {tokenCoords.map((t) => {
                  const sameSpot = tokenCoords.filter(
                    (o) => Math.abs(o.r - t.r) < 0.05 && Math.abs(o.c - t.c) < 0.05
                  );
                  const posInSpot = sameSpot.findIndex(
                    (o) => o.slot === t.slot && o.idx === t.idx
                  );
                  const offset =
                    sameSpot.length > 1
                      ? (posInSpot - (sameSpot.length - 1) / 2) * 1.1
                      : 0;

                  const isSelectable =
                    t.slot === mySlot && legalMoves.includes(t.idx) && isMyTurn;
                  const scaleCluster = sameSpot.length > 1 ? 0.82 : 1;

                  return (
                    <motion.button
                      key={`${t.slot}-${t.idx}`}
                      type="button"
                      onClick={() => handleTokenClick(t.slot, t.idx)}
                      onMouseEnter={() => isSelectable && setHoveredTokenIdx(t.idx)}
                      onMouseLeave={() => setHoveredTokenIdx(null)}
                      animate={{
                        top: `${((t.r + 0.5) / 15) * 100 + offset}%`,
                        left: `${((t.c + 0.5) / 15) * 100 + offset}%`,
                        scale: isSelectable ? 1.24 : scaleCluster,
                      }}
                      transition={{ type: 'spring', stiffness: 470, damping: 27 }}
                      style={{ width: '6.2%', height: '6.8%' }}
                      aria-label={`${LUDO_SEAT_META[t.slot].name} token ${t.idx + 1}`}
                      className={`absolute -translate-x-1/2 -translate-y-[58%] focus:outline-none ${
                        isSelectable ? 'cursor-pointer z-30' : 'cursor-default z-20'
                      }`}
                    >
                      <LudoPawnSvg
                        slot={t.slot}
                        label={t.prog === 56 ? '★' : String(t.idx + 1)}
                        selectable={isSelectable}
                        isHovered={hoveredTokenIdx === t.idx}
                      />
                    </motion.button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Sidebar: Player Cards, Token Picker Pills, Match Event Log & Recent History */}
          <div className="space-y-4">
            {/* Active Players Roster */}
            <div className="rounded-xl border border-white/10 bg-[#0D1324] p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
                <span>Players ({activeSeats.length})</span>
                <span className="text-[11px] text-slate-400">
                  {mode === 'ai' ? `AI: ${difficulty.toUpperCase()}` : mode === 'local' ? 'Local' : 'Online'}
                </span>
              </div>

              <div className="space-y-2">
                {activeSeats.map((slot) => {
                  const meta = LUDO_SEAT_META[slot];
                  const homeCount = activeState.tokens[slot].filter((p) => p === 56).length;
                  const caps = activeState.stats?.[slot]?.captures ?? 0;
                  const avatar = getSeatAvatar(slot);
                  const isTurn = activeState.turn === slot && !effectiveWinner;

                  return (
                    <div
                      key={slot}
                      className={`p-2.5 rounded-lg border transition-colors ${
                        isTurn
                          ? 'bg-white/10 border-amber-400/70'
                          : 'bg-[#060913] border-white/10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {avatar ? (
                            <img
                              src={avatar}
                              alt={getSeatDisplayName(slot)}
                              referrerPolicy="no-referrer"
                              className="w-7 h-7 rounded-full object-cover border border-white/25 shrink-0"
                            />
                          ) : (
                            <div
                              style={{ backgroundColor: meta.primary }}
                              className="w-7 h-7 rounded-full border border-white/60 flex items-center justify-center text-[10px] font-black text-white shrink-0"
                            >
                              {meta.shortName}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">
                              {getSeatDisplayName(slot)}
                            </div>
                            <div className="text-[11px] text-slate-400 tabular-nums">
                              {meta.name} · {caps} Captures
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-xs font-mono font-bold text-white tabular-nums">
                            {homeCount}/4
                          </div>
                          <div className="text-[10px] text-slate-400">Home</div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Quick Keyboard/Touch Token Selector when Multiple Moves Are Legal */}
            {legalMoves.length > 0 && (
              <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3.5 space-y-2">
                <div className="text-xs font-bold text-amber-200">
                  Choose Token to Move (+{activeState.dice})
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[0, 1, 2, 3].map((idx) => {
                    const legal = legalMoves.includes(idx);
                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={!legal}
                        onClick={() => handleTokenClick(mySlot, idx)}
                        onMouseEnter={() => legal && setHoveredTokenIdx(idx)}
                        onMouseLeave={() => setHoveredTokenIdx(null)}
                        className={`py-2 rounded-lg text-xs font-mono font-bold border transition-all ${
                          legal
                            ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 border-amber-300 shadow'
                            : 'bg-[#060913] text-slate-600 border-white/5 opacity-50'
                        }`}
                      >
                        #{idx + 1}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Live Match Event Log */}
            <div className="rounded-xl border border-white/10 bg-[#0D1324] p-4 space-y-2">
              <div className="text-xs font-semibold text-slate-300">Match Log</div>
              <div className="max-h-40 overflow-y-auto space-y-1.5 text-[11px] text-slate-400 pr-1">
                {eventLog.length === 0 ? (
                  <p>Roll the dice to begin tracking moves.</p>
                ) : (
                  eventLog.map((line, i) => (
                    <div
                      key={i}
                      className={`py-1 border-b border-white/5 last:border-b-0 ${
                        i === 0 ? 'text-slate-200 font-medium' : ''
                      }`}
                    >
                      {line}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Session History */}
            {matchHistory.length > 0 && (
              <div className="rounded-xl border border-white/10 bg-[#0D1324] p-4 space-y-2">
                <div className="text-xs font-semibold text-slate-300">Recent Session Results</div>
                <div className="space-y-1.5 text-[11px]">
                  {matchHistory.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#060913] border border-white/5"
                    >
                      <span className="font-semibold text-white truncate">{item.winnerName}</span>
                      <span className="text-slate-400 tabular-nums shrink-0">
                        {item.durationSec}s · {item.captures} KO
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Match Winner Celebration Screen */}
      <AnimatePresence>
        {effectiveWinner && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="rounded-2xl border border-amber-400/50 bg-gradient-to-br from-[#17122B] via-[#0D1324] to-[#060913] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center">
                  <Trophy className="w-6 h-6 text-amber-300" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    Match Complete
                  </div>
                  <h4 className="text-lg font-extrabold text-white">
                    {getSeatDisplayName(effectiveWinner)} ({LUDO_SEAT_META[effectiveWinner].name}) Wins!
                  </h4>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {mode !== 'online' ? (
                  <button
                    type="button"
                    onClick={() => startLocalOrAiMatch(mode)}
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-black text-slate-950 flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Play Again
                  </button>
                ) : (
                  room &&
                  socket && (
                    <button
                      type="button"
                      disabled={room.rematchVotes.includes(user?.id ?? -1)}
                      onClick={() => socket.emit('room:rematch', { code: room.code })}
                      className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-xs font-bold text-white flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {room.rematchVotes.includes(user?.id ?? -1)
                        ? `Waiting (${room.rematchVotes.length}/${room.players.length})`
                        : 'Vote Rematch'}
                    </button>
                  )
                )}
                <button
                  type="button"
                  onClick={handleExitGame}
                  className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white whitespace-nowrap"
                >
                  Change Mode
                </button>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2">
              {activeSeats.map((s) => {
                const st = activeState.stats?.[s];
                const home = activeState.tokens[s].filter((p) => p === 56).length;
                return (
                  <div
                    key={s}
                    className={`p-3 rounded-xl border text-xs tabular-nums ${
                      s === effectiveWinner
                        ? 'bg-amber-500/15 border-amber-400/50'
                        : 'bg-[#060913] border-white/10'
                    }`}
                  >
                    <div className="font-bold text-white truncate">
                      {getSeatDisplayName(s)} {s === effectiveWinner ? '· Winner' : ''}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      Home: {home}/4 · Captures: {st?.captures ?? 0} · Sixes: {st?.sixes ?? 0}
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Authentic Ludo Rules Modal */}
      {rulesOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#0D1324] border border-white/15 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-amber-400" />
                Official Ludo King Rules
              </h3>
              <button
                type="button"
                onClick={() => setRulesOpen(false)}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ul className="space-y-2 text-xs text-slate-300 leading-relaxed list-disc pl-5">
              <li>Each player has 4 colored tokens starting inside their corner Home Yard.</li>
              <li>Roll a <strong>6</strong> to deploy a token onto your colored starting arrow square.</li>
              <li>Tokens travel clockwise around the 52-square ring into their own colored 5-cell Home Stretch.</li>
              <li>Rolling a 6, capturing an opponent token, or reaching the center Home Crown awards a bonus roll (according to match settings).</li>
              <li>Rolling three consecutive 6s forfeits your turn if Triple-6 Forfeit is enabled.</li>
              <li>Landing on a non-safe square occupied by an opponent sends that opponent token back to its yard.</li>
              <li>Star squares and colored starting squares are safe shelters where no capture can occur.</li>
              <li>Exact dice number is required to enter the center Home Crown. First player to move all 4 tokens home wins!</li>
            </ul>
            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setRulesOpen(false)}
                className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
