import React, { Component, ErrorInfo, ReactNode, useEffect, useState } from 'react';
import { AuthProvider } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import { AppRoute, Navbar } from './components/Navbar';
import { AuthModal } from './components/AuthModal';
import { ToastContainer } from './components/ToastContainer';
import { HomePage } from './pages/HomePage';
import { GamesLibraryPage } from './pages/GamesLibraryPage';
import { GameDetailPage } from './pages/GameDetailPage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { FriendsPage } from './pages/FriendsPage';
import { DashboardPage } from './pages/DashboardPage';
import { ProfilePage } from './pages/ProfilePage';
import { AdminPage } from './pages/AdminPage';
import { getGameBySlug } from './shared/gamesCatalog';

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(err: Error) {
    return { hasError: true, message: err.message };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('GAMEVERSE UI Error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#060913] text-slate-100 flex flex-col items-center justify-center p-6 text-center space-y-4">
          <h1 className="text-2xl font-bold">Something went wrong</h1>
          <p className="text-sm text-slate-400 max-w-md">{this.state.message}</p>
          <button
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-lg bg-violet-600 text-xs font-semibold text-white"
          >
            Reload GAMEVERSE
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function parseInitialUrl(): {
  route: AppRoute;
  slug: string;
  roomCode?: string;
  mode?: 'solo' | 'friends';
} {
  if (typeof window === 'undefined') {
    return { route: 'home', slug: 'tic-tac-toe' };
  }
  const params = new URLSearchParams(window.location.search);
  const gameParam = params.get('game');
  const roomParam = params.get('room');
  const modeParam = params.get('mode');

  // Also support /games/<slug>?room=CODE links
  const pathMatch = window.location.pathname.match(/^\/games\/([a-z0-9-]+)$/i);
  const resolvedSlug = gameParam || pathMatch?.[1] || '';

  if (resolvedSlug && getGameBySlug(resolvedSlug)) {
    const cleanRoom = roomParam
      ? roomParam.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 10)
      : undefined;
    return {
      route: 'game-detail',
      slug: resolvedSlug,
      roomCode: cleanRoom || undefined,
      mode: cleanRoom || modeParam === 'friends' ? 'friends' : modeParam === 'solo' ? 'solo' : undefined,
    };
  }

  return { route: 'home', slug: 'tic-tac-toe' };
}

export default function App() {
  const initial = parseInitialUrl();
  const [route, setRoute] = useState<AppRoute>(initial.route);
  const [selectedSlug, setSelectedSlug] = useState<string>(initial.slug);
  const [roomCode, setRoomCode] = useState<string | undefined>(initial.roomCode);
  const [initialMode, setInitialMode] = useState<'solo' | 'friends' | undefined>(initial.mode);

  useEffect(() => {
    const onPop = () => {
      const next = parseInitialUrl();
      setRoute(next.route);
      setSelectedSlug(next.slug);
      setRoomCode(next.roomCode);
      setInitialMode(next.mode);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = (
    nextRoute: AppRoute,
    param?: string,
    options?: { roomCode?: string; mode?: 'solo' | 'friends' }
  ) => {
    if (nextRoute === 'game-detail' && param) {
      setSelectedSlug(param);
      setRoomCode(options?.roomCode);
      setInitialMode(options?.mode);
      const q = new URLSearchParams({ game: param });
      if (options?.roomCode) q.set('room', options.roomCode);
      else if (options?.mode) q.set('mode', options.mode);
      window.history.replaceState(null, '', `/?${q.toString()}`);
    } else if (nextRoute === 'home') {
      window.history.replaceState(null, '', '/');
    }
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleJoinRoom = (gameSlug: string, code: string) => {
    navigate('game-detail', gameSlug, { roomCode: code, mode: 'friends' });
  };

  return (
    <AppErrorBoundary>
      <AuthProvider>
        <SocketProvider>
          <div className="min-h-screen bg-[#060913] text-slate-100 flex flex-col">
            <Navbar currentRoute={route} onNavigate={(r, p) => navigate(r, p)} />

            <main className="flex-1">
              {route === 'home' && <HomePage onNavigate={navigate} />}
              {route === 'games' && <GamesLibraryPage onNavigate={navigate} />}
              {route === 'game-detail' && (
                <GameDetailPage
                  slug={selectedSlug}
                  initialRoomCode={roomCode}
                  initialMode={initialMode}
                  onNavigate={navigate}
                />
              )}
              {route === 'leaderboard' && <LeaderboardPage />}
              {route === 'friends' && <FriendsPage onNavigate={navigate} />}
              {route === 'dashboard' && <DashboardPage onNavigate={navigate} />}
              {route === 'profile' && <ProfilePage onNavigate={navigate} />}
              {route === 'admin' && <AdminPage />}
            </main>

            <AuthModal />
            <ToastContainer onJoinRoom={handleJoinRoom} onNavigate={navigate} />
          </div>
        </SocketProvider>
      </AuthProvider>
    </AppErrorBoundary>
  );
}
