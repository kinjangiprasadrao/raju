import React from 'react';
import { X, CheckCircle2, AlertTriangle, Info, Swords } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { AppRoute } from './Navbar';

interface ToastContainerProps {
  onJoinRoom: (gameSlug: string, roomCode: string) => void;
  onNavigate?: (route: AppRoute) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({ onJoinRoom }) => {
  const { toasts, dismissToast } = useAuth();
  const { liveInvite, dismissInvite } = useSocket();

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none px-4 sm:px-0">
      {liveInvite && (
        <div className="pointer-events-auto rounded-xl bg-[#0F172A] border border-violet-500/40 shadow-2xl p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Swords className="w-4 h-4 text-violet-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-semibold text-white">
                  Challenge from {liveInvite.fromUsername}
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Room {liveInvite.roomCode} · {liveInvite.gameSlug}
                </p>
                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    onClick={() => {
                      onJoinRoom(liveInvite.gameSlug, liveInvite.roomCode);
                      dismissInvite();
                    }}
                    className="px-3 py-1.5 rounded-md bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white"
                  >
                    Accept & Join
                  </button>
                  <button
                    onClick={dismissInvite}
                    className="px-2.5 py-1.5 rounded-md text-xs text-slate-400 hover:text-white"
                  >
                    Decline
                  </button>
                </div>
              </div>
            </div>
            <button
              onClick={dismissInvite}
              className="text-slate-500 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`pointer-events-auto rounded-xl border px-4 py-3 shadow-xl backdrop-blur-md flex items-start justify-between gap-3 ${
            toast.variant === 'error'
              ? 'bg-rose-950/90 border-rose-500/40 text-rose-100'
              : toast.variant === 'success'
              ? 'bg-[#0F172A]/95 border-emerald-500/40 text-slate-100'
              : 'bg-[#0F172A]/95 border-white/15 text-slate-100'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {toast.variant === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
            ) : toast.variant === 'error' ? (
              <AlertTriangle className="w-4 h-4 text-rose-400 mt-0.5 shrink-0" />
            ) : (
              <Info className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
            )}
            <div>
              <p className="text-xs font-semibold">{toast.title}</p>
              {toast.description && (
                <p className="text-xs text-slate-400 mt-0.5">{toast.description}</p>
              )}
            </div>
          </div>
          <button
            onClick={() => dismissToast(toast.id)}
            className="text-slate-400 hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};
