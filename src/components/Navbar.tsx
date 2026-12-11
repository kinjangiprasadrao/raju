import React, { useState } from 'react';
import { Menu, X, ChevronDown, Shield, Settings, LogOut, Volume2, VolumeX, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export type AppRoute =
  | 'home'
  | 'games'
  | 'game-detail'
  | 'leaderboard'
  | 'friends'
  | 'dashboard'
  | 'profile'
  | 'admin';

interface NavbarProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute, param?: string) => void;
}

export const Navbar: React.FC<NavbarProps> = ({ currentRoute, onNavigate }) => {
  const { user, profile, logout, setAuthModalOpen, soundEnabled, toggleSound } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const navItems: { route: AppRoute; label: string }[] = [
    { route: 'home', label: 'Home' },
    { route: 'games', label: 'Games' },
    { route: 'leaderboard', label: 'Leaderboard' },
    { route: 'friends', label: 'Friends' },
    { route: 'dashboard', label: 'Dashboard' },
  ];

  const handleNav = (route: AppRoute) => {
    onNavigate(route);
    setMobileOpen(false);
    setMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#060913]/90 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand wordmark */}
        <button
          onClick={() => handleNav('home')}
          className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 rounded-md px-1"
        >
          <img
            src="/src/assets/images/gameverse_emblem_1796540957104.jpg"
            alt="GAMEVERSE"
            referrerPolicy="no-referrer"
            className="w-7 h-7 rounded-md object-cover border border-white/15"
          />
          <span className="font-display tracking-wide">GAMEVERSE</span>
        </button>

        {/* Zone 2: 5 concise single-line text nav links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
          {navItems.map((item) => {
            const active =
              currentRoute === item.route ||
              (item.route === 'games' && currentRoute === 'game-detail');
            return (
              <button
                key={item.route}
                onClick={() => handleNav(item.route)}
                className={`whitespace-nowrap shrink-0 py-1 transition-colors border-b-2 ${
                  active
                    ? 'text-white border-violet-500'
                    : 'text-slate-400 border-transparent hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          {!user ? (
            <button
              onClick={() => setAuthModalOpen(true)}
              className="px-4 py-2 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
            >
              Sign In
            </button>
          ) : (
            <div className="relative">
              <button
                onClick={() => setMenuOpen((o) => !o)}
                className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-100 bg-slate-900 hover:bg-slate-800 border border-white/10 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <img
                  src={
                    profile?.avatarUrl ||
                    '/src/assets/images/avatar_gamer_alpha_1796540957867.jpg'
                  }
                  alt={user.username}
                  referrerPolicy="no-referrer"
                  className="w-5 h-5 rounded object-cover"
                />
                <span className="max-w-[110px] truncate">{profile?.displayName || user.username}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-xl bg-[#0D1324] border border-white/10 shadow-2xl py-2 z-50">
                  <div className="px-3.5 py-2 border-b border-white/10 text-xs text-slate-400 tabular-nums">
                    <div className="font-semibold text-white truncate">@{user.username}</div>
                    <div className="mt-0.5">
                      Level {profile?.level ?? 1} · {profile?.coins ?? 0} Coins
                    </div>
                  </div>
                  <button
                    onClick={() => handleNav('profile')}
                    className="w-full px-3.5 py-2 text-left text-xs text-slate-200 hover:bg-white/5 flex items-center gap-2.5"
                  >
                    <User className="w-3.5 h-3.5 text-slate-400" />
                    Profile & Settings
                  </button>
                  <button
                    onClick={() => {
                      toggleSound();
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs text-slate-200 hover:bg-white/5 flex items-center gap-2.5"
                  >
                    {soundEnabled ? (
                      <Volume2 className="w-3.5 h-3.5 text-violet-400" />
                    ) : (
                      <VolumeX className="w-3.5 h-3.5 text-slate-500" />
                    )}
                    Game Audio: {soundEnabled ? 'On' : 'Muted'}
                  </button>
                  {user.role === 'admin' && (
                    <button
                      onClick={() => handleNav('admin')}
                      className="w-full px-3.5 py-2 text-left text-xs text-violet-300 hover:bg-violet-500/10 flex items-center gap-2.5"
                    >
                      <Shield className="w-3.5 h-3.5" />
                      Admin Dashboard
                    </button>
                  )}
                  <button
                    onClick={() => handleNav('profile')}
                    className="w-full px-3.5 py-2 text-left text-xs text-slate-200 hover:bg-white/5 flex items-center gap-2.5"
                  >
                    <Settings className="w-3.5 h-3.5 text-slate-400" />
                    Preferences
                  </button>
                  <div className="border-t border-white/10 mt-1 pt-1">
                    <button
                      onClick={() => {
                        setMenuOpen(false);
                        logout();
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs text-rose-400 hover:bg-rose-500/10 flex items-center gap-2.5"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Sign Out
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            onClick={() => setMobileOpen((o) => !o)}
            aria-label="Toggle Menu"
            className="md:hidden p-2 rounded-lg text-slate-300 hover:bg-white/5"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Nav Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-white/10 bg-[#090E1C] px-4 py-3 space-y-1">
          {navItems.map((item) => (
            <button
              key={item.route}
              onClick={() => handleNav(item.route)}
              className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium ${
                currentRoute === item.route
                  ? 'bg-violet-600/20 text-white'
                  : 'text-slate-300 hover:bg-white/5'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </header>
  );
};
