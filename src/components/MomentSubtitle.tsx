import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Sparkles, Flame, ShieldAlert, Trophy, Crosshair } from 'lucide-react';

export type MomentTone = 'good' | 'great' | 'clutch' | 'danger' | 'info';

export interface GameMoment {
  id: number;
  headline: string;
  subtitle: string;
  tone: MomentTone;
}

const TONE_STYLES: Record<MomentTone, { box: string; headline: string; icon: React.FC<{ className?: string }> }> = {
  good: {
    box: 'border-emerald-400/45 bg-emerald-950/55',
    headline: 'text-emerald-300',
    icon: Sparkles,
  },
  great: {
    box: 'border-amber-400/55 bg-amber-950/50',
    headline: 'text-amber-300',
    icon: Trophy,
  },
  clutch: {
    box: 'border-violet-400/55 bg-violet-950/55',
    headline: 'text-violet-200',
    icon: Flame,
  },
  danger: {
    box: 'border-rose-500/55 bg-rose-950/55',
    headline: 'text-rose-300',
    icon: ShieldAlert,
  },
  info: {
    box: 'border-sky-400/40 bg-sky-950/45',
    headline: 'text-sky-300',
    icon: Crosshair,
  },
};

export const MomentSubtitleBar: React.FC<{ moment: GameMoment | null; fallback?: string }> = ({
  moment,
  fallback = 'Make your move — tactical highlights appear here.',
}) => {
  const style = moment ? TONE_STYLES[moment.tone] : TONE_STYLES.info;
  const Icon = style.icon;

  return (
    <div className="min-h-[48px] flex items-center">
      <AnimatePresence mode="wait">
        {moment ? (
          <motion.div
            key={moment.id}
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            className={`w-full px-4 py-2.5 rounded-xl border flex items-center gap-3 shadow-md ${style.box}`}
          >
            <Icon className={`w-4 h-4 shrink-0 ${style.headline}`} />
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-xs">
              <span className={`font-black tracking-wide uppercase ${style.headline}`}>
                {moment.headline}
              </span>
              <span className="text-slate-200">{moment.subtitle}</span>
            </div>
          </motion.div>
        ) : (
          <div className="w-full px-4 py-2.5 rounded-xl border border-white/10 bg-[#060913]/80 text-xs text-slate-400 flex items-center gap-2.5">
            <Crosshair className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>{fallback}</span>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
