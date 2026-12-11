import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { RotateCcw, Megaphone, Sparkles, ArrowUpDown } from 'lucide-react';
import { GameComponentProps } from './types';
import { MultiplayerLobby, RoomView } from '../components/MultiplayerLobby';
import { GameMoment, MomentSubtitleBar, MomentTone } from '../components/MomentSubtitle';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { soundFx } from '../lib/sound';
import {
  applyUnoDraw,
  applyUnoPlay,
  canPlayUnoCard,
  createInitialUnoState,
  pickAiUnoMove,
  UnoActiveColor,
  UnoCard,
  UnoServerState,
} from '../shared/unoEngine';

type Mode = 'ai' | 'online';

interface OnlineUnoClientState {
  topCard: UnoCard;
  deckCount: number;
  activeColor: UnoActiveColor;
  turn: 1 | 2;
  myHand: UnoCard[];
  opponentCardCount: number;
  unoCalled: { 1: boolean; 2: boolean };
  lastAction: string;
}

const UNO_BG: Record<UnoCard['color'], string> = {
  red: 'from-[#EF4444] via-[#DC2626] to-[#991B1B]',
  blue: 'from-[#38BDF8] via-[#0284C7] to-[#1E3A8A]',
  green: 'from-[#22C55E] via-[#16A34A] to-[#14532D]',
  yellow: 'from-[#FDE047] via-[#EAB308] to-[#B45309]',
  wild: 'from-[#1E293B] via-[#0F172A] to-[#020617]',
};

const UNO_TEXT_COLOR: Record<UnoCard['color'], string> = {
  red: 'text-[#DC2626]',
  blue: 'text-[#0284C7]',
  green: 'text-[#16A34A]',
  yellow: 'text-[#CA8A04]',
  wild: 'text-white',
};

const ACTIVE_COLOR_RING: Record<UnoActiveColor, { ring: string; glow: string; bg: string; label: string }> = {
  red: {
    ring: 'border-rose-500',
    glow: 'shadow-[0_0_40px_rgba(239,68,68,0.45)]',
    bg: 'bg-rose-500',
    label: 'Red',
  },
  blue: {
    ring: 'border-sky-400',
    glow: 'shadow-[0_0_40px_rgba(56,189,248,0.45)]',
    bg: 'bg-sky-500',
    label: 'Blue',
  },
  green: {
    ring: 'border-emerald-400',
    glow: 'shadow-[0_0_40px_rgba(52,211,153,0.45)]',
    bg: 'bg-emerald-500',
    label: 'Green',
  },
  yellow: {
    ring: 'border-amber-400',
    glow: 'shadow-[0_0_40px_rgba(250,204,21,0.45)]',
    bg: 'bg-amber-400',
    label: 'Yellow',
  },
};

function cornerLabel(val: UnoCard['value']): string {
  if (val === 'skip') return '⊘';
  if (val === 'reverse') return '⇄';
  if (val === 'draw2') return '+2';
  if (val === 'wild') return 'W';
  if (val === 'wild4') return '+4';
  return val;
}

const WildOvalGraphic: React.FC<{ isFour?: boolean; compact?: boolean }> = ({ isFour, compact }) => (
  <div className="relative w-full h-full flex items-center justify-center">
    <svg viewBox="0 0 80 80" className={compact ? 'w-9 h-9' : 'w-14 h-14'}>
      <defs>
        <clipPath id="wildCircle">
          <circle cx="40" cy="40" r="34" />
        </clipPath>
      </defs>
      <g clipPath="url(#wildCircle)">
        <rect x="0" y="0" width="40" height="40" fill="#EF4444" />
        <rect x="40" y="0" width="40" height="40" fill="#0284C7" />
        <rect x="0" y="40" width="40" height="40" fill="#EAB308" />
        <rect x="40" y="40" width="40" height="40" fill="#16A34A" />
      </g>
      <circle cx="40" cy="40" r="34" fill="none" stroke="#FFFFFF" strokeWidth="3" />
      {isFour && (
        <>
          <circle cx="40" cy="40" r="19" fill="#0F172A" stroke="#FFFFFF" strokeWidth="2" />
          <text
            x="40"
            y="45"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="16"
            fontWeight="900"
            fontFamily="sans-serif"
          >
            +4
          </text>
        </>
      )}
    </svg>
  </div>
);

const ActionCenterGraphic: React.FC<{ card: UnoCard; size: 'sm' | 'lg' }> = ({ card, size }) => {
  const isLg = size === 'lg';
  const colorCls = UNO_TEXT_COLOR[card.color];

  if (card.value === 'wild') {
    return <WildOvalGraphic compact={!isLg} />;
  }
  if (card.value === 'wild4') {
    return <WildOvalGraphic isFour compact={!isLg} />;
  }
  if (card.value === 'skip') {
    return (
      <svg viewBox="0 0 48 48" className={`${isLg ? 'w-11 h-11' : 'w-7 h-7'} ${colorCls}`}>
        <circle cx="24" cy="24" r="17" fill="none" stroke="currentColor" strokeWidth="5.5" />
        <line x1="12" y1="36" x2="36" y2="12" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (card.value === 'reverse') {
    return (
      <svg viewBox="0 0 48 48" className={`${isLg ? 'w-11 h-11' : 'w-7 h-7'} ${colorCls}`}>
        <path
          d="M14 20 L31 20 L26 14 M34 28 L17 28 L22 34"
          fill="none"
          stroke="currentColor"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (card.value === 'draw2') {
    return (
      <div className={`flex flex-col items-center leading-none font-black ${colorCls}`}>
        <span className={isLg ? 'text-2xl tracking-tighter' : 'text-base tracking-tighter'}>+2</span>
      </div>
    );
  }

  const needsUnderline = card.value === '6' || card.value === '9';
  return (
    <span
      className={`font-black leading-none select-none ${colorCls} ${
        isLg ? 'text-4xl' : 'text-2xl'
      } ${needsUnderline ? 'underline decoration-2 underline-offset-4' : ''}`}
      style={{ textShadow: '1px 2px 0 rgba(0,0,0,0.22)' }}
    >
      {card.value}
    </span>
  );
};

const AuthenticUnoCard: React.FC<{
  card: UnoCard;
  size?: 'sm' | 'lg';
  className?: string;
}> = ({ card, size = 'sm', className = '' }) => {
  const isLg = size === 'lg';
  const corner = cornerLabel(card.value);
  const bgGradient = UNO_BG[card.color];

  return (
    <div
      className={`relative rounded-xl border-[3px] border-white bg-gradient-to-br ${bgGradient} overflow-hidden select-none shadow-[0_10px_24px_rgba(0,0,0,0.45)] ${
        isLg ? 'w-28 h-40' : 'w-[74px] h-[108px]'
      } ${className}`}
    >
      {/* Subtle top gloss highlight */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/25 to-transparent" />

      {/* Top-Left Corner Pip */}
      <span
        className={`absolute top-1 left-1.5 font-black text-white leading-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)] ${
          isLg ? 'text-sm' : 'text-[11px]'
        }`}
      >
        {corner}
      </span>

      {/* Tilted Classic Center White/Dark Oval */}
      <div className="absolute inset-0 flex items-center justify-center">
        <div
          className={`-rotate-[24deg] rounded-[50%] flex items-center justify-center shadow-inner ${
            card.color === 'wild' ? 'bg-slate-950/90 border-2 border-white/80' : 'bg-white/95'
          } ${isLg ? 'w-[84px] h-[118px]' : 'w-[54px] h-[76px]'}`}
        >
          <div className="rotate-[24deg] flex items-center justify-center">
            <ActionCenterGraphic card={card} size={size} />
          </div>
        </div>
      </div>

      {/* Bottom-Right Mirrored Corner Pip */}
      <span
        className={`absolute bottom-1 right-1.5 rotate-180 font-black text-white leading-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)] ${
          isLg ? 'text-sm' : 'text-[11px]'
        }`}
      >
        {corner}
      </span>
    </div>
  );
};

const UnoCardBack: React.FC<{ size?: 'xs' | 'sm' | 'lg'; className?: string }> = ({
  size = 'sm',
  className = '',
}) => {
  const dims =
    size === 'lg'
      ? 'w-28 h-40 rounded-xl border-[3px]'
      : size === 'sm'
      ? 'w-14 h-20 rounded-lg border-2'
      : 'w-9 h-13 rounded-md border-[1.5px]';

  return (
    <div
      className={`relative border-white bg-gradient-to-br from-slate-900 via-zinc-950 to-black overflow-hidden flex items-center justify-center shadow-lg select-none ${dims} ${className}`}
    >
      <div
        className={`-rotate-[24deg] rounded-[50%] bg-gradient-to-br from-red-500 to-red-700 border border-white/60 flex items-center justify-center shadow ${
          size === 'lg' ? 'w-[82px] h-[112px]' : size === 'sm' ? 'w-11 h-14' : 'w-7 h-9'
        }`}
      >
        <span
          className={`font-black italic tracking-tight text-amber-300 drop-shadow-[0_2px_0_rgba(0,0,0,0.9)] ${
            size === 'lg' ? 'text-2xl' : size === 'sm' ? 'text-xs' : 'text-[8px]'
          }`}
        >
          UNO
        </span>
      </div>
    </div>
  );
};

function detectActionBurst(lastAction: string): { text: string; tone: string } | null {
  const u = lastAction.toUpperCase();
  if (u.includes('SHOUTED UNO')) return { text: 'UNO!', tone: 'from-amber-400 to-orange-500 text-slate-950' };
  if (u.includes('+4')) return { text: 'WILD +4!', tone: 'from-rose-500 via-violet-500 to-sky-500 text-white' };
  if (u.includes('+2')) return { text: 'DRAW +2!', tone: 'from-rose-500 to-red-600 text-white' };
  if (u.includes('SKIP')) return { text: 'SKIPPED!', tone: 'from-amber-500 to-rose-500 text-white' };
  if (u.includes('REVERSE')) return { text: 'REVERSE!', tone: 'from-sky-500 to-indigo-600 text-white' };
  return null;
}

const COLOR_SORT_ORDER: Record<UnoCard['color'], number> = {
  red: 0,
  blue: 1,
  green: 2,
  yellow: 3,
  wild: 4,
};

const VALUE_SORT_ORDER: Record<string, number> = {
  '0': 0,
  '1': 1,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  skip: 10,
  reverse: 11,
  draw2: 12,
  wild: 13,
  wild4: 14,
};

function classifyUnoMoment(
  lastAction: string,
  mySlot: 1 | 2
): { headline: string; subtitle: string; tone: MomentTone } | null {
  if (!lastAction) return null;
  const u = lastAction.toUpperCase();
  const byMe =
    u.startsWith('YOU ') || u.startsWith(`PLAYER ${mySlot} `);

  if (u.includes('SHOUTED UNO') || u.includes('UNO!')) {
    return {
      headline: 'GOOD MOVE! UNO CALLED',
      subtitle: `${lastAction} — final sprint to clear the table!`,
      tone: 'great',
    };
  }
  if (u.includes('+4')) {
    return byMe
      ? {
          headline: 'BRILLIANT PLAY! WILD +4',
          subtitle: `${lastAction} — massive tempo swing!`,
          tone: 'great',
        }
      : {
          headline: 'BAD SPOT! HIT BY WILD +4',
          subtitle: `${lastAction} — forced 4-card penalty draw!`,
          tone: 'danger',
        };
  }
  if (u.includes('+2')) {
    return byMe
      ? {
          headline: 'GOOD MOVE! DRAW +2 STRIKE',
          subtitle: `${lastAction} — forced penalty draw!`,
          tone: 'clutch',
        }
      : {
          headline: 'BAD BREAK! HIT BY +2',
          subtitle: `${lastAction} — forced 2-card penalty draw!`,
          tone: 'danger',
        };
  }
  if (u.includes('SKIP')) {
    return byMe
      ? {
          headline: 'GOOD MOVE! TURN SKIPPED',
          subtitle: `${lastAction} — blocked the rival turn!`,
          tone: 'good',
        }
      : {
          headline: 'TURN SKIPPED!',
          subtitle: lastAction,
          tone: 'danger',
        };
  }
  if (u.includes('REVERSE')) {
    return {
      headline: 'GOOD MOVE! REVERSE',
      subtitle: `${lastAction} — tempo flips right back!`,
      tone: 'good',
    };
  }
  if (u.includes('WILD')) {
    return {
      headline: 'GOOD MOVE! COLOR SWITCH',
      subtitle: `${lastAction} — table suit redirected.`,
      tone: 'good',
    };
  }
  if (u.includes('DREW')) {
    return {
      headline: 'CARD DRAWN',
      subtitle: lastAction,
      tone: 'info',
    };
  }
  return {
    headline: 'GOOD MOVE!',
    subtitle: lastAction,
    tone: 'good',
  };
}

export const UnoCardsGame: React.FC<GameComponentProps> = ({
  onComplete,
  initialRoomCode,
  initialMode,
}) => {
  const { user } = useAuth();
  const { socket } = useSocket();

  const [mode, setMode] = useState<Mode>(
    initialRoomCode || initialMode === 'friends' ? 'online' : 'ai'
  );
  const [localState, setLocalState] = useState<UnoServerState>(() => createInitialUnoState());
  const [winnerSlot, setWinnerSlot] = useState<1 | 2 | null>(null);
  const [pendingWildCard, setPendingWildCard] = useState<UnoCard | null>(null);
  const [room, setRoom] = useState<RoomView | null>(null);
  const [burstBanner, setBurstBanner] = useState<{ id: number; text: string; tone: string } | null>(null);
  const [recentHistory, setRecentHistory] = useState<UnoCard[]>([]);
  const [sortByColor, setSortByColor] = useState(true);
  const [moment, setMoment] = useState<GameMoment | null>(null);

  const startRef = useRef<number>(Date.now());
  const submittedRef = useRef(false);
  const prevActionRef = useRef<string>('');
  const drewWithPlayableRef = useRef(false);
  const momentIdRef = useRef(1);

  const pushMoment = useCallback(
    (headline: string, subtitle: string, tone: MomentTone = 'good') => {
      momentIdRef.current += 1;
      setMoment({ id: momentIdRef.current, headline, subtitle, tone });
    },
    []
  );

  const resetLocal = () => {
    const fresh = createInitialUnoState();
    setLocalState(fresh);
    setRecentHistory([]);
    setWinnerSlot(null);
    setPendingWildCard(null);
    setBurstBanner(null);
    setMoment(null);
    prevActionRef.current = '';
    drewWithPlayableRef.current = false;
    startRef.current = Date.now();
    submittedRef.current = false;
  };

  // Solo AI turn automation
  useEffect(() => {
    if (mode !== 'ai' || winnerSlot || localState.turn !== 2) return;
    const timer = setTimeout(() => {
      const move = pickAiUnoMove(localState, 2);
      if (move.type === 'draw') {
        const next = applyUnoDraw(localState, 2);
        if (next) setLocalState(next);
      } else {
        const res = applyUnoPlay(localState, 2, move.cardId, move.chosenColor);
        if (!('error' in res)) {
          setLocalState(res.nextState);
          if (res.winner) {
            setWinnerSlot(res.winner);
            if (!submittedRef.current) {
              submittedRef.current = true;
              const dur = Math.max(4, Math.round((Date.now() - startRef.current) / 1000));
              onComplete({
                score: 120,
                durationSec: dur,
                difficulty: 'Medium',
                outcome: 'loss',
              });
            }
          }
        }
      }
    }, 850);
    return () => clearTimeout(timer);
  }, [mode, localState, winnerSlot, onComplete]);

  const mySlot =
    mode === 'online'
      ? room?.players.find((p) => p.userId === user?.id)?.slot ?? 1
      : 1;

  const onlineState =
    mode === 'online' && room?.state ? (room.state as OnlineUnoClientState) : null;

  const topCard = onlineState
    ? onlineState.topCard
    : localState.discard[localState.discard.length - 1];
  const activeColor = onlineState ? onlineState.activeColor : localState.activeColor;
  const turn = onlineState ? onlineState.turn : localState.turn;
  const rawHand = onlineState ? onlineState.myHand : localState.hands[1];
  const myHand = useMemo(() => {
    if (!sortByColor) return rawHand;
    return [...rawHand].sort((a, b) => {
      const colDiff = COLOR_SORT_ORDER[a.color] - COLOR_SORT_ORDER[b.color];
      if (colDiff !== 0) return colDiff;
      return (VALUE_SORT_ORDER[a.value] ?? 99) - (VALUE_SORT_ORDER[b.value] ?? 99);
    });
  }, [rawHand, sortByColor]);

  const opponentCardCount = onlineState
    ? onlineState.opponentCardCount
    : localState.hands[2].length;
  const deckCount = onlineState ? onlineState.deckCount : localState.deck.length;
  const lastAction = onlineState ? onlineState.lastAction : localState.lastAction;
  const unoCalledMap = onlineState ? onlineState.unoCalled : localState.unoCalled;

  // Keep a small visible stack under the top card for physical pile depth
  useEffect(() => {
    if (!topCard) return;
    setRecentHistory((prev) => {
      if (prev[prev.length - 1]?.id === topCard.id) return prev;
      return [...prev.slice(-2), topCard];
    });
  }, [topCard]);

  // Action burst banner + MomentSubtitle callouts + Moment SFX
  useEffect(() => {
    if (!lastAction || lastAction === prevActionRef.current) return;
    prevActionRef.current = lastAction;

    if (drewWithPlayableRef.current) {
      drewWithPlayableRef.current = false;
      soundFx.cardDraw();
      setTimeout(() => soundFx.badMove(), 85);
      pushMoment(
        'BAD MOVE! PLAYABLE CARD HELD',
        'You drew from the pile even though a legal card was already highlighted in hand!',
        'danger'
      );
      return;
    }

    const u = lastAction.toUpperCase();
    const byMe = u.startsWith('YOU ') || u.startsWith(`PLAYER ${mySlot} `);

    if (u.includes('SHOUTED UNO') || u.includes('UNO!')) {
      soundFx.unoShout();
    } else if (u.includes('+4')) {
      soundFx.cardAction('wild4');
      setTimeout(() => (byMe ? soundFx.brilliantMove() : soundFx.badMove()), 110);
    } else if (u.includes('+2')) {
      soundFx.cardAction('draw2');
      setTimeout(() => (byMe ? soundFx.goodMove() : soundFx.badMove()), 110);
    } else if (u.includes('SKIP')) {
      soundFx.cardAction('skip');
      if (byMe) setTimeout(() => soundFx.goodMove(), 95);
    } else if (u.includes('REVERSE')) {
      soundFx.cardAction('reverse');
      if (byMe) setTimeout(() => soundFx.goodMove(), 95);
    } else if (u.includes('WILD')) {
      soundFx.cardAction('wild');
      if (byMe) setTimeout(() => soundFx.goodMove(), 95);
    } else if (u.includes('DREW')) {
      soundFx.cardDraw();
    } else {
      soundFx.cardPlay();
    }

    const classified = classifyUnoMoment(lastAction, mySlot);
    if (classified) {
      pushMoment(classified.headline, classified.subtitle, classified.tone);
    }

    const burst = detectActionBurst(lastAction);
    if (!burst) return;
    const id = Date.now();
    setBurstBanner({ id, ...burst });
    const t = setTimeout(() => {
      setBurstBanner((cur) => (cur?.id === id ? null : cur));
    }, 1550);
    return () => clearTimeout(t);
  }, [lastAction, mySlot, pushMoment]);

  // Victory / End Moment
  useEffect(() => {
    if (winnerSlot === 1) {
      soundFx.win();
      pushMoment('UNO VICTORY!', 'Empty hand — clean card management wins the round!', 'great');
    } else if (winnerSlot === 2) {
      soundFx.lose();
      pushMoment('CHALLENGER WINS', 'Computer emptied its hand first — deal again!', 'danger');
    }
  }, [winnerSlot, pushMoment]);

  const isMyTurn =
    mode === 'online'
      ? room?.status === 'playing' && turn === mySlot
      : !winnerSlot && turn === 1;

  const playableIds = useMemo(() => {
    if (!isMyTurn || !topCard) return new Set<string>();
    return new Set(myHand.filter((c) => canPlayUnoCard(c, topCard, activeColor)).map((c) => c.id));
  }, [isMyTurn, myHand, topCard, activeColor]);

  const mustDraw = isMyTurn && playableIds.size === 0;

  const executePlay = (cardId: string, chosenColor?: UnoActiveColor) => {
    if (mode === 'online') {
      if (!room || !socket) return;
      socket.emit('game:move', {
        code: room.code,
        move: { action: 'play', cardId, chosenColor },
      });
      return;
    }

    const res = applyUnoPlay(localState, 1, cardId, chosenColor);
    if ('error' in res) return;
    setLocalState(res.nextState);
    if (res.winner) {
      setWinnerSlot(res.winner);
      if (!submittedRef.current) {
        submittedRef.current = true;
        const dur = Math.max(4, Math.round((Date.now() - startRef.current) / 1000));
        const bonus = 500 + opponentCardCount * 40;
        onComplete({ score: bonus, durationSec: dur, difficulty: 'Medium', outcome: 'win' });
      }
    }
  };

  const handleCardClick = (card: UnoCard) => {
    if (!isMyTurn || !canPlayUnoCard(card, topCard, activeColor)) return;
    if (card.color === 'wild') {
      setPendingWildCard(card);
    } else {
      executePlay(card.id);
    }
  };

  const handleDraw = () => {
    if (!isMyTurn) return;
    if (playableIds.size > 0) {
      drewWithPlayableRef.current = true;
    }
    if (mode === 'online') {
      if (!room || !socket) return;
      socket.emit('game:move', { code: room.code, move: { action: 'draw' } });
      return;
    }
    const next = applyUnoDraw(localState, 1);
    if (next) setLocalState(next);
  };

  const handleShoutUno = () => {
    if (myHand.length > 2) return;
    if (mode === 'online' && room && socket) {
      socket.emit('game:move', { code: room.code, move: { action: 'uno' } });
    } else {
      setLocalState((prev) => ({
        ...prev,
        unoCalled: { ...prev.unoCalled, 1: true },
        lastAction: 'You shouted UNO!',
      }));
    }
  };

  const colorTheme = ACTIVE_COLOR_RING[activeColor];
  const oppSlot: 1 | 2 = mySlot === 1 ? 2 : 1;

  return (
    <div className="space-y-5">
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
            <RotateCcw className="w-3.5 h-3.5" /> Deal New Hand
          </button>
        )}
      </div>

      {mode === 'online' && (
        <MultiplayerLobby
          gameSlug="uno-cards"
          initialRoomCode={initialRoomCode}
          room={room}
          onRoomChange={setRoom}
        />
      )}

      {/* Authentic Tabletop Arena */}
      <div
        className="relative rounded-2xl border border-white/15 overflow-hidden p-5 sm:p-6 space-y-6 shadow-2xl"
        style={{
          background:
            'radial-gradient(circle at 50% 42%, #132A4A 0%, #091529 58%, #050914 100%)',
        }}
      >
        {/* Dramatic Action Burst Overlay */}
        <AnimatePresence>
          {burstBanner && (
            <motion.div
              key={burstBanner.id}
              initial={{ scale: 0.4, opacity: 0, rotate: -10 }}
              animate={{ scale: 1.08, opacity: 1, rotate: -3 }}
              exit={{ scale: 1.35, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 420, damping: 22 }}
              className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 z-30 flex justify-center"
            >
              <div
                className={`px-7 py-2.5 rounded-2xl bg-gradient-to-r ${burstBanner.tone} font-display text-2xl sm:text-3xl font-black tracking-wider shadow-[0_12px_36px_rgba(0,0,0,0.65)] border-2 border-white`}
              >
                {burstBanner.text}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Opponent Top Rail */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  !isMyTurn && !winnerSlot ? 'bg-amber-400 animate-pulse' : 'bg-slate-600'
                }`}
              />
              <span className="text-sm font-bold text-white">
                {mode === 'ai'
                  ? 'Computer Challenger'
                  : room?.players.find((p) => p.slot === oppSlot)?.username || 'Friend'}
              </span>
              <span className="text-xs font-mono text-slate-400 tabular-nums">
                · {opponentCardCount} cards
              </span>
              {unoCalledMap[oppSlot] && opponentCardCount === 1 && (
                <span className="text-xs font-black text-amber-400 tracking-wide">UNO!</span>
              )}
            </div>
            <p className="text-xs text-slate-300/90">{lastAction}</p>
          </div>

          {/* Fanned Opponent Card Backs */}
          <div className="flex items-center justify-end pr-2">
            {Array.from({ length: Math.min(8, opponentCardCount) }).map((_, i, arr) => {
              const mid = (arr.length - 1) / 2;
              const deg = (i - mid) * 5;
              return (
                <div
                  key={i}
                  style={{
                    transform: `rotate(${deg}deg)`,
                    marginLeft: i === 0 ? 0 : -18,
                  }}
                  className="transition-transform"
                >
                  <UnoCardBack size="xs" />
                </div>
              );
            })}
          </div>
        </div>

        {/* Center Felt Play Zone */}
        <div className="relative flex flex-col sm:flex-row items-center justify-center gap-8 sm:gap-12 py-3">
          {/* Draw Deck Stack */}
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={handleDraw}
              disabled={!isMyTurn}
              aria-label="Draw card from UNO deck"
              className={`group relative focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-xl transition-transform ${
                isMyTurn ? 'hover:-translate-y-1.5 cursor-pointer' : 'opacity-65 cursor-not-allowed'
              } ${mustDraw ? 'ring-4 ring-amber-400 animate-pulse' : ''}`}
            >
              {/* Underlying stack depth layers */}
              <div className="absolute -bottom-1.5 -right-1.5 w-28 h-40 rounded-xl bg-slate-800 border-2 border-white/50" />
              <div className="absolute -bottom-0.5 -right-0.5 w-28 h-40 rounded-xl bg-slate-900 border-2 border-white/75" />
              <UnoCardBack size="lg" className="relative z-10" />
            </button>
            <span className="text-[11px] font-mono text-slate-300 tabular-nums">
              {mustDraw ? 'Tap Deck to Draw!' : `Draw Pile · ${deckCount}`}
            </span>
          </div>

          {/* Glowing Active Color Discard Arena */}
          <div className="relative flex flex-col items-center gap-2">
            <div
              className={`relative p-4 rounded-full border-[3px] transition-all duration-300 ${colorTheme.ring} ${colorTheme.glow} bg-black/25`}
            >
              {/* Faint stacked discard history beneath top card */}
              {recentHistory.slice(0, -1).map((histCard, idx) => (
                <div
                  key={histCard.id}
                  style={{
                    transform: `rotate(${idx === 0 ? -9 : 7}deg) scale(0.95)`,
                  }}
                  className="absolute inset-4 opacity-55 pointer-events-none"
                >
                  <AuthenticUnoCard card={histCard} size="lg" />
                </div>
              ))}

              {/* Active Top Card with Spring Throw */}
              <AnimatePresence mode="popLayout">
                {topCard && (
                  <motion.div
                    key={topCard.id}
                    initial={{ scale: 0.72, y: 36, rotate: -14, opacity: 0 }}
                    animate={{ scale: 1, y: 0, rotate: -2, opacity: 1 }}
                    transition={{ type: 'spring', stiffness: 360, damping: 24 }}
                    className="relative z-10"
                  >
                    <AuthenticUnoCard card={topCard} size="lg" />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <span className={`w-3.5 h-3.5 rounded-full border border-white ${colorTheme.bg}`} />
              <span>Active: {colorTheme.label}</span>
            </div>
          </div>

          {/* Turn & Status Indicator Panel */}
          <div className="min-w-[168px] text-center sm:text-left space-y-2">
            <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
              Table Status
            </div>
            <div className="text-sm font-bold text-white">
              {mode === 'online' && room?.status === 'finished'
                ? room.resultSummary
                : winnerSlot
                ? winnerSlot === 1
                  ? 'You Won UNO!'
                  : 'Computer Won UNO!'
                : isMyTurn
                ? 'Your Turn to Play'
                : mode === 'ai'
                ? 'Computer Thinking...'
                : 'Friend’s Turn...'}
            </div>
            {unoCalledMap[mySlot] && myHand.length <= 2 && (
              <div className="inline-flex items-center gap-1 text-xs font-black text-amber-300">
                <Sparkles className="w-3.5 h-3.5" /> UNO! Active
              </div>
            )}
          </div>
        </div>

        {/* Classic 4-Quadrant Wild Color Picker */}
        <AnimatePresence>
          {pendingWildCard && (
            <motion.div
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.92 }}
              className="p-4 rounded-2xl bg-[#060913]/95 border border-white/20 flex flex-wrap items-center justify-between gap-4 shadow-2xl"
            >
              <div>
                <p className="text-sm font-bold text-white">Choose Wild Color</p>
                <p className="text-xs text-slate-400">Pick the color your opponent must match next.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {(
                  [
                    ['red', 'Red', 'bg-red-600 hover:bg-red-500 border-red-300 text-white'],
                    ['blue', 'Blue', 'bg-sky-600 hover:bg-sky-500 border-sky-300 text-white'],
                    ['green', 'Green', 'bg-emerald-600 hover:bg-emerald-500 border-emerald-300 text-white'],
                    ['yellow', 'Yellow', 'bg-amber-400 hover:bg-amber-300 border-amber-100 text-slate-950'],
                  ] as const
                ).map(([col, label, cls]) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => {
                      const cardId = pendingWildCard.id;
                      setPendingWildCard(null);
                      executePlay(cardId, col);
                    }}
                    className={`px-4 py-2 rounded-xl text-xs font-extrabold border-2 shadow-md transition-transform hover:scale-105 ${cls}`}
                  >
                    {label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setPendingWildCard(null)}
                  className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-slate-300"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Live Moment Subtitle Bar */}
        <MomentSubtitleBar
          moment={moment}
          fallback="Match the top color, number, or drop an Action card — shout UNO on 1 card left!"
        />

        {/* Bottom Player Curved Fanned Hand */}
        <div className="space-y-4 border-t border-white/10 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-bold text-white">
              Your Hand ({myHand.length} cards)
              {isMyTurn && playableIds.size > 0 && (
                <span className="text-emerald-400 font-normal ml-2">
                  · {playableIds.size} playable highlighted
                </span>
              )}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSortByColor((s) => !s)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border flex items-center gap-1.5 transition-colors ${
                  sortByColor
                    ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                    : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                {sortByColor ? 'Sorted by Color' : 'Sort Hand'}
              </button>

              {myHand.length <= 2 && !winnerSlot && (
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.06 }}
                  whileTap={{ scale: 0.94 }}
                  onClick={handleShoutUno}
                  className={`px-4 py-1.5 rounded-xl text-xs font-black tracking-wide flex items-center gap-1.5 shadow-lg ${
                    unoCalledMap[mySlot]
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-gradient-to-r from-amber-400 to-rose-500 text-slate-950 animate-pulse'
                  }`}
                >
                  <Megaphone className="w-3.5 h-3.5" />
                  {unoCalledMap[mySlot] ? 'UNO SHOUTED!' : 'SHOUT UNO!'}
                </motion.button>
              )}
            </div>
          </div>

          <div className="flex items-end justify-center flex-wrap sm:flex-nowrap overflow-x-auto pt-6 pb-4 px-4 min-h-[146px]">
            <AnimatePresence initial={false}>
              {myHand.map((card, idx) => {
                const playable = playableIds.has(card.id);
                const total = myHand.length;
                const mid = (total - 1) / 2;
                const offset = idx - mid;
                const maxFanDeg = total > 10 ? 2.2 : 3.5;
                const angle = offset * maxFanDeg;
                const archY = Math.abs(offset) * Math.abs(offset) * (total > 9 ? 0.55 : 0.9);

                return (
                  <motion.button
                    key={card.id}
                    layout
                    type="button"
                    disabled={!playable}
                    onClick={() => handleCardClick(card)}
                    initial={{ opacity: 0, y: 24, scale: 0.8 }}
                    animate={{
                      opacity: playable ? 1 : 0.48,
                      y: playable ? archY - 6 : archY + 4,
                      rotate: angle,
                      scale: 1,
                    }}
                    exit={{ opacity: 0, y: -48, scale: 0.75 }}
                    whileHover={playable ? { y: archY - 22, scale: 1.08, rotate: 0, zIndex: 40 } : undefined}
                    whileTap={playable ? { scale: 0.96 } : undefined}
                    transition={{ type: 'spring', stiffness: 360, damping: 24 }}
                    style={{
                      marginLeft: idx === 0 ? 0 : total > 10 ? -24 : -14,
                    }}
                    className={`relative shrink-0 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                      playable
                        ? 'cursor-pointer ring-2 ring-white/80 hover:ring-amber-300 z-10'
                        : 'cursor-not-allowed'
                    }`}
                  >
                    <AuthenticUnoCard card={card} size="sm" />
                  </motion.button>
                );
              })}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
};
