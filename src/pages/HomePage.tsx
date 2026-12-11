import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Bot, Users, Trophy, Swords, Target, Link2, Copy, Check, Share2 } from 'lucide-react';
import { AppRoute } from '../components/Navbar';
import { GameArtwork } from '../components/GameArtwork';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { buildInviteLink, extractRoomCode, RoomView } from '../components/MultiplayerLobby';
import { GAME_CATALOG, MultiplayerGameSlug } from '../shared/gamesCatalog';
import { copyTextSafe, shareLinkSafe } from '../lib/share';

interface GameItem {
  slug: string;
  title: string;
  tagline: string;
  categorySlug: string;
  difficulty: string;
  isMultiplayer: boolean;
  thumbnailUrl: string;
  isFeatured: boolean;
  playCount: number;
}

interface SummaryData {
  stats: {
    totalPlayers: number;
    totalPlays: number;
    totalMatches: number;
    activeGames: number;
  };
  settings: Record<string, string>;
  topPlayers: {
    userId: number;
    username: string;
    displayName: string;
    avatarUrl: string;
    xp: number;
    level: number;
    wins: number;
  }[];
}

interface ChallengeItem {
  id: number;
  slug: string;
  title: string;
  description: string;
  gameSlug: string;
  targetValue: number;
  xpReward: number;
  coinReward: number;
  progress: number;
  completed: boolean;
}

interface HomePageProps {
  onNavigate: (
    route: AppRoute,
    param?: string,
    options?: { roomCode?: string; mode?: 'solo' | 'friends' }
  ) => void;
}

export const HomePage: React.FC<HomePageProps> = ({ onNavigate }) => {
  const { user, token, loginAsGuest, pushToast, setAuthModalOpen } = useAuth();
  const { socket, connected } = useSocket();
  const [games, setGames] = useState<GameItem[]>([]);
  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [challenges, setChallenges] = useState<ChallengeItem[]>([]);
  const [showcaseTab, setShowcaseTab] = useState<'all' | 'featured' | 'multiplayer' | 'popular'>('all');
  const [loading, setLoading] = useState(true);

  // Hero Dual-Mode Launcher state
  const [launcherMode, setLauncherMode] = useState<'solo' | 'friends'>('friends');
  const [soloGameSlug, setSoloGameSlug] = useState('eight-ball-pool');
  const [friendGameSlug, setFriendGameSlug] = useState<MultiplayerGameSlug>('ludo-king');
  const [joinInput, setJoinInput] = useState('');
  const [guestNick, setGuestNick] = useState('');
  const [createdCode, setCreatedCode] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [pendingQuickCreate, setPendingQuickCreate] = useState(false);

  useEffect(() => {
    const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};
    Promise.all([
      fetch('/api/games', { headers }).then((r) => r.json()),
      fetch('/api/platform/summary').then((r) => r.json()),
      fetch('/api/challenges', { headers }).then((r) => r.json()),
    ])
      .then(([gData, sData, cData]) => {
        setGames(gData.games || []);
        setSummary(sData);
        setChallenges(cData.challenges || []);
      })
      .finally(() => setLoading(false));
  }, [token]);

  useEffect(() => {
    if (!pendingQuickCreate || !socket || !connected) return;
    setPendingQuickCreate(false);
    socket.emit(
      'room:create',
      { gameSlug: friendGameSlug },
      (res: { ok: boolean; room?: RoomView; error?: string }) => {
        if (res.ok && res.room) {
          setCreatedCode(res.room.code);
          pushToast('Room Created', `Code ${res.room.code} ready to share!`, 'success');
        } else {
          onNavigate('game-detail', friendGameSlug, { mode: 'friends' });
        }
      }
    );
  }, [pendingQuickCreate, socket, connected, friendGameSlug, onNavigate, pushToast]);

  const handleQuickCreateFriendRoom = async () => {
    if (!user) {
      if (guestNick.trim().length >= 2) {
        try {
          setPendingQuickCreate(true);
          await loginAsGuest(guestNick.trim());
          return;
        } catch (err) {
          setPendingQuickCreate(false);
          pushToast('Guest login failed', err instanceof Error ? err.message : '', 'error');
          return;
        }
      } else {
        setAuthModalOpen(true);
        return;
      }
    }
    if (socket && connected) {
      socket.emit(
        'room:create',
        { gameSlug: friendGameSlug },
        (res: { ok: boolean; room?: RoomView; error?: string }) => {
          if (res.ok && res.room) {
            setCreatedCode(res.room.code);
            pushToast('Room Created', `Code ${res.room.code} ready to share!`, 'success');
          } else {
            onNavigate('game-detail', friendGameSlug, { mode: 'friends' });
          }
        }
      );
    } else {
      setPendingQuickCreate(true);
    }
  };

  const handleQuickJoin = () => {
    const trimmed = joinInput.trim();
    if (!trimmed) return;

    // Detect if user pasted a full invitation URL with ?game=...&room=...
    let targetSlug: string = friendGameSlug;
    try {
      if (trimmed.includes('game=')) {
        const url = new URL(trimmed.startsWith('http') ? trimmed : `https://x.local/${trimmed}`);
        const g = url.searchParams.get('game');
        if (g) targetSlug = g;
      }
    } catch {
      // ignore
    }

    const code = extractRoomCode(trimmed);
    if (!code) {
      pushToast('Enter a valid Invitation Code or Link', undefined, 'error');
      return;
    }
    onNavigate('game-detail', targetSlug, { roomCode: code, mode: 'friends' });
  };

  const handleShareWebsite = async () => {
    const siteUrl = typeof window !== 'undefined' ? window.location.origin : '/';
    const outcome = await shareLinkSafe({
      title: 'GAMEVERSE — Play Together',
      text: 'Play Ludo, Chess, 8 Ball Pool, Carrom, Snake Battle & more together on GAMEVERSE!',
      url: siteUrl,
    });
    if (outcome === 'copied') {
      pushToast('Website Link Copied', 'Send it to your friends to open on any phone or computer.', 'success');
    } else if (outcome === 'shared') {
      pushToast('Ready to Play Together', 'Shared GAMEVERSE link!', 'success');
    }
  };

  const displayedGames = games
    .filter((g) => {
      if (showcaseTab === 'featured') return g.isFeatured;
      if (showcaseTab === 'multiplayer') return g.isMultiplayer;
      return true;
    })
    .sort((a, b) => (showcaseTab === 'popular' ? b.playCount - a.playCount : 0));

  return (
    <div className="space-y-16 pb-16">
      {summary?.settings?.announcement && (
        <div className="border-b border-white/10 bg-[#0A1020]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 text-xs text-slate-300 flex items-center justify-between gap-4">
            <span className="truncate">{summary.settings.announcement}</span>
            <button
              onClick={() => onNavigate('games')}
              className="text-violet-400 hover:text-violet-300 font-medium whitespace-nowrap shrink-0"
            >
              Browse Arena
            </button>
          </div>
        </div>
      )}

      {/* Hero Split: Left Brand + Two Primary Play Modes, Right Live Interactive Launcher */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-8">
        <div className="relative rounded-2xl overflow-hidden border border-white/10 bg-[#0B1122]">
          <img
            src="/src/assets/images/hero_arena_banner_1796540956254.jpg"
            alt="GAMEVERSE Competitive Arena"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-40"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#060913] via-[#060913]/90 to-[#060913]/75" />

          <div className="relative z-10 p-6 sm:p-10 lg:p-12 grid lg:grid-cols-12 gap-8 items-stretch">
            {/* Left Column: Value Proposition + Two Clear Play Mode CTAs */}
            <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3 }}
                className="space-y-4"
              >
                <p className="text-xs font-medium tracking-wider text-violet-300">
                  One Platform · Multiple Games · Endless Fun
                </p>
                <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white leading-tight [text-wrap:balance]">
                  Play solo against smart AI or challenge friends via instant invite link.
                </h1>
                <p className="text-base text-slate-300 leading-relaxed max-w-xl">
                  Choose <strong className="text-white">Play Solo – Computer</strong> to sharpen your
                  skills across ten playable titles, or pick{' '}
                  <strong className="text-white">Play With Friends</strong> to generate a room code
                  and shareable invitation link in seconds.
                </p>
              </motion.div>

              <div className="grid sm:grid-cols-2 gap-3.5 pt-2">
                <button
                  onClick={() => {
                    setLauncherMode('solo');
                    onNavigate('game-detail', soloGameSlug, { mode: 'solo' });
                  }}
                  className="p-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-left transition-colors border border-violet-400/30"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-white flex items-center gap-2">
                      <Bot className="w-4 h-4" />
                      Play Solo – Computer
                    </span>
                    <ArrowRight className="w-4 h-4 text-white/80" />
                  </div>
                  <p className="text-xs text-violet-100/85 mt-1">
                    Instant AI duels & high-score arcade runs
                  </p>
                </button>

                <button
                  onClick={() => setLauncherMode('friends')}
                  className="p-4 rounded-xl bg-[#0D152B]/90 hover:bg-[#131E3C] text-left transition-colors border border-blue-500/40"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-white flex items-center gap-2">
                      <Users className="w-4 h-4 text-blue-400" />
                      Play With Friends
                    </span>
                    <Link2 className="w-4 h-4 text-blue-400" />
                  </div>
                  <p className="text-xs text-slate-300 mt-1">
                    Share an Invitation Code or Link to join
                  </p>
                </button>
              </div>
            </div>

            {/* Right Column: Interactive Dual-Mode Arena Panel */}
            <div className="lg:col-span-5 rounded-xl border border-white/15 bg-[#090E1C]/95 backdrop-blur-md p-5 flex flex-col justify-between space-y-4">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#060913] border border-white/10">
                <button
                  onClick={() => setLauncherMode('friends')}
                  className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors ${
                    launcherMode === 'friends'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Friends · Code / Link
                </button>
                <button
                  onClick={() => setLauncherMode('solo')}
                  className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors ${
                    launcherMode === 'solo'
                      ? 'bg-violet-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Solo · Computer
                </button>
              </div>

              {launcherMode === 'friends' ? (
                <div className="space-y-4 flex-1 flex flex-col justify-between">
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        1. Select Game (All 10 Support Friends)
                      </label>
                      <select
                        value={friendGameSlug}
                        onChange={(e) => {
                          setFriendGameSlug(e.target.value as MultiplayerGameSlug);
                          setCreatedCode(null);
                        }}
                        className="w-full px-3 py-2 rounded-lg bg-[#060913] border border-white/10 text-xs text-white"
                      >
                        {(games.length > 0 ? games : GAME_CATALOG).map((g) => (
                          <option key={g.slug} value={g.slug}>
                            {g.title} ({g.categorySlug})
                          </option>
                        ))}
                      </select>
                    </div>

                    {!user && (
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1">
                          Your Nickname (Guest Quick-Play)
                        </label>
                        <input
                          type="text"
                          value={guestNick}
                          onChange={(e) => setGuestNick(e.target.value)}
                          placeholder="Enter nickname or sign in"
                          className="w-full px-3 py-2 rounded-lg bg-[#060913] border border-white/10 text-xs text-white placeholder:text-slate-500"
                        />
                      </div>
                    )}

                    {!createdCode ? (
                      <button
                        onClick={handleQuickCreateFriendRoom}
                        disabled={pendingQuickCreate}
                        className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-xs font-semibold text-white transition-colors"
                      >
                        {pendingQuickCreate ? 'Creating Room...' : 'Generate Invitation Code & Link'}
                      </button>
                    ) : (
                      <div className="p-3 rounded-lg bg-[#060913] border border-blue-500/40 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <div>
                            <span className="text-[11px] text-slate-400 block">Invitation Code</span>
                            <span className="font-mono text-base font-bold text-blue-300 tracking-widest">
                              {createdCode}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={async () => {
                                const link = buildInviteLink(friendGameSlug, createdCode);
                                const ok = await copyTextSafe(link);
                                if (ok) {
                                  setCopiedInvite(true);
                                  setTimeout(() => setCopiedInvite(false), 1800);
                                  pushToast('Invitation Link Copied', 'Share it with your friend!', 'success');
                                }
                              }}
                              className="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white flex items-center gap-1.5"
                            >
                              {copiedInvite ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              {copiedInvite ? 'Copied' : 'Copy Link'}
                            </button>
                            <button
                              type="button"
                              aria-label="Share invitation link"
                              onClick={async () => {
                                const link = buildInviteLink(friendGameSlug, createdCode);
                                const outcome = await shareLinkSafe({
                                  title: 'Join my GAMEVERSE match',
                                  text: `Join my ${friendGameSlug} room (${createdCode}) on GAMEVERSE!`,
                                  url: link,
                                });
                                if (outcome === 'copied') {
                                  setCopiedInvite(true);
                                  setTimeout(() => setCopiedInvite(false), 1800);
                                  pushToast('Invitation Link Copied', 'Share it with your friend!', 'success');
                                }
                              }}
                              className="p-1.5 rounded bg-white/10 hover:bg-white/15 text-slate-200"
                            >
                              <Share2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <button
                          onClick={() =>
                            onNavigate('game-detail', friendGameSlug, {
                              roomCode: createdCode,
                              mode: 'friends',
                            })
                          }
                          className="w-full py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white"
                        >
                          Enter Match Room Now →
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-white/10 space-y-2">
                    <label className="block text-xs font-medium text-slate-300">
                      Have a Friend&apos;s Code or Invitation Link?
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={joinInput}
                        onChange={(e) => setJoinInput(e.target.value)}
                        placeholder="Code (e.g. A4F9C2) or Link"
                        className="flex-1 px-3 py-2 rounded-lg bg-[#060913] border border-white/10 text-xs font-mono text-white placeholder:text-slate-500"
                      />
                      <button
                        onClick={handleQuickJoin}
                        className="px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white whitespace-nowrap"
                      >
                        Join
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4 flex-1 flex flex-col justify-between">
                  <div className="space-y-3">
                    <label className="block text-xs font-medium text-slate-300">
                      Choose a Game vs Computer / Solo Challenge
                    </label>
                    <select
                      value={soloGameSlug}
                      onChange={(e) => setSoloGameSlug(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-lg bg-[#060913] border border-white/10 text-xs text-white"
                    >
                      {(games.length > 0 ? games : GAME_CATALOG).map((g) => (
                        <option key={g.slug} value={g.slug}>
                          {g.title} ({g.categorySlug})
                        </option>
                      ))}
                    </select>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Battle adaptive Computer opponents with selectable difficulty or chase new
                      personal records across arcade and puzzle arenas.
                    </p>
                  </div>
                  <button
                    onClick={() => onNavigate('game-detail', soloGameSlug, { mode: 'solo' })}
                    className="w-full py-2.5 px-4 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white"
                  >
                    Launch Solo Game
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Full-width 4-column Platform Stats strip */}
        <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Active Games', value: summary?.stats.activeGames ?? 10 },
            { label: 'Registered Players', value: summary?.stats.totalPlayers ?? 0 },
            { label: 'Matches Logged', value: summary?.stats.totalPlays ?? 0 },
            { label: 'Multiplayer Duels', value: summary?.stats.totalMatches ?? 0 },
          ].map((kpi) => (
            <div
              key={kpi.label}
              className="rounded-xl border border-white/10 bg-[#0D1324] px-5 py-4 flex items-center justify-between"
            >
              <span className="text-xs text-slate-400">{kpi.label}</span>
              <span className="text-xl font-bold font-mono tabular-nums text-white">
                {kpi.value.toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Curated Showcase Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-white">Arena Catalog</h2>
            <p className="text-sm text-slate-400 mt-1">
              Launch solo vs computer or open a friend invitation room directly from any card.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0D1324] border border-white/10 self-start">
            {(
              [
                ['all', `All Games (${games.length || 10})`],
                ['featured', 'Featured'],
                ['multiplayer', 'Multiplayer'],
                ['popular', 'Most Played'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setShowcaseTab(key)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  showcaseTab === key
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-72 rounded-xl border border-white/10 bg-[#0D1324] animate-pulse"
              />
            ))}
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {displayedGames.map((game) => (
              <div
                key={game.slug}
                onClick={() => onNavigate('game-detail', game.slug)}
                className="group cursor-pointer rounded-xl border border-white/10 bg-[#0D1324] hover:border-violet-500/40 transition-colors overflow-hidden flex flex-col"
              >
                <GameArtwork slug={game.slug} thumbnailUrl={game.thumbnailUrl} title={game.title} />
                <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                  <div>
                    <div className="text-xs text-slate-400 flex items-center gap-2 capitalize">
                      <span>{game.categorySlug}</span>
                      <span aria-hidden="true">·</span>
                      <span>{game.difficulty}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {game.isMultiplayer ? 'Solo + Friend Code/Link' : 'Solo'}
                      </span>
                    </div>
                    <h3 className="text-lg font-semibold text-white mt-1.5 group-hover:text-violet-300 transition-colors">
                      {game.title}
                    </h3>
                    <p className="text-xs text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                      {game.tagline}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/10 text-xs">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onNavigate('game-detail', game.slug, { mode: 'solo' });
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-violet-600 text-slate-200 hover:text-white font-semibold transition-colors"
                    >
                      Play Solo
                    </button>
                    {game.isMultiplayer ? (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onNavigate('game-detail', game.slug, { mode: 'friends' });
                        }}
                        className="px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600 border border-blue-500/30 text-blue-200 hover:text-white font-semibold transition-colors"
                      >
                        Invite Friends
                      </button>
                    ) : (
                      <span className="text-slate-400 tabular-nums">
                        {game.playCount.toLocaleString()} plays
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Daily Challenges & Top Players Split */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-2 gap-8">
        <div className="rounded-xl border border-white/10 bg-[#0D1324] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-violet-400" />
              <h2 className="text-lg font-semibold text-white">Daily Challenges</h2>
            </div>
            <button
              onClick={() => onNavigate('dashboard')}
              className="text-xs text-violet-400 hover:text-violet-300"
            >
              View Progress
            </button>
          </div>
          <div className="divide-y divide-white/10">
            {challenges.map((ch) => (
              <div key={ch.id} className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-white">{ch.title}</p>
                  <p className="text-xs text-slate-400 mt-0.5">{ch.description}</p>
                  <p className="text-xs text-slate-500 mt-1 tabular-nums">
                    +{ch.xpReward} XP · +{ch.coinReward} Coins
                  </p>
                </div>
                <button
                  onClick={() => onNavigate('game-detail', ch.gameSlug)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
                    ch.completed
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : 'bg-white/5 hover:bg-white/10 text-white border border-white/10'
                  }`}
                >
                  {ch.completed ? 'Completed' : 'Play'}
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#0D1324] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Trophy className="w-4 h-4 text-blue-400" />
              <h2 className="text-lg font-semibold text-white">Top Players</h2>
            </div>
            <button
              onClick={() => onNavigate('leaderboard')}
              className="text-xs text-blue-400 hover:text-blue-300"
            >
              Full Leaderboard
            </button>
          </div>
          {!summary?.topPlayers?.length ? (
            <div className="py-10 text-center space-y-2">
              <p className="text-sm text-slate-400">No ranked players yet.</p>
              <p className="text-xs text-slate-500">
                Sign in and finish a match to claim the #1 global rank.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/10">
              {summary.topPlayers.map((p, idx) => (
                <div
                  key={p.userId}
                  className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-6 text-xs font-mono font-bold text-slate-400 tabular-nums">
                      #{idx + 1}
                    </span>
                    <img
                      src={p.avatarUrl}
                      alt={p.username}
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded-lg object-cover border border-white/10 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">{p.displayName}</p>
                      <p className="text-xs text-slate-400 truncate">
                        @{p.username} · Level {p.level}
                      </p>
                    </div>
                  </div>
                  <div className="text-right tabular-nums shrink-0">
                    <p className="text-sm font-mono font-semibold text-white">
                      {p.xp.toLocaleString()} XP
                    </p>
                    <p className="text-xs text-slate-400">{p.wins} wins</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="rounded-xl border border-white/10 bg-[#0D1324] px-6 py-8 sm:px-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-1.5 max-w-xl">
            <div className="flex items-center gap-2 text-xs font-medium text-blue-400">
              <Swords className="w-4 h-4" />
              Real-Time Community
            </div>
            <h2 className="text-xl font-bold text-white">
              Challenge friends in live synchronized rooms.
            </h2>
            <p className="text-sm text-slate-400">
              Add players to your squad, track live online status, and send instant game room
              invitations.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              onClick={handleShareWebsite}
              className="px-4 py-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5 text-violet-400" />
              Share Website
            </button>
            <button
              onClick={() => onNavigate('friends')}
              className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white whitespace-nowrap"
            >
              Open Friends Hub
            </button>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/10 pt-10 max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
        <div>
          <span className="font-display font-semibold text-slate-300">GAMEVERSE</span> — One
          Platform. Multiple Games. Endless Fun.
        </div>
        <div className="flex flex-wrap items-center gap-5">
          <button onClick={() => onNavigate('games')} className="hover:text-slate-300">
            Games Library
          </button>
          <button onClick={() => onNavigate('leaderboard')} className="hover:text-slate-300">
            Leaderboards
          </button>
          <button onClick={() => onNavigate('friends')} className="hover:text-slate-300">
            Community
          </button>
          <button onClick={handleShareWebsite} className="hover:text-slate-300">
            Share Site
          </button>
          <button onClick={() => onNavigate('profile')} className="hover:text-slate-300">
            Privacy & Account
          </button>
        </div>
      </footer>
    </div>
  );
};
