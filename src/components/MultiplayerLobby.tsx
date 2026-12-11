import React, { useEffect, useState } from 'react';
import {
  Copy,
  Check,
  Users,
  Swords,
  RefreshCw,
  LogOut,
  Send,
  Link2,
  Share2,
  MessageSquare,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { MultiplayerGameSlug } from '../shared/gamesCatalog';
import { copyTextSafe, shareLinkSafe } from '../lib/share';

export interface DuelPlayerProgress {
  score: number;
  detail: string;
  finished: boolean;
  won: boolean;
}

export interface DuelRoomState {
  kind: 'duel';
  seed: number;
  players: {
    1: DuelPlayerProgress;
    2: DuelPlayerProgress;
  };
}

export function createSeededRng(seed: number): () => number {
  let s = (seed >>> 0) || 123456789;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface RoomPlayerView<TSlot extends number = 1 | 2> {
  userId: number;
  username: string;
  avatarUrl?: string;
  slot: TSlot;
  isReady: boolean;
  connected: boolean;
}

export interface RoomView<TSlot extends number = 1 | 2> {
  code: string;
  gameSlug: string;
  hostUserId: number;
  status: 'waiting' | 'playing' | 'finished';
  maxPlayers?: number;
  players: RoomPlayerView<TSlot>[];
  rematchVotes: number[];
  winnerSlot: 0 | TSlot | null;
  resultSummary: string;
  state: unknown;
}

interface ChatMsg {
  id: string;
  username: string;
  userId: number;
  text: string;
  sentAt: number;
}

interface FriendOption {
  id: number;
  username: string;
  displayName: string;
  online: boolean;
}

interface MultiplayerLobbyProps<TSlot extends number = 1 | 2> {
  gameSlug: MultiplayerGameSlug;
  initialRoomCode?: string;
  room: RoomView<TSlot> | null;
  onRoomChange: (room: RoomView<TSlot> | null) => void;
  roomSizeOptions?: number[];
  defaultMaxPlayers?: number;
  extraCreatePayload?: Record<string, unknown>;
  seatLabels?: Record<number, { name: string; dotClass: string; badgeClass: string }>;
}

export function extractRoomCode(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';
  try {
    if (trimmed.includes('http') || trimmed.includes('room=')) {
      const url = new URL(trimmed.startsWith('http') ? trimmed : `https://x.local/${trimmed}`);
      const param = url.searchParams.get('room');
      if (param) return param.trim().toUpperCase();
    }
  } catch {
    // fallback to plain code
  }
  return trimmed.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 10);
}

export function buildInviteLink(gameSlug: string, code: string): string {
  if (typeof window === 'undefined') return `/?game=${gameSlug}&room=${code}`;
  return `${window.location.origin}/?game=${encodeURIComponent(gameSlug)}&room=${encodeURIComponent(code)}`;
}

export function MultiplayerLobby<TSlot extends number = 1 | 2>({
  gameSlug,
  initialRoomCode,
  room,
  onRoomChange,
  roomSizeOptions,
  defaultMaxPlayers = 2,
  extraCreatePayload,
  seatLabels,
}: MultiplayerLobbyProps<TSlot>) {
  const { user, apiFetch, pushToast, setAuthModalOpen, refreshMe, loginAsGuest } = useAuth();
  const { socket, connected } = useSocket();
  const [joinInput, setJoinInput] = useState(initialRoomCode || '');
  const [guestName, setGuestName] = useState('');
  const [joiningGuest, setJoiningGuest] = useState(false);
  const [selectedMaxPlayers, setSelectedMaxPlayers] = useState<number>(defaultMaxPlayers);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [searching, setSearching] = useState(false);
  const [friends, setFriends] = useState<FriendOption[]>([]);
  const [selectedFriendId, setSelectedFriendId] = useState<string>('');
  const [chatMessages, setChatMessages] = useState<ChatMsg[]>([]);
  const [chatText, setChatText] = useState('');
  const [openRooms, setOpenRooms] = useState<
    { code: string; gameSlug: string; hostUsername: string; playerCount: number; maxPlayers?: number }[]
  >([]);

  useEffect(() => {
    if (!user) return;
    apiFetch<{ friends: FriendOption[] }>('/api/friends')
      .then((res) => setFriends(res.friends || []))
      .catch(() => {});
  }, [user, apiFetch]);

  useEffect(() => {
    fetch('/api/matches/rooms')
      .then((r) => r.json())
      .then((d) =>
        setOpenRooms(
          (d.rooms || []).filter((rm: { gameSlug: string }) => rm.gameSlug === gameSlug)
        )
      )
      .catch(() => {});
  }, [gameSlug, room]);

  useEffect(() => {
    if (!socket) return;

    const handleState = (nextRoom: RoomView<TSlot>) => {
      onRoomChange(nextRoom);
      if (nextRoom.status === 'finished') {
        refreshMe();
      }
    };

    const handleMatched = (matchedRoom: RoomView<TSlot>) => {
      setSearching(false);
      onRoomChange(matchedRoom);
      pushToast('Match found!', `Room ${matchedRoom.code} is live.`, 'success');
    };

    const handleChat = (msg: ChatMsg) => {
      setChatMessages((prev) => [...prev.slice(-24), msg]);
    };

    socket.on('room:state', handleState);
    socket.on('matchmaking:matched', handleMatched);
    socket.on('room:chat_message', handleChat);

    return () => {
      socket.off('room:state', handleState);
      socket.off('matchmaking:matched', handleMatched);
      socket.off('room:chat_message', handleChat);
    };
  }, [socket, onRoomChange, pushToast, refreshMe]);

  useEffect(() => {
    if (initialRoomCode && socket && connected && !room) {
      socket.emit(
        'room:join',
        { code: initialRoomCode },
        (res: { ok: boolean; room?: RoomView<TSlot>; error?: string }) => {
          if (res.ok && res.room) {
            onRoomChange(res.room);
          } else if (res.error) {
            pushToast('Could not join room', res.error, 'error');
          }
        }
      );
    }
  }, [initialRoomCode, socket, connected, room, onRoomChange, pushToast]);

  const handleGuestStart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guestName.trim()) return;
    setJoiningGuest(true);
    try {
      await loginAsGuest(guestName.trim());
    } catch (err) {
      pushToast('Could not enter', err instanceof Error ? err.message : '', 'error');
    } finally {
      setJoiningGuest(false);
    }
  };

  if (!user) {
    return (
      <div className="rounded-xl border border-violet-500/30 bg-[#0D1324] p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-white">
            {initialRoomCode
              ? `You are invited to Room ${initialRoomCode}`
              : 'Play With Friends — Invitation Code or Link'}
          </h3>
          <p className="text-xs text-slate-400 mt-1">
            Enter a quick nickname to join immediately, or sign in to save XP and leaderboard stats.
          </p>
        </div>

        <form onSubmit={handleGuestStart} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            required
            minLength={2}
            maxLength={20}
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            placeholder="Enter your nickname (e.g. Alex)"
            className="flex-1 px-3.5 py-2 rounded-lg bg-[#060913] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
          />
          <button
            type="submit"
            disabled={joiningGuest}
            className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-xs font-semibold text-white whitespace-nowrap"
          >
            {joiningGuest
              ? 'Joining...'
              : initialRoomCode
              ? `Join Room ${initialRoomCode}`
              : 'Continue as Guest'}
          </button>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-slate-200 whitespace-nowrap"
          >
            Sign In / Google
          </button>
        </form>
      </div>
    );
  }

  const createRoom = () => {
    if (!socket) return;
    setChatMessages([]);
    socket.emit(
      'room:create',
      {
        gameSlug,
        maxPlayers: roomSizeOptions ? selectedMaxPlayers : defaultMaxPlayers,
        ...(extraCreatePayload || {}),
      },
      (res: { ok: boolean; room?: RoomView<TSlot>; error?: string }) => {
        if (res.ok && res.room) {
          onRoomChange(res.room);
          window.history.replaceState(null, '', `/?game=${gameSlug}&room=${res.room.code}`);
          pushToast('Friend Room Ready', `Share code ${res.room.code} or the invite link.`, 'success');
        } else {
          pushToast('Failed to create room', res.error, 'error');
        }
      }
    );
  };

  const joinRoomByInput = (override?: string) => {
    if (!socket) return;
    const code = extractRoomCode(override ?? joinInput);
    if (!code) return;
    setChatMessages([]);
    socket.emit(
      'room:join',
      { code },
      (res: { ok: boolean; room?: RoomView<TSlot>; error?: string }) => {
        if (res.ok && res.room) {
          onRoomChange(res.room);
          window.history.replaceState(null, '', `/?game=${res.room.gameSlug}&room=${res.room.code}`);
        } else {
          pushToast('Unable to join room', res.error || 'Check invitation code or link', 'error');
        }
      }
    );
  };

  const toggleMatchmaking = () => {
    if (!socket) return;
    if (searching) {
      socket.emit('matchmaking:leave', { gameSlug });
      setSearching(false);
    } else {
      socket.emit('matchmaking:join', { gameSlug });
      setSearching(true);
    }
  };

  const sendInvite = () => {
    if (!socket || !room || !selectedFriendId) return;
    socket.emit(
      'room:invite',
      { code: room.code, friendId: Number(selectedFriendId) },
      (res: { ok: boolean; error?: string }) => {
        if (res.ok) {
          pushToast('Invitation Sent', 'Your friend received a live invite.', 'success');
        } else {
          pushToast('Invite Failed', res.error, 'error');
        }
      }
    );
  };

  const sendChat = (textToSend?: string) => {
    if (!socket || !room) return;
    const msg = (textToSend ?? chatText).trim();
    if (!msg) return;
    socket.emit('room:chat', { code: room.code, message: msg });
    if (!textToSend) setChatText('');
  };

  if (!room) {
    return (
      <div className="rounded-xl border border-white/10 bg-[#0D1324] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Play With Friends — Create or Join Room
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Live server: {connected ? 'Connected' : 'Connecting...'} · Generate an Invitation Code &
              Link or paste one from a friend.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {roomSizeOptions && roomSizeOptions.length > 0 && (
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#060913] border border-white/10">
                {roomSizeOptions.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setSelectedMaxPlayers(sz)}
                    className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                      selectedMaxPlayers === sz
                        ? 'bg-violet-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {sz}P
                  </button>
                ))}
              </div>
            )}
            <button
              onClick={createRoom}
              disabled={!connected}
              className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-xs font-semibold text-white whitespace-nowrap"
            >
              Create Friend Room
            </button>
            <button
              onClick={toggleMatchmaking}
              disabled={!connected}
              className={`px-4 py-2 rounded-lg border text-xs font-semibold whitespace-nowrap transition-colors ${
                searching
                  ? 'bg-amber-500/20 border-amber-500/40 text-amber-200'
                  : 'bg-white/5 hover:bg-white/10 border-white/15 text-white'
              }`}
            >
              {searching ? 'Searching Opponent (Cancel)' : 'Find Random Player'}
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={joinInput}
            onChange={(e) => setJoinInput(e.target.value)}
            placeholder="Paste Invitation Code (e.g. A4F9C2) or full Invitation Link"
            className="flex-1 px-3.5 py-2 rounded-lg bg-[#060913] border border-white/10 text-sm font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
          />
          <button
            onClick={() => joinRoomByInput()}
            disabled={!connected || !joinInput.trim()}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-semibold text-white whitespace-nowrap"
          >
            Join Friend Room
          </button>
        </div>

        {openRooms.length > 0 && (
          <div className="pt-2 border-t border-white/10">
            <p className="text-xs font-medium text-slate-400 mb-2">Open Rooms Waiting for Players</p>
            <div className="grid sm:grid-cols-2 gap-2">
              {openRooms.map((r) => (
                <div
                  key={r.code}
                  className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#060913] border border-white/10"
                >
                  <div className="text-xs">
                    <span className="font-mono font-semibold text-white">{r.code}</span>
                    <span className="text-slate-400 ml-2">Host: {r.hostUsername}</span>
                    <span className="text-slate-500 ml-2 tabular-nums">
                      ({r.playerCount}/{r.maxPlayers || 2})
                    </span>
                  </div>
                  <button
                    onClick={() => joinRoomByInput(r.code)}
                    className="px-2.5 py-1 rounded bg-violet-600 hover:bg-violet-500 text-xs font-medium text-white"
                  >
                    Join
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  const me = room.players.find((p) => p.userId === user.id);
  const maxP = room.maxPlayers || 2;
  const seatSequence =
    maxP === 4 ? [1, 3, 2, 4] : maxP === 3 ? [1, 3, 2] : [1, 2];
  const canHostStartEarly =
    room.status === 'waiting' &&
    room.hostUserId === user.id &&
    room.players.length >= 2 &&
    room.players.length < maxP &&
    room.players.every((p) => p.isReady);

  const myRematchVoted = room.rematchVotes.includes(user.id);
  const inviteUrl = buildInviteLink(room.gameSlug, room.code);

  const shareInvite = async () => {
    const outcome = await shareLinkSafe({
      title: 'Join my GAMEVERSE match',
      text: `Join my ${room.gameSlug} match on GAMEVERSE with code ${room.code}`,
      url: inviteUrl,
    });
    if (outcome === 'copied') {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
      pushToast('Invitation Link Copied', 'Send this link to your friend to join.', 'success');
    }
  };

  return (
    <div className="rounded-xl border border-white/10 bg-[#0D1324] p-4 space-y-4">
      {/* Invitation Code & Shareable Link Card */}
      <div className="rounded-lg bg-[#060913] border border-white/10 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div>
              <span className="text-[11px] text-slate-400 block">
                Invitation Code ({room.players.length}/{maxP} Players)
              </span>
              <span className="font-mono text-lg font-bold text-violet-300 tracking-widest">
                {room.code}
              </span>
            </div>
            <button
              onClick={async () => {
                const ok = await copyTextSafe(room.code);
                if (ok) {
                  setCopiedCode(true);
                  setTimeout(() => setCopiedCode(false), 1800);
                }
              }}
              className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-200 flex items-center gap-1.5"
            >
              {copiedCode ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedCode ? 'Copied' : 'Copy Code'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {room.status === 'waiting' && me && (
              <button
                onClick={() => socket?.emit('room:ready', { code: room.code, ready: !me.isReady })}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  me.isReady
                    ? 'bg-emerald-600 text-white'
                    : 'bg-violet-600 hover:bg-violet-500 text-white'
                }`}
              >
                {me.isReady ? 'Ready (Click to Cancel)' : 'Mark Ready'}
              </button>
            )}
            {canHostStartEarly && (
              <button
                onClick={() =>
                  socket?.emit(
                    'room:start',
                    { code: room.code },
                    (res: { ok: boolean; error?: string }) => {
                      if (!res.ok && res.error) {
                        pushToast('Cannot start match', res.error, 'error');
                      }
                    }
                  )
                }
                className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold whitespace-nowrap"
              >
                Start Now ({room.players.length}P)
              </button>
            )}
            {room.status === 'finished' && (
              <button
                onClick={() => socket?.emit('room:rematch', { code: room.code })}
                disabled={myRematchVoted}
                className="px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {myRematchVoted
                  ? `Waiting (${room.rematchVotes.length}/${room.players.length})`
                  : 'Rematch'}
              </button>
            )}
            <button
              onClick={() => {
                socket?.emit('room:leave', { code: room.code });
                window.history.replaceState(
                  null,
                  '',
                  `/?game=${encodeURIComponent(room.gameSlug)}&mode=friends`
                );
                onRoomChange(null);
              }}
              className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-300 flex items-center gap-1.5 whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Leave
            </button>
          </div>
        </div>

        {/* Shareable Invitation Link Row */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-white/10">
          <div className="flex-1 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0D1324] border border-white/10 text-xs text-slate-300 overflow-hidden">
            <Link2 className="w-3.5 h-3.5 text-blue-400 shrink-0" />
            <span className="font-mono truncate">{inviteUrl}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={async () => {
                const ok = await copyTextSafe(inviteUrl);
                if (ok) {
                  setCopiedLink(true);
                  setTimeout(() => setCopiedLink(false), 1800);
                  pushToast('Invitation Link Copied', 'Send this link to your friend to join.', 'success');
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedLink ? 'Link Copied' : 'Copy Invite Link'}
            </button>
            <button
              onClick={shareInvite}
              aria-label="Share Invitation Link"
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200"
            >
              <Share2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Players Status Bar (Supports 2, 3, or 4 seats) */}
      <div className={`grid gap-2.5 ${maxP > 2 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-2'}`}>
        {seatSequence.map((slot) => {
          const p = room.players.find((pl) => pl.slot === slot);
          const seatInfo = seatLabels?.[slot];
          return (
            <div
              key={slot}
              className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg bg-[#060913] border border-white/10 text-xs"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {p?.avatarUrl ? (
                  <img
                    src={p.avatarUrl}
                    alt={p.username}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full object-cover border border-white/20 shrink-0"
                  />
                ) : (
                  <div className="w-6 h-6 rounded-full bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
                    {seatInfo ? (
                      <span className={`w-2.5 h-2.5 rounded-full ${seatInfo.dotClass}`} />
                    ) : (
                      <Users className="w-3.5 h-3.5 text-slate-400" />
                    )}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="font-semibold text-white truncate">
                    {p ? p.username : `Waiting (${seatInfo ? seatInfo.name : `Seat ${slot}`})...`}
                  </div>
                  <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                    {seatInfo && <span className={seatInfo.badgeClass}>{seatInfo.name}</span>}
                    {p && p.userId === user.id && <span>(You)</span>}
                    {p && p.userId === room.hostUserId && <span>· Host</span>}
                  </div>
                </div>
              </div>
              {p && (
                <span
                  className={`shrink-0 font-medium ${
                    !p.connected
                      ? 'text-amber-400'
                      : room.status === 'waiting'
                      ? p.isReady
                        ? 'text-emerald-400'
                        : 'text-slate-400'
                      : 'text-emerald-400'
                  }`}
                >
                  {!p.connected
                    ? 'Reconnecting'
                    : room.status === 'waiting'
                    ? p.isReady
                      ? 'Ready'
                      : 'Not Ready'
                    : 'Playing'}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Invite a friend from friend list */}
      {room.status === 'waiting' && room.players.length < maxP && friends.length > 0 && (
        <div className="flex items-center gap-2 pt-2 border-t border-white/10">
          <select
            value={selectedFriendId}
            onChange={(e) => setSelectedFriendId(e.target.value)}
            className="flex-1 px-3 py-2 rounded-lg bg-[#060913] border border-white/10 text-xs text-white"
          >
            <option value="">Or send direct invite to a friend...</option>
            {friends.map((f) => (
              <option key={f.id} value={f.id}>
                {f.displayName} (@{f.username}) {f.online ? '— Online' : ''}
              </option>
            ))}
          </select>
          <button
            onClick={sendInvite}
            disabled={!selectedFriendId}
            className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" />
            Invite
          </button>
        </div>
      )}

      {/* Comfortable In-Room Quick Chat & Reactions */}
      {room.players.length >= 2 && (
        <div className="rounded-lg bg-[#060913] border border-white/10 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-violet-400" /> Room Chat
            </span>
            <div className="flex flex-wrap gap-1.5">
              {['Good luck!', 'Nice move!', 'GG!', 'Rematch?'].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendChat(q)}
                  className="px-2 py-0.5 rounded bg-white/5 hover:bg-violet-600/30 text-[11px] text-slate-300"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {chatMessages.length > 0 && (
            <div className="max-h-24 overflow-y-auto space-y-1 text-xs border-t border-white/10 pt-2">
              {chatMessages.map((m) => (
                <div key={m.id} className="text-slate-300">
                  <span className="font-semibold text-violet-300">{m.username}: </span>
                  <span>{m.text}</span>
                </div>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendChat();
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              maxLength={160}
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              placeholder="Say something to your friends..."
              className="flex-1 px-3 py-1.5 rounded-md bg-[#0D1324] border border-white/10 text-xs text-white placeholder:text-slate-500"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/15 text-xs font-medium text-white"
            >
              Send
            </button>
          </form>
        </div>
      )}

      {room.status === 'finished' && room.resultSummary && (
        <div className="p-3 rounded-lg bg-violet-600/20 border border-violet-500/40 text-xs font-semibold text-white flex items-center gap-2">
          <Swords className="w-4 h-4 text-violet-300" />
          {room.resultSummary}
        </div>
      )}
    </div>
  );
}

export const LiveDuelScoreboard: React.FC<{
  room: RoomView | null;
  myUserId?: number;
}> = ({ room, myUserId }) => {
  if (!room || room.status === 'waiting') return null;
  const duelState = room.state as DuelRoomState | undefined;
  if (!duelState || duelState.kind !== 'duel') return null;

  return (
    <div className="grid grid-cols-2 gap-3">
      {[1, 2].map((slot) => {
        const p = room.players.find((pl) => pl.slot === slot);
        const prog = duelState.players[slot as 1 | 2];
        const isMe = p?.userId === myUserId;
        return (
          <div
            key={slot}
            className={`px-4 py-3 rounded-xl border text-xs tabular-nums ${
              isMe
                ? 'bg-violet-600/15 border-violet-500/40'
                : 'bg-[#060913] border-white/10'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-white truncate">
                {p?.username || `Player ${slot}`} {isMe ? '(You)' : ''}
              </span>
              <span
                className={`text-[11px] font-medium ${
                  prog.finished
                    ? prog.won
                      ? 'text-emerald-400'
                      : 'text-amber-300'
                    : 'text-blue-300'
                }`}
              >
                {prog.finished ? (prog.won ? 'Solved' : 'Finished') : 'Live'}
              </span>
            </div>
            <div className="flex items-baseline justify-between mt-1.5">
              <span className="text-lg font-mono font-bold text-white">
                {prog.score.toLocaleString()} pts
              </span>
              <span className="text-[11px] text-slate-400 truncate ml-2">{prog.detail}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
};
