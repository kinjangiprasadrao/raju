import crypto from 'crypto';
import type { Server as HttpServer } from 'http';
import { eq, and, lt } from 'drizzle-orm';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { db } from '../db/index.ts';
import {
  matchPlayers,
  matches,
  multiplayerRooms,
  notifications,
  userProfiles,
  users,
} from '../db/schema.ts';
import { type AuthenticatedUser, verifyBearerToken } from './auth.ts';
import { recordGameScoreAndRewards } from './rewards.ts';
import {
  getGameBySlug,
  isMultiplayerGameSlug,
  type MultiplayerGameSlug,
} from '../shared/gamesCatalog.ts';
import {
  applyLudoMove,
  applyLudoRoll,
  createInitialLudoState,
  DEFAULT_LUDO_RULES,
  getSeatsForPlayerCount,
  LUDO_SEAT_META,
  type LudoRulesConfig,
  type LudoSlot,
  type LudoState,
  removeLudoSlot,
} from '../shared/ludoEngine.ts';
import {
  applyUnoDraw,
  applyUnoPlay,
  createInitialUnoState,
  type UnoActiveColor,
  type UnoServerState,
} from '../shared/unoEngine.ts';
import {
  type ChessPieceType,
  type ChessState,
  createInitialChessState,
  executeChessMove,
} from '../shared/chessEngine.ts';
import {
  applyBattleshipShot,
  type BattleshipServerState,
  createInitialBattleshipState,
  getSunkShips,
  type PlacedShip,
  validateFleetPlacement,
} from '../shared/battleshipEngine.ts';

export type { MultiplayerGameSlug };

interface RoomPlayer {
  userId: number;
  username: string;
  avatarUrl?: string;
  slot: LudoSlot;
  isReady: boolean;
  connected: boolean;
  disconnectTimer?: ReturnType<typeof setTimeout>;
}

interface TicTacToeState {
  board: (null | 'X' | 'O')[];
  turn: 1 | 2;
  winningLine: number[] | null;
}

interface RpsState {
  round: number;
  scores: [number, number];
  picks: { 1: string | null; 2: string | null };
  lastRound: {
    p1Pick: string;
    p2Pick: string;
    winnerSlot: 0 | 1 | 2;
  } | null;
}

export interface TableSyncState {
  kind: 'table';
  turn: 1 | 2;
  scores: [number, number];
  tableData: Record<string, unknown> | null;
  lastShot: {
    seq: number;
    shooterSlot: 1 | 2;
    angle: number;
    power: number;
    cueX?: number;
    cueY?: number;
    strikerX?: number;
  } | null;
  statusNote: string;
}

interface DuelPlayerProgress {
  score: number;
  detail: string;
  finished: boolean;
  won: boolean;
}

interface DuelState {
  kind: 'duel';
  seed: number;
  players: {
    1: DuelPlayerProgress;
    2: DuelPlayerProgress;
  };
}

type AnyGameState =
  | TicTacToeState
  | RpsState
  | LudoState
  | UnoServerState
  | ChessState
  | BattleshipServerState
  | TableSyncState
  | DuelState;

export interface ActiveRoom {
  code: string;
  gameSlug: MultiplayerGameSlug;
  hostUserId: number;
  status: 'waiting' | 'playing' | 'finished';
  maxPlayers: number;
  ludoRules?: LudoRulesConfig;
  players: RoomPlayer[];
  rematchVotes: Set<number>;
  winnerSlot: 0 | LudoSlot | null;
  resultSummary: string;
  startedAt: number | null;
  matchPersisted: boolean;
  matchDbId: number | null;
  expiresAt: number;
  state: AnyGameState;
}

const activeRooms = new Map<string, ActiveRoom>();
const onlineUsers = new Map<number, Set<string>>();
const matchmakingQueues = new Map<MultiplayerGameSlug, number[]>();
const userSockets = new Map<number, Set<Socket>>();

let ioInstance: SocketIOServer | null = null;
let hasPendingDbRooms = false;
let cleanupTimerStarted = false;

async function fetchUserAvatarUrl(userId: number): Promise<string | undefined> {
  try {
    const rows = await db
      .select({ avatarUrl: userProfiles.avatarUrl })
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1);
    return rows[0]?.avatarUrl;
  } catch {
    return undefined;
  }
}

function sanitizeLudoRules(raw: unknown): LudoRulesConfig {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    bonusOnSix: obj.bonusOnSix === undefined ? DEFAULT_LUDO_RULES.bonusOnSix : Boolean(obj.bonusOnSix),
    bonusOnCapture:
      obj.bonusOnCapture === undefined ? DEFAULT_LUDO_RULES.bonusOnCapture : Boolean(obj.bonusOnCapture),
    bonusOnHome: obj.bonusOnHome === undefined ? DEFAULT_LUDO_RULES.bonusOnHome : Boolean(obj.bonusOnHome),
    tripleSixForfeit:
      obj.tripleSixForfeit === undefined
        ? DEFAULT_LUDO_RULES.tripleSixForfeit
        : Boolean(obj.tripleSixForfeit),
    safeStars: obj.safeStars === undefined ? DEFAULT_LUDO_RULES.safeStars : Boolean(obj.safeStars),
  };
}

export function isUserOnline(userId: number): boolean {
  const sockets = onlineUsers.get(userId);
  return Boolean(sockets && sockets.size > 0);
}

export function getOnlineUserIds(): number[] {
  return Array.from(onlineUsers.keys());
}

export function getPublicRoomsList() {
  const list: {
    code: string;
    gameSlug: string;
    status: string;
    playerCount: number;
    maxPlayers: number;
    hostUsername: string;
    createdAt: number;
  }[] = [];

  for (const room of activeRooms.values()) {
    if (room.status === 'waiting' && room.players.length < room.maxPlayers) {
      list.push({
        code: room.code,
        gameSlug: room.gameSlug,
        status: room.status,
        playerCount: room.players.length,
        maxPlayers: room.maxPlayers,
        hostUsername: room.players[0]?.username || 'Host',
        createdAt: room.expiresAt - 30 * 60 * 1000,
      });
    }
  }
  return list;
}

function createInitialGameState(
  gameSlug: MultiplayerGameSlug,
  ludoSeats: LudoSlot[] = [1, 2],
  ludoRules: LudoRulesConfig = DEFAULT_LUDO_RULES
): AnyGameState {
  if (gameSlug === 'tic-tac-toe') {
    return { board: Array(9).fill(null), turn: 1, winningLine: null };
  }
  if (gameSlug === 'rock-paper-scissors') {
    return {
      round: 1,
      scores: [0, 0],
      picks: { 1: null, 2: null },
      lastRound: null,
    };
  }
  if (gameSlug === 'ludo-king') {
    return createInitialLudoState(ludoSeats, ludoRules);
  }
  if (gameSlug === 'uno-cards') {
    return createInitialUnoState();
  }
  if (gameSlug === 'chess-blitz') {
    return createInitialChessState();
  }
  if (gameSlug === 'battleship-armada') {
    return createInitialBattleshipState();
  }
  if (gameSlug === 'eight-ball-pool' || gameSlug === 'carrom-pool') {
    return {
      kind: 'table',
      turn: 1,
      scores: [0, 0],
      tableData: null,
      lastShot: null,
      statusNote: 'Player 1 breaks first.',
    };
  }
  return {
    kind: 'duel',
    seed: Math.floor(Math.random() * 1_000_000_000) + 1,
    players: {
      1: { score: 0, detail: 'Ready', finished: false, won: false },
      2: { score: 0, detail: 'Ready', finished: false, won: false },
    },
  };
}

function checkTicTacToeWinner(board: (null | 'X' | 'O')[]) {
  const lines = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6],
  ];
  for (const line of lines) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line };
    }
  }
  if (board.every((cell) => cell !== null)) {
    return { winner: 'DRAW' as const, line: null };
  }
  return null;
}

function serializeRoomForClient(room: ActiveRoom, viewerUserId?: number) {
  let safeState: unknown = room.state;
  const viewerSlot = room.players.find((p) => p.userId === viewerUserId)?.slot;
  const viewerSlot2: 1 | 2 | undefined =
    viewerSlot === 1 || viewerSlot === 2 ? viewerSlot : undefined;

  if (room.gameSlug === 'rock-paper-scissors') {
    const rps = room.state as RpsState;
    safeState = {
      round: rps.round,
      scores: rps.scores,
      hasPicked: {
        1: Boolean(rps.picks[1]),
        2: Boolean(rps.picks[2]),
      },
      myPick: viewerSlot2 ? rps.picks[viewerSlot2] : null,
      lastRound: rps.lastRound,
    };
  } else if (room.gameSlug === 'uno-cards') {
    const uno = room.state as UnoServerState;
    const mySlot: 1 | 2 = viewerSlot2 === 2 ? 2 : 1;
    const oppSlot: 1 | 2 = mySlot === 2 ? 1 : 2;
    safeState = {
      topCard: uno.discard[uno.discard.length - 1],
      deckCount: uno.deck.length,
      activeColor: uno.activeColor,
      turn: uno.turn,
      myHand: viewerSlot2 ? uno.hands[viewerSlot2] : [],
      opponentCardCount: uno.hands[oppSlot].length,
      unoCalled: uno.unoCalled,
      lastAction: uno.lastAction,
    };
  } else if (room.gameSlug === 'battleship-armada') {
    const bs = room.state as BattleshipServerState;
    const mySlot: 1 | 2 = viewerSlot2 === 2 ? 2 : 1;
    const oppSlot: 1 | 2 = mySlot === 1 ? 2 : 1;
    safeState = {
      phase: bs.phase,
      turn: bs.turn,
      myShips: bs.ships[mySlot],
      readyDeployed: {
        1: Boolean(bs.ships[1]),
        2: Boolean(bs.ships[2]),
      },
      myShotsFired: bs.shotsFired[mySlot],
      myHitsLanded: bs.hitsLanded[mySlot],
      oppShotsFired: bs.shotsFired[oppSlot],
      oppHitsLanded: bs.hitsLanded[oppSlot],
      opponentSunkShips: getSunkShips(bs.ships[oppSlot], bs.hitsLanded[mySlot]),
      lastAction: bs.lastAction,
    };
  }

  return {
    code: room.code,
    gameSlug: room.gameSlug,
    hostUserId: room.hostUserId,
    status: room.status,
    maxPlayers: room.maxPlayers,
    players: room.players.map((p) => ({
      userId: p.userId,
      username: p.username,
      avatarUrl: p.avatarUrl,
      slot: p.slot,
      isReady: p.isReady,
      connected: p.connected,
    })),
    rematchVotes: Array.from(room.rematchVotes),
    winnerSlot: room.winnerSlot,
    resultSummary: room.resultSummary,
    state: safeState,
  };
}

function broadcastRoomState(room: ActiveRoom) {
  if (!ioInstance) return;
  for (const player of room.players) {
    const sockets = userSockets.get(player.userId);
    if (!sockets) continue;
    const payload = serializeRoomForClient(room, player.userId);
    for (const sock of sockets) {
      if (sock.rooms.has(room.code)) {
        sock.emit('room:state', payload);
      }
    }
  }
}

async function persistRoomMatchResult(room: ActiveRoom) {
  if (room.matchPersisted || room.players.length < 2) return;
  room.matchPersisted = true;

  try {
    const winnerPlayer =
      room.winnerSlot && (room.winnerSlot as number) !== 0
        ? room.players.find((p) => p.slot === room.winnerSlot)
        : undefined;
    const winnerUserId = winnerPlayer ? winnerPlayer.userId : null;
    const durationSec = room.startedAt
      ? Math.max(5, Math.round((Date.now() - room.startedAt) / 1000))
      : 30;

    const insertedMatch = await db
      .insert(matches)
      .values({
        roomCode: room.code,
        gameSlug: room.gameSlug,
        mode: 'online',
        status: 'completed',
        winnerUserId,
        resultSummary: room.resultSummary,
        startedAt: room.startedAt ? new Date(room.startedAt) : new Date(),
        endedAt: new Date(),
      })
      .returning();

    const matchId = insertedMatch[0].id;
    room.matchDbId = matchId;

    for (const player of room.players) {
      const outcome: 'win' | 'loss' | 'draw' =
        room.winnerSlot === 0
          ? 'draw'
          : room.winnerSlot === player.slot
          ? 'win'
          : 'loss';

      let score = outcome === 'win' ? 400 : outcome === 'draw' ? 180 : 90;
      if ('kind' in room.state && room.state.kind === 'duel' && (player.slot === 1 || player.slot === 2)) {
        score = Math.max(score, room.state.players[player.slot]?.score ?? 0);
      } else if ('kind' in room.state && room.state.kind === 'table') {
        const tbl = room.state as TableSyncState;
        score = Math.max(score, (tbl.scores[player.slot - 1] ?? 0) * 100 + (outcome === 'win' ? 250 : 0));
      } else if (room.gameSlug === 'ludo-king') {
        const ludo = room.state as LudoState;
        const finishedCount = ludo.tokens[player.slot].filter((t) => t === 56).length;
        const captureBonus = (ludo.stats?.[player.slot]?.captures ?? 0) * 40;
        score = Math.max(score, finishedCount * 150 + captureBonus + (outcome === 'win' ? 350 : 0));
      }

      await db
        .insert(matchPlayers)
        .values({
          matchId,
          userId: player.userId,
          slot: player.slot,
          score,
          outcome,
          isReady: true,
        })
        .onConflictDoNothing();

      await recordGameScoreAndRewards({
        userId: player.userId,
        gameSlug: room.gameSlug,
        score,
        durationSec,
        difficulty: 'Online',
        outcome,
        isMultiplayerMatch: true,
        metadata: { roomCode: room.code, matchId },
      });
    }

    await db
      .update(multiplayerRooms)
      .set({ status: 'closed' })
      .where(eq(multiplayerRooms.code, room.code));
  } catch (err) {
    console.error('Failed to persist multiplayer match result:', err);
  }
}

export async function createMultiplayerRoom(
  gameSlug: MultiplayerGameSlug,
  hostUser: AuthenticatedUser,
  options?: { maxPlayers?: number; ludoRules?: Partial<LudoRulesConfig> }
): Promise<ActiveRoom> {
  const code = crypto.randomBytes(3).toString('hex').toUpperCase();
  const expiresAt = Date.now() + 30 * 60 * 1000;
  const maxPlayers =
    gameSlug === 'ludo-king'
      ? Math.max(2, Math.min(4, Math.floor(Number(options?.maxPlayers) || 2)))
      : 2;
  const ludoSeats = getSeatsForPlayerCount(maxPlayers);
  const ludoRules = sanitizeLudoRules(options?.ludoRules);
  const avatarUrl = await fetchUserAvatarUrl(hostUser.id);

  const room: ActiveRoom = {
    code,
    gameSlug,
    hostUserId: hostUser.id,
    status: 'waiting',
    maxPlayers,
    ludoRules: gameSlug === 'ludo-king' ? ludoRules : undefined,
    players: [
      {
        userId: hostUser.id,
        username: hostUser.username,
        avatarUrl,
        slot: ludoSeats[0] ?? 1,
        isReady: false,
        connected: true,
      },
    ],
    rematchVotes: new Set(),
    winnerSlot: null,
    resultSummary: '',
    startedAt: null,
    matchPersisted: false,
    matchDbId: null,
    expiresAt,
    state: createInitialGameState(gameSlug, ludoSeats, ludoRules),
  };

  activeRooms.set(code, room);
  hasPendingDbRooms = true;

  await db
    .insert(multiplayerRooms)
    .values({
      code,
      gameSlug,
      hostUserId: hostUser.id,
      status: 'open',
      maxPlayers,
      expiresAt: new Date(expiresAt),
    })
    .onConflictDoNothing();

  return room;
}

export function getActiveRoom(code: string): ActiveRoom | undefined {
  return activeRooms.get(code.toUpperCase());
}

export function attachMultiplayerServer(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: true,
      credentials: true,
    },
    path: '/socket.io',
    pingInterval: 15000,
    pingTimeout: 25000,
  });
  ioInstance = io;

  io.use(async (socket, next) => {
    try {
      const token =
        typeof socket.handshake.auth?.token === 'string'
          ? socket.handshake.auth.token
          : '';
      if (!token) {
        return next(new Error('Authentication required for multiplayer'));
      }
      const user = await verifyBearerToken(token);
      if (!user || user.status !== 'active') {
        return next(new Error('Invalid session token'));
      }
      (socket.data as { user: AuthenticatedUser }).user = user;
      next();
    } catch {
      next(new Error('Socket authentication failed'));
    }
  });

  io.on('connection', (socket) => {
    const user = (socket.data as { user: AuthenticatedUser }).user;

    if (!onlineUsers.has(user.id)) onlineUsers.set(user.id, new Set());
    onlineUsers.get(user.id)!.add(socket.id);

    if (!userSockets.has(user.id)) userSockets.set(user.id, new Set());
    userSockets.get(user.id)!.add(socket);

    io.emit('presence:update', { userId: user.id, online: true });

    for (const room of activeRooms.values()) {
      const existingPlayer = room.players.find((p) => p.userId === user.id);
      if (existingPlayer) {
        if (existingPlayer.disconnectTimer) {
          clearTimeout(existingPlayer.disconnectTimer);
          existingPlayer.disconnectTimer = undefined;
        }
        existingPlayer.connected = true;
        socket.join(room.code);
        broadcastRoomState(room);
      }
    }

    socket.on(
      'room:create',
      async (
        payload: {
          gameSlug: MultiplayerGameSlug;
          maxPlayers?: number;
          ludoRules?: Partial<LudoRulesConfig>;
        },
        cb?: (res: { ok: boolean; room?: unknown; error?: string }) => void
      ) => {
        try {
          if (!isMultiplayerGameSlug(String(payload?.gameSlug || ''))) {
            cb?.({ ok: false, error: 'Unsupported multiplayer game.' });
            return;
          }
          const room = await createMultiplayerRoom(payload.gameSlug, user, {
            maxPlayers: payload?.maxPlayers,
            ludoRules: payload?.ludoRules,
          });
          socket.join(room.code);
          cb?.({ ok: true, room: serializeRoomForClient(room, user.id) });
        } catch (err) {
          console.error('room:create error:', err);
          cb?.({ ok: false, error: 'Could not create room.' });
        }
      }
    );

    socket.on(
      'room:join',
      async (
        payload: { code: string },
        cb?: (res: { ok: boolean; room?: unknown; error?: string }) => void
      ) => {
        const code = String(payload?.code || '').trim().toUpperCase();
        const room = activeRooms.get(code);
        if (!room) {
          cb?.({ ok: false, error: 'Room not found or expired.' });
          return;
        }
        const existing = room.players.find((p) => p.userId === user.id);
        if (existing) {
          if (existing.disconnectTimer) {
            clearTimeout(existing.disconnectTimer);
            existing.disconnectTimer = undefined;
          }
          existing.connected = true;
          socket.join(code);
          broadcastRoomState(room);
          cb?.({ ok: true, room: serializeRoomForClient(room, user.id) });
          return;
        }
        if (room.status !== 'waiting') {
          cb?.({ ok: false, error: 'Match has already started.' });
          return;
        }
        if (room.players.length >= room.maxPlayers) {
          cb?.({ ok: false, error: 'Room is already full.' });
          return;
        }

        const possibleSeats = getSeatsForPlayerCount(room.maxPlayers);
        const takenSlots = new Set(room.players.map((p) => p.slot));
        const nextSeat = possibleSeats.find((s) => !takenSlots.has(s));
        if (!nextSeat) {
          cb?.({ ok: false, error: 'No available seat in room.' });
          return;
        }

        const avatarUrl = await fetchUserAvatarUrl(user.id);
        room.players.push({
          userId: user.id,
          username: user.username,
          avatarUrl,
          slot: nextSeat,
          isReady: false,
          connected: true,
        });
        socket.join(code);
        broadcastRoomState(room);
        cb?.({ ok: true, room: serializeRoomForClient(room, user.id) });
      }
    );

    socket.on(
      'room:invite',
      async (
        payload: { code: string; friendId: number },
        cb?: (res: { ok: boolean; error?: string }) => void
      ) => {
        try {
          const room = activeRooms.get(String(payload.code || '').toUpperCase());
          if (!room) {
            cb?.({ ok: false, error: 'Room not found.' });
            return;
          }
          const friendRows = await db
            .select({ id: users.id, username: users.username })
            .from(users)
            .where(eq(users.id, Number(payload.friendId)))
            .limit(1);
          if (friendRows.length === 0) {
            cb?.({ ok: false, error: 'Friend not found.' });
            return;
          }

          await db.insert(notifications).values({
            userId: friendRows[0].id,
            type: 'invite',
            title: 'Multiplayer Challenge',
            message: `${user.username} invited you to ${room.gameSlug} (Room ${room.code})`,
            link: `/?game=${room.gameSlug}&room=${room.code}`,
          });

          const friendSockets = userSockets.get(friendRows[0].id);
          if (friendSockets) {
            for (const fsock of friendSockets) {
              fsock.emit('invite:received', {
                fromUsername: user.username,
                gameSlug: room.gameSlug,
                roomCode: room.code,
              });
            }
          }
          cb?.({ ok: true });
        } catch {
          cb?.({ ok: false, error: 'Failed to send invite.' });
        }
      }
    );

    socket.on('matchmaking:join', async (payload: { gameSlug: MultiplayerGameSlug }) => {
      const slug = payload.gameSlug;
      if (!isMultiplayerGameSlug(String(slug || ''))) return;
      const q = matchmakingQueues.get(slug) || [];
      if (!q.includes(user.id)) q.push(user.id);

      const validQ = q.filter((uid) => isUserOnline(uid));
      matchmakingQueues.set(slug, validQ);

      if (validQ.length >= 2) {
        const u1Id = validQ.shift()!;
        const u2Id = validQ.shift()!;
        matchmakingQueues.set(slug, validQ);

        const [u1Row] = await db.select().from(users).where(eq(users.id, u1Id)).limit(1);
        const [u2Row] = await db.select().from(users).where(eq(users.id, u2Id)).limit(1);
        if (!u1Row || !u2Row) return;

        const room = await createMultiplayerRoom(slug, {
          id: u1Row.id,
          uid: u1Row.uid,
          username: u1Row.username,
          email: u1Row.email,
          role: u1Row.role,
          status: u1Row.status,
        });
        room.players.push({
          userId: u2Row.id,
          username: u2Row.username,
          slot: 2,
          isReady: true,
          connected: true,
        });
        room.players[0].isReady = true;
        room.status = 'playing';
        room.startedAt = Date.now();

        for (const uid of [u1Row.id, u2Row.id]) {
          const socks = userSockets.get(uid);
          if (socks) {
            for (const s of socks) {
              s.join(room.code);
              s.emit('matchmaking:matched', serializeRoomForClient(room, uid));
            }
          }
        }
      }
    });

    socket.on('matchmaking:leave', (payload: { gameSlug: MultiplayerGameSlug }) => {
      const q = matchmakingQueues.get(payload.gameSlug);
      if (!q) return;
      matchmakingQueues.set(
        payload.gameSlug,
        q.filter((uid) => uid !== user.id)
      );
    });

    socket.on('room:ready', async (payload: { code: string; ready: boolean }) => {
      const room = activeRooms.get(String(payload?.code || '').toUpperCase());
      if (!room) return;
      const player = room.players.find((p) => p.userId === user.id);
      if (!player) return;

      player.isReady = Boolean(payload.ready);

      if (
        room.status === 'waiting' &&
        room.players.length === room.maxPlayers &&
        room.players.every((p) => p.isReady)
      ) {
        if (room.gameSlug === 'ludo-king') {
          const activeSeats = room.players.map((p) => p.slot);
          room.state = createInitialLudoState(activeSeats, room.ludoRules);
        }
        room.status = 'playing';
        room.startedAt = Date.now();
        await db
          .update(multiplayerRooms)
          .set({ status: 'playing' })
          .where(eq(multiplayerRooms.code, room.code));
      }

      broadcastRoomState(room);
    });

    socket.on(
      'room:start',
      async (
        payload: { code: string },
        cb?: (res: { ok: boolean; error?: string }) => void
      ) => {
        const room = activeRooms.get(String(payload?.code || '').toUpperCase());
        if (!room || room.status !== 'waiting') {
          cb?.({ ok: false, error: 'Room is not waiting.' });
          return;
        }
        if (room.hostUserId !== user.id) {
          cb?.({ ok: false, error: 'Only the host can start the match early.' });
          return;
        }
        if (room.players.length < 2) {
          cb?.({ ok: false, error: 'At least 2 players are required.' });
          return;
        }
        if (!room.players.every((p) => p.isReady)) {
          cb?.({ ok: false, error: 'All joined players must mark Ready first.' });
          return;
        }

        if (room.gameSlug === 'ludo-king') {
          const activeSeats = room.players.map((p) => p.slot);
          room.state = createInitialLudoState(activeSeats, room.ludoRules);
        }
        room.status = 'playing';
        room.startedAt = Date.now();
        await db
          .update(multiplayerRooms)
          .set({ status: 'playing' })
          .where(eq(multiplayerRooms.code, room.code));

        broadcastRoomState(room);
        cb?.({ ok: true });
      }
    );

    socket.on('room:chat', (payload: { code: string; message: string }) => {
      const code = String(payload?.code || '').toUpperCase();
      const room = activeRooms.get(code);
      if (!room) return;
      const player = room.players.find((p) => p.userId === user.id);
      if (!player) return;

      const text = String(payload?.message || '').trim().slice(0, 160);
      if (!text) return;

      io.to(code).emit('room:chat_message', {
        id: `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        username: player.username,
        userId: player.userId,
        text,
        sentAt: Date.now(),
      });
    });

    socket.on(
      'game:move',
      async (
        payload: { code: string; move: Record<string, unknown> },
        cb?: (res: { ok: boolean; error?: string }) => void
      ) => {
        const room = activeRooms.get(String(payload?.code || '').toUpperCase());
        if (!room || room.status !== 'playing') {
          cb?.({ ok: false, error: 'Match is not active.' });
          return;
        }
        const player = room.players.find((p) => p.userId === user.id);
        if (!player) {
          cb?.({ ok: false, error: 'You are not a participant in this room.' });
          return;
        }

        // 1. Tic Tac Toe
        if (room.gameSlug === 'tic-tac-toe') {
          const st = room.state as TicTacToeState;
          if (st.turn !== player.slot) {
            cb?.({ ok: false, error: 'Not your turn.' });
            return;
          }
          const idx = Number(payload.move?.index);
          if (!Number.isInteger(idx) || idx < 0 || idx > 8 || st.board[idx] !== null) {
            cb?.({ ok: false, error: 'Invalid board cell.' });
            return;
          }
          st.board[idx] = player.slot === 1 ? 'X' : 'O';
          const outcome = checkTicTacToeWinner(st.board);
          if (outcome) {
            room.status = 'finished';
            if (outcome.winner === 'DRAW') {
              room.winnerSlot = 0;
              room.resultSummary = 'Match ended in a draw.';
            } else {
              room.winnerSlot = outcome.winner === 'X' ? 1 : 2;
              st.winningLine = outcome.line;
              const winnerName =
                room.players.find((p) => p.slot === room.winnerSlot)?.username || 'Winner';
              room.resultSummary = `${winnerName} wins Tic Tac Toe!`;
            }
            await persistRoomMatchResult(room);
          } else {
            st.turn = player.slot === 1 ? 2 : 1;
          }
          broadcastRoomState(room);
          cb?.({ ok: true });
          return;
        }

        // 2. Rock Paper Scissors
        if (room.gameSlug === 'rock-paper-scissors') {
          if (player.slot !== 1 && player.slot !== 2) {
            cb?.({ ok: false, error: 'Invalid player slot.' });
            return;
          }
          const slot2: 1 | 2 = player.slot;
          const st = room.state as RpsState;
          const choice = String(payload.move?.choice || '');
          if (choice !== 'rock' && choice !== 'paper' && choice !== 'scissors') {
            cb?.({ ok: false, error: 'Invalid RPS choice.' });
            return;
          }
          if (st.picks[slot2]) {
            cb?.({ ok: false, error: 'Choice already locked for this round.' });
            return;
          }
          st.picks[slot2] = choice;

          if (st.picks[1] && st.picks[2]) {
            const c1 = st.picks[1];
            const c2 = st.picks[2];
            let roundWin: 0 | 1 | 2 = 0;
            if (c1 !== c2) {
              if (
                (c1 === 'rock' && c2 === 'scissors') ||
                (c1 === 'paper' && c2 === 'rock') ||
                (c1 === 'scissors' && c2 === 'paper')
              ) {
                roundWin = 1;
                st.scores[0] += 1;
              } else {
                roundWin = 2;
                st.scores[1] += 1;
              }
            }
            st.lastRound = { p1Pick: c1, p2Pick: c2, winnerSlot: roundWin };
            st.picks = { 1: null, 2: null };

            if (st.scores[0] >= 3 || st.scores[1] >= 3 || st.round >= 5) {
              room.status = 'finished';
              if (st.scores[0] === st.scores[1]) {
                room.winnerSlot = 0;
                room.resultSummary = `Draw after 5 rounds (${st.scores[0]}-${st.scores[1]}).`;
              } else {
                room.winnerSlot = st.scores[0] > st.scores[1] ? 1 : 2;
                const winName =
                  room.players.find((p) => p.slot === room.winnerSlot)?.username || 'Winner';
                room.resultSummary = `${winName} wins Best-of-5 (${st.scores[0]}-${st.scores[1]})!`;
              }
              await persistRoomMatchResult(room);
            } else {
              st.round += 1;
            }
          }
          broadcastRoomState(room);
          cb?.({ ok: true });
          return;
        }

        // 3. Ludo King (Server-authoritative dice + tokens, 2-4 players)
        if (room.gameSlug === 'ludo-king') {
          const st = room.state as LudoState;
          if (st.turn !== player.slot) {
            cb?.({ ok: false, error: 'Wait for your turn.' });
            return;
          }
          const action = String(payload.move?.action || '');
          if (action === 'roll') {
            if (st.phase !== 'roll') {
              cb?.({ ok: false, error: 'Select a token first.' });
              return;
            }
            const diceVal = crypto.randomInt(1, 7);
            const { nextState } = applyLudoRoll(st, diceVal);
            room.state = nextState;
            broadcastRoomState(room);
            cb?.({ ok: true });
            return;
          }
          if (action === 'move') {
            const tokenIdx = Number(payload.move?.tokenIndex);
            const res = applyLudoMove(st, tokenIdx);
            if (!res) {
              cb?.({ ok: false, error: 'Illegal token move.' });
              return;
            }
            room.state = res.nextState;
            if (res.winner) {
              room.status = 'finished';
              room.winnerSlot = res.winner;
              const winName =
                room.players.find((p) => p.slot === res.winner)?.username ||
                LUDO_SEAT_META[res.winner].name;
              room.resultSummary = `${winName} (${LUDO_SEAT_META[res.winner].name}) got all 4 tokens home and wins Ludo King!`;
              await persistRoomMatchResult(room);
            }
            broadcastRoomState(room);
            cb?.({ ok: true });
            return;
          }
          cb?.({ ok: false, error: 'Invalid Ludo action.' });
          return;
        }

        // 4. UNO Cards (Server-authoritative hidden hands)
        if (room.gameSlug === 'uno-cards') {
          if (player.slot !== 1 && player.slot !== 2) {
            cb?.({ ok: false, error: 'Invalid player slot.' });
            return;
          }
          const slot2: 1 | 2 = player.slot;
          const st = room.state as UnoServerState;
          const action = String(payload.move?.action || '');
          if (action === 'uno') {
            if (st.hands[slot2].length <= 2) {
              st.unoCalled[slot2] = true;
              st.lastAction = `${player.username} shouted UNO!`;
              broadcastRoomState(room);
            }
            cb?.({ ok: true });
            return;
          }
          if (st.turn !== slot2) {
            cb?.({ ok: false, error: 'Not your turn.' });
            return;
          }
          if (action === 'draw') {
            const nextState = applyUnoDraw(st, slot2);
            if (!nextState) {
              cb?.({ ok: false, error: 'Cannot draw now.' });
              return;
            }
            room.state = nextState;
            broadcastRoomState(room);
            cb?.({ ok: true });
            return;
          }
          if (action === 'play') {
            const cardId = String(payload.move?.cardId || '');
            const chosenColor = payload.move?.chosenColor as UnoActiveColor | undefined;
            const res = applyUnoPlay(st, slot2, cardId, chosenColor);
            if ('error' in res) {
              cb?.({ ok: false, error: res.error });
              return;
            }
            room.state = res.nextState;
            if (res.winner) {
              room.status = 'finished';
              room.winnerSlot = res.winner;
              const winName =
                room.players.find((p) => p.slot === res.winner)?.username || 'Winner';
              room.resultSummary = `${winName} shed their final card and wins UNO!`;
              await persistRoomMatchResult(room);
            }
            broadcastRoomState(room);
            cb?.({ ok: true });
            return;
          }
          cb?.({ ok: false, error: 'Invalid UNO action.' });
          return;
        }

        // 5. Chess Blitz (Server-authoritative full legal chess)
        if (room.gameSlug === 'chess-blitz') {
          const st = room.state as ChessState;
          const expectedSlot = st.turn === 'w' ? 1 : 2;
          if (player.slot !== expectedSlot) {
            cb?.({ ok: false, error: 'Not your turn.' });
            return;
          }
          if (payload.move?.action === 'resign') {
            room.status = 'finished';
            room.winnerSlot = player.slot === 1 ? 2 : 1;
            const winName =
              room.players.find((p) => p.slot === room.winnerSlot)?.username || 'Winner';
            room.resultSummary = `${winName} wins by resignation.`;
            await persistRoomMatchResult(room);
            broadcastRoomState(room);
            cb?.({ ok: true });
            return;
          }
          const from = Number(payload.move?.from);
          const to = Number(payload.move?.to);
          const promo = payload.move?.promotion as ChessPieceType | undefined;
          const res = executeChessMove(st, from, to, promo);
          if (!res) {
            cb?.({ ok: false, error: 'Illegal chess move.' });
            return;
          }
          room.state = res.nextState;
          if (res.status === 'checkmate') {
            room.status = 'finished';
            room.winnerSlot = res.winnerColor === 'w' ? 1 : 2;
            const winName =
              room.players.find((p) => p.slot === room.winnerSlot)?.username || 'Winner';
            room.resultSummary = `Checkmate! ${winName} wins Chess Blitz!`;
            await persistRoomMatchResult(room);
          } else if (res.status === 'stalemate') {
            room.status = 'finished';
            room.winnerSlot = 0;
            room.resultSummary = 'Stalemate — match drawn.';
            await persistRoomMatchResult(room);
          }
          broadcastRoomState(room);
          cb?.({ ok: true });
          return;
        }

        // 6. Battleship Armada (Server-authoritative hidden fleet placement & radar shots)
        if (room.gameSlug === 'battleship-armada') {
          if (player.slot !== 1 && player.slot !== 2) {
            cb?.({ ok: false, error: 'Invalid player slot.' });
            return;
          }
          const slot2: 1 | 2 = player.slot;
          const st = room.state as BattleshipServerState;
          const action = String(payload.move?.action || '');
          if (action === 'deploy') {
            if (st.phase !== 'setup') {
              cb?.({ ok: false, error: 'Battle already underway.' });
              return;
            }
            const ships = payload.move?.ships as PlacedShip[];
            if (!validateFleetPlacement(ships)) {
              cb?.({ ok: false, error: 'Invalid fleet layout.' });
              return;
            }
            st.ships[slot2] = ships;
            if (st.ships[1] && st.ships[2]) {
              st.phase = 'battle';
              st.lastAction = 'Both fleets deployed! Player 1 fires first.';
            } else {
              st.lastAction = `${player.username} deployed fleet. Waiting for rival.`;
            }
            broadcastRoomState(room);
            cb?.({ ok: true });
            return;
          }
          if (action === 'fire') {
            const cellIdx = Number(payload.move?.cellIdx);
            const res = applyBattleshipShot(st, slot2, cellIdx);
            if ('error' in res) {
              cb?.({ ok: false, error: res.error });
              return;
            }
            room.state = res.nextState;
            if (res.winner) {
              room.status = 'finished';
              room.winnerSlot = res.winner;
              const winName =
                room.players.find((p) => p.slot === res.winner)?.username || 'Winner';
              room.resultSummary = `${winName} sunk the entire enemy armada!`;
              await persistRoomMatchResult(room);
            }
            broadcastRoomState(room);
            cb?.({ ok: true });
            return;
          }
          cb?.({ ok: false, error: 'Invalid Battleship action.' });
          return;
        }

        // 7. 8 Ball Pool & Carrom Pool (Live turn-based synchronized physics table)
        if (room.gameSlug === 'eight-ball-pool' || room.gameSlug === 'carrom-pool') {
          const st = room.state as TableSyncState;
          if (st.turn !== player.slot) {
            cb?.({ ok: false, error: 'Wait for your opponent to finish their shot.' });
            return;
          }
          const action = String(payload.move?.action || '');
          if (action === 'shoot') {
            if (player.slot !== 1 && player.slot !== 2) {
              cb?.({ ok: false, error: 'Invalid player slot.' });
              return;
            }
            const angle = Number(payload.move?.angle);
            const power = Number(payload.move?.power);
            if (!Number.isFinite(angle) || !Number.isFinite(power)) {
              cb?.({ ok: false, error: 'Invalid shot vector.' });
              return;
            }
            st.lastShot = {
              seq: (st.lastShot?.seq ?? 0) + 1,
              shooterSlot: player.slot,
              angle,
              power: Math.max(0.05, Math.min(1, power)),
              cueX: typeof payload.move?.cueX === 'number' ? payload.move.cueX : undefined,
              cueY: typeof payload.move?.cueY === 'number' ? payload.move.cueY : undefined,
              strikerX: typeof payload.move?.strikerX === 'number' ? payload.move.strikerX : undefined,
            };
            broadcastRoomState(room);
            cb?.({ ok: true });
            return;
          }
          if (action === 'commit') {
            const nextTurn = payload.move?.nextTurn === 2 ? 2 : 1;
            const scores = Array.isArray(payload.move?.scores)
              ? [Number(payload.move.scores[0]) || 0, Number(payload.move.scores[1]) || 0] as [number, number]
              : st.scores;
            st.tableData = (payload.move?.tableData as Record<string, unknown>) ?? st.tableData;
            st.scores = scores;
            st.turn = nextTurn;
            st.statusNote = String(payload.move?.summary || '').slice(0, 100) || `Player ${nextTurn}'s turn`;

            const winSlot = payload.move?.winnerSlot;
            if (winSlot === 1 || winSlot === 2 || winSlot === 0) {
              room.status = 'finished';
              room.winnerSlot = winSlot;
              const winName =
                room.players.find((p) => p.slot === winSlot)?.username || 'Winner';
              room.resultSummary =
                winSlot === 0
                  ? 'Match ended in a draw.'
                  : `${winName} wins ${room.gameSlug === 'eight-ball-pool' ? '8 Ball Pool' : 'Carrom Pool'}!`;
              await persistRoomMatchResult(room);
            }
            broadcastRoomState(room);
            cb?.({ ok: true });
            return;
          }
          cb?.({ ok: false, error: 'Invalid table move.' });
          return;
        }

        // 8. Asphalt Legends & Snake Battle (Synchronized-Seed Live Duel)
        if ('kind' in room.state && room.state.kind === 'duel') {
          if (player.slot !== 1 && player.slot !== 2) {
            cb?.({ ok: false, error: 'Invalid player slot.' });
            return;
          }
          const slot2: 1 | 2 = player.slot;
          const st = room.state as DuelState;
          if (payload.move?.type !== 'progress') {
            cb?.({ ok: false, error: 'Invalid duel update.' });
            return;
          }
          const maxScore = getGameBySlug(room.gameSlug)?.maxValidScore ?? 30000;
          const rawScore = Number(payload.move?.score);
          const safeScore = Number.isFinite(rawScore)
            ? Math.max(0, Math.min(maxScore, Math.floor(rawScore)))
            : 0;
          const detail = String(payload.move?.detail ?? '').trim().slice(0, 64) || 'Playing';
          const finished = Boolean(payload.move?.finished);
          const won = Boolean(payload.move?.won);

          const slotEntry = st.players[slot2];
          if (slotEntry.finished && !finished) {
            cb?.({ ok: true });
            return;
          }

          st.players[slot2] = {
            score: Math.max(slotEntry.score, safeScore),
            detail,
            finished: slotEntry.finished || finished,
            won: slotEntry.won || won,
          };

          if (st.players[1].finished && st.players[2].finished) {
            room.status = 'finished';
            const p1Prog = st.players[1];
            const p2Prog = st.players[2];
            const p1Name = room.players.find((p) => p.slot === 1)?.username || 'Player 1';
            const p2Name = room.players.find((p) => p.slot === 2)?.username || 'Player 2';

            if (p1Prog.won !== p2Prog.won) {
              room.winnerSlot = p1Prog.won ? 1 : 2;
            } else if (p1Prog.score !== p2Prog.score) {
              room.winnerSlot = p1Prog.score > p2Prog.score ? 1 : 2;
            } else {
              room.winnerSlot = 0;
            }

            if (room.winnerSlot === 0) {
              room.resultSummary = `Draw! Both players scored ${p1Prog.score.toLocaleString()} pts.`;
            } else {
              const winName = room.winnerSlot === 1 ? p1Name : p2Name;
              room.resultSummary = `${winName} wins ${p1Prog.score.toLocaleString()} vs ${p2Prog.score.toLocaleString()} pts!`;
            }
            await persistRoomMatchResult(room);
          }

          broadcastRoomState(room);
          cb?.({ ok: true });
        }
      }
    );

    socket.on('room:rematch', (payload: { code: string }) => {
      const room = activeRooms.get(String(payload?.code || '').toUpperCase());
      if (!room || room.status !== 'finished') return;
      const player = room.players.find((p) => p.userId === user.id);
      if (!player) return;

      room.rematchVotes.add(user.id);
      if (room.players.length >= 2 && room.rematchVotes.size >= room.players.length) {
        room.status = 'playing';
        room.rematchVotes.clear();
        room.winnerSlot = null;
        room.resultSummary = '';
        room.startedAt = Date.now();
        room.matchPersisted = false;
        room.matchDbId = null;
        const activeSeats = room.players.map((p) => p.slot);
        room.state = createInitialGameState(
          room.gameSlug,
          activeSeats,
          room.ludoRules || DEFAULT_LUDO_RULES
        );
      }
      broadcastRoomState(room);
    });

    socket.on('room:leave', async (payload: { code: string }) => {
      const code = String(payload?.code || '').toUpperCase();
      const room = activeRooms.get(code);
      if (!room) return;
      socket.leave(code);
      const leaving = room.players.find((p) => p.userId === user.id);
      room.players = room.players.filter((p) => p.userId !== user.id);
      if (room.players.length === 0) {
        activeRooms.delete(code);
      } else {
        if (room.hostUserId === user.id) {
          room.hostUserId = room.players[0].userId;
        }
        if (room.status === 'playing' && leaving) {
          if (room.gameSlug === 'ludo-king') {
            room.state = removeLudoSlot(room.state as LudoState, leaving.slot);
            if (room.players.length === 1) {
              const survivor = room.players[0];
              room.status = 'finished';
              room.winnerSlot = survivor.slot;
              room.resultSummary = `${survivor.username} wins — all other players left!`;
              await persistRoomMatchResult(room);
            }
          } else if (room.players.length === 1) {
            const survivor = room.players[0];
            room.status = 'finished';
            room.winnerSlot = survivor.slot;
            room.resultSummary = `${survivor.username} wins by forfeit!`;
            await persistRoomMatchResult(room);
          }
        }
        broadcastRoomState(room);
      }
    });

    socket.on('disconnect', () => {
      const uSocks = onlineUsers.get(user.id);
      if (uSocks) {
        uSocks.delete(socket.id);
        if (uSocks.size === 0) {
          onlineUsers.delete(user.id);
          io.emit('presence:update', { userId: user.id, online: false });
        }
      }
      const sockObjs = userSockets.get(user.id);
      if (sockObjs) {
        sockObjs.delete(socket);
        if (sockObjs.size === 0) userSockets.delete(user.id);
      }

      for (const [slug, queue] of matchmakingQueues.entries()) {
        if (queue.includes(user.id) && !isUserOnline(user.id)) {
          matchmakingQueues.set(
            slug,
            queue.filter((id) => id !== user.id)
          );
        }
      }

      if (!isUserOnline(user.id)) {
        for (const room of activeRooms.values()) {
          const p = room.players.find((pl) => pl.userId === user.id);
          if (p) {
            p.connected = false;
            broadcastRoomState(room);
            p.disconnectTimer = setTimeout(async () => {
              if (!isUserOnline(user.id) && room.status === 'playing') {
                if (room.gameSlug === 'ludo-king') {
                  const st = room.state as LudoState;
                  if (st.activeSeats.length > 2) {
                    room.state = removeLudoSlot(st, p.slot);
                    broadcastRoomState(room);
                    return;
                  }
                }
                const opp = room.players.find((pl) => pl.slot !== p.slot && pl.connected);
                const fallbackOpp = opp || room.players.find((pl) => pl.slot !== p.slot);
                room.status = 'finished';
                room.winnerSlot = fallbackOpp?.slot ?? (p.slot === 1 ? 2 : 1);
                room.resultSummary = `${fallbackOpp?.username || 'Opponent'} wins by forfeit (disconnect).`;
                await persistRoomMatchResult(room);
                broadcastRoomState(room);
              }
            }, 45000);
          }
        }
      }
    });
  });

  if (!cleanupTimerStarted) {
    cleanupTimerStarted = true;
    const cleanupTimer = setInterval(async () => {
      const now = Date.now();
      for (const [code, room] of activeRooms.entries()) {
        if (room.expiresAt < now) {
          activeRooms.delete(code);
        }
      }
      if (!hasPendingDbRooms) return;
      try {
        await db
          .delete(multiplayerRooms)
          .where(and(eq(multiplayerRooms.status, 'open'), lt(multiplayerRooms.expiresAt, new Date())));
        if (activeRooms.size === 0) {
          hasPendingDbRooms = false;
        }
      } catch (err) {
        console.warn('Multiplayer room cleanup skipped:', err instanceof Error ? err.message : String(err));
      }
    }, 60000);
    cleanupTimer.unref();
  }

  return io;
}
