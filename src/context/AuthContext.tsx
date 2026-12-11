import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import { soundFx } from '../lib/sound';

const SESSION_STORAGE_KEY = 'gv_session_token';

function readStoredToken(): string | null {
  try {
    const val = window.localStorage.getItem(SESSION_STORAGE_KEY);
    return val && val.startsWith('gv1.') ? val : null;
  } catch {
    return null;
  }
}

function writeStoredToken(token: string | null): void {
  try {
    if (token && token.startsWith('gv1.')) {
      window.localStorage.setItem(SESSION_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors in restricted contexts
  }
}

export interface UserProfile {
  id: number;
  userId: number;
  displayName: string;
  bio: string;
  avatarUrl: string;
  country: string;
  xp: number;
  level: number;
  coins: number;
  totalGamesPlayed: number;
  totalPlaytimeSec: number;
  highestScore: number;
  wins: number;
  losses: number;
  draws: number;
  winStreak: number;
  bestStreak: number;
  privacyPublic: boolean;
  notificationsEnabled: boolean;
  soundEnabled: boolean;
}

export interface AuthUser {
  id: number;
  uid: string;
  username: string;
  email: string;
  role: string;
  status: string;
  hasAdminInSystem?: boolean;
}

export interface XpProgress {
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPercent: number;
}

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant?: 'info' | 'success' | 'error';
}

interface AuthContextValue {
  token: string | null;
  user: AuthUser | null;
  profile: UserProfile | null;
  xpProgress: XpProgress;
  loading: boolean;
  soundEnabled: boolean;
  toasts: ToastItem[];
  pushToast: (title: string, description?: string, variant?: 'info' | 'success' | 'error') => void;
  dismissToast: (id: string) => void;
  toggleSound: () => void;
  apiFetch: <T = unknown>(url: string, options?: RequestInit) => Promise<T>;
  loginWithGoogle: () => Promise<void>;
  loginLocal: (identifier: string, password: string) => Promise<void>;
  registerLocal: (
    username: string,
    email: string,
    password: string,
    displayName?: string
  ) => Promise<void>;
  loginAsGuest: (nickname: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [xpProgress, setXpProgress] = useState<XpProgress>({
    level: 1,
    currentLevelXp: 0,
    nextLevelXp: 100,
    progressPercent: 0,
  });
  const [loading, setLoading] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const pushToast = useCallback(
    (title: string, description?: string, variant: 'info' | 'success' | 'error' = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-4), { id, title, description, variant }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const fetchMeWithToken = useCallback(async (activeToken: string) => {
    const res = await fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${activeToken}` },
    });
    if (!res.ok) {
      throw new Error('Session invalid');
    }
    const data = await res.json();
    setUser(data.user);
    setProfile(data.profile);
    if (data.xpProgress) setXpProgress(data.xpProgress);
    if (data.profile && typeof data.profile.soundEnabled === 'boolean') {
      setSoundEnabled(data.profile.soundEnabled);
      soundFx.enabled = data.profile.soundEnabled;
    }
  }, []);

  const refreshMe = useCallback(async () => {
    if (!token) return;
    try {
      await fetchMeWithToken(token);
    } catch {
      writeStoredToken(null);
      setToken(null);
      setUser(null);
      setProfile(null);
    }
  }, [token, fetchMeWithToken]);

  useEffect(() => {
    let active = true;

    const hydrateStored = async () => {
      const saved = readStoredToken();
      if (!saved) return false;
      try {
        await fetchMeWithToken(saved);
        if (active) setToken(saved);
        return true;
      } catch {
        writeStoredToken(null);
        return false;
      }
    };

    getRedirectResult(auth)
      .then(async (cred) => {
        if (cred?.user && active) {
          const idToken = await cred.user.getIdToken();
          writeStoredToken(null);
          setToken(idToken);
          await fetchMeWithToken(idToken);
          setAuthModalOpen(false);
        }
      })
      .catch(() => {
        // ignore redirect errors when no redirect occurred
      });

    let storedBootDone = false;
    hydrateStored().finally(() => {
      storedBootDone = true;
      if (active) setLoading(false);
    });

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          const idToken = await fbUser.getIdToken();
          writeStoredToken(null);
          if (active) setToken(idToken);
          await fetchMeWithToken(idToken);
        } catch {
          if (active && !readStoredToken()) {
            setToken(null);
            setUser(null);
            setProfile(null);
          }
        }
        if (active) setLoading(false);
      } else if (storedBootDone) {
        if (active) setLoading(false);
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, [fetchMeWithToken]);

  const apiFetch = useCallback(
    async <T = unknown>(url: string, options: RequestInit = {}): Promise<T> => {
      const headers = new Headers(options.headers || {});
      if (!headers.has('Content-Type') && options.body) {
        headers.set('Content-Type', 'application/json');
      }
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      const res = await fetch(url, { ...options, headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      return data as T;
    },
    [token]
  );

  const loginWithGoogle = useCallback(async () => {
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      writeStoredToken(null);
      setToken(idToken);
      await fetchMeWithToken(idToken);
      setAuthModalOpen(false);
      pushToast('Signed in to GAMEVERSE', 'Your profile and progress are synced.', 'success');
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        await signInWithRedirect(auth, googleAuthProvider);
        return;
      }
      if (code === 'auth/unauthorized-domain') {
        throw new Error(
          'Google Sign-In is not enabled for this host yet. Use Quick Guest or Username Sign In to play across any device!'
        );
      }
      throw err;
    }
  }, [fetchMeWithToken, pushToast]);

  const loginLocal = useCallback(
    async (identifier: string, password: string) => {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Login failed');
      writeStoredToken(data.token);
      setToken(data.token);
      await fetchMeWithToken(data.token);
      setAuthModalOpen(false);
      pushToast(`Welcome back, ${data.user.username}`, 'Ready for your next match.', 'success');
    },
    [fetchMeWithToken, pushToast]
  );

  const registerLocal = useCallback(
    async (username: string, email: string, password: string, displayName?: string) => {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, email, password, displayName }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Registration failed');
      writeStoredToken(data.token);
      setToken(data.token);
      await fetchMeWithToken(data.token);
      setAuthModalOpen(false);
      pushToast('Account created', `Welcome to GAMEVERSE, ${data.user.username}.`, 'success');
    },
    [fetchMeWithToken, pushToast]
  );

  const loginAsGuest = useCallback(
    async (nickname: string) => {
      const res = await fetch('/api/auth/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not start guest session');
      writeStoredToken(data.token);
      setToken(data.token);
      await fetchMeWithToken(data.token);
      setAuthModalOpen(false);
      pushToast(`Joined as ${nickname}`, 'Ready to play with friends.', 'success');
    },
    [fetchMeWithToken, pushToast]
  );

  const logout = useCallback(async () => {
    try {
      if (token?.startsWith('gv1.')) {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      }
      if (auth.currentUser) {
        await signOut(auth);
      }
    } finally {
      writeStoredToken(null);
      setToken(null);
      setUser(null);
      setProfile(null);
      pushToast('Signed out', 'See you back in the arena soon.');
    }
  }, [token, pushToast]);

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      soundFx.enabled = next;
      if (token) {
        fetch('/api/users/profile', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ soundEnabled: next }),
        }).catch(() => {});
      }
      return next;
    });
  }, [token]);

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        profile,
        xpProgress,
        loading,
        soundEnabled,
        toasts,
        pushToast,
        dismissToast,
        toggleSound,
        apiFetch,
        loginWithGoogle,
        loginLocal,
        registerLocal,
        loginAsGuest,
        logout,
        refreshMe,
        authModalOpen,
        setAuthModalOpen,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
