import React, { useCallback, useEffect, useState } from 'react';
import { Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface AdminOverview {
  overview: {
    totalUsers: number;
    activeUsers: number;
    totalGamesPlayed: number;
    flaggedScores: number;
    totalMatches: number;
  };
  popularGames: { slug: string; title: string; playCount: number; isEnabled: boolean }[];
  recentScores: {
    id: number;
    gameSlug: string;
    score: number;
    outcome: string;
    isFlagged: boolean;
    username: string;
    createdAt: string;
  }[];
  openReports: {
    id: number;
    reason: string;
    status: string;
    gameSlug: string | null;
    createdAt: string;
  }[];
}

interface AdminUserRow {
  id: number;
  username: string;
  email: string;
  role: string;
  status: string;
  level: number | null;
  totalGamesPlayed: number | null;
}

interface AdminGameRow {
  slug: string;
  title: string;
  tagline: string;
  difficulty: string;
  isFeatured: boolean;
  isEnabled: boolean;
  playCount: number;
}

export const AdminPage: React.FC = () => {
  const { user, apiFetch, pushToast } = useAuth();
  const [tab, setTab] = useState<'overview' | 'users' | 'games' | 'moderation' | 'settings'>(
    'overview'
  );
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [usersList, setUsersList] = useState<AdminUserRow[]>([]);
  const [gamesList, setGamesList] = useState<AdminGameRow[]>([]);
  const [settingsMap, setSettingsMap] = useState<Record<string, string>>({});
  const [auditLogs, setAuditLogs] = useState<
    { id: number; action: string; targetType: string; targetId: string; adminUsername: string; createdAt: string }[]
  >([]);
  const [userSearch, setUserSearch] = useState('');

  const loadAll = useCallback(() => {
    if (!user || user.role !== 'admin') return;
    apiFetch<AdminOverview>('/api/admin/dashboard').then(setOverview).catch(() => {});
    apiFetch<{ users: AdminUserRow[] }>(`/api/admin/users?q=${encodeURIComponent(userSearch)}`)
      .then((d) => setUsersList(d.users || []))
      .catch(() => {});
    apiFetch<{ games: AdminGameRow[] }>('/api/admin/games')
      .then((d) => setGamesList(d.games || []))
      .catch(() => {});
    apiFetch<{
      settings: { key: string; value: string }[];
      auditLogs: {
        id: number;
        action: string;
        targetType: string;
        targetId: string;
        adminUsername: string;
        createdAt: string;
      }[];
    }>('/api/admin/settings')
      .then((d) => {
        const m: Record<string, string> = {};
        (d.settings || []).forEach((s) => (m[s.key] = s.value));
        setSettingsMap(m);
        setAuditLogs(d.auditLogs || []);
      })
      .catch(() => {});
  }, [user, userSearch, apiFetch]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  if (!user || user.role !== 'admin') {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center space-y-3">
        <Shield className="w-8 h-8 text-rose-400 mx-auto" />
        <h1 className="text-2xl font-bold text-white">Access Restricted</h1>
        <p className="text-sm text-slate-400">
          Administrator privileges are enforced on the server.
        </p>
      </div>
    );
  }

  const updateUser = async (id: number, patch: { status?: string; role?: string }) => {
    try {
      await apiFetch(`/api/admin/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      pushToast('User Updated', undefined, 'success');
      loadAll();
    } catch (err) {
      pushToast('Failed', err instanceof Error ? err.message : '', 'error');
    }
  };

  const toggleGameField = async (
    slug: string,
    patch: { isEnabled?: boolean; isFeatured?: boolean }
  ) => {
    try {
      await apiFetch(`/api/admin/games/${slug}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      pushToast('Game Updated', undefined, 'success');
      loadAll();
    } catch {
      // ignore
    }
  };

  const toggleScoreFlag = async (scoreId: number, isFlagged: boolean) => {
    await apiFetch(`/api/admin/scores/${scoreId}`, {
      method: 'PATCH',
      body: JSON.stringify({ isFlagged }),
    });
    loadAll();
  };

  const resolveReport = async (id: number, status: 'resolved' | 'dismissed') => {
    await apiFetch(`/api/admin/reports/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    loadAll();
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({ settings: settingsMap }),
    });
    pushToast('Platform Settings Saved', undefined, 'success');
    loadAll();
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-white flex items-center gap-2.5">
            <Shield className="w-7 h-7 text-violet-400" />
            Admin Control Center
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Platform telemetry, user moderation, game configuration, and audit logging.
          </p>
        </div>

        <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-[#0D1324] border border-white/10">
          {(
            [
              ['overview', 'Overview'],
              ['users', 'Users'],
              ['games', 'Games'],
              ['moderation', 'Competition & Reports'],
              ['settings', 'Settings & Logs'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                tab === k ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 tabular-nums">
            {[
              ['Total Users', overview.overview.totalUsers],
              ['Active Users', overview.overview.activeUsers],
              ['Games Played', overview.overview.totalGamesPlayed],
              ['Online Matches', overview.overview.totalMatches],
              ['Flagged Scores', overview.overview.flaggedScores],
            ].map(([label, val]) => (
              <div
                key={String(label)}
                className="rounded-xl border border-white/10 bg-[#0D1324] p-4"
              >
                <p className="text-xs text-slate-400">{label}</p>
                <p className="text-2xl font-mono font-bold text-white mt-1">{val}</p>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0D1324] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white">Popular Games</h2>
            <div className="divide-y divide-white/10 text-xs tabular-nums">
              {overview.popularGames.map((g) => (
                <div key={g.slug} className="py-2.5 flex justify-between">
                  <span className="text-white font-medium">{g.title}</span>
                  <span className="font-mono text-slate-300">{g.playCount} sessions</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'users' && (
        <div className="rounded-xl border border-white/10 bg-[#0D1324] p-5 space-y-4">
          <input
            type="text"
            value={userSearch}
            onChange={(e) => setUserSearch(e.target.value)}
            placeholder="Filter users by username or email..."
            className="w-full max-w-sm px-3.5 py-2 rounded-lg bg-[#060913] border border-white/10 text-sm text-white"
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-white/10 text-slate-400">
                  <th className="py-2.5 px-3">User</th>
                  <th className="py-2.5 px-3">Email</th>
                  <th className="py-2.5 px-3">Role</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {usersList.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-3 font-medium text-white">@{u.username}</td>
                    <td className="py-3 px-3 text-slate-400">{u.email}</td>
                    <td className="py-3 px-3 text-slate-300 uppercase">{u.role}</td>
                    <td className="py-3 px-3">
                      <span
                        className={
                          u.status === 'active' ? 'text-emerald-400' : 'text-rose-400'
                        }
                      >
                        {u.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right space-x-2">
                      {u.id !== user.id && (
                        <>
                          <button
                            onClick={() =>
                              updateUser(u.id, {
                                status: u.status === 'active' ? 'suspended' : 'active',
                              })
                            }
                            className="px-2.5 py-1 rounded bg-white/5 hover:bg-white/10 text-slate-200"
                          >
                            {u.status === 'active' ? 'Suspend' : 'Restore'}
                          </button>
                          <button
                            onClick={() =>
                              updateUser(u.id, {
                                role: u.role === 'admin' ? 'user' : 'admin',
                              })
                            }
                            className="px-2.5 py-1 rounded bg-violet-600/20 hover:bg-violet-600 text-violet-200 hover:text-white"
                          >
                            {u.role === 'admin' ? 'Make User' : 'Make Admin'}
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'games' && (
        <div className="rounded-xl border border-white/10 bg-[#0D1324] divide-y divide-white/10">
          {gamesList.map((g) => (
            <div
              key={g.slug}
              className="p-4 flex flex-wrap items-center justify-between gap-4 text-xs"
            >
              <div>
                <p className="text-sm font-semibold text-white">{g.title}</p>
                <p className="text-slate-400 mt-0.5">
                  {g.difficulty} · {g.playCount} plays
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => toggleGameField(g.slug, { isFeatured: !g.isFeatured })}
                  className={`px-3 py-1.5 rounded-lg border font-medium ${
                    g.isFeatured
                      ? 'bg-blue-600/25 border-blue-500 text-blue-200'
                      : 'bg-[#060913] border-white/10 text-slate-400'
                  }`}
                >
                  {g.isFeatured ? 'Featured' : 'Feature'}
                </button>
                <button
                  onClick={() => toggleGameField(g.slug, { isEnabled: !g.isEnabled })}
                  className={`px-3 py-1.5 rounded-lg border font-medium ${
                    g.isEnabled
                      ? 'bg-emerald-600/25 border-emerald-500 text-emerald-200'
                      : 'bg-rose-600/25 border-rose-500 text-rose-200'
                  }`}
                >
                  {g.isEnabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'moderation' && overview && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-white/10 bg-[#0D1324] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white">Recent Scores Review</h2>
            <div className="divide-y divide-white/10 text-xs tabular-nums">
              {overview.recentScores.map((s) => (
                <div key={s.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <span className="font-semibold text-white">@{s.username}</span>{' '}
                    <span className="text-slate-400">
                      · {s.gameSlug} · {s.score} pts
                    </span>
                  </div>
                  <button
                    onClick={() => toggleScoreFlag(s.id, !s.isFlagged)}
                    className={`px-2.5 py-1 rounded ${
                      s.isFlagged
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'bg-white/5 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {s.isFlagged ? 'Flagged (Unflag)' : 'Flag'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0D1324] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white">User Reports</h2>
            {overview.openReports.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">No reports submitted.</p>
            ) : (
              <div className="divide-y divide-white/10 text-xs">
                {overview.openReports.map((r) => (
                  <div key={r.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-white">{r.reason}</p>
                      <p className="text-slate-400 mt-0.5">Status: {r.status}</p>
                    </div>
                    {r.status === 'open' && (
                      <div className="flex gap-1.5">
                        <button
                          onClick={() => resolveReport(r.id, 'resolved')}
                          className="px-2.5 py-1 rounded bg-emerald-600 text-white"
                        >
                          Resolve
                        </button>
                        <button
                          onClick={() => resolveReport(r.id, 'dismissed')}
                          className="px-2.5 py-1 rounded bg-white/10 text-slate-200"
                        >
                          Dismiss
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'settings' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <form
            onSubmit={saveSettings}
            className="rounded-xl border border-white/10 bg-[#0D1324] p-5 space-y-4"
          >
            <h2 className="text-sm font-semibold text-white">Platform Configuration</h2>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Announcement Banner</label>
              <input
                type="text"
                value={settingsMap.announcement || ''}
                onChange={(e) =>
                  setSettingsMap((m) => ({ ...m, announcement: e.target.value }))
                }
                className="w-full px-3.5 py-2 rounded-lg bg-[#060913] border border-white/10 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Maintenance Mode</label>
              <select
                value={settingsMap.maintenance_mode || 'false'}
                onChange={(e) =>
                  setSettingsMap((m) => ({ ...m, maintenance_mode: e.target.value }))
                }
                className="w-full px-3.5 py-2 rounded-lg bg-[#060913] border border-white/10 text-xs text-white"
              >
                <option value="false">Disabled (Live)</option>
                <option value="true">Enabled</option>
              </select>
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white"
            >
              Save Settings
            </button>
          </form>

          <div className="rounded-xl border border-white/10 bg-[#0D1324] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white">Admin Audit Logs</h2>
            <div className="divide-y divide-white/10 text-xs max-h-80 overflow-y-auto">
              {auditLogs.map((log) => (
                <div key={log.id} className="py-2.5 flex justify-between gap-2">
                  <div>
                    <span className="font-semibold text-violet-300">{log.action}</span>{' '}
                    <span className="text-slate-300">
                      ({log.targetType}:{log.targetId})
                    </span>
                  </div>
                  <span className="text-slate-400">@{log.adminUsername}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
