import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { RotateCcw, Flag, Undo2, Lightbulb, Clock } from 'lucide-react';
import { GameComponentProps } from './types';
import { MultiplayerLobby, RoomView } from '../components/MultiplayerLobby';
import { GameMoment, MomentSubtitleBar, MomentTone } from '../components/MomentSubtitle';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { soundFx } from '../lib/sound';
import {
  ChessColor,
  ChessMove,
  ChessPieceType,
  ChessState,
  createInitialChessState,
  executeChessMove,
  getChessHintMove,
  getLegalChessMoves,
  pickAiChessMove,
} from '../shared/chessEngine';

type Mode = 'ai' | 'online';
type Difficulty = 'Easy' | 'Medium' | 'Hard';

const PIECE_VALUES: Record<ChessPieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const PIECE_NAME: Record<ChessPieceType, string> = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
};

const START_COUNTS: Record<Exclude<ChessPieceType, 'k'>, number> = {
  q: 1,
  r: 2,
  b: 2,
  n: 2,
  p: 8,
};

const BLITZ_START_SEC = 180;

function sqName(idx: number): string {
  const file = String.fromCharCode(97 + (idx % 8));
  const rank = String(8 - Math.floor(idx / 8));
  return `${file}${rank}`;
}

function formatMoveNotation(prev: ChessState, next: ChessState): string {
  if (!next.lastMove) return '';
  const { from, to } = next.lastMove;
  const movedPiece = prev.board[from];
  if (!movedPiece) return `${sqName(from)}-${sqName(to)}`;

  if (movedPiece.type === 'k' && Math.abs(to - from) === 2) {
    return to % 8 === 6 ? 'O-O' : 'O-O-O';
  }
  const captured =
    prev.board[to] !== null || (movedPiece.type === 'p' && to === prev.enPassant);
  const prefix = movedPiece.type === 'p' ? '' : movedPiece.type.toUpperCase();
  const sep = captured ? '×' : '→';
  const checkSuffix = next.inCheck ? '+' : '';
  return `${prefix}${sqName(from)}${sep}${sqName(to)}${checkSuffix}`;
}

function formatClock(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function isSquareAttackedBy(
  board: ChessState['board'],
  targetIdx: number,
  byColor: ChessColor
): boolean {
  const tr = Math.floor(targetIdx / 8);
  const tc = targetIdx % 8;
  const inB = (r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8;

  const pawnDir = byColor === 'w' ? 1 : -1;
  for (const dc of [-1, 1]) {
    const pr = tr + pawnDir;
    const pc = tc + dc;
    if (inB(pr, pc)) {
      const p = board[pr * 8 + pc];
      if (p && p.color === byColor && p.type === 'p') return true;
    }
  }

  for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) {
    const nr = tr + dr;
    const nc = tc + dc;
    if (inB(nr, nc)) {
      const p = board[nr * 8 + nc];
      if (p && p.color === byColor && p.type === 'n') return true;
    }
  }

  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const kr = tr + dr;
      const kc = tc + dc;
      if (inB(kr, kc)) {
        const p = board[kr * 8 + kc];
        if (p && p.color === byColor && p.type === 'k') return true;
      }
    }
  }

  for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    let r = tr + dr;
    let c = tc + dc;
    while (inB(r, c)) {
      const p = board[r * 8 + c];
      if (p) {
        if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  for (const [dr, dc] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    let r = tr + dr;
    let c = tc + dc;
    while (inB(r, c)) {
      const p = board[r * 8 + c];
      if (p) {
        if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  return false;
}

const StauntonPiece: React.FC<{ color: ChessColor; type: ChessPieceType; className?: string }> = ({
  color,
  type,
  className = 'w-9 h-9 sm:w-10 sm:h-10',
}) => {
  const fill = color === 'w' ? '#FFFDF7' : '#1E293B';
  const stroke = color === 'w' ? '#1E293B' : '#E2E8F0';
  const accent = color === 'w' ? '#CBD5E1' : '#64748B';

  return (
    <svg viewBox="0 0 45 45" className={`drop-shadow-[0_2px_3px_rgba(0,0,0,0.45)] ${className}`}>
      {type === 'p' && (
        <path
          d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"
          fill={fill}
          stroke={stroke}
          strokeWidth="2"
          strokeLinecap="round"
        />
      )}
      {type === 'r' && (
        <g fill={fill} stroke={stroke} strokeWidth="2" strokeLinejoin="round">
          <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" />
          <path d="M34 14l-3 3H14l-3-3" />
          <path d="M31 17v12.5H14V17" />
          <path d="M31 29.5l1.5 2.5h-20l1.5-2.5" />
        </g>
      )}
      {type === 'n' && (
        <g fill={fill} stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" />
          <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" />
          <circle cx="15" cy="15.5" r="1.2" fill={stroke} />
        </g>
      )}
      {type === 'b' && (
        <g fill={fill} stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z" />
          <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" />
          <circle cx="22.5" cy="8" r="2.5" />
          <path d="M17.5 26h10M15 30h15" stroke={accent} strokeWidth="1.4" />
        </g>
      )}
      {type === 'q' && (
        <g fill={fill} stroke={stroke} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="6" cy="12" r="2.3" />
          <circle cx="14" cy="9" r="2.3" />
          <circle cx="22.5" cy="8" r="2.3" />
          <circle cx="31" cy="9" r="2.3" />
          <circle cx="39" cy="12" r="2.3" />
          <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-3.5-14-5 13-5-13-3.5 14-7.5-11.5L9 26z" />
          <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" />
        </g>
      )}
      {type === 'k' && (
        <g fill={fill} stroke={stroke} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22.5 11.63V6M20 8h5" />
          <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" />
          <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" />
          <path d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0" stroke={accent} strokeWidth="1.3" />
        </g>
      )}
    </svg>
  );
};

export const ChessBlitzGame: React.FC<GameComponentProps> = ({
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
  const [localState, setLocalState] = useState<ChessState>(() => createInitialChessState());
  const [historyStack, setHistoryStack] = useState<ChessState[]>([]);
  const [moveLog, setMoveLog] = useState<string[]>([]);
  const [clocks, setClocks] = useState<{ w: number; b: number }>({
    w: BLITZ_START_SEC,
    b: BLITZ_START_SEC,
  });
  const [hintMove, setHintMove] = useState<ChessMove | null>(null);
  const [moment, setMoment] = useState<GameMoment | null>(null);

  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [promoPending, setPromoPending] = useState<{ from: number; to: number } | null>(null);
  const [endBanner, setEndBanner] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomView | null>(null);

  const startRef = useRef<number>(Date.now());
  const submittedRef = useRef(false);
  const momentIdRef = useRef(1);
  const prevStateRef = useRef<ChessState | null>(null);

  const pushMoment = useCallback(
    (headline: string, subtitle: string, tone: MomentTone = 'good') => {
      momentIdRef.current += 1;
      setMoment({ id: momentIdRef.current, headline, subtitle, tone });
    },
    []
  );

  const state: ChessState =
    mode === 'online' && room?.state ? (room.state as ChessState) : localState;

  const myColor: ChessColor =
    mode === 'online'
      ? room?.players.find((p) => p.userId === user?.id)?.slot === 2
        ? 'b'
        : 'w'
      : 'w';

  const legalMoves = useMemo(() => getLegalChessMoves(state), [state]);

  const legalTargets = useMemo(() => {
    if (selectedIdx === null) return new Set<number>();
    return new Set(legalMoves.filter((m) => m.from === selectedIdx).map((m) => m.to));
  }, [selectedIdx, legalMoves]);

  // Compute captured pieces and material advantage from remaining pieces
  const materialStats = useMemo(() => {
    const alive: Record<ChessColor, Record<Exclude<ChessPieceType, 'k'>, number>> = {
      w: { q: 0, r: 0, b: 0, n: 0, p: 0 },
      b: { q: 0, r: 0, b: 0, n: 0, p: 0 },
    };
    let wPts = 0;
    let bPts = 0;
    for (const p of state.board) {
      if (!p) continue;
      if (p.type !== 'k') alive[p.color][p.type] += 1;
      if (p.color === 'w') wPts += PIECE_VALUES[p.type];
      else bPts += PIECE_VALUES[p.type];
    }

    const capturedByWhite: ChessPieceType[] = [];
    const capturedByBlack: ChessPieceType[] = [];
    (['q', 'r', 'b', 'n', 'p'] as const).forEach((t) => {
      for (let i = 0; i < Math.max(0, START_COUNTS[t] - alive.b[t]); i++) capturedByWhite.push(t);
      for (let i = 0; i < Math.max(0, START_COUNTS[t] - alive.w[t]); i++) capturedByBlack.push(t);
    });

    return {
      capturedByWhite,
      capturedByBlack,
      advantage: wPts - bPts,
    };
  }, [state.board]);

  const resetLocal = () => {
    const fresh = createInitialChessState();
    setLocalState(fresh);
    setHistoryStack([]);
    setMoveLog([]);
    setClocks({ w: BLITZ_START_SEC, b: BLITZ_START_SEC });
    setHintMove(null);
    setMoment(null);
    prevStateRef.current = fresh;
    setSelectedIdx(null);
    setPromoPending(null);
    setEndBanner(null);
    startRef.current = Date.now();
    submittedRef.current = false;
  };

  // Detect live chess moments across BOTH Solo and Online modes
  useEffect(() => {
    const prev = prevStateRef.current;
    if (!prev || state.moveCount === 0) {
      prevStateRef.current = state;
      return;
    }
    if (state.moveCount <= prev.moveCount) {
      prevStateRef.current = state;
      return;
    }
    prevStateRef.current = state;

    const last = state.lastMove;
    if (!last) return;

    const actorColor = prev.turn;
    const isMe = actorColor === myColor;
    const actorLabel = isMe ? 'You' : mode === 'ai' ? 'Computer' : 'Friend';
    const movedPiece = prev.board[last.from];
    const landedPiece = state.board[last.to];
    const capturedPiece =
      prev.board[last.to] ||
      (movedPiece?.type === 'p' && last.to === prev.enPassant
        ? { color: actorColor === 'w' ? 'b' : 'w', type: 'p' as ChessPieceType }
        : null);
    const isCastle = movedPiece?.type === 'k' && Math.abs(last.to - last.from) === 2;
    const isPromotion =
      movedPiece?.type === 'p' && landedPiece && landedPiece.type !== 'p';
    const notation = formatMoveNotation(prev, state);

    if (mode === 'online') {
      setMoveLog((logs) => [...logs.slice(-23), notation]);
    }

    const oppLegalMoves = getLegalChessMoves(state);
    if (oppLegalMoves.length === 0) {
      if (state.inCheck) {
        if (isMe) soundFx.win();
        else soundFx.lose();
        pushMoment(
          'CHECKMATE!',
          `${actorLabel} delivered clinical checkmate with ${notation}.`,
          isMe ? 'great' : 'danger'
        );
      } else {
        soundFx.moment('info');
        pushMoment('STALEMATE — DRAW', 'No legal moves remain on the board.', 'info');
      }
      return;
    }

    // Evaluate tactical quality: hanging friendly pieces / missed free captures vs strong tactical plays
    let worstHangGain = 0;
    let worstHungPiece: ChessPieceType | null = null;
    for (const om of oppLegalMoves) {
      const victim = state.board[om.to];
      const attacker = state.board[om.from];
      if (!victim || !attacker || victim.color !== actorColor) continue;
      const defended = isSquareAttackedBy(state.board, om.to, actorColor);
      const gain = defended
        ? PIECE_VALUES[victim.type] - PIECE_VALUES[attacker.type]
        : PIECE_VALUES[victim.type];
      if (gain > worstHangGain && (victim.type !== 'p' || om.to === last.to)) {
        worstHangGain = gain;
        worstHungPiece = victim.type;
      }
    }

    const oppColor: ChessColor = actorColor === 'w' ? 'b' : 'w';
    const movedVal = movedPiece ? PIECE_VALUES[movedPiece.type] : 1;
    const capVal = capturedPiece ? PIECE_VALUES[capturedPiece.type] : 0;

    let missedFreeGain = 0;
    let missedTargetType: ChessPieceType | null = null;
    if (!capturedPiece && !state.inCheck) {
      for (const pm of getLegalChessMoves(prev)) {
        const target = prev.board[pm.to];
        const mover = prev.board[pm.from];
        if (!target || !mover || target.color !== oppColor) continue;
        const targetDefended = isSquareAttackedBy(prev.board, pm.to, oppColor);
        const net = targetDefended ? PIECE_VALUES[target.type] - PIECE_VALUES[mover.type] : PIECE_VALUES[target.type];
        if (net >= 3 && net > missedFreeGain) {
          missedFreeGain = net;
          missedTargetType = target.type;
        }
      }
    }

    if (state.inCheck) {
      soundFx.chessCheck();
      if (worstHangGain >= 3 && movedPiece?.type !== 'p') {
        setTimeout(() => soundFx.badMove(), 110);
        pushMoment(
          'RISKY CHECK! PIECE EXPOSED',
          `${actorLabel} checked with ${notation}, but left a ${PIECE_NAME[worstHungPiece!]} vulnerable!`,
          'danger'
        );
      } else {
        setTimeout(() => soundFx.goodMove(), 110);
        pushMoment(
          'GOOD MOVE! KING UNDER FIRE',
          `${actorLabel} played ${notation} — forcing an immediate escape!`,
          isMe ? 'clutch' : 'danger'
        );
      }
      return;
    }

    if (isPromotion && landedPiece) {
      soundFx.chessPromote();
      pushMoment(
        'BRILLIANT MOVE! PAWN PROMOTED',
        `${actorLabel} crowned a ${PIECE_NAME[landedPiece.type]} on ${sqName(last.to)}!`,
        'great'
      );
      return;
    }

    if (worstHangGain >= 5 && worstHungPiece) {
      soundFx.chessMove();
      setTimeout(() => soundFx.blunder(), 75);
      pushMoment(
        `BLUNDER! BAD MOVE`,
        `${actorLabel} left a ${PIECE_NAME[worstHungPiece]} hanging (${notation})!`,
        'danger'
      );
      return;
    }

    if (worstHangGain >= 3 && worstHungPiece && worstHangGain > capVal) {
      soundFx.chessMove();
      setTimeout(() => soundFx.badMove(), 75);
      pushMoment(
        `BAD MOVE! HANGING ${PIECE_NAME[worstHungPiece].toUpperCase()}`,
        `${actorLabel} exposed a ${PIECE_NAME[worstHungPiece]} with ${notation}!`,
        'danger'
      );
      return;
    }

    if (missedFreeGain >= 5 && missedTargetType) {
      soundFx.chessMove();
      setTimeout(() => soundFx.badMove(), 75);
      pushMoment(
        'BAD MOVE! MISSED CAPTURE',
        `${actorLabel} missed a free ${PIECE_NAME[missedTargetType]} capture on the board!`,
        'danger'
      );
      return;
    }

    if (isCastle) {
      soundFx.chessCastle();
      setTimeout(() => soundFx.goodMove(), 110);
      pushMoment(
        'GOOD MOVE! ROYAL CASTLE',
        `${actorLabel} castled (${notation}) — king tucked safely behind the rook.`,
        'good'
      );
      return;
    }

    if (capturedPiece) {
      soundFx.chessCapture();
      const targetDefended = isSquareAttackedBy(prev.board, last.to, oppColor);
      const winningExchange = capVal > movedVal || !targetDefended;
      if (capVal >= 5 || winningExchange) {
        setTimeout(() => (capVal >= 5 ? soundFx.brilliantMove() : soundFx.goodMove()), 85);
        pushMoment(
          capVal >= 5 ? 'BRILLIANT MOVE! HEAVY CAPTURE' : 'GOOD MOVE! SHARP CAPTURE',
          `${actorLabel} took ${PIECE_NAME[capturedPiece.type]} on ${sqName(last.to)} (${notation}).`,
          capVal >= 5 ? 'great' : 'good'
        );
      } else {
        pushMoment(
          'CLEAN EXCHANGE',
          `${actorLabel} traded on ${sqName(last.to)} (${notation}).`,
          'info'
        );
      }
      return;
    }

    const r = Math.floor(last.to / 8);
    const c = last.to % 8;
    const isGoodDevelopment =
      movedPiece &&
      (movedPiece.type === 'n' || movedPiece.type === 'b' || movedPiece.type === 'q') &&
      r >= 2 &&
      r <= 5 &&
      c >= 2 &&
      c <= 5 &&
      !isSquareAttackedBy(state.board, last.to, oppColor);

    soundFx.chessMove();
    if (isGoodDevelopment && state.moveCount <= 16) {
      setTimeout(() => soundFx.goodMove(), 75);
      pushMoment(
        'GOOD MOVE! ACTIVE DEVELOPMENT',
        `${actorLabel} centralized ${PIECE_NAME[movedPiece.type]} cleanly (${notation}).`,
        'good'
      );
    } else {
      pushMoment(
        state.moveCount <= 6 ? 'SOLID OPENING' : 'TACTICAL SHIFT',
        `${actorLabel} played ${notation}.`,
        'info'
      );
    }
  }, [state, myColor, mode, pushMoment]);

  // 3:00 Blitz chess clocks in Solo AI mode
  useEffect(() => {
    if (mode !== 'ai' || endBanner || localState.moveCount === 0) return;
    const interval = setInterval(() => {
      setClocks((prev) => {
        const side = localState.turn;
        const nextVal = Math.max(0, prev[side] - 1);
        const updated = { ...prev, [side]: nextVal };
        if (nextVal === 0 && !submittedRef.current) {
          submittedRef.current = true;
          const dur = Math.max(4, Math.round((Date.now() - startRef.current) / 1000));
          if (side === 'w') {
            setEndBanner('Time Out — Computer Wins on Blitz Clock!');
            soundFx.lose();
            pushMoment('FLAGGED ON TIME!', 'Your 3:00 Blitz clock ran down to zero.', 'danger');
            onComplete({ score: 120, durationSec: dur, difficulty, outcome: 'loss' });
          } else {
            setEndBanner('Time Out — You Win on Blitz Clock!');
            soundFx.win();
            pushMoment('CLOCK VICTORY!', 'Computer flagged on the 3:00 Blitz clock!', 'great');
            onComplete({ score: 900, durationSec: dur, difficulty, outcome: 'win' });
          }
        }
        return updated;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [mode, endBanner, localState.turn, localState.moveCount, difficulty, onComplete, pushMoment]);

  // Solo AI (Black) move
  useEffect(() => {
    if (mode !== 'ai' || endBanner || localState.turn !== 'b') return;
    const timer = setTimeout(() => {
      const m = pickAiChessMove(localState, difficulty);
      if (!m) return;
      const res = executeChessMove(localState, m.from, m.to, m.promotion);
      if (!res) return;
      const notation = formatMoveNotation(localState, res.nextState);
      setHistoryStack((h) => [...h, localState]);
      setMoveLog((logs) => [...logs.slice(-23), notation]);
      setHintMove(null);
      setLocalState(res.nextState);

      if (res.status !== 'ongoing') {
        const dur = Math.max(4, Math.round((Date.now() - startRef.current) / 1000));
        if (res.status === 'checkmate') {
          setEndBanner('Checkmate — Computer Wins!');
          if (!submittedRef.current) {
            submittedRef.current = true;
            onComplete({ score: 150, durationSec: dur, difficulty, outcome: 'loss' });
          }
        } else {
          setEndBanner('Stalemate — Draw!');
          if (!submittedRef.current) {
            submittedRef.current = true;
            onComplete({ score: 250, durationSec: dur, difficulty, outcome: 'draw' });
          }
        }
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [mode, localState, difficulty, endBanner, onComplete]);

  const isMyTurn =
    mode === 'online'
      ? room?.status === 'playing' && state.turn === myColor
      : !endBanner && state.turn === 'w';

  const commitMove = (from: number, to: number, promotion?: ChessPieceType) => {
    setHintMove(null);
    if (mode === 'online') {
      if (!room || !socket) return;
      socket.emit('game:move', {
        code: room.code,
        move: { from, to, promotion },
      });
      setSelectedIdx(null);
      return;
    }

    const res = executeChessMove(localState, from, to, promotion);
    setSelectedIdx(null);
    if (!res) return;
    const notation = formatMoveNotation(localState, res.nextState);
    setHistoryStack((h) => [...h, localState]);
    setMoveLog((logs) => [...logs.slice(-23), notation]);
    setLocalState(res.nextState);

    if (res.status !== 'ongoing') {
      const dur = Math.max(4, Math.round((Date.now() - startRef.current) / 1000));
      if (res.status === 'checkmate') {
        setEndBanner('Checkmate — You Win!');
        if (!submittedRef.current) {
          submittedRef.current = true;
          const pts = difficulty === 'Hard' ? 1200 : difficulty === 'Medium' ? 850 : 600;
          onComplete({ score: pts, durationSec: dur, difficulty, outcome: 'win' });
        }
      } else {
        setEndBanner('Stalemate — Draw!');
        if (!submittedRef.current) {
          submittedRef.current = true;
          onComplete({ score: 250, durationSec: dur, difficulty, outcome: 'draw' });
        }
      }
    }
  };

  const handleUndo = () => {
    if (mode !== 'ai' || endBanner || historyStack.length < 2 || localState.turn !== 'w') return;
    const prevIdx = historyStack.length - 2;
    const restored = historyStack[prevIdx];
    prevStateRef.current = restored;
    setLocalState(restored);
    setHistoryStack((h) => h.slice(0, prevIdx));
    setMoveLog((logs) => logs.slice(0, Math.max(0, logs.length - 2)));
    setSelectedIdx(null);
    setHintMove(null);
    soundFx.moment('info');
    pushMoment('MOVE TAKEN BACK', 'Rewound last full turn — find a stronger line!', 'info');
  };

  const handleHint = () => {
    if (!isMyTurn) return;
    const best = getChessHintMove(state);
    if (!best) return;
    setHintMove(best);
    setSelectedIdx(best.from);
    soundFx.moment('info');
    const piece = state.board[best.from];
    pushMoment(
      'COACH HINT',
      `Consider ${piece ? PIECE_NAME[piece.type] : 'Piece'} ${sqName(best.from)} → ${sqName(best.to)}.`,
      'info'
    );
  };

  const handleSquareClick = (idx: number) => {
    if (!isMyTurn || promoPending) return;
    const piece = state.board[idx];

    if (selectedIdx !== null && legalTargets.has(idx)) {
      const movingPiece = state.board[selectedIdx];
      const isPromo =
        movingPiece?.type === 'p' && (Math.floor(idx / 8) === 0 || Math.floor(idx / 8) === 7);
      if (isPromo) {
        setPromoPending({ from: selectedIdx, to: idx });
        return;
      }
      commitMove(selectedIdx, idx);
      return;
    }

    if (piece && piece.color === myColor) {
      setSelectedIdx(selectedIdx === idx ? null : idx);
    } else {
      setSelectedIdx(null);
    }
  };

  const displayIndices = useMemo(() => {
    const arr = Array.from({ length: 64 }, (_, i) => i);
    return myColor === 'b' ? arr.reverse() : arr;
  }, [myColor]);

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
          <div className="flex flex-wrap items-center gap-2">
            {(['Easy', 'Medium', 'Hard'] as Difficulty[]).map((d) => (
              <button
                key={d}
                onClick={() => {
                  setDifficulty(d);
                  resetLocal();
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-medium border ${
                  difficulty === d
                    ? 'bg-blue-600/25 border-blue-500 text-blue-200'
                    : 'bg-[#060913] border-white/10 text-slate-400 hover:text-white'
                }`}
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={handleHint}
              disabled={!isMyTurn}
              className="px-3 py-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/35 disabled:opacity-40 border border-sky-400/35 text-xs font-semibold text-sky-200 flex items-center gap-1"
            >
              <Lightbulb className="w-3.5 h-3.5" /> Hint
            </button>
            <button
              type="button"
              onClick={handleUndo}
              disabled={historyStack.length < 2 || localState.turn !== 'w' || Boolean(endBanner)}
              className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-40 text-xs font-semibold text-white flex items-center gap-1"
            >
              <Undo2 className="w-3.5 h-3.5" /> Undo
            </button>
            <button
              type="button"
              onClick={resetLocal}
              className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-semibold text-white flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
          </div>
        )}
      </div>

      {mode === 'online' && (
        <MultiplayerLobby
          gameSlug="chess-blitz"
          initialRoomCode={initialRoomCode}
          room={room}
          onRoomChange={setRoom}
        />
      )}

      {/* Status + Blitz Clocks + Captured Material Console */}
      <div className="rounded-xl bg-[#060913] border border-white/10 px-4 py-3 space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="font-semibold text-white">
            {mode === 'online' && room?.status === 'finished'
              ? room.resultSummary
              : endBanner
              ? endBanner
              : mode === 'online' && (!room || room.status !== 'playing')
              ? 'Create or join a friend room above to start Chess Blitz.'
              : isMyTurn
              ? `Your Turn (${myColor === 'w' ? 'White' : 'Black'})${
                  state.inCheck === myColor ? ' — KING IN CHECK!' : ''
                }`
              : mode === 'ai'
              ? 'Computer (Black) is calculating...'
              : `Friend's Turn (${state.turn === 'w' ? 'White' : 'Black'})`}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-slate-300 tabular-nums">
            {mode === 'ai' && (
              <>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-mono font-bold ${
                    localState.turn === 'w' && !endBanner
                      ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                      : 'bg-white/5 border-white/10 text-slate-400'
                  }`}
                >
                  <Clock className="w-3 h-3" /> White {formatClock(clocks.w)}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-mono font-bold ${
                    localState.turn === 'b' && !endBanner
                      ? 'bg-amber-500/15 border-amber-400/50 text-amber-200'
                      : 'bg-white/5 border-white/10 text-slate-400'
                  }`}
                >
                  <Clock className="w-3 h-3" /> Black {formatClock(clocks.b)}
                </span>
              </>
            )}
            <span className="text-slate-400">Moves: {state.moveCount}</span>
            {mode === 'online' && room?.status === 'playing' && (
              <button
                type="button"
                onClick={() =>
                  socket?.emit('game:move', { code: room.code, move: { action: 'resign' } })
                }
                className="px-2.5 py-1 rounded bg-white/5 hover:bg-rose-600/30 text-slate-300 hover:text-rose-200 flex items-center gap-1"
              >
                <Flag className="w-3 h-3" /> Resign
              </button>
            )}
          </div>
        </div>

        {/* Captured Material Trays */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2">
          <div className="flex items-center gap-1 min-h-[22px]">
            <span className="text-slate-400 mr-1">White Captures:</span>
            {materialStats.capturedByWhite.map((t, i) => (
              <StauntonPiece key={`cw-${i}`} color="b" type={t} className="w-5 h-5" />
            ))}
            {materialStats.advantage > 0 && (
              <span className="ml-1 font-mono font-bold text-emerald-400">
                +{materialStats.advantage}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1 min-h-[22px]">
            <span className="text-slate-400 mr-1">Black Captures:</span>
            {materialStats.capturedByBlack.map((t, i) => (
              <StauntonPiece key={`cb-${i}`} color="w" type={t} className="w-5 h-5" />
            ))}
            {materialStats.advantage < 0 && (
              <span className="ml-1 font-mono font-bold text-rose-400">
                +{Math.abs(materialStats.advantage)}
              </span>
            )}
          </div>
        </div>

        {moveLog.length > 0 && (
          <div className="border-t border-white/10 pt-2 flex items-center gap-2 overflow-x-auto text-[11px] font-mono text-slate-400">
            <span className="text-slate-500 uppercase tracking-wider shrink-0">Log:</span>
            {moveLog.slice(-10).map((m, i) => (
              <span
                key={`${m}-${i}`}
                className="px-1.5 py-0.5 rounded bg-white/5 text-slate-200 shrink-0"
              >
                {m}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Live Moment Subtitle Bar */}
      <MomentSubtitleBar
        moment={moment}
        fallback="Opening phase — develop knights & bishops and claim the center."
      />

      {/* Tournament Staunton 8x8 Chessboard */}
      <div className="relative flex justify-center">
        <div className="grid grid-cols-8 w-full max-w-[490px] aspect-square rounded-xl overflow-hidden border-[4px] border-slate-700 shadow-2xl">
          {displayIndices.map((sqIdx, gridPos) => {
            const r = Math.floor(sqIdx / 8);
            const c = sqIdx % 8;
            const isLight = (r + c) % 2 === 0;
            const piece = state.board[sqIdx];
            const isSelected = selectedIdx === sqIdx;
            const isTarget = legalTargets.has(sqIdx);
            const isHintSquare =
              hintMove && (hintMove.from === sqIdx || hintMove.to === sqIdx);
            const isKingChecked =
              piece?.type === 'k' && state.inCheck && piece.color === state.inCheck;
            const isLast =
              state.lastMove && (state.lastMove.from === sqIdx || state.lastMove.to === sqIdx);

            const gridRow = Math.floor(gridPos / 8);
            const gridCol = gridPos % 8;
            const rankLabel = gridCol === 0 ? String(8 - r) : null;
            const fileLabel = gridRow === 7 ? String.fromCharCode(97 + c) : null;

            return (
              <button
                key={sqIdx}
                type="button"
                onClick={() => handleSquareClick(sqIdx)}
                className={`relative flex items-center justify-center select-none transition-colors focus:outline-none ${
                  isKingChecked
                    ? 'bg-rose-600/85'
                    : isHintSquare
                    ? 'bg-sky-400/75 ring-2 ring-inset ring-sky-200'
                    : isSelected
                    ? 'bg-amber-400/75'
                    : isLast
                    ? isLight
                      ? 'bg-[#F6F669]'
                      : 'bg-[#BACA2B]'
                    : isLight
                    ? 'bg-[#EEEED2]'
                    : 'bg-[#769656]'
                }`}
              >
                {rankLabel && (
                  <span
                    className={`absolute top-0.5 left-1 text-[9px] font-bold leading-none ${
                      isLight ? 'text-[#769656]' : 'text-[#EEEED2]'
                    }`}
                  >
                    {rankLabel}
                  </span>
                )}
                {fileLabel && (
                  <span
                    className={`absolute bottom-0.5 right-1 text-[9px] font-bold leading-none ${
                      isLight ? 'text-[#769656]' : 'text-[#EEEED2]'
                    }`}
                  >
                    {fileLabel}
                  </span>
                )}

                {piece && (
                  <motion.div
                    initial={{ scale: 0.85 }}
                    animate={{ scale: isSelected ? 1.1 : 1 }}
                    transition={{ type: 'spring', stiffness: 450, damping: 24 }}
                  >
                    <StauntonPiece color={piece.color} type={piece.type} />
                  </motion.div>
                )}

                {isTarget && (
                  <span
                    className={`absolute rounded-full pointer-events-none ${
                      piece
                        ? 'inset-1 border-[3px] border-slate-900/45'
                        : 'w-3.5 h-3.5 bg-slate-900/25'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Pawn Promotion Picker Modal */}
        <AnimatePresence>
          {promoPending && (
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="absolute inset-0 flex items-center justify-center bg-black/65 rounded-xl z-20"
            >
              <div className="p-5 rounded-2xl bg-[#0D1324] border border-white/20 shadow-2xl space-y-3 text-center">
                <p className="text-sm font-bold text-white">Promote Pawn To:</p>
                <div className="flex items-center gap-3">
                  {(['q', 'r', 'b', 'n'] as const).map((pt) => (
                    <button
                      key={pt}
                      type="button"
                      onClick={() => {
                        const pending = promoPending;
                        setPromoPending(null);
                        commitMove(pending.from, pending.to, pt);
                      }}
                      className="p-2.5 rounded-xl bg-slate-800 hover:bg-violet-600 border border-white/15 transition-colors"
                    >
                      <StauntonPiece color={myColor} type={pt} className="w-10 h-10" />
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setPromoPending(null)}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
