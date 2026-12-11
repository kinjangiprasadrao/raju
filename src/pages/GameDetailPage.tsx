import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Heart, Volume2, VolumeX, Trophy } from 'lucide-react';
import { AppRoute } from '../components/Navbar';
import { GAME_COMPONENTS } from '../games/registry';
import { GameCompletePayload } from '../games/types';
import { useAuth } from '../context/AuthContext';
import { GAME_CATALOG } from '../shared/gamesCatalog';
import { GameArtwork } from '../components/GameArtwork';

interface GameDetail {
  slug: string;
  title: string;
  tagline: string;
  description: string;
  instructions: string;
  controls: string;
  categorySlug: string;
  difficulty: string;
  isMultiplayer: boolean;
  thumbnailUrl: string;
  playCount: number;
  isFavorite?: boolean;
}

interface TopScoreEntry {
  score: number;
  username: string;
  displayName: string;
  avatarUrl: string;
  createdAt: string;
}

interface GameDetailPageProps {
  slug: string;
  initialRoomCode?: string;
  initialMode?: 'solo' | 'friends';
  onNavigate: (
    route: AppRoute,
    param?: string,
    options?: { roomCode?: string; mode?: 'solo' | 'friends' }
  ) => void;
}

export const GameDetailPage: React.FC<GameDetailPageProps> = ({
  slug,
  initialRoomCode,
  initialMode,
  onNavigate,
}) => {
  const { user, token, apiFetch, pushToast, refreshMe, soundEnabled, toggleSound, setAuthModalOpen } =
    useAuth();
  const [game, setGame] = useState<GameDetail | null>(null);
  const [personalBest, setPersonalBest] = useState(0);
  const [topScores, setTopScores] = useState<TopScoreEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastRewardSummary, setLastRewardSummary] = useState<string | null>(null);

  const loadGame = useCallback(() => {
    const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};
    fetch(`/api/games/${slug}`, { headers })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Not found'))))
      .then((data) => {
        setGame(data.game);
        setPersonalBest(data.personalBest || 0);
        setTopScores(data.topScores || []);
      })
      .catch(() => setGame(null))
      .finally(() => setLoading(false));
  }, [slug, token]);

  useEffect(() => {
    setLoading(true);
    setLastRewardSummary(null);
    loadGame();
  }, [loadGame]);

  const handleComplete = useCallback(
    async (payload: GameCompletePayload) => {
      if (!user) {
        setLastRewardSummary(
          `Match finished (${payload.score} pts). Sign in to save scores, earn XP, and climb leaderboards.`
        );
        return;
      }

      try {
        const res = await apiFetch<{
          xpEarned: number;
          coinsEarned: number;
          leveledUp: boolean;
          newLevel: number;
          unlockedAchievements: { title: string }[];
          completedChallenges: { title: string }[];
          flagged: boolean;
        }>('/api/scores', {
          method: 'POST',
          body: JSON.stringify({
            gameSlug: slug,
            score: payload.score,
            durationSec: payload.durationSec,
            difficulty: payload.difficulty,
            outcome: payload.outcome,
            metadata: payload.metadata || {},
          }),
        });

        if (res.flagged) {
          pushToast('Score Flagged for Review', 'Anomalous score was held from rankings.', 'error');
        } else {
          const msg = `+${res.xpEarned} XP · +${res.coinsEarned} Coins earned`;
          setLastRewardSummary(msg);
          pushToast('Score Saved', msg, 'success');
          if (res.leveledUp) {
            pushToast(`Level Up! Level ${res.newLevel}`, 'New rank achieved.', 'success');
          }
          for (const ach of res.unlockedAchievements) {
            pushToast(`Achievement Unlocked: ${ach.title}`, 'Check your dashboard!', 'success');
          }
          for (const ch of res.completedChallenges) {
            pushToast(`Daily Challenge Complete: ${ch.title}`, 'Bonus rewards added.', 'success');
          }
        }
        await refreshMe();
        loadGame();
      } catch (err) {
        pushToast(
          'Could not save score',
          err instanceof Error ? err.message : 'Please try again',
          'error'
        );
      }
    },
    [user, apiFetch, slug, pushToast, refreshMe, loadGame]
  );

  const toggleFavorite = async () => {
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    try {
      const res = await apiFetch<{ isFavorite: boolean }>(`/api/games/${slug}/favorite`, {
        method: 'POST',
      });
      setGame((g) => (g ? { ...g, isFavorite: res.isFavorite } : g));
    } catch {
      // ignore
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
        <div className="h-96 rounded-2xl border border-white/10 bg-[#0D1324] animate-pulse" />
      </div>
    );
  }

  if (!game) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-white">Game Unavailable</h1>
        <p className="text-sm text-slate-400">
          This game could not be found or has been disabled by an administrator.
        </p>
        <button
          onClick={() => onNavigate('games')}
          className="px-4 py-2 rounded-lg bg-violet-600 text-xs font-semibold text-white"
        >
          Back to Games Library
        </button>
      </div>
    );
  }

  const PlayableEngine = GAME_COMPONENTS[slug];
  const related = GAME_CATALOG.filter((g) => g.slug !== slug).slice(0, 3);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            onClick={() => onNavigate('games')}
            className="text-xs text-slate-400 hover:text-white flex items-center gap-1.5 mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Library
          </button>
          <div className="flex items-center gap-3.5">
            <div className="w-20 h-14 rounded-xl overflow-hidden border border-white/15 shrink-0 hidden sm:block">
              <GameArtwork
                slug={game.slug}
                thumbnailUrl={game.thumbnailUrl}
                title={game.title}
                className="w-full h-full"
              />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-white">{game.title}</h1>
              <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2 capitalize mt-0.5">
                <span>{game.categorySlug}</span>
                <span aria-hidden="true">·</span>
                <span>{game.difficulty}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {game.isMultiplayer
                    ? 'Play Solo (Computer) · Play With Friends (Code / Link)'
                    : 'Play Solo'}
                </span>
                {user && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-violet-300 font-semibold tabular-nums">
                      Your Best: {personalBest.toLocaleString()}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={toggleSound}
            className="px-3.5 py-2 rounded-lg bg-[#0D1324] border border-white/10 hover:border-white/25 text-xs font-medium text-slate-200 flex items-center gap-1.5"
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4 text-violet-400" />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-500" />
            )}
            {soundEnabled ? 'Sound On' : 'Muted'}
          </button>
          <button
            onClick={toggleFavorite}
            className="px-3.5 py-2 rounded-lg bg-[#0D1324] border border-white/10 hover:border-white/25 text-xs font-medium text-slate-200 flex items-center gap-1.5"
          >
            <Heart
              className={`w-4 h-4 ${game.isFavorite ? 'fill-rose-500 text-rose-500' : ''}`}
            />
            {game.isFavorite ? 'Favorited' : 'Favorite'}
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 rounded-2xl border border-white/10 bg-[#0D1324] p-5 sm:p-6 space-y-5">
          {lastRewardSummary && (
            <div className="p-3 rounded-lg bg-violet-600/20 border border-violet-500/40 text-xs font-medium text-violet-100 flex items-center justify-between gap-3">
              <span>{lastRewardSummary}</span>
              {!user && (
                <button
                  onClick={() => setAuthModalOpen(true)}
                  className="px-3 py-1 rounded bg-violet-600 text-white font-semibold shrink-0"
                >
                  Sign In
                </button>
              )}
            </div>
          )}

          {PlayableEngine ? (
            <PlayableEngine
              key={`${slug}-${initialRoomCode || ''}-${initialMode || ''}`}
              onComplete={handleComplete}
              initialRoomCode={initialRoomCode}
              initialMode={initialMode}
            />
          ) : (
            <p className="text-sm text-slate-400">Game module not loaded.</p>
          )}
        </div>

        <aside className="lg:col-span-4 space-y-6">
          <div className="rounded-xl border border-white/10 bg-[#0D1324] p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-white">How to Play</h2>
              <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{game.instructions}</p>
            </div>
            <div className="pt-3 border-t border-white/10">
              <h3 className="text-xs font-semibold text-slate-300">Controls</h3>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">{game.controls}</p>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0D1324] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <Trophy className="w-4 h-4 text-blue-400" />
                Top {game.title} Scores
              </h2>
              <button
                onClick={() => onNavigate('leaderboard')}
                className="text-xs text-violet-400 hover:text-violet-300"
              >
                All Ranks
              </button>
            </div>

            {topScores.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                No scores recorded yet. Finish a match to set the benchmark!
              </p>
            ) : (
              <div className="divide-y divide-white/10">
                {topScores.map((entry, idx) => (
                  <div
                    key={idx}
                    className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs tabular-nums"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-5 font-mono text-slate-500">#{idx + 1}</span>
                      <span className="text-slate-200 truncate">{entry.displayName}</span>
                    </div>
                    <span className="font-mono font-semibold text-white shrink-0">
                      {entry.score.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

      <section className="space-y-4 pt-4 border-t border-white/10">
        <h2 className="text-lg font-semibold text-white">More Games on GAMEVERSE</h2>
        <div className="grid sm:grid-cols-3 gap-5">
          {related.map((rg) => (
            <div
              key={rg.slug}
              onClick={() => onNavigate('game-detail', rg.slug)}
              className="group cursor-pointer rounded-xl border border-white/10 bg-[#0D1324] hover:border-violet-500/40 overflow-hidden"
            >
              <GameArtwork slug={rg.slug} thumbnailUrl={rg.thumbnailUrl} title={rg.title} className="h-32" />
              <div className="p-4">
                <p className="text-xs text-slate-400 capitalize">
                  {rg.categorySlug} · {rg.difficulty}
                </p>
                <h3 className="text-sm font-semibold text-white mt-1 group-hover:text-violet-300">
                  {rg.title}
                </h3>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
