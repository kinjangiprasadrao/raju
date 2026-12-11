import React, { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import { GAME_CATALOG } from '../shared/gamesCatalog';

interface LeaderboardEntry {
  rank: number;
  userId: number;
  username: string;
  displayName: string;
  avatarUrl: string;
  level: number;
  points: number;
  gamesPlayed: number;
  winRate: number;
}

export const LeaderboardPage: React.FC = () => {
  const [period, setPeriod] = useState<'all' | 'weekly' | 'monthly'>('all');
  const [gameFilter, setGameFilter] = useState<string>('all');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/scores/leaderboard?period=${period}&game=${encodeURIComponent(gameFilter)}`)
      .then((r) => r.json())
      .then((d) => setEntries(d.entries || []))
      .finally(() => setLoading(false));
  }, [period, gameFilter]);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-white flex items-center gap-2.5">
            <Trophy className="w-7 h-7 text-violet-400" />
            Leaderboards
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Server-validated player standings across global XP and individual game high scores.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0D1324] border border-white/10">
            {(
              [
                ['all', 'All-Time'],
                ['weekly', 'Weekly'],
                ['monthly', 'Monthly'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setPeriod(k)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  period === k ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            value={gameFilter}
            onChange={(e) => setGameFilter(e.target.value)}
            className="px-3.5 py-2 rounded-lg bg-[#0D1324] border border-white/10 text-xs font-medium text-white"
          >
            <option value="all">All Games (Global XP / Total)</option>
            {GAME_CATALOG.map((g) => (
              <option key={g.slug} value={g.slug}>
                {g.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="rounded-xl border border-white/10 bg-[#0D1324] overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-11 rounded-lg bg-white/5 animate-pulse" />
            ))}
          </div>
        ) : entries.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm text-slate-300">No verified scores recorded for this filter yet.</p>
            <p className="text-xs text-slate-500">
              Complete any match while signed in to appear on the rankings.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-xs text-slate-400 bg-[#090E1C]">
                  <th className="py-3.5 px-5 font-medium">Rank</th>
                  <th className="py-3.5 px-5 font-medium">Player</th>
                  <th className="py-3.5 px-5 font-medium text-right">Level</th>
                  <th className="py-3.5 px-5 font-medium text-right">Games</th>
                  <th className="py-3.5 px-5 font-medium text-right">Win Rate</th>
                  <th className="py-3.5 px-5 font-medium text-right">
                    {gameFilter === 'all' && period === 'all' ? 'Total XP' : 'Best / Points'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 text-sm tabular-nums">
                {entries.map((row) => (
                  <tr key={row.userId} className="hover:bg-white/[0.02]">
                    <td className="py-3 px-5 font-mono font-bold text-slate-300">
                      #{row.rank}
                    </td>
                    <td className="py-3 px-5">
                      <div className="flex items-center gap-3">
                        <img
                          src={row.avatarUrl}
                          alt={row.username}
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded-lg object-cover border border-white/10"
                        />
                        <div>
                          <div className="font-medium text-white">{row.displayName}</div>
                          <div className="text-xs text-slate-400">@{row.username}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-5 text-right font-mono text-slate-300">
                      Lv. {row.level}
                    </td>
                    <td className="py-3 px-5 text-right font-mono text-slate-300">
                      {row.gamesPlayed}
                    </td>
                    <td className="py-3 px-5 text-right font-mono text-slate-300">
                      {row.winRate}%
                    </td>
                    <td className="py-3 px-5 text-right font-mono font-bold text-violet-300">
                      {row.points.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
