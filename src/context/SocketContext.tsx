import React, { createContext, useContext, useEffect, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { useAuth } from './AuthContext';

export interface LiveInvite {
  fromUsername: string;
  gameSlug: string;
  roomCode: string;
}

interface SocketContextValue {
  socket: Socket | null;
  connected: boolean;
  liveInvite: LiveInvite | null;
  dismissInvite: () => void;
}

const SocketContext = createContext<SocketContextValue>({
  socket: null,
  connected: false,
  liveInvite: null,
  dismissInvite: () => {},
});

export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { token, pushToast } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [liveInvite, setLiveInvite] = useState<LiveInvite | null>(null);

  useEffect(() => {
    if (!token) {
      setConnected(false);
      setSocket(null);
      return;
    }

    const s = io({
      path: '/socket.io',
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 800,
      reconnectionDelayMax: 4000,
      timeout: 15000,
    });

    s.on('connect', () => setConnected(true));
    s.on('disconnect', () => setConnected(false));
    s.on('invite:received', (inv: LiveInvite) => {
      setLiveInvite(inv);
      pushToast(
        `Challenge from ${inv.fromUsername}`,
        `Join ${inv.gameSlug} in room ${inv.roomCode}`,
        'info'
      );
    });

    const handleResume = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (!s.connected) {
        s.connect();
      }
    };

    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('online', handleResume);
    window.addEventListener('focus', handleResume);

    setSocket(s);

    return () => {
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('online', handleResume);
      window.removeEventListener('focus', handleResume);
      s.disconnect();
      setSocket(null);
      setConnected(false);
    };
  }, [token, pushToast]);

  return (
    <SocketContext.Provider
      value={{
        socket,
        connected,
        liveInvite,
        dismissInvite: () => setLiveInvite(null),
      }}
    >
      {children}
    </SocketContext.Provider>
  );
};

export function useSocket() {
  return useContext(SocketContext);
}
