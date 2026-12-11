import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { RotateCcw } from 'lucide-react';
import { GameComponentProps } from './types';
import { MultiplayerLobby, RoomView } from '../components/MultiplayerLobby';
import { GameMoment, MomentSubtitleBar, MomentTone } from '../components/MomentSubtitle';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { soundFx } from '../lib/sound';

type Cell = null | 'X' | 'O';
type Mode = 'ai' | 'local' | 'online';
type Difficulty = 'Easy' | 'Medium' | 'Hard';

const LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

function evaluateBoard(board: Cell[]) {
  for (const line of LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line };
    }
  }
  if (board.every((c) => c !== null)) return { winner: 'DRAW' as const, line: null };
  return null;
}

function minimax(board: Cell[], isMax: boolean, depth: number): number {
  const res = evaluateBoard(board);
  if (res) {
    if (res.winner === 'O') return 10 - depth;
    if (res.winner === 'X') return depth - 10;
    return 0;
  }
  if (isMax) {
    let best = -Infinity;
    for (let i = 0; i < 9; i++) {
      if (!board[i]) {
        board[i] = 'O';
        best = Math.max(best, minimax(board, false, depth + 1));
        board[i] = null;
      }
    }
    return best;
  } else {
    let best = Infinity;
    for (let i = 0; i < 9; i++) {
      if (!board[i]) {
        board[i] = 'X';
        best = Math.min(best, minimax(board, true, depth + 1));
        board[i] = null;
      }
    }
    return best;
  }
}

function pickAiMove(board: Cell[], difficulty: Difficulty): number {
  const open = board.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
  if (open.length === 0) return -1;

  if (difficulty === 'Easy') {
    return open[Math.floor(Math.random() * open.length)];
  }
  if (difficulty === 'Medium' && Math.random() < 0.4) {
    return open[Math.floor(Math.random() * open.length)];
  }

  let bestScore = -Infinity;
  let move = open[0];
  for (const idx of open) {
    board[idx] = 'O';
    const score = minimax(board, false, 0);
    board[idx] = null;
    if (score > bestScore) {
      bestScore = score;
      move = idx;
    }
  }
  return move;
}

function lineToSvgCoords(line: number[]): { x1: number; y1: number; x2: number; y2: number } {
  const center = (idx: number) => ({
    x: (idx % 3) * 100 + 50,
    y: Math.floor(idx / 3) * 100 + 50,
  });
  const a = center(line[0]);
  const c = center(line[2]);
  return { x1: a.x, y1: a.y, x2: c.x, y2: c.y };
}

export const TicTacToeGame: React.FC<GameComponentProps> = ({
  onComplete,
  initialRoomCode,
  initialMode,
}) => {
  const { user } = useAuth();
  const { socket } = useSocket();

  const [mode, setMode] = useState<Mode>(
    initialRoomCode || initialMode === 'friends' ? 'online' : 'ai'
  );
  const [difficulty, setDifficulty] = useState<Difficulty>('Medium');
  const [board, setBoard] = useState<Cell[]>(Array(9).fill(null));
  const [turn, setTurn] = useState<'X' | 'O'>('X');
  const [winInfo, setWinInfo] = useState<{ winner: 'X' | 'O' | 'DRAW'; line: number[] | null } | null>(
    null
  );
  const [sessionStats, setSessionStats] = useState({ wins: 0, draws: 0, losses: 0 });
  const [room, setRoom] = useState<RoomView | null>(null);
  const [moment, setMoment] = useState<GameMoment | null>(null);
  const startTimeRef = useRef<number>(Date.now());
  const submittedRef = useRef(false);
  const momentIdRef = useRef(1);
  const prevBoardRef = useRef<Cell[]>(Array(9).fill(null));

  const pushMoment = useCallback(
    (headline: string, subtitle: string, tone: MomentTone = 'good') => {
      momentIdRef.current += 1;
      setMoment({ id: momentIdRef.current, headline, subtitle, tone });
    },
    []
  );

  const resetLocal = () => {
    const empty = Array(9).fill(null);
    setBoard(empty);
    prevBoardRef.current = empty;
    setTurn('X');
    setWinInfo(null);
    setMoment(null);
    startTimeRef.current = Date.now();
    submittedRef.current = false;
  };

  useEffect(() => {
    if (mode !== 'ai' || turn !== 'O' || winInfo) return;
    const timer = setTimeout(() => {
      const next = [...board];
      const idx = pickAiMove(next, difficulty);
      if (idx >= 0) {
        next[idx] = 'O';
        soundFx.move();
        setBoard(next);
        const res = evaluateBoard(next);
        if (res) {
          setWinInfo(res);
          const durationSec = Math.max(2, Math.round((Date.now() - startTimeRef.current) / 1000));
          if (res.winner === 'O') {
            soundFx.lose();
            setSessionStats((s) => ({ ...s, losses: s.losses + 1 }));
            if (!submittedRef.current) {
              submittedRef.current = true;
              onComplete({ score: 50, durationSec, difficulty, outcome: 'loss' });
            }
          } else {
            soundFx.score();
            setSessionStats((s) => ({ ...s, draws: s.draws + 1 }));
            if (!submittedRef.current) {
              submittedRef.current = true;
              onComplete({ score: 120, durationSec, difficulty, outcome: 'draw' });
            }
          }
        } else {
          setTurn('X');
        }
      }
    }, 380);
    return () => clearTimeout(timer);
  }, [mode, turn, winInfo, board, difficulty, onComplete]);

  const handleCellClick = (idx: number) => {
    if (mode === 'online') {
      if (!room || room.status !== 'playing' || !socket) return;
      const mySlot = room.players.find((p) => p.userId === user?.id)?.slot;
      const onlineState = room.state as { board: Cell[]; turn: 1 | 2 };
      if (onlineState.turn !== mySlot || onlineState.board[idx] !== null) return;
      soundFx.move();
      socket.emit('game:move', { code: room.code, move: { index: idx } });
      return;
    }

    if (board[idx] || winInfo) return;
    if (mode === 'ai' && turn !== 'X') return;

    const next = [...board];
    next[idx] = turn;
    soundFx.move();
    setBoard(next);

    const res = evaluateBoard(next);
    if (res) {
      setWinInfo(res);
      const durationSec = Math.max(2, Math.round((Date.now() - startTimeRef.current) / 1000));
      if (res.winner === 'DRAW') {
        soundFx.score();
        setSessionStats((s) => ({ ...s, draws: s.draws + 1 }));
        if (!submittedRef.current) {
          submittedRef.current = true;
          onComplete({
            score: 120,
            durationSec,
            difficulty: mode === 'local' ? 'Local 2P' : difficulty,
            outcome: 'draw',
          });
        }
      } else if (mode === 'ai' && res.winner === 'X') {
        soundFx.win();
        const pts = difficulty === 'Hard' ? 400 : difficulty === 'Medium' ? 250 : 150;
        setSessionStats((s) => ({ ...s, wins: s.wins + 1 }));
        if (!submittedRef.current) {
          submittedRef.current = true;
          onComplete({ score: pts, durationSec, difficulty, outcome: 'win' });
        }
      } else if (mode === 'local') {
        soundFx.win();
        setSessionStats((s) => ({ ...s, wins: s.wins + 1 }));
        if (!submittedRef.current) {
          submittedRef.current = true;
          onComplete({
            score: 180,
            durationSec,
            difficulty: 'Local 2P',
            outcome: 'completed',
          });
        }
      }
    } else {
      setTurn(turn === 'X' ? 'O' : 'X');
    }
  };

  const onlineState =
    mode === 'online' && room
      ? (room.state as { board: Cell[]; turn: 1 | 2; winningLine: number[] | null })
      : null;

  const displayBoard = onlineState ? onlineState.board : board;
  const displayWinLine = onlineState ? onlineState.winningLine : winInfo?.line ?? null;
  const mySlot = room?.players.find((p) => p.userId === user?.id)?.slot;

  // Analyze every board transition for tactical Tic-Tac-Toe subtitles (Solo, 2P, and Online)
  useEffect(() => {
    const prev = prevBoardRef.current;
    let movedIdx = -1;
    let moveCount = 0;
    for (let i = 0; i < 9; i++) {
      if (displayBoard[i] !== null) moveCount++;
      if (displayBoard[i] !== prev[i] && displayBoard[i] !== null) movedIdx = i;
    }
    prevBoardRef.current = [...displayBoard];
    if (movedIdx < 0) return;

    const actor = displayBoard[movedIdx]!;
    const rival: 'X' | 'O' = actor === 'X' ? 'O' : 'X';
    const mySymbol: 'X' | 'O' = mode === 'online' ? (mySlot === 2 ? 'O' : 'X') : 'X';
    const isMe = actor === mySymbol;
    const res = evaluateBoard(displayBoard);

    if (res) {
      if (res.winner === 'DRAW') {
        soundFx.moment('info');
        pushMoment('LOCKED STALEMATE', 'Tight defense on both sides — clean draw!', 'info');
      } else {
        const iWon = mode === 'local' ? true : res.winner === mySymbol;
        if (iWon) soundFx.win();
        else soundFx.lose();
        pushMoment(
          iWon ? 'GREAT SHOT! WINNING LINE' : 'OUTFLANKED — LINE COMPLETE',
          `${res.winner} connected three in a row!`,
          iWon ? 'great' : 'danger'
        );
      }
      return;
    }

    // Check if actor missed an immediate winning 3-in-a-row available on prev
    const missedWin = LINES.some((line) => {
      const vals = line.map((i) => prev[i]);
      return vals.filter((v) => v === actor).length === 2 && vals.includes(null);
    });
    if (missedWin) {
      soundFx.blunder();
      pushMoment(
        'BAD MOVE! MISSED WIN',
        `${actor} had a winning 3-in-a-row open and skipped it!`,
        'danger'
      );
      return;
    }

    // Check if this move blocked an immediate rival 3-in-a-row
    const blockedThreat = LINES.some((line) => {
      if (!line.includes(movedIdx)) return false;
      const others = line.filter((i) => i !== movedIdx);
      return prev[others[0]] === rival && prev[others[1]] === rival;
    });

    // Check if actor left an immediate rival winning threat unblocked
    const missedBlock = LINES.some((line) => {
      const vals = line.map((i) => displayBoard[i]);
      return vals.filter((v) => v === rival).length === 2 && vals.includes(null);
    });
    if (!blockedThreat && missedBlock) {
      soundFx.blunder();
      pushMoment(
        'BAD MOVE! MISSED BLOCK',
        `${actor} left ${rival}'s winning line completely wide open!`,
        'danger'
      );
      return;
    }

    if (blockedThreat) {
      soundFx.clutchBlock();
      setTimeout(() => soundFx.goodMove(), 85);
      pushMoment(
        'GOOD MOVE! CLUTCH BLOCK',
        `${actor} shut down an immediate ${rival} winning threat!`,
        'clutch'
      );
      return;
    }

    // Check if this move created a double-threat fork (2+ open winning lines)
    const openThreats = LINES.filter((line) => {
      const vals = line.map((i) => displayBoard[i]);
      return vals.filter((v) => v === actor).length === 2 && vals.includes(null);
    }).length;
    if (openThreats >= 2) {
      soundFx.forkThreat();
      setTimeout(() => soundFx.brilliantMove(), 85);
      pushMoment(
        'BRILLIANT MOVE! DOUBLE FORK',
        `${actor} created two winning threats at once!`,
        isMe ? 'great' : 'danger'
      );
      return;
    }

    if (movedIdx === 4 && moveCount <= 2) {
      soundFx.goodMove();
      pushMoment('GOOD MOVE! CENTER CONTROL', `${actor} claimed the strongest center square.`, 'good');
    } else if (moveCount === 1 && [1, 3, 5, 7].includes(movedIdx)) {
      soundFx.badMove();
      pushMoment(
        'RISKY MOVE! WEAK EDGE',
        `${actor} opened on an edge — center or corners offer stronger lines.`,
        'danger'
      );
    } else if (openThreats === 1) {
      soundFx.goodMove();
      pushMoment('GOOD MOVE! TWO IN A ROW', `${actor} threatens a winning line next turn.`, 'good');
    } else {
      pushMoment('SHARP PLACEMENT', `${actor} took square #${movedIdx + 1}.`, 'info');
    }
  }, [displayBoard, mode, mySlot, pushMoment]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#060913] border border-white/10">
          {(
            [
              ['ai', 'Play Solo – Computer'],
              ['online', 'Play With Friends (Code / Link)'],
              ['local', '2P Pass & Play'],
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
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400">Difficulty:</span>
            {(['Easy', 'Medium', 'Hard'] as Difficulty[]).map((d) => (
              <button
                key={d}
                onClick={() => {
                  setDifficulty(d);
                  resetLocal();
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                  difficulty === d
                    ? 'bg-blue-600/25 border-blue-500 text-blue-200'
                    : 'bg-[#060913] border-white/10 text-slate-400 hover:text-white'
                }`}
              >
                {d}
              </button>
            ))}
          </div>
        )}
      </div>

      {mode === 'online' && (
        <MultiplayerLobby
          gameSlug="tic-tac-toe"
          initialRoomCode={initialRoomCode}
          room={room}
          onRoomChange={setRoom}
        />
      )}

      {/* Status + Score Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 rounded-xl bg-[#060913] border border-white/10 text-xs">
        <div className="font-semibold text-white">
          {mode === 'online' ? (
            !room ? (
              'Create or join a room above to play live.'
            ) : room.status === 'waiting' ? (
              'Waiting for both players to mark ready...'
            ) : room.status === 'finished' ? (
              room.resultSummary
            ) : (
              <span>
                {onlineState?.turn === mySlot
                  ? `Your Turn (${mySlot === 1 ? 'X' : 'O'})`
                  : `Opponent's Turn (${onlineState?.turn === 1 ? 'X' : 'O'})`}
              </span>
            )
          ) : winInfo ? (
            winInfo.winner === 'DRAW' ? (
              'Match Drawn!'
            ) : mode === 'ai' ? (
              winInfo.winner === 'X' ? (
                'You Won!'
              ) : (
                'Computer Won!'
              )
            ) : (
              `Player ${winInfo.winner} Wins!`
            )
          ) : (
            `Current Turn: ${turn}${mode === 'ai' ? (turn === 'X' ? ' (You)' : ' (AI)') : ''}`
          )}
        </div>

        <div className="flex items-center gap-4 tabular-nums text-slate-400">
          {mode !== 'online' && (
            <>
              <span>W: {sessionStats.wins}</span>
              <span>D: {sessionStats.draws}</span>
              <span>L: {sessionStats.losses}</span>
              <button
                onClick={resetLocal}
                className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-white font-semibold flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restart
              </button>
            </>
          )}
        </div>
      </div>

      {/* Live Moment Subtitle Bar */}
      <MomentSubtitleBar
        moment={moment}
        fallback="Claim the center or build a two-way fork to outsmart your rival!"
      />

      {/* 3x3 SVG Stroke-Animated Board */}
      <div className="flex justify-center py-2">
        <div className="relative grid grid-cols-3 gap-3 w-full max-w-[340px] aspect-square p-3 rounded-2xl bg-[#060913] border border-white/10 shadow-2xl">
          {displayBoard.map((cell, idx) => {
            const isWinCell = displayWinLine?.includes(idx);
            return (
              <button
                key={idx}
                onClick={() => handleCellClick(idx)}
                className={`aspect-square rounded-xl border flex items-center justify-center transition-all ${
                  isWinCell
                    ? 'bg-violet-600/25 border-violet-400'
                    : 'bg-[#0C1222] border-white/10 hover:border-white/25'
                }`}
              >
                {cell === 'X' && (
                  <svg viewBox="0 0 64 64" className="w-14 h-14">
                    <motion.line
                      x1="16"
                      y1="16"
                      x2="48"
                      y2="48"
                      stroke="#A78BFA"
                      strokeWidth="7"
                      strokeLinecap="round"
                      initial={{ pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={{ duration: 0.2 }}
                    />
                    <motion.line
                      x1="48"
                      y1="16"
                      x2="16"
                      y2="48"
                      stroke="#A78BFA"
                      strokeWidth="7"
                      strokeLinecap="round"
                      initial={{ pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={{ duration: 0.2, delay: 0.1 }}
                    />
                  </svg>
                )}
                {cell === 'O' && (
                  <svg viewBox="0 0 64 64" className="w-14 h-14">
                    <motion.circle
                      cx="32"
                      cy="32"
                      r="17"
                      fill="none"
                      stroke="#38BDF8"
                      strokeWidth="7"
                      strokeLinecap="round"
                      initial={{ pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={{ duration: 0.28 }}
                    />
                  </svg>
                )}
              </button>
            );
          })}

          {displayWinLine && displayWinLine.length === 3 && (
            <svg
              viewBox="0 0 300 300"
              className="pointer-events-none absolute inset-3 w-[calc(100%-24px)] h-[calc(100%-24px)]"
            >
              {(() => {
                const coords = lineToSvgCoords(displayWinLine);
                return (
                  <motion.line
                    x1={coords.x1}
                    y1={coords.y1}
                    x2={coords.x2}
                    y2={coords.y2}
                    stroke="#FACC15"
                    strokeWidth="8"
                    strokeLinecap="round"
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 0.35 }}
                  />
                );
              })()}
            </svg>
          )}
        </div>
      </div>
    </div>
  );
};
