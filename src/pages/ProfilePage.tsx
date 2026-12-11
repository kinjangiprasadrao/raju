import React, { useState } from 'react';
import { Shield, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AppRoute } from '../components/Navbar';

const AVATAR_PRESETS = [
  '/src/assets/images/avatar_gamer_alpha_1796540957867.jpg',
  '/src/assets/images/gameverse_emblem_1796540957104.jpg',
  '/src/assets/images/thumb_arcade_arena_1796540955533.jpg',
  '/src/assets/images/thumb_strategy_board_1796540957577.jpg',
];

interface ProfilePageProps {
  onNavigate: (route: AppRoute) => void;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({ onNavigate }) => {
  const { user, profile, apiFetch, pushToast, refreshMe, logout, setAuthModalOpen } = useAuth();

  const [username, setUsername] = useState(user?.username || '');
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [country, setCountry] = useState(profile?.country || 'Global');
  const [avatarUrl, setAvatarUrl] = useState(
    profile?.avatarUrl || AVATAR_PRESETS[0]
  );
  const [privacyPublic, setPrivacyPublic] = useState(profile?.privacyPublic ?? true);
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    profile?.notificationsEnabled ?? true
  );
  const [saving, setSaving] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [adminPasscode, setAdminPasscode] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!user || !profile) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-white">Profile & Settings</h1>
        <p className="text-sm text-slate-400">Sign in to manage your account and preferences.</p>
        <button
          onClick={() => setAuthModalOpen(true)}
          className="px-5 py-2.5 rounded-lg bg-violet-600 text-xs font-semibold text-white"
        >
          Sign In
        </button>
      </div>
    );
  }

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/users/profile', {
        method: 'PUT',
        body: JSON.stringify({
          username,
          displayName,
          bio,
          country,
          avatarUrl,
          privacyPublic,
          notificationsEnabled,
        }),
      });
      await refreshMe();
      pushToast('Profile Updated', 'Your settings have been saved.', 'success');
    } catch (err) {
      pushToast('Update Failed', err instanceof Error ? err.message : '', 'error');
    } finally {
      setSaving(false);
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      pushToast('Password Updated', 'Your new password is active.', 'success');
    } catch (err) {
      pushToast('Password Update Failed', err instanceof Error ? err.message : '', 'error');
    }
  };

  const claimAdmin = async () => {
    try {
      await apiFetch('/api/auth/claim-admin', {
        method: 'POST',
        body: JSON.stringify({ passcode: adminPasscode }),
      });
      await refreshMe();
      pushToast('Admin Access Granted', 'You can now open the Admin Dashboard.', 'success');
      onNavigate('admin');
    } catch (err) {
      pushToast('Admin Verification Failed', err instanceof Error ? err.message : '', 'error');
    }
  };

  const deleteAccount = async () => {
    try {
      await apiFetch('/api/auth/account', { method: 'DELETE' });
      await logout();
      onNavigate('home');
    } catch (err) {
      pushToast('Delete Failed', err instanceof Error ? err.message : '', 'error');
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-white">Profile & Account Settings</h1>
        <p className="text-sm text-slate-400 mt-1">
          Manage your public identity, privacy controls, security credentials, and data.
        </p>
      </div>

      {/* Profile Form */}
      <form
        onSubmit={saveProfile}
        className="rounded-xl border border-white/10 bg-[#0D1324] p-6 space-y-5"
      >
        <h2 className="text-base font-semibold text-white">Public Profile</h2>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-2">Avatar Selection</label>
          <div className="flex flex-wrap gap-3">
            {AVATAR_PRESETS.map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => setAvatarUrl(src)}
                className={`rounded-xl overflow-hidden border-2 transition-all ${
                  avatarUrl === src ? 'border-violet-500 scale-105' : 'border-white/10 opacity-70'
                }`}
              >
                <img
                  src={src}
                  alt="Avatar preset"
                  referrerPolicy="no-referrer"
                  className="w-14 h-14 object-cover"
                />
              </button>
            ))}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Username</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg bg-[#060913] border border-white/10 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Display Name</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg bg-[#060913] border border-white/10 text-sm text-white"
            />
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Country / Region</label>
            <input
              type="text"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg bg-[#060913] border border-white/10 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Email</label>
            <input
              type="text"
              disabled
              value={user.email}
              className="w-full px-3.5 py-2 rounded-lg bg-[#060913]/60 border border-white/5 text-sm text-slate-400"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1">Bio</label>
          <textarea
            rows={2}
            maxLength={240}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="w-full px-3.5 py-2 rounded-lg bg-[#060913] border border-white/10 text-sm text-white"
          />
        </div>

        <div className="space-y-2.5 pt-2 border-t border-white/10">
          <label className="flex items-center gap-3 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={privacyPublic}
              onChange={(e) => setPrivacyPublic(e.target.checked)}
              className="rounded border-white/20 bg-[#060913]"
            />
            Show my stats and recent matches publicly to other players
          </label>
          <label className="flex items-center gap-3 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={notificationsEnabled}
              onChange={(e) => setNotificationsEnabled(e.target.checked)}
              className="rounded border-white/20 bg-[#060913]"
            />
            Receive friend challenge and achievement notifications
          </label>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white"
        >
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </form>

      {/* Password Security */}
      <form
        onSubmit={changePassword}
        className="rounded-xl border border-white/10 bg-[#0D1324] p-6 space-y-4"
      >
        <h2 className="text-base font-semibold text-white">Security & Password</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Current Password (if set)
            </label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg bg-[#060913] border border-white/10 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              New Password (8+ chars)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg bg-[#060913] border border-white/10 text-sm text-white"
            />
          </div>
        </div>
        <button
          type="submit"
          className="px-5 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white"
        >
          Update Password
        </button>
      </form>

      {/* Admin Claim (visible if not yet admin) */}
      {user.role !== 'admin' && (
        <div className="rounded-xl border border-white/10 bg-[#0D1324] p-6 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Shield className="w-4 h-4 text-violet-400" />
            Administrator Access
          </div>
          <p className="text-xs text-slate-400">
            {user.hasAdminInSystem
              ? 'If an ADMIN_PASSCODE is configured on the server, enter it below to unlock admin tools.'
              : 'No administrator has been claimed yet. Claim initial admin control for this workspace.'}
          </p>
          <div className="flex flex-wrap gap-3">
            <input
              type="password"
              value={adminPasscode}
              onChange={(e) => setAdminPasscode(e.target.value)}
              placeholder={user.hasAdminInSystem ? 'Server admin passcode' : 'Optional passcode'}
              className="px-3.5 py-2 rounded-lg bg-[#060913] border border-white/10 text-xs text-white"
            />
            <button
              type="button"
              onClick={claimAdmin}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
            >
              Verify Admin Access
            </button>
          </div>
        </div>
      )}

      {/* Account Deletion */}
      <div className="rounded-xl border border-rose-500/30 bg-rose-950/20 p-6 space-y-3">
        <h2 className="text-base font-semibold text-rose-200 flex items-center gap-2">
          <Trash2 className="w-4 h-4" />
          Delete Account
        </h2>
        <p className="text-xs text-slate-400">
          Permanently remove your account, profile, scores, friendships, and session data from
          GAMEVERSE. This action cannot be undone.
        </p>
        {!confirmDelete ? (
          <button
            onClick={() => setConfirmDelete(true)}
            className="px-4 py-2 rounded-lg border border-rose-500/40 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
          >
            Request Account Deletion
          </button>
        ) : (
          <div className="flex items-center gap-3">
            <button
              onClick={deleteAccount}
              className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white"
            >
              Confirm Permanent Deletion
            </button>
            <button
              onClick={() => setConfirmDelete(false)}
              className="px-4 py-2 rounded-lg bg-white/5 text-xs text-slate-300"
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
