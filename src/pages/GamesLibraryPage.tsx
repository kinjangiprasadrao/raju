import React, { useEffect, useState } from 'react';
import { Search, Heart, ArrowRight, Bot, Users } from 'lucide-react';
import { AppRoute } from '../components/Navbar';
import { GameArtwork } from '../components/GameArtwork';
import { useAuth } from '../context/AuthContext';

interface LibraryGame {
  slug: string;
  title: string;
  tagline: string;
  description: string;
  categorySlug: string;
  difficulty: string;
  isMultiplayer: boolean;
  minPlayers: number;
  maxPlayers: number;
  thumbnailUrl: string;
  playCount: number;
  isFavorite?: boolean;
}

interface CategoryItem {
  slug: string;
  name: string;
}

interface GamesLibraryPageProps {
  onNavigate: (
    route: AppRoute,
    param?: string,
    options?: { roomCode?: string; mode?: 'solo' | 'friends' }
  ) => void;
}

export const GamesLibraryPage: React.FC<GamesLibraryPageProps> = ({ onNavigate }) => {
  const { user, token, apiFetch, setAuthModalOpen } = useAuth();
  const [games, setGames] = useState<LibraryGame[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [recentSlugs, setRecentSlugs] = useState<string[]>([]);
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [sort, setSort] = useState<'featured' | 'popular' | 'name'>('featured');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};
    Promise.all([
      fetch('/api/games', { headers }).then((r) => r.json()),
      fetch('/api/games/categories').then((r) => r.json()),
      token ? fetch('/api/games/recent', { headers }).then((r) => r.json()) : Promise.resolve({ recent: [] }),
    ])
      .then(([gData, cData, rData]) => {
        setGames(gData.games || []);
        setCategories(cData.categories || []);
        setRecentSlugs((rData.recent || []).map((r: { gameSlug: string }) => r.gameSlug));
      })
      .finally(() => setLoading(false));
  }, [token]);

  const toggleFavorite = async (e: React.MouseEvent, slug: string) => {
    e.stopPropagation();
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    try {
      const res = await apiFetch<{ isFavorite: boolean }>(`/api/games/${slug}/favorite`, {
        method: 'POST',
      });
      setGames((prev) =>
        prev.map((g) => (g.slug === slug ? { ...g, isFavorite: res.isFavorite } : g))
      );
    } catch {
      // ignore
    }
  };

  const filtered = games
    .filter((g) => {
      if (activeCategory === 'favorites') return Boolean(g.isFavorite);
      if (activeCategory === 'recent') return recentSlugs.includes(g.slug);
      if (activeCategory !== 'all' && g.categorySlug !== activeCategory) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          g.title.toLowerCase().includes(q) ||
          g.description.toLowerCase().includes(q) ||
          g.categorySlug.toLowerCase().includes(q)
        );
      }
      return true;
    })
    .sort((a, b) => {
      if (sort === 'popular') return b.playCount - a.playCount;
      if (sort === 'name') return a.title.localeCompare(b.title);
      return 0;
    });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-white">Games Library</h1>
          <p className="text-sm text-slate-400 mt-1">
            All 10 games include Play Solo (Computer) and Play With Friends (Invitation Code &amp; Link).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search games..."
              className="pl-9 pr-4 py-2 rounded-lg bg-[#0D1324] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-500 w-56"
            />
          </div>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as 'featured' | 'popular' | 'name')}
            className="px-3.5 py-2 rounded-lg bg-[#0D1324] border border-white/10 text-sm text-white focus:outline-none focus:border-violet-500"
          >
            <option value="featured">Sort: Featured</option>
            <option value="popular">Sort: Most Played</option>
            <option value="name">Sort: A–Z</option>
          </select>
        </div>
      </div>

      {/* Category Filter Bar */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-[#0D1324] border border-white/10">
        <button
          onClick={() => setActiveCategory('all')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            activeCategory === 'all'
              ? 'bg-violet-600 text-white'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          All Games
        </button>
        {categories.map((cat) => (
          <button
            key={cat.slug}
            onClick={() => setActiveCategory(cat.slug)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              activeCategory === cat.slug
                ? 'bg-violet-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {cat.name}
          </button>
        ))}
        {user && (
          <>
            <button
              onClick={() => setActiveCategory('favorites')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                activeCategory === 'favorites'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Favorites
            </button>
            <button
              onClick={() => setActiveCategory('recent')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                activeCategory === 'recent'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Recently Played
            </button>
          </>
        )}
      </div>

      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-72 rounded-xl border border-white/10 bg-[#0D1324] animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-[#0D1324] p-12 text-center space-y-3">
          <p className="text-sm text-slate-300">No games match the current filter.</p>
          <button
            onClick={() => {
              setActiveCategory('all');
              setSearch('');
            }}
            className="px-4 py-2 rounded-lg bg-violet-600 text-xs font-semibold text-white"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((game) => (
            <div
              key={game.slug}
              onClick={() => onNavigate('game-detail', game.slug)}
              className="group cursor-pointer rounded-xl border border-white/10 bg-[#0D1324] hover:border-violet-500/40 transition-colors overflow-hidden flex flex-col"
            >
              <div className="relative">
                <GameArtwork slug={game.slug} thumbnailUrl={game.thumbnailUrl} title={game.title} />
                <button
                  onClick={(e) => toggleFavorite(e, game.slug)}
                  aria-label="Favorite game"
                  className="absolute top-3 right-3 z-20 p-2 rounded-lg bg-[#060913]/80 border border-white/10 text-slate-300 hover:text-rose-400"
                >
                  <Heart
                    className={`w-4 h-4 ${
                      game.isFavorite ? 'fill-rose-500 text-rose-500' : ''
                    }`}
                  />
                </button>
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                <div>
                  <div className="text-xs text-slate-400 flex items-center gap-2 capitalize">
                    <span>{game.categorySlug}</span>
                    <span aria-hidden="true">·</span>
                    <span>{game.difficulty}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {game.isMultiplayer
                        ? 'Solo · Friends (Code / Link)'
                        : 'Single Player'}
                    </span>
                  </div>
                  <h2 className="text-lg font-semibold text-white mt-1.5 group-hover:text-violet-300 transition-colors">
                    {game.title}
                  </h2>
                  <p className="text-xs text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                    {game.description}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/10">
                  <span className="text-xs text-slate-400 tabular-nums">
                    {game.playCount.toLocaleString()} plays
                  </span>
                  {game.isMultiplayer ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onNavigate('game-detail', game.slug, { mode: 'solo' });
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-slate-200 flex items-center gap-1"
                      >
                        <Bot className="w-3 h-3 text-violet-400" />
                        Solo
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onNavigate('game-detail', game.slug, { mode: 'friends' });
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-[11px] font-semibold text-white flex items-center gap-1"
                      >
                        <Users className="w-3 h-3" />
                        Friends
                      </button>
                    </div>
                  ) : (
                    <span className="px-3.5 py-1.5 rounded-lg bg-violet-600 group-hover:bg-violet-500 text-xs font-semibold text-white flex items-center gap-1.5">
                      Play Solo <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
