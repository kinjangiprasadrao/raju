import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { RotateCcw } from 'lucide-react';
import { GameComponentProps } from './types';
import { MultiplayerLobby, RoomView } from '../components/MultiplayerLobby';
import { GameMoment, MomentSubtitleBar, MomentTone } from '../components/MomentSubtitle';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { soundFx } from '../lib/sound';

type Choice = 'rock' | 'paper' | 'scissors';

const CHOICES: { id: Choice; label: string; keyHint: string; beats: Choice }[] = [
  { id: 'rock', label: 'Rock', keyHint: '1', beats: 'scissors' },
  { id: 'paper', label: 'Paper', keyHint: '2', beats: 'rock' },
  { id: 'scissors', label: 'Scissors', keyHint: '3', beats: 'paper' },
];

const HandSvg: React.FC<{ choice: Choice; className?: string }> = ({
  choice,
  className = 'w-14 h-14 mx-auto',
}) => {
  if (choice === 'rock') {
    return (
      <svg viewBox="0 0 64 64" className={className}>
        <circle cx="32" cy="34" r="20" fill="#7C3AED" opacity="0.18" />
        <rect
          x="15"
          y="20"
          width="34"
          height="28"
          rx="11"
          fill="#4C1D95"
          stroke="#A78BFA"
          strokeWidth="2.5"
        />
        <line x1="23" y1="20" x2="23" y2="33" stroke="#C4B5FD" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="32" y1="19" x2="32" y2="33" stroke="#C4B5FD" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="41" y1="21" x2="41" y2="33" stroke="#C4B5FD" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M16 36 C24 32, 34 33, 38 42" fill="none" stroke="#DDD6FE" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (choice === 'paper') {
    return (
      <svg viewBox="0 0 64 64" className={className}>
        <circle cx="32" cy="34" r="20" fill="#3B82F6" opacity="0.18" />
        <path
          d="M20 50 V20 a3 3 0 0 1 6 0 V32 V14 a3 3 0 0 1 6 0 V32 V16 a3 3 0 0 1 6 0 V32 V21 a3 3 0 0 1 6 0 V42 C44 50 38 54 32 54 C24 54 20 50 20 50 Z"
          fill="#1E3A8A"
          stroke="#60A5FA"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 64" className={className}>
      <circle cx="32" cy="34" r="20" fill="#10B981" opacity="0.18" />
      <path
        d="M20 48 V34 C20 30 24 28 24 28 L19 13 a3 3 0 0 1 6 -2 L32 28 L39 11 a3 3 0 0 1 6 2 L40 28 C44 30 46 34 46 40 C46 49 39 54 32 54 C24 54 20 48 20 48 Z"
        fill="#065F46"
        stroke="#34D399"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export const RockPaperScissorsGame: React.FC<GameComponentProps> = ({
  onComplete,
  initialRoomCode,
  initialMode,
}) => {
  const { user } = useAuth();
  const { socket } = useSocket();

  const [mode, setMode] = useState<'ai' | 'online'>(
    initialRoomCode || initialMode === 'friends' ? 'online' : 'ai'
  );
  const [scores, setScores] = useState<[number, number]>([0, 0]);
  const [round, setRound] = useState(1);
  const [shaking, setShaking] = useState(false);
  const [clashText, setClashText] = useState<string>('Choose your move!');
  const [lastArena, setLastArena] = useState<{ you: Choice; opp: Choice; result: 'win' | 'loss' | 'draw' } | null>(null);
  const [history, setHistory] = useState<
    { round: number; you: Choice; opp: Choice; result: 'win' | 'loss' | 'draw' }[]
  >([]);
  const [matchOver, setMatchOver] = useState<'win' | 'loss' | null>(null);
  const [room, setRoom] = useState<RoomView | null>(null);
  const [winStreak, setWinStreak] = useState(0);
  const [moment, setMoment] = useState<GameMoment | null>(null);
  const startTimeRef = useRef(Date.now());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const momentIdRef = useRef(1);
  const prevOnlineRoundRef = useRef<string>('');
  const lossStreakRef = useRef(0);

  const pushMoment = useCallback(
    (headline: string, subtitle: string, tone: MomentTone = 'good') => {
      momentIdRef.current += 1;
      setMoment({ id: momentIdRef.current, headline, subtitle, tone });
    },
    []
  );

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const resetSolo = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setScores([0, 0]);
    setRound(1);
    setShaking(false);
    setClashText('Choose your move!');
    setLastArena(null);
    setHistory([]);
    setMatchOver(null);
    setWinStreak(0);
    setMoment(null);
    prevOnlineRoundRef.current = '';
    lossStreakRef.current = 0;
    startTimeRef.current = Date.now();
  };

  const playSoloRound = useCallback(
    (choice: Choice) => {
      if (matchOver || shaking) return;
      setShaking(true);
      setClashText('Rock... Paper... Scissors!');
      soundFx.rpsCountdown();

      timerRef.current = setTimeout(() => {
        const pool: Choice[] = ['rock', 'paper', 'scissors'];
        const opp = pool[Math.floor(Math.random() * 3)];

        let result: 'win' | 'loss' | 'draw' = 'draw';
        let nextScores: [number, number] = [...scores] as [number, number];

        if (choice !== opp) {
          const meta = CHOICES.find((c) => c.id === choice)!;
          if (meta.beats === opp) {
            result = 'win';
            nextScores = [scores[0] + 1, scores[1]];
            setClashText(`You Win the Round! (${choice.toUpperCase()} beats ${opp.toUpperCase()})`);
          } else {
            result = 'loss';
            nextScores = [scores[0], scores[1] + 1];
            setClashText(`Computer Wins Round! (${opp.toUpperCase()} beats ${choice.toUpperCase()})`);
          }
        } else {
          setClashText(`Draw! Both chose ${choice.toUpperCase()}`);
        }

        let nextStreak = winStreak;
        if (result === 'win') {
          nextStreak = winStreak + 1;
        } else if (result === 'loss') {
          nextStreak = 0;
        }
        setWinStreak(nextStreak);

        setShaking(false);
        setLastArena({ you: choice, opp, result });
        setScores(nextScores);
        setHistory((prev) => [{ round, you: choice, opp, result }, ...prev]);

        if (nextScores[0] >= 3 || nextScores[1] >= 3) {
          const won = nextScores[0] >= 3;
          setMatchOver(won ? 'win' : 'loss');
          if (won) soundFx.win();
          else soundFx.lose();

          pushMoment(
            won ? 'MATCH VICTORY!' : 'SERIES LOST',
            won
              ? `Closed out the Best-of-5 duel ${nextScores[0]}–${nextScores[1]}!`
              : `Computer took the series ${nextScores[0]}–${nextScores[1]} — run it back!`,
            won ? 'great' : 'danger'
          );

          const durationSec = Math.max(3, Math.round((Date.now() - startTimeRef.current) / 1000));
          onComplete({
            score: won ? 300 + (3 - nextScores[1]) * 75 : 80 + nextScores[0] * 30,
            durationSec,
            difficulty: 'Best of 5',
            outcome: won ? 'win' : 'loss',
          });
        } else {
          soundFx.rpsClash(result);
          if (result === 'win') {
            lossStreakRef.current = 0;
            setTimeout(() => (nextStreak >= 2 ? soundFx.brilliantMove() : soundFx.goodMove()), 95);
            pushMoment(
              nextStreak >= 2 ? `BRILLIANT! ${nextStreak}X WIN STREAK` : 'GOOD READ! ROUND WON',
              `${choice.toUpperCase()} crushed ${opp.toUpperCase()} cleanly!`,
              nextStreak >= 2 ? 'great' : 'good'
            );
          } else if (result === 'draw') {
            pushMoment(
              'MIRROR CLASH!',
              `Deadlocked on ${choice.toUpperCase()} — throw again!`,
              'info'
            );
          } else {
            lossStreakRef.current += 1;
            setTimeout(
              () => (lossStreakRef.current >= 2 ? soundFx.blunder() : soundFx.badMove()),
              95
            );
            pushMoment(
              lossStreakRef.current >= 2
                ? `BAD STREAK! ${lossStreakRef.current}X COUNTERED`
                : 'BAD READ! COUNTERED',
              `${opp.toUpperCase()} beat ${choice.toUpperCase()} — switch up your pattern!`,
              'danger'
            );
          }
          setRound((r) => r + 1);
        }
      }, 420);
    },
    [matchOver, shaking, scores, round, winStreak, onComplete, pushMoment]
  );

  const playOnlineChoice = useCallback(
    (choice: Choice) => {
      if (!room || room.status !== 'playing' || !socket) return;
      soundFx.move();
      socket.emit('game:move', { code: room.code, move: { choice } });
    },
    [room, socket]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const map: Record<string, Choice> = { '1': 'rock', '2': 'paper', '3': 'scissors' };
      const c = map[e.key];
      if (!c) return;
      if (mode === 'ai') playSoloRound(c);
      else playOnlineChoice(c);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, playSoloRound, playOnlineChoice]);

  const onlineRps =
    mode === 'online' && room
      ? (room.state as {
          round: number;
          scores: [number, number];
          hasPicked: { 1: boolean; 2: boolean };
          myPick: string | null;
          lastRound: { p1Pick: string; p2Pick: string; winnerSlot: 0 | 1 | 2 } | null;
        })
      : null;

  const mySlot = room?.players.find((p) => p.userId === user?.id)?.slot;

  // Online round moment callouts
  useEffect(() => {
    if (mode !== 'online' || !onlineRps?.lastRound) return;
    const lr = onlineRps.lastRound;
    const key = `${onlineRps.round}-${lr.p1Pick}-${lr.p2Pick}-${lr.winnerSlot}`;
    if (key === prevOnlineRoundRef.current) return;
    prevOnlineRoundRef.current = key;

    if (lr.winnerSlot === 0) {
      soundFx.rpsClash('draw');
      pushMoment('MIRROR CLASH!', `Both locked ${lr.p1Pick.toUpperCase()} — tie round!`, 'info');
    } else if (lr.winnerSlot === mySlot) {
      lossStreakRef.current = 0;
      soundFx.rpsClash('win');
      setTimeout(() => soundFx.goodMove(), 95);
      pushMoment(
        'GOOD READ! ROUND WON',
        `Outguessed your friend (${lr.p1Pick.toUpperCase()} vs ${lr.p2Pick.toUpperCase()})!`,
        'great'
      );
    } else {
      lossStreakRef.current += 1;
      soundFx.rpsClash('loss');
      setTimeout(
        () => (lossStreakRef.current >= 2 ? soundFx.blunder() : soundFx.badMove()),
        95
      );
      pushMoment(
        lossStreakRef.current >= 2 ? 'BAD STREAK! COUNTERED' : 'BAD READ! COUNTERED',
        `Friend took the round (${lr.p1Pick.toUpperCase()} vs ${lr.p2Pick.toUpperCase()}).`,
        'danger'
      );
    }
  }, [mode, onlineRps?.round, onlineRps?.lastRound, mySlot, pushMoment]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#060913] border border-white/10">
          <button
            onClick={() => {
              setMode('ai');
              resetSolo();
            }}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              mode === 'ai' ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Play Solo – Computer
          </button>
          <button
            onClick={() => setMode('online')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              mode === 'online' ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Play With Friends (Code / Link)
          </button>
        </div>

        {mode === 'ai' && (
          <button
            onClick={resetSolo}
            className="px-3.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-semibold text-white flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            New Match
          </button>
        )}
      </div>

      {mode === 'online' && (
        <MultiplayerLobby
          gameSlug="rock-paper-scissors"
          initialRoomCode={initialRoomCode}
          room={room}
          onRoomChange={setRoom}
        />
      )}

      {/* Animated Showdown Arena */}
      <div className="grid grid-cols-3 items-center px-6 py-5 rounded-2xl bg-[#060913] border border-white/10 text-center tabular-nums">
        <div className="space-y-2">
          <p className="text-xs text-slate-400">
            {mode === 'online' ? room?.players.find((p) => p.slot === 1)?.username || 'Player 1' : 'You'}
          </p>
          <p className="text-3xl font-mono font-bold text-violet-400">
            {onlineRps ? onlineRps.scores[0] : scores[0]}
          </p>
          {mode === 'ai' && (
            <motion.div
              animate={shaking ? { y: [-10, 8, -10, 8, 0] } : { scale: [0.85, 1] }}
              transition={{ duration: 0.36 }}
              className="pt-1"
            >
              <HandSvg
                choice={shaking ? 'rock' : lastArena?.you || 'rock'}
                className="w-12 h-12 mx-auto"
              />
            </motion.div>
          )}
        </div>

        <div className="space-y-1">
          <p className="text-xs text-slate-400">
            Round {onlineRps ? onlineRps.round : round}
            {mode === 'ai' && winStreak >= 2 ? ` · ${winStreak}x Streak` : ''}
          </p>
          <p className="text-sm font-bold text-white">
            {mode === 'ai' ? clashText : 'First to 3 wins'}
          </p>
        </div>

        <div className="space-y-2">
          <p className="text-xs text-slate-400">
            {mode === 'online'
              ? room?.players.find((p) => p.slot === 2)?.username || 'Player 2'
              : 'Computer'}
          </p>
          <p className="text-3xl font-mono font-bold text-blue-400">
            {onlineRps ? onlineRps.scores[1] : scores[1]}
          </p>
          {mode === 'ai' && (
            <motion.div
              animate={shaking ? { y: [-10, 8, -10, 8, 0] } : { scale: [0.85, 1] }}
              transition={{ duration: 0.36 }}
              className="pt-1 -scale-x-100"
            >
              <HandSvg
                choice={shaking ? 'rock' : lastArena?.opp || 'rock'}
                className="w-12 h-12 mx-auto"
              />
            </motion.div>
          )}
        </div>
      </div>

      {/* Live Moment Subtitle Bar */}
      <MomentSubtitleBar
        moment={moment}
        fallback="Best of 5 showdown — read your opponent and lock [1] Rock, [2] Paper, or [3] Scissors!"
      />

      {/* Choice Cards */}
      <div className="grid grid-cols-3 gap-4">
        {CHOICES.map((c) => {
          const onlinePicked = Boolean(onlineRps?.myPick);
          const selectedOnline = onlineRps?.myPick === c.id;
          const disabled =
            mode === 'ai'
              ? Boolean(matchOver) || shaking
              : !room || room.status !== 'playing' || onlinePicked;

          return (
            <motion.button
              key={c.id}
              whileHover={!disabled ? { y: -4 } : undefined}
              whileTap={!disabled ? { scale: 0.96 } : undefined}
              onClick={() => (mode === 'ai' ? playSoloRound(c.id) : playOnlineChoice(c.id))}
              disabled={disabled}
              className={`p-5 rounded-xl border text-center transition-colors disabled:opacity-50 space-y-2 ${
                selectedOnline
                  ? 'bg-violet-600/25 border-violet-400 text-white'
                  : 'bg-[#060913] border-white/10 hover:border-violet-500/50 text-white'
              }`}
            >
              <HandSvg choice={c.id} />
              <div className="text-base font-display font-bold">{c.label}</div>
              <div className="text-xs text-slate-400">Key [{c.keyHint}]</div>
            </motion.button>
          );
        })}
      </div>

      {mode === 'online' && onlineRps && room?.status === 'playing' && (
        <div className="text-center text-xs text-slate-400">
          {onlineRps.myPick
            ? `You locked ${onlineRps.myPick.toUpperCase()}. Waiting for friend...`
            : mySlot && onlineRps.hasPicked[mySlot === 1 ? 2 : 1]
            ? 'Your friend has locked their choice — pick yours!'
            : 'Choose Rock, Paper, or Scissors.'}
        </div>
      )}

      {mode === 'online' && onlineRps?.lastRound && (
        <div className="p-3.5 rounded-xl bg-[#060913] border border-white/10 text-xs text-center text-slate-200">
          Last Round: P1 chose <strong className="uppercase">{onlineRps.lastRound.p1Pick}</strong> · P2
          chose <strong className="uppercase">{onlineRps.lastRound.p2Pick}</strong> —{' '}
          <span className="text-violet-300 font-semibold">
            {onlineRps.lastRound.winnerSlot === 0
              ? 'Draw'
              : `Player ${onlineRps.lastRound.winnerSlot} won the round`}
          </span>
        </div>
      )}

      {mode === 'ai' && matchOver && (
        <div className="p-4 rounded-xl bg-violet-600/20 border border-violet-500/40 flex items-center justify-between">
          <span className="text-sm font-semibold text-white">
            {matchOver === 'win'
              ? `Victory! You won ${scores[0]}–${scores[1]}.`
              : `Match Lost (${scores[0]}–${scores[1]}).`}
          </span>
          <button
            onClick={resetSolo}
            className="px-4 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white"
          >
            Play Again
          </button>
        </div>
      )}

      {mode === 'ai' && history.length > 0 && (
        <div className="rounded-xl border border-white/10 bg-[#060913] divide-y divide-white/10">
          {history.map((h) => (
            <div
              key={h.round}
              className="px-4 py-2.5 flex items-center justify-between text-xs tabular-nums"
            >
              <span className="text-slate-400">Round {h.round}</span>
              <span className="text-slate-200 capitalize">
                You: {h.you} · Computer: {h.opp}
              </span>
              <span
                className={
                  h.result === 'win'
                    ? 'text-emerald-400 font-semibold'
                    : h.result === 'loss'
                    ? 'text-rose-400 font-semibold'
                    : 'text-slate-400'
                }
              >
                {h.result.toUpperCase()}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
