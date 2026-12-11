import React, { useCallback, useEffect, useState } from 'react';
import { Search, UserPlus, Check, X, Trash2, Swords } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AppRoute } from '../components/Navbar';
import { GAME_CATALOG, MultiplayerGameSlug } from '../shared/gamesCatalog';

interface FriendItem {
  id: number;
  username: string;
  displayName: string;
  avatarUrl: string;
  level: number;
  xp: number;
  wins: number;
  totalGamesPlayed: number;
  online: boolean;
}

interface IncomingReq {
  requestId: number;
  senderId: number;
  username: string;
  displayName: string;
  avatarUrl: string;
  level: number;
}

interface SearchResult {
  id: number;
  username: string;
  displayName: string;
  avatarUrl: string;
  level: number;
  online: boolean;
}

interface ActivityItem {
  username: string;
  displayName: string;
  gameSlug: string;
  score: number;
  outcome: string;
  createdAt: string;
}

interface FriendsPageProps {
  onNavigate: (
    route: AppRoute,
    param?: string,
    options?: { roomCode?: string; mode?: 'solo' | 'friends' }
  ) => void;
}

export const FriendsPage: React.FC<FriendsPageProps> = ({ onNavigate }) => {
  const { user, apiFetch, pushToast, setAuthModalOpen } = useAuth();
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [incoming, setIncoming] = useState<IncomingReq[]>([]);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [challengeGameSlug, setChallengeGameSlug] = useState<MultiplayerGameSlug>('ludo-king');
  const [selectedProfile, setSelectedProfile] = useState<{
    player: FriendItem & { bio?: string; country?: string; bestStreak?: number };
    recentScores: { gameSlug: string; score: number; outcome: string }[];
  } | null>(null);

  const loadFriends = useCallback(() => {
    if (!user) return;
    apiFetch<{
      friends: FriendItem[];
      incomingRequests: IncomingReq[];
      friendActivity: ActivityItem[];
    }>('/api/friends')
      .then((d) => {
        setFriends(d.friends || []);
        setIncoming(d.incomingRequests || []);
        setActivity(d.friendActivity || []);
      })
      .catch(() => {});
  }, [user, apiFetch]);

  useEffect(() => {
    loadFriends();
  }, [loadFriends]);

  useEffect(() => {
    if (!user) return;
    const timer = setTimeout(() => {
      apiFetch<{ users: SearchResult[] }>(
        `/api/users/search?q=${encodeURIComponent(searchQ.trim())}`
      )
        .then((d) => setSearchResults(d.users || []))
        .catch(() => {});
    }, 250);
    return () => clearTimeout(timer);
  }, [user, searchQ, apiFetch]);

  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-white">Friends & Community</h1>
        <p className="text-sm text-slate-400">
          Sign in to find players, manage friend requests, see live online status, and send room
          invitations.
        </p>
        <button
          onClick={() => setAuthModalOpen(true)}
          className="px-5 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white"
        >
          Sign In
        </button>
      </div>
    );
  }

  const sendRequest = async (targetUserId: number) => {
    try {
      await apiFetch('/api/friends/request', {
        method: 'POST',
        body: JSON.stringify({ userId: targetUserId }),
      });
      pushToast('Request Sent', 'Your friend request has been delivered.', 'success');
    } catch (err) {
      pushToast('Could not send request', err instanceof Error ? err.message : '', 'error');
    }
  };

  const handleRequestAction = async (requestId: number, accept: boolean) => {
    try {
      await apiFetch(`/api/friends/${accept ? 'accept' : 'reject'}`, {
        method: 'POST',
        body: JSON.stringify({ requestId }),
      });
      pushToast(accept ? 'Friend Added' : 'Request Declined', undefined, 'success');
      loadFriends();
    } catch {
      // ignore
    }
  };

  const removeFriend = async (friendId: number) => {
    try {
      await apiFetch(`/api/friends/${friendId}`, { method: 'DELETE' });
      pushToast('Friend Removed');
      loadFriends();
    } catch {
      // ignore
    }
  };

  const viewProfile = async (id: number) => {
    try {
      const data = await apiFetch<{
        player: FriendItem & { bio?: string; country?: string; bestStreak?: number };
        recentScores: { gameSlug: string; score: number; outcome: string }[];
      }>(`/api/users/${id}/stats`);
      setSelectedProfile(data);
    } catch {
      // ignore
    }
  };

  const friendIds = new Set(friends.map((f) => f.id));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-white">Friends & Community</h1>
        <p className="text-sm text-slate-400 mt-1">
          Connect with competitors, view real-time presence, and launch multiplayer challenges.
        </p>
      </div>

      {/* Incoming Friend Requests */}
      {incoming.length > 0 && (
        <div className="rounded-xl border border-violet-500/30 bg-[#0D1324] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">Incoming Friend Requests</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {incoming.map((req) => (
              <div
                key={req.requestId}
                className="flex items-center justify-between p-3 rounded-lg bg-[#060913] border border-white/10"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={req.avatarUrl}
                    alt={req.username}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded object-cover"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">{req.displayName}</p>
                    <p className="text-[11px] text-slate-400 truncate">@{req.username}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => handleRequestAction(req.requestId, true)}
                    aria-label="Accept"
                    className="p-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleRequestAction(req.requestId, false)}
                    aria-label="Reject"
                    className="p-1.5 rounded bg-white/10 hover:bg-rose-600 text-slate-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-8 items-start">
        {/* Squad List + Activity */}
        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-xl border border-white/10 bg-[#0D1324] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-white">
                Your Friends ({friends.length})
              </h2>
              <div className="flex items-center gap-2 text-xs">
                <label htmlFor="challenge-game-select" className="text-slate-400">
                  Challenge Game:
                </label>
                <select
                  id="challenge-game-select"
                  value={challengeGameSlug}
                  onChange={(e) => setChallengeGameSlug(e.target.value as MultiplayerGameSlug)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#060913] border border-white/10 text-xs text-white"
                >
                  {GAME_CATALOG.map((g) => (
                    <option key={g.slug} value={g.slug}>
                      {g.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {friends.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                No friends added yet. Search players on the right to send a request.
              </p>
            ) : (
              <div className="divide-y divide-white/10">
                {friends.map((f) => (
                  <div
                    key={f.id}
                    className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div
                      onClick={() => viewProfile(f.id)}
                      className="flex items-center gap-3 cursor-pointer"
                    >
                      <img
                        src={f.avatarUrl}
                        alt={f.username}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-lg object-cover border border-white/10"
                      />
                      <div>
                        <p className="text-sm font-medium text-white hover:text-violet-300">
                          {f.displayName}
                        </p>
                        <p className="text-xs text-slate-400">
                          @{f.username} · Lv. {f.level} ·{' '}
                          <span className={f.online ? 'text-emerald-400' : 'text-slate-500'}>
                            {f.online ? 'Online' : 'Offline'}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() =>
                          onNavigate('game-detail', challengeGameSlug, { mode: 'friends' })
                        }
                        className="px-3 py-1.5 rounded-lg bg-violet-600/20 hover:bg-violet-600 border border-violet-500/40 text-xs font-medium text-violet-200 hover:text-white flex items-center gap-1"
                      >
                        <Swords className="w-3.5 h-3.5" />
                        Challenge
                      </button>
                      <button
                        onClick={() => removeFriend(f.id)}
                        aria-label="Remove friend"
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-white/5"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Friends Activity */}
          <div className="rounded-xl border border-white/10 bg-[#0D1324] p-5 space-y-3">
            <h2 className="text-base font-semibold text-white">Friends Activity</h2>
            {activity.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                Recent matches played by your friends will appear here.
              </p>
            ) : (
              <div className="divide-y divide-white/10 text-xs">
                {activity.map((act, idx) => (
                  <div key={idx} className="py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <span className="font-semibold text-white">{act.displayName}</span>{' '}
                      <span className="text-slate-400">played {act.gameSlug}</span>
                    </div>
                    <span className="font-mono text-violet-300 tabular-nums">
                      {act.score.toLocaleString()} pts ({act.outcome})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Search Players */}
        <div className="lg:col-span-5 space-y-6">
          <div className="rounded-xl border border-white/10 bg-[#0D1324] p-5 space-y-4">
            <h2 className="text-base font-semibold text-white">Discover Players</h2>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search by username or display name..."
                className="w-full pl-9 pr-3.5 py-2 rounded-lg bg-[#060913] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
              />
            </div>

            <div className="divide-y divide-white/10 max-h-96 overflow-y-auto">
              {searchResults.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">No matching players found.</p>
              ) : (
                searchResults.map((u) => (
                  <div
                    key={u.id}
                    className="py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div
                      onClick={() => viewProfile(u.id)}
                      className="flex items-center gap-2.5 min-w-0 cursor-pointer"
                    >
                      <img
                        src={u.avatarUrl}
                        alt={u.username}
                        referrerPolicy="no-referrer"
                        className="w-8 h-8 rounded-lg object-cover"
                      />
                      <div className="min-w-0">
                        <p className="font-medium text-white truncate">{u.displayName}</p>
                        <p className="text-slate-400 truncate">
                          @{u.username} · Lv. {u.level}
                        </p>
                      </div>
                    </div>

                    {friendIds.has(u.id) ? (
                      <span className="text-emerald-400 font-medium shrink-0">Friends</span>
                    ) : (
                      <button
                        onClick={() => sendRequest(u.id)}
                        className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center gap-1 shrink-0"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        Add
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          {selectedProfile && (
            <div className="rounded-xl border border-white/10 bg-[#0D1324] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <img
                    src={selectedProfile.player.avatarUrl}
                    alt={selectedProfile.player.username}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-xl object-cover border border-white/10"
                  />
                  <div>
                    <p className="text-sm font-bold text-white">
                      {selectedProfile.player.displayName}
                    </p>
                    <p className="text-xs text-slate-400">
                      @{selectedProfile.player.username} · Lv. {selectedProfile.player.level ?? 1}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedProfile(null)}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  Close
                </button>
              </div>
              {selectedProfile.player.bio && (
                <p className="text-xs text-slate-300">{selectedProfile.player.bio}</p>
              )}
              <div className="grid grid-cols-3 gap-2 text-center text-xs tabular-nums pt-2 border-t border-white/10">
                <div className="p-2 rounded bg-[#060913]">
                  <div className="text-slate-400">XP</div>
                  <div className="font-mono font-bold text-white">
                    {(selectedProfile.player.xp ?? 0).toLocaleString()}
                  </div>
                </div>
                <div className="p-2 rounded bg-[#060913]">
                  <div className="text-slate-400">Wins</div>
                  <div className="font-mono font-bold text-white">
                    {selectedProfile.player.wins ?? 0}
                  </div>
                </div>
                <div className="p-2 rounded bg-[#060913]">
                  <div className="text-slate-400">Games</div>
                  <div className="font-mono font-bold text-white">
                    {selectedProfile.player.totalGamesPlayed ?? 0}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
