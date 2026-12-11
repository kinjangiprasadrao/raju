import React, { useEffect, useState } from 'react';
import { Award, Bot, Coins, Gamepad2, Target, Trophy, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AppRoute } from '../components/Navbar';
import { GameArtwork } from '../components/GameArtwork';
import { GAME_CATALOG } from '../shared/gamesCatalog';

interface AchievementRow {
  id: number;
  slug: string;
  title: string;
  description: string;
  xpReward: number;
  coinReward: number;
  unlocked: boolean;
}

interface ScoreRow {
  id: number;
  gameSlug: string;
  score: number;
  durationSec: number;
  difficulty: string;
  outcome: string;
  createdAt: string;
}

interface ChallengeRow {
  id: number;
  title: string;
  description: string;
  gameSlug: string;
  targetValue: number;
  progress: number;
  completed: boolean;
  xpReward: number;
  coinReward: number;
}

interface DashboardPageProps {
  onNavigate: (
    route: AppRoute,
    param?: string,
    options?: { roomCode?: string; mode?: 'solo' | 'friends' }
  ) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({ onNavigate }) => {
  const { user, profile, xpProgress, apiFetch, setAuthModalOpen } = useAuth();
  const [achievements, setAchievements] = useState<AchievementRow[]>([]);
  const [history, setHistory] = useState<ScoreRow[]>([]);
  const [challenges, setChallenges] = useState<ChallengeRow[]>([]);
  const [favorites, setFavorites] = useState<{ slug: string; title: string }[]>([]);

  useEffect(() => {
    if (!user) return;
    apiFetch<{ achievements: AchievementRow[] }>('/api/users/achievements')
      .then((d) => setAchievements(d.achievements || []))
      .catch(() => {});
    apiFetch<{ history: ScoreRow[] }>('/api/scores/history')
      .then((d) => setHistory(d.history || []))
      .catch(() => {});
    apiFetch<{ challenges: ChallengeRow[] }>('/api/challenges')
      .then((d) => setChallenges(d.challenges || []))
      .catch(() => {});
    apiFetch<{ games: { slug: string; title: string; isFavorite?: boolean }[] }>('/api/games')
      .then((d) => setFavorites((d.games || []).filter((g) => g.isFavorite)))
      .catch(() => {});
  }, [user, apiFetch]);

  if (!user || !profile) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-white">Player Dashboard</h1>
        <p className="text-sm text-slate-400">
          Sign in to track your level, XP, virtual coins, unlocked achievements, and match history.
        </p>
        <button
          onClick={() => setAuthModalOpen(true)}
          className="px-5 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white"
        >
          Sign In to Dashboard
        </button>
      </div>
    );
  }

  const playtimeMinutes = Math.round(profile.totalPlaytimeSec / 60);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      {/* Player Banner */}
      <div className="rounded-2xl border border-white/10 bg-[#0D1324] p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <img
            src={profile.avatarUrl}
            alt={user.username}
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-xl object-cover border border-white/15"
          />
          <div>
            <h1 className="text-2xl font-bold text-white">{profile.displayName}</h1>
            <p className="text-xs text-slate-400 mt-0.5">
              @{user.username} · Level {profile.level} · {profile.country}
            </p>
            <div className="mt-3 w-56 sm:w-72">
              <div className="flex justify-between text-[11px] text-slate-400 mb-1 tabular-nums">
                <span>XP Progress</span>
                <span>
                  {xpProgress.currentLevelXp} / {xpProgress.nextLevelXp} XP
                </span>
              </div>
              <div className="h-2 rounded-full bg-[#060913] overflow-hidden border border-white/10">
                <div
                  className="h-full bg-violet-500 transition-all"
                  style={{ width: `${xpProgress.progressPercent}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="px-4 py-2.5 rounded-xl bg-[#060913] border border-white/10 text-xs tabular-nums">
            <span className="text-slate-400 flex items-center gap-1.5">
              <Coins className="w-3.5 h-3.5 text-amber-400" /> Balance
            </span>
            <p className="text-lg font-mono font-bold text-white mt-0.5">
              {profile.coins.toLocaleString()}
            </p>
          </div>
          <button
            onClick={() => onNavigate('profile')}
            className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-white"
          >
            Edit Profile
          </button>
        </div>
      </div>

      {/* 4 KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        {[
          { label: 'Games Played', value: profile.totalGamesPlayed, icon: Gamepad2 },
          { label: 'Highest Score', value: profile.highestScore.toLocaleString(), icon: Trophy },
          { label: 'Total Playtime', value: `${playtimeMinutes}m`, icon: Target },
          { label: 'Total XP', value: profile.xp.toLocaleString(), icon: Award },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-white/10 bg-[#0D1324] p-5 flex items-center justify-between"
          >
            <div>
              <p className="text-xs text-slate-400">{item.label}</p>
              <p className="text-2xl font-mono font-bold text-white mt-1">{item.value}</p>
            </div>
            <item.icon className="w-5 h-5 text-violet-400" />
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-12 gap-8">
        {/* Recent Matches & Favorites */}
        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-xl border border-white/10 bg-[#0D1324] p-6 space-y-4">
            <h2 className="text-base font-semibold text-white">Recent Matches</h2>
            {history.length === 0 ? (
              <div className="py-8 text-center space-y-3">
                <p className="text-xs text-slate-400">No matches recorded yet.</p>
                <button
                  onClick={() => onNavigate('games')}
                  className="px-4 py-2 rounded-lg bg-violet-600 text-xs font-semibold text-white"
                >
                  Play Your First Game
                </button>
              </div>
            ) : (
              <div className="divide-y divide-white/10 text-xs tabular-nums">
                {history.slice(0, 10).map((row) => (
                  <div
                    key={row.id}
                    className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
                  >
                    <div>
                      <button
                        onClick={() => onNavigate('game-detail', row.gameSlug)}
                        className="font-semibold text-white hover:text-violet-300 capitalize"
                      >
                        {row.gameSlug.replace(/-/g, ' ')}
                      </button>
                      <p className="text-slate-400 mt-0.5">
                        {row.difficulty} · {row.durationSec}s
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono font-semibold text-white">
                        {row.score.toLocaleString()} pts
                      </p>
                      <p
                        className={
                          row.outcome === 'win'
                            ? 'text-emerald-400'
                            : row.outcome === 'loss'
                            ? 'text-rose-400'
                            : 'text-slate-400'
                        }
                      >
                        {row.outcome.toUpperCase()}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {favorites.length > 0 && (
            <div className="rounded-xl border border-white/10 bg-[#0D1324] p-6 space-y-3">
              <h2 className="text-base font-semibold text-white">Favorite Games</h2>
              <div className="flex flex-wrap gap-2">
                {favorites.map((fav) => (
                  <button
                    key={fav.slug}
                    onClick={() => onNavigate('game-detail', fav.slug)}
                    className="px-3.5 py-2 rounded-lg bg-[#060913] border border-white/10 hover:border-violet-500/40 text-xs font-medium text-white"
                  >
                    {fav.title}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Daily Challenges & Achievements */}
        <div className="lg:col-span-5 space-y-6">
          <div className="rounded-xl border border-white/10 bg-[#0D1324] p-6 space-y-4">
            <h2 className="text-base font-semibold text-white">Daily Challenges</h2>
            <div className="space-y-3">
              {challenges.map((ch) => (
                <div
                  key={ch.id}
                  className="p-3.5 rounded-lg bg-[#060913] border border-white/10 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">{ch.title}</span>
                    <span
                      className={ch.completed ? 'text-emerald-400 font-semibold' : 'text-slate-400'}
                    >
                      {ch.completed ? 'Completed' : `${Math.min(ch.progress, ch.targetValue)}/${ch.targetValue}`}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">{ch.description}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0D1324] p-6 space-y-4">
            <h2 className="text-base font-semibold text-white">
              Achievements ({achievements.filter((a) => a.unlocked).length}/{achievements.length})
            </h2>
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {achievements.map((a) => (
                <div
                  key={a.id}
                  className={`p-3 rounded-lg border text-xs ${
                    a.unlocked
                      ? 'bg-violet-600/15 border-violet-500/40 text-white'
                      : 'bg-[#060913] border-white/10 text-slate-400 opacity-75'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{a.title}</span>
                    <span className="tabular-nums text-[11px]">
                      {a.unlocked ? 'Unlocked' : `+${a.xpReward} XP`}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] opacity-85">{a.description}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* All 10 Games Quick-Launch Grid */}
      <div className="rounded-2xl border border-white/10 bg-[#0D1324] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-white">All Games ({GAME_CATALOG.length})</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Launch any title directly in Solo vs Computer or Play With Friends mode.
            </p>
          </div>
          <button
            onClick={() => onNavigate('games')}
            className="text-xs font-semibold text-violet-400 hover:text-violet-300"
          >
            Open Full Library →
          </button>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {GAME_CATALOG.map((game) => (
            <div
              key={game.slug}
              onClick={() => onNavigate('game-detail', game.slug)}
              className="group cursor-pointer rounded-xl border border-white/10 bg-[#060913] hover:border-violet-500/40 transition-colors overflow-hidden flex flex-col"
            >
              <GameArtwork
                slug={game.slug}
                thumbnailUrl={game.thumbnailUrl}
                title={game.title}
                className="w-full h-28"
              />
              <div className="p-3.5 flex-1 flex flex-col justify-between space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-white group-hover:text-violet-300 transition-colors truncate">
                    {game.title}
                  </h3>
                  <p className="text-[11px] text-slate-400 capitalize mt-0.5">
                    {game.categorySlug} · {game.difficulty}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onNavigate('game-detail', game.slug, { mode: 'solo' });
                    }}
                    className="py-1.5 px-2 rounded-md bg-white/5 hover:bg-violet-600 text-slate-200 hover:text-white font-semibold flex items-center justify-center gap-1 transition-colors"
                  >
                    <Bot className="w-3 h-3" /> Solo
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onNavigate('game-detail', game.slug, { mode: 'friends' });
                    }}
                    className="py-1.5 px-2 rounded-md bg-blue-600/25 hover:bg-blue-600 border border-blue-500/30 text-blue-200 hover:text-white font-semibold flex items-center justify-center gap-1 transition-colors"
                  >
                    <Users className="w-3 h-3" /> Friends
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
