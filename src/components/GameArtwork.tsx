import React, { useState } from 'react';

interface GameArtworkProps {
  slug: string;
  thumbnailUrl?: string;
  title?: string;
  className?: string;
}

const BESPOKE_3D_THUMBNAILS: Record<string, string> = {
  'ludo-king': '/src/assets/images/thumb_3d_ludo_king_1796707053074.jpg',
  'eight-ball-pool': '/src/assets/images/thumb_3d_eight_ball_pool_1796707053332.jpg',
  'carrom-pool': '/src/assets/images/thumb_3d_carrom_pool_1796707054078.jpg',
  'uno-cards': '/src/assets/images/thumb_3d_uno_cards_1796707053836.jpg',
  'asphalt-legends': '/src/assets/images/thumb_3d_asphalt_legends_1796707055058.jpg',
  'chess-blitz': '/src/assets/images/thumb_3d_chess_blitz_1796707058663.jpg',
};

export const GameArtwork: React.FC<GameArtworkProps> = ({
  slug,
  thumbnailUrl,
  title,
  className = 'w-full h-44',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const resolved3dImage =
    BESPOKE_3D_THUMBNAILS[slug] ||
    (thumbnailUrl && thumbnailUrl.includes('thumb_3d_') ? thumbnailUrl : undefined);

  if (resolved3dImage && !imgFailed) {
    return (
      <div
        className={`relative overflow-hidden bg-[#070B16] border-b border-white/10 select-none ${className}`}
      >
        <img
          src={resolved3dImage}
          alt={`${title || slug.replace(/-/g, ' ')} 3D artwork`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090E1C]/75 via-transparent to-white/5" />
        <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/10" />
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden bg-gradient-to-br from-[#0D152B] via-[#091022] to-[#050811] border-b border-white/10 select-none flex items-center justify-center ${className}`}
    >
      {/* Studio spotlight backdrop */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_28%,rgba(99,102,241,0.22),transparent_65%)]" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#050811]/90 to-transparent" />

      {/* 3D Isometric / Perspective Scenes for remaining games & fallback */}
      <div className="relative z-10 w-full h-full flex items-center justify-center [perspective:720px]">
        {slug === 'snake-battle' && (
          <div className="relative w-44 h-28 flex items-center justify-center transition-transform duration-500 group-hover:scale-105">
            <div className="relative w-36 h-24 rounded-xl bg-gradient-to-br from-[#131F3D] to-[#080E1E] border border-cyan-400/30 [transform:rotateX(48deg)_rotateZ(-26deg)] [box-shadow:0_10px_0_#0A1024,0_20px_28px_rgba(0,0,0,0.8)]">
              {/* Isometric grid lines */}
              <div className="absolute inset-1.5 rounded-lg bg-[linear-gradient(to_right,rgba(56,189,248,0.12)_1px,transparent_1px),linear-gradient(to_bottom,rgba(56,189,248,0.12)_1px,transparent_1px)] bg-[size:14px_14px]" />
              {/* Player 3D segmented snake */}
              <svg viewBox="0 0 150 100" className="relative z-10 w-full h-full overflow-visible">
                <defs>
                  <radialGradient id="snakeOrbGold" cx="35%" cy="30%" r="70%">
                    <stop offset="0%" stopColor="#FEF08A" />
                    <stop offset="55%" stopColor="#F59E0B" />
                    <stop offset="100%" stopColor="#92400E" />
                  </radialGradient>
                  <radialGradient id="snakeOrbCyan" cx="35%" cy="30%" r="70%">
                    <stop offset="0%" stopColor="#E0F2FE" />
                    <stop offset="55%" stopColor="#38BDF8" />
                    <stop offset="100%" stopColor="#0369A1" />
                  </radialGradient>
                  <linearGradient id="snakeViolet3d" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#C4B5FD" />
                    <stop offset="50%" stopColor="#7C3AED" />
                    <stop offset="100%" stopColor="#3B0764" />
                  </linearGradient>
                  <linearGradient id="snakeCrimson3d" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#FDA4AF" />
                    <stop offset="50%" stopColor="#E11D48" />
                    <stop offset="100%" stopColor="#881337" />
                  </linearGradient>
                </defs>
                {/* Floor shadows */}
                <path
                  d="M22 76 Q 42 42, 70 58 T 114 44"
                  fill="none"
                  stroke="rgba(0,0,0,0.65)"
                  strokeWidth="15"
                  strokeLinecap="round"
                />
                {/* Rival snake shadow & body */}
                <path
                  d="M24 28 Q 52 16, 72 32"
                  fill="none"
                  stroke="rgba(0,0,0,0.55)"
                  strokeWidth="12"
                  strokeLinecap="round"
                />
                <path
                  d="M24 24 Q 52 12, 72 28"
                  fill="none"
                  stroke="url(#snakeCrimson3d)"
                  strokeWidth="11"
                  strokeLinecap="round"
                />
                <circle cx="74" cy="28" r="7" fill="url(#snakeCrimson3d)" />
                <circle cx="76" cy="26" r="1.6" fill="#FFFFFF" />

                {/* Main 3D snake */}
                <path
                  d="M22 70 Q 42 36, 70 52 T 114 38"
                  fill="none"
                  stroke="url(#snakeViolet3d)"
                  strokeWidth="14"
                  strokeLinecap="round"
                />
                {/* Specular spine highlight */}
                <path
                  d="M24 67 Q 42 35, 70 49 T 112 35"
                  fill="none"
                  stroke="rgba(255,255,255,0.35)"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
                <circle cx="116" cy="37" r="9.5" fill="url(#snakeViolet3d)" stroke="#DDD6FE" strokeWidth="1" />
                <circle cx="120" cy="34" r="2.2" fill="#FFFFFF" />
                <circle cx="117" cy="40" r="2.2" fill="#FFFFFF" />
                <circle cx="120.7" cy="34" r="1" fill="#0F172A" />
                <circle cx="117.7" cy="40" r="1" fill="#0F172A" />

                {/* 3D Floating Energy Orbs */}
                <ellipse cx="126" cy="74" rx="7" ry="4" fill="rgba(0,0,0,0.5)" />
                <circle cx="126" cy="68" r="7" fill="url(#snakeOrbGold)" />
                <ellipse cx="90" cy="80" rx="6" ry="3.5" fill="rgba(0,0,0,0.5)" />
                <circle cx="90" cy="74" r="6" fill="url(#snakeOrbCyan)" />
                <circle cx="44" cy="78" r="4.5" fill="url(#snakeOrbGold)" />
              </svg>
            </div>
          </div>
        )}

        {slug === 'battleship-armada' && (
          <div className="relative w-44 h-28 flex items-center justify-center transition-transform duration-500 group-hover:scale-105">
            <div className="relative w-36 h-24 rounded-xl bg-gradient-to-br from-[#0B2545] via-[#071830] to-[#040D1B] border border-sky-400/35 [transform:rotateX(48deg)_rotateZ(-28deg)] [box-shadow:0_10px_0_#030A17,0_20px_28px_rgba(0,0,0,0.85)] p-2">
              <div className="w-full h-full rounded-md bg-[linear-gradient(to_right,rgba(56,189,248,0.18)_1px,transparent_1px),linear-gradient(to_bottom,rgba(56,189,248,0.18)_1px,transparent_1px)] bg-[size:16px_16px] relative">
                {/* 3D Destroyer Hull 1 */}
                <div className="absolute top-2.5 left-3 w-16 h-4 rounded-full bg-gradient-to-b from-slate-300 via-slate-500 to-slate-700 border border-white/30 [box-shadow:0_4px_0_#1E293B,0_7px_8px_rgba(0,0,0,0.65)] flex items-center justify-around px-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-slate-200 border border-slate-600 -mt-1.5 [box-shadow:0_2px_0_#334155]" />
                  <div className="w-4 h-3 rounded-sm bg-slate-100 border border-slate-500 -mt-2 [box-shadow:0_2px_0_#334155]" />
                  <div className="w-2 h-2 rounded-full bg-slate-200 border border-slate-600 -mt-1.5" />
                </div>

                {/* 3D Carrier Hull 2 (Vertical) */}
                <div className="absolute bottom-2 right-4 w-5 h-12 rounded-md bg-gradient-to-r from-slate-300 via-slate-500 to-slate-700 border border-white/30 [box-shadow:3px_4px_0_#1E293B,0_6px_10px_rgba(0,0,0,0.7)] flex flex-col items-center justify-center gap-1">
                  <div className="w-2 h-3 rounded-sm bg-slate-200 -mr-2 [box-shadow:1px_1px_0_#334155]" />
                  <div className="w-0.5 h-6 bg-amber-300/70" />
                </div>

                {/* 3D Hit Flame Marker */}
                <div className="absolute top-2 left-10 w-4 h-4 rounded-full bg-gradient-to-t from-rose-600 via-orange-400 to-yellow-200 border border-white/60 [box-shadow:0_0_12px_rgba(249,115,22,0.95),0_3px_0_#7F1D1D] -translate-y-1.5" />

                {/* 3D Radar / Miss Pegs */}
                <div className="absolute bottom-3 left-5 w-3 h-3 rounded-full bg-gradient-to-b from-white to-slate-400 [box-shadow:0_3px_0_#475569]" />
                <div className="absolute top-10 left-12 w-3 h-3 rounded-full bg-gradient-to-b from-cyan-300 to-blue-600 [box-shadow:0_3px_0_#1E3A8A]" />
              </div>
            </div>
          </div>
        )}

        {slug === 'tic-tac-toe' && (
          <div className="relative w-44 h-28 flex items-center justify-center transition-transform duration-500 group-hover:scale-105">
            <div className="relative w-28 h-28 rounded-2xl bg-gradient-to-br from-[#1E293B] via-[#111827] to-[#090D16] border border-violet-400/35 [transform:rotateX(46deg)_rotateZ(-28deg)] [box-shadow:0_12px_0_#0F172A,0_22px_30px_rgba(0,0,0,0.85)] p-2 grid grid-cols-3 grid-rows-3 gap-1.5">
              {[
                'X', '', 'O',
                '', 'X', '',
                'O', '', 'X',
              ].map((cell, idx) => (
                <div
                  key={idx}
                  className="rounded-md bg-[#090E1C] border border-white/10 [box-shadow:inset_0_2px_4px_rgba(0,0,0,0.8)] flex items-center justify-center"
                >
                  {cell === 'X' && (
                    <div className="relative w-5 h-5 -translate-y-1 flex items-center justify-center">
                      <span className="absolute w-5 h-1.5 rounded-full bg-gradient-to-b from-violet-300 to-violet-600 rotate-45 [box-shadow:0_3px_0_#4C1D95,0_5px_6px_rgba(0,0,0,0.7)]" />
                      <span className="absolute w-5 h-1.5 rounded-full bg-gradient-to-b from-violet-300 to-violet-600 -rotate-45 [box-shadow:0_3px_0_#4C1D95,0_5px_6px_rgba(0,0,0,0.7)]" />
                    </div>
                  )}
                  {cell === 'O' && (
                    <div className="w-5 h-5 rounded-full border-[3.5px] border-sky-400 bg-transparent -translate-y-1 [box-shadow:0_3px_0_#0369A1,inset_0_2px_0_#BAE6FD,0_5px_6px_rgba(0,0,0,0.7)]" />
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {slug === 'rock-paper-scissors' && (
          <div className="relative flex items-end justify-center gap-3 px-4 transition-transform duration-500 group-hover:scale-105">
            {/* 3D Rock Pedestal Card */}
            <div className="w-12 h-16 rounded-xl bg-gradient-to-br from-slate-700 via-slate-800 to-slate-950 border border-violet-400/40 [transform:rotateY(18deg)_rotateX(12deg)_rotateZ(-8deg)] [box-shadow:-4px_6px_0_#1E1B4B,0_14px_20px_rgba(0,0,0,0.8)] flex flex-col items-center justify-center">
              <div className="w-7 h-7 rounded-[42%] bg-gradient-to-br from-violet-300 via-violet-500 to-indigo-900 border border-white/30 [box-shadow:0_4px_0_#312E81,inset_2px_2px_4px_rgba(255,255,255,0.45)]" />
            </div>

            {/* 3D Paper Center Card */}
            <div className="w-14 h-20 rounded-xl bg-gradient-to-br from-sky-500 via-blue-700 to-slate-900 border border-sky-300/60 [transform:translateY(-6px)_rotateX(14deg)] [box-shadow:0_7px_0_#1E3A8A,0_18px_24px_rgba(0,0,0,0.85)] flex items-center justify-center">
              <div className="w-8 h-11 rounded-md bg-gradient-to-br from-white via-sky-100 to-sky-300 border border-white [box-shadow:0_3px_0_#0284C7] flex flex-col justify-center gap-1 px-1.5">
                <div className="h-1 rounded-full bg-blue-500/70 w-full" />
                <div className="h-1 rounded-full bg-blue-500/60 w-4/5" />
                <div className="h-1 rounded-full bg-blue-500/50 w-full" />
              </div>
            </div>

            {/* 3D Scissors Pedestal Card */}
            <div className="w-12 h-16 rounded-xl bg-gradient-to-br from-slate-700 via-slate-800 to-slate-950 border border-emerald-400/45 [transform:rotateY(-18deg)_rotateX(12deg)_rotateZ(8deg)] [box-shadow:4px_6px_0_#064E3B,0_14px_20px_rgba(0,0,0,0.8)] flex items-center justify-center">
              <svg viewBox="0 0 36 36" className="w-8 h-8 drop-shadow-[0_3px_2px_rgba(0,0,0,0.8)]">
                <line x1="10" y1="8" x2="26" y2="26" stroke="#A7F3D0" strokeWidth="3.5" strokeLinecap="round" />
                <line x1="26" y1="8" x2="10" y2="26" stroke="#10B981" strokeWidth="3.5" strokeLinecap="round" />
                <circle cx="10" cy="26" r="4" fill="none" stroke="#34D399" strokeWidth="2.5" />
                <circle cx="26" cy="26" r="4" fill="none" stroke="#34D399" strokeWidth="2.5" />
              </svg>
            </div>
          </div>
        )}

        {/* Generic 3D fallback if any unknown slug renders */}
        {slug !== 'snake-battle' &&
          slug !== 'battleship-armada' &&
          slug !== 'tic-tac-toe' &&
          slug !== 'rock-paper-scissors' && (
            <div className="w-24 h-24 rounded-2xl bg-gradient-to-br from-violet-600 to-blue-700 border border-white/25 [transform:rotateX(36deg)_rotateZ(-20deg)] [box-shadow:0_10px_0_#1E1B4B,0_20px_28px_rgba(0,0,0,0.8)]" />
          )}
      </div>
    </div>
  );
};
