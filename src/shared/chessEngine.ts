export type ChessColor = 'w' | 'b';
export type ChessPieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export interface ChessPiece {
  color: ChessColor;
  type: ChessPieceType;
}

export interface ChessMove {
  from: number;
  to: number;
  promotion?: ChessPieceType;
}

export interface ChessState {
  board: (ChessPiece | null)[]; // 64 squares, index 0 = a8, index 63 = h1
  turn: ChessColor;
  castling: { wK: boolean; wQ: boolean; bK: boolean; bQ: boolean };
  enPassant: number | null;
  lastMove: { from: number; to: number } | null;
  inCheck: ChessColor | null;
  moveCount: number;
}

const BACK_RANK: ChessPieceType[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];

export function createInitialChessState(): ChessState {
  const board: (ChessPiece | null)[] = Array(64).fill(null);
  for (let c = 0; c < 8; c++) {
    board[c] = { color: 'b', type: BACK_RANK[c] };
    board[8 + c] = { color: 'b', type: 'p' };
    board[48 + c] = { color: 'w', type: 'p' };
    board[56 + c] = { color: 'w', type: BACK_RANK[c] };
  }
  return {
    board,
    turn: 'w',
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    enPassant: null,
    lastMove: null,
    inCheck: null,
    moveCount: 0,
  };
}

function rc(idx: number): [number, number] {
  return [Math.floor(idx / 8), idx % 8];
}

function toIdx(r: number, c: number): number {
  return r * 8 + c;
}

function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

function isSquareAttacked(board: (ChessPiece | null)[], targetIdx: number, byColor: ChessColor): boolean {
  const [tr, tc] = rc(targetIdx);

  // Pawns
  const pawnDir = byColor === 'w' ? 1 : -1;
  for (const dc of [-1, 1]) {
    const pr = tr + pawnDir;
    const pc = tc + dc;
    if (inBounds(pr, pc)) {
      const p = board[toIdx(pr, pc)];
      if (p && p.color === byColor && p.type === 'p') return true;
    }
  }

  // Knights
  const knightSteps = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  for (const [dr, dc] of knightSteps) {
    const nr = tr + dr;
    const nc = tc + dc;
    if (inBounds(nr, nc)) {
      const p = board[toIdx(nr, nc)];
      if (p && p.color === byColor && p.type === 'n') return true;
    }
  }

  // King
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const kr = tr + dr;
      const kc = tc + dc;
      if (inBounds(kr, kc)) {
        const p = board[toIdx(kr, kc)];
        if (p && p.color === byColor && p.type === 'k') return true;
      }
    }
  }

  // Orthogonal (Rook / Queen)
  for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    let r = tr + dr;
    let c = tc + dc;
    while (inBounds(r, c)) {
      const p = board[toIdx(r, c)];
      if (p) {
        if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  // Diagonal (Bishop / Queen)
  for (const [dr, dc] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    let r = tr + dr;
    let c = tc + dc;
    while (inBounds(r, c)) {
      const p = board[toIdx(r, c)];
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

function findKing(board: (ChessPiece | null)[], color: ChessColor): number {
  return board.findIndex((p) => p && p.color === color && p.type === 'k');
}

function generatePseudoMoves(state: ChessState, color: ChessColor): ChessMove[] {
  const moves: ChessMove[] = [];
  const { board, castling, enPassant } = state;

  for (let i = 0; i < 64; i++) {
    const piece = board[i];
    if (!piece || piece.color !== color) continue;
    const [r, c] = rc(i);

    if (piece.type === 'p') {
      const dir = color === 'w' ? -1 : 1;
      const startRow = color === 'w' ? 6 : 1;
      const promoRow = color === 'w' ? 0 : 7;

      const r1 = r + dir;
      if (inBounds(r1, c) && !board[toIdx(r1, c)]) {
        const to = toIdx(r1, c);
        moves.push({ from: i, to, promotion: r1 === promoRow ? 'q' : undefined });
        const r2 = r + dir * 2;
        if (r === startRow && !board[toIdx(r2, c)]) {
          moves.push({ from: i, to: toIdx(r2, c) });
        }
      }

      for (const dc of [-1, 1]) {
        const nc = c + dc;
        if (inBounds(r1, nc)) {
          const to = toIdx(r1, nc);
          const target = board[to];
          if ((target && target.color !== color) || to === enPassant) {
            moves.push({ from: i, to, promotion: r1 === promoRow ? 'q' : undefined });
          }
        }
      }
    } else if (piece.type === 'n') {
      for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) {
        const nr = r + dr;
        const nc = c + dc;
        if (inBounds(nr, nc)) {
          const to = toIdx(nr, nc);
          const t = board[to];
          if (!t || t.color !== color) moves.push({ from: i, to });
        }
      }
    } else if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
      const dirs: number[][] = [];
      if (piece.type === 'b' || piece.type === 'q') dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
      if (piece.type === 'r' || piece.type === 'q') dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);
      for (const [dr, dc] of dirs) {
        let nr = r + dr;
        let nc = c + dc;
        while (inBounds(nr, nc)) {
          const to = toIdx(nr, nc);
          const t = board[to];
          if (!t) {
            moves.push({ from: i, to });
          } else {
            if (t.color !== color) moves.push({ from: i, to });
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
    } else if (piece.type === 'k') {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue;
          const nr = r + dr;
          const nc = c + dc;
          if (inBounds(nr, nc)) {
            const to = toIdx(nr, nc);
            const t = board[to];
            if (!t || t.color !== color) moves.push({ from: i, to });
          }
        }
      }

      const opp: ChessColor = color === 'w' ? 'b' : 'w';
      if (color === 'w' && i === 60 && !isSquareAttacked(board, 60, opp)) {
        if (castling.wK && !board[61] && !board[62] && board[63]?.type === 'r' &&
            !isSquareAttacked(board, 61, opp) && !isSquareAttacked(board, 62, opp)) {
          moves.push({ from: 60, to: 62 });
        }
        if (castling.wQ && !board[59] && !board[58] && !board[57] && board[56]?.type === 'r' &&
            !isSquareAttacked(board, 59, opp) && !isSquareAttacked(board, 58, opp)) {
          moves.push({ from: 60, to: 58 });
        }
      }
      if (color === 'b' && i === 4 && !isSquareAttacked(board, 4, opp)) {
        if (castling.bK && !board[5] && !board[6] && board[7]?.type === 'r' &&
            !isSquareAttacked(board, 5, opp) && !isSquareAttacked(board, 6, opp)) {
          moves.push({ from: 4, to: 6 });
        }
        if (castling.bQ && !board[3] && !board[2] && !board[1] && board[0]?.type === 'r' &&
            !isSquareAttacked(board, 3, opp) && !isSquareAttacked(board, 2, opp)) {
          moves.push({ from: 4, to: 2 });
        }
      }
    }
  }

  return moves;
}

function applyRawMove(state: ChessState, move: ChessMove): ChessState {
  const board = state.board.map((p) => (p ? { ...p } : null));
  const piece = board[move.from]!;
  const color = piece.color;
  const opp: ChessColor = color === 'w' ? 'b' : 'w';

  // En passant capture
  if (piece.type === 'p' && move.to === state.enPassant && !board[move.to]) {
    const capRow = color === 'w' ? Math.floor(move.to / 8) + 1 : Math.floor(move.to / 8) - 1;
    board[capRow * 8 + (move.to % 8)] = null;
  }

  board[move.to] = move.promotion ? { color, type: move.promotion } : piece;
  board[move.from] = null;

  // Castling rook shift
  if (piece.type === 'k' && Math.abs(move.to - move.from) === 2) {
    if (move.to === 62) { board[61] = board[63]; board[63] = null; }
    if (move.to === 58) { board[59] = board[56]; board[56] = null; }
    if (move.to === 6) { board[5] = board[7]; board[7] = null; }
    if (move.to === 2) { board[3] = board[0]; board[0] = null; }
  }

  const nextCastling = { ...state.castling };
  if (piece.type === 'k') {
    if (color === 'w') { nextCastling.wK = false; nextCastling.wQ = false; }
    else { nextCastling.bK = false; nextCastling.bQ = false; }
  }
  if (move.from === 63 || move.to === 63) nextCastling.wK = false;
  if (move.from === 56 || move.to === 56) nextCastling.wQ = false;
  if (move.from === 7 || move.to === 7) nextCastling.bK = false;
  if (move.from === 0 || move.to === 0) nextCastling.bQ = false;

  let nextEp: number | null = null;
  if (piece.type === 'p' && Math.abs(Math.floor(move.to / 8) - Math.floor(move.from / 8)) === 2) {
    nextEp = (move.from + move.to) / 2;
  }

  const oppKing = findKing(board, opp);
  const oppInCheck = oppKing >= 0 && isSquareAttacked(board, oppKing, color);

  return {
    board,
    turn: opp,
    castling: nextCastling,
    enPassant: nextEp,
    lastMove: { from: move.from, to: move.to },
    inCheck: oppInCheck ? opp : null,
    moveCount: state.moveCount + 1,
  };
}

export function getLegalChessMoves(state: ChessState): ChessMove[] {
  const pseudo = generatePseudoMoves(state, state.turn);
  const opp: ChessColor = state.turn === 'w' ? 'b' : 'w';
  return pseudo.filter((m) => {
    const next = applyRawMove(state, m);
    const kingIdx = findKing(next.board, state.turn);
    return kingIdx >= 0 && !isSquareAttacked(next.board, kingIdx, opp);
  });
}

export function executeChessMove(
  state: ChessState,
  from: number,
  to: number,
  promotion?: ChessPieceType
): {
  nextState: ChessState;
  status: 'ongoing' | 'checkmate' | 'stalemate';
  winnerColor: ChessColor | null;
} | null {
  const legal = getLegalChessMoves(state);
  const found = legal.find((m) => m.from === from && m.to === to);
  if (!found) return null;

  const nextState = applyRawMove(state, {
    from,
    to,
    promotion: found.promotion ? promotion || 'q' : undefined,
  });

  const nextLegal = getLegalChessMoves(nextState);
  if (nextLegal.length === 0) {
    if (nextState.inCheck === nextState.turn) {
      return { nextState, status: 'checkmate', winnerColor: state.turn };
    }
    return { nextState, status: 'stalemate', winnerColor: null };
  }
  return { nextState, status: 'ongoing', winnerColor: null };
}

const PIECE_VALUES: Record<ChessPieceType, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

function evaluateChessBoard(state: ChessState): number {
  let score = 0;
  for (let i = 0; i < 64; i++) {
    const p = state.board[i];
    if (!p) continue;
    const [r, c] = rc(i);
    const centerBonus = (3.5 - Math.abs(3.5 - r)) * 4 + (3.5 - Math.abs(3.5 - c)) * 4;
    const pawnPush = p.type === 'p' ? (p.color === 'b' ? r * 8 : (7 - r) * 8) : 0;
    const val = PIECE_VALUES[p.type] + (p.type !== 'k' ? centerBonus + pawnPush : 0);
    score += p.color === 'b' ? val : -val;
  }
  if (state.inCheck === 'w') score += 35;
  if (state.inCheck === 'b') score -= 35;
  return score;
}

function orderMovesForSearch(board: (ChessPiece | null)[], moves: ChessMove[]): ChessMove[] {
  return [...moves].sort((a, b) => {
    const capA = board[a.to] ? PIECE_VALUES[board[a.to]!.type] : 0;
    const capB = board[b.to] ? PIECE_VALUES[board[b.to]!.type] : 0;
    return capB - capA;
  });
}

export function pickAiChessMove(
  state: ChessState,
  difficulty: 'Easy' | 'Medium' | 'Hard'
): ChessMove | null {
  const legal = getLegalChessMoves(state);
  if (legal.length === 0) return null;

  if (difficulty === 'Easy' || (difficulty === 'Medium' && Math.random() < 0.22)) {
    const captures = legal.filter((m) => state.board[m.to] !== null);
    if (captures.length > 0 && Math.random() < 0.7) {
      return captures[Math.floor(Math.random() * captures.length)];
    }
    return legal[Math.floor(Math.random() * legal.length)];
  }

  const ordered = orderMovesForSearch(state.board, legal);
  let bestMove = ordered[0];
  let bestScore = -Infinity;

  for (const m of ordered) {
    const afterAi = applyRawMove(state, m);
    const oppMoves = orderMovesForSearch(afterAi.board, getLegalChessMoves(afterAi));
    if (oppMoves.length === 0) {
      if (afterAi.inCheck === afterAi.turn) return m;
    }

    let worstReply = Infinity;
    for (const om of oppMoves.slice(0, difficulty === 'Hard' ? 36 : 24)) {
      const afterOpp = applyRawMove(afterAi, om);
      const val = evaluateChessBoard(afterOpp);
      if (val < worstReply) worstReply = val;
    }
    if (oppMoves.length === 0) worstReply = 0;

    if (worstReply > bestScore) {
      bestScore = worstReply;
      bestMove = m;
    }
  }
  return bestMove;
}

export function getChessHintMove(state: ChessState): ChessMove | null {
  const legal = orderMovesForSearch(state.board, getLegalChessMoves(state));
  if (legal.length === 0) return null;
  const isWhite = state.turn === 'w';
  let bestMove = legal[0];
  let bestEval = isWhite ? -Infinity : Infinity;

  for (const m of legal) {
    const after = applyRawMove(state, m);
    const oppMoves = orderMovesForSearch(after.board, getLegalChessMoves(after));
    if (oppMoves.length === 0 && after.inCheck === after.turn) return m;

    let worstReply = isWhite ? Infinity : -Infinity;
    for (const om of oppMoves.slice(0, 24)) {
      const afterOpp = applyRawMove(after, om);
      // evaluateChessBoard is positive for Black, negative for White
      const whitePerspective = -evaluateChessBoard(afterOpp);
      if (isWhite) {
        if (whitePerspective < worstReply) worstReply = whitePerspective;
      } else {
        if (whitePerspective > worstReply) worstReply = whitePerspective;
      }
    }
    if (oppMoves.length === 0) worstReply = 0;

    if (isWhite ? worstReply > bestEval : worstReply < bestEval) {
      bestEval = worstReply;
      bestMove = m;
    }
  }
  return bestMove;
}
