import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Gauge, Magnet, RotateCcw, Shield, Sparkles, Zap } from 'lucide-react';
import { GameComponentProps } from './types';
import {
  createSeededRng,
  DuelRoomState,
  LiveDuelScoreboard,
  MultiplayerLobby,
  RoomView,
} from '../components/MultiplayerLobby';
import { GameMoment, MomentSubtitleBar, MomentTone } from '../components/MomentSubtitle';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { soundFx } from '../lib/sound';

type Mode = 'solo' | 'online';
type SpeedPreset = 'chill' | 'classic' | 'fast';
type PowerUpKind = 'magnet' | 'shield' | 'frenzy';

interface Vec2 {
  x: number;
  y: number;
}

interface Orb {
  x: number;
  y: number;
  value: number;
  color: string;
  phase: number;
  isMega?: boolean;
}

interface PowerUpItem {
  id: number;
  x: number;
  y: number;
  kind: PowerUpKind;
  phase: number;
}

interface RivalSnake {
  id: number;
  name: string;
  segments: Vec2[];
  angle: number;
  colorPrimary: string;
  colorSecondary: string;
  targetLen: number;
  boostTimer: number;
  spawnGrace: number;
}

interface FloatingPopup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  radius: number;
  life: number;
}

interface SlipstreamPad {
  x: number;
  y: number;
  angle: number;
}

const VIEW_W = 720;
const VIEW_H = 440;
const WORLD_RADIUS = 1100;
const GOLD_CORE_RADIUS = 250;
const SEG_SPACING = 6.2;
const TARGET_ORBS = 85;
const TARGET_POWERUPS = 4;

const SPEED_CONFIG: Record<
  SpeedPreset,
  { label: string; player: number; boost: number; rival: number; turnRate: number }
> = {
  chill: { label: 'Chill', player: 84, boost: 150, rival: 74, turnRate: 3.9 },
  classic: { label: 'Classic', player: 104, boost: 184, rival: 90, turnRate: 4.3 },
  fast: { label: 'Fast', player: 134, boost: 226, rival: 115, turnRate: 4.8 },
};

const ORB_COLORS = ['#A78BFA', '#38BDF8', '#34D399', '#FBBF24', '#F472B6', '#FB923C'];
const RIVAL_PALETTES = [
  { name: 'ViperX', p: '#E11D48', s: '#FB7185' },
  { name: 'CyberBoa', p: '#D97706', s: '#FCD34D' },
  { name: 'NeonFang', p: '#059669', s: '#6EE7B7' },
  { name: 'ApexCoil', p: '#DB2777', s: '#F9A8D4' },
  { name: 'FrostMamba', p: '#0284C7', s: '#7DD3FC' },
];

const SLIPSTREAM_PADS: SlipstreamPad[] = [
  { x: 0, y: -520, angle: 0 },
  { x: 520, y: 0, angle: Math.PI / 2 },
  { x: 0, y: 520, angle: Math.PI },
  { x: -520, y: 0, angle: -Math.PI / 2 },
];

function randomInCircle(rng: () => number, maxR: number): Vec2 {
  const a = rng() * Math.PI * 2;
  const r = Math.sqrt(rng()) * maxR;
  return { x: Math.cos(a) * r, y: Math.sin(a) * r };
}

function spawnOrb(rng: () => number, x?: number, y?: number, value?: number, isMega = false): Orb {
  let px = x;
  let py = y;
  let val = value;
  let mega = isMega;

  if (px === undefined || py === undefined) {
    // 28% chance to spawn richer golden orbs inside the Crown Core
    const inCore = rng() < 0.28;
    const pos = inCore
      ? randomInCircle(rng, GOLD_CORE_RADIUS - 20)
      : randomInCircle(rng, WORLD_RADIUS - 65);
    px = pos.x;
    py = pos.y;
    if (inCore && rng() < 0.45) {
      val = 25;
      mega = true;
    }
  }

  return {
    x: px,
    y: py,
    value: val ?? (mega ? 25 : 10),
    color: mega ? '#FACC15' : ORB_COLORS[Math.floor(rng() * ORB_COLORS.length)],
    phase: rng() * Math.PI * 2,
    isMega: mega,
  };
}

function spawnPowerUp(rng: () => number, id: number): PowerUpItem {
  const kinds: PowerUpKind[] = ['magnet', 'shield', 'frenzy'];
  const pos = randomInCircle(rng, WORLD_RADIUS - 180);
  return {
    id,
    x: pos.x,
    y: pos.y,
    kind: kinds[Math.floor(rng() * kinds.length)],
    phase: rng() * Math.PI * 2,
  };
}

function makeRival(
  rng: () => number,
  idx: number,
  avoidX = 0,
  avoidY = 0
): RivalSnake {
  let pos = randomInCircle(rng, WORLD_RADIUS - 220);
  for (let tries = 0; tries < 10; tries++) {
    if (Math.hypot(pos.x - avoidX, pos.y - avoidY) > 280) break;
    pos = randomInCircle(rng, WORLD_RADIUS - 220);
  }
  const pal = RIVAL_PALETTES[idx % RIVAL_PALETTES.length];
  const angle = rng() * Math.PI * 2;
  const initLen = 14 + Math.floor(rng() * 8);
  const segs: Vec2[] = [];
  for (let i = 0; i < initLen; i++) {
    segs.push({
      x: pos.x - Math.cos(angle) * i * SEG_SPACING,
      y: pos.y - Math.sin(angle) * i * SEG_SPACING,
    });
  }
  return {
    id: idx,
    name: pal.name,
    segments: segs,
    angle,
    colorPrimary: pal.p,
    colorSecondary: pal.s,
    targetLen: initLen,
    boostTimer: 0,
    spawnGrace: 1.5,
  };
}

function followSegments(segments: Vec2[], newHead: Vec2, targetLen: number) {
  segments[0].x = newHead.x;
  segments[0].y = newHead.y;
  for (let i = 1; i < segments.length; i++) {
    const prev = segments[i - 1];
    const cur = segments[i];
    const dx = prev.x - cur.x;
    const dy = prev.y - cur.y;
    const dist = Math.hypot(dx, dy);
    if (dist > SEG_SPACING && dist > 0.0001) {
      const pull = (dist - SEG_SPACING) / dist;
      cur.x += dx * pull;
      cur.y += dy * pull;
    }
  }
  while (segments.length < targetLen) {
    const tail = segments[segments.length - 1];
    segments.push({ x: tail.x, y: tail.y });
  }
  while (segments.length > targetLen && segments.length > 8) {
    segments.pop();
  }
}

function normalizeAngle(a: number): number {
  let res = a;
  while (res > Math.PI) res -= Math.PI * 2;
  while (res < -Math.PI) res += Math.PI * 2;
  return res;
}

function drawSnake(
  ctx: CanvasRenderingContext2D,
  segments: Vec2[],
  angle: number,
  colorA: string,
  colorB: string,
  options: {
    boosting: boolean;
    isCrownLeader: boolean;
    shieldActive?: boolean;
    invulnBlink?: boolean;
    label?: string;
    now: number;
  }
) {
  const len = segments.length;
  if (len === 0) return;

  ctx.save();
  if (options.invulnBlink && Math.floor(options.now / 90) % 2 === 0) {
    ctx.globalAlpha = 0.55;
  }

  // Soft floor shadow under spine
  ctx.fillStyle = 'rgba(2, 6, 18, 0.48)';
  for (let i = len - 1; i >= 0; i -= 2) {
    const seg = segments[i];
    const t = i / Math.max(1, len - 1);
    const radius = i === 0 ? 10 : 8.8 - t * 3.2;
    ctx.beginPath();
    ctx.arc(seg.x + 2.5, seg.y + 4, radius + 1.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Snake segments tail -> head
  for (let i = len - 1; i >= 0; i--) {
    const seg = segments[i];
    const t = i / Math.max(1, len - 1);
    const radius = i === 0 ? 10.2 : 9 - t * 3.2;

    if (options.boosting && i % 2 === 0) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
      ctx.beginPath();
      ctx.arc(seg.x, seg.y, radius + 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = i % 3 === 0 ? colorB : colorA;
    ctx.beginPath();
    ctx.arc(seg.x, seg.y, radius, 0, Math.PI * 2);
    ctx.fill();

    // Scale rim & specular highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.arc(seg.x - radius * 0.26, seg.y - radius * 0.26, radius * 0.36, 0, Math.PI * 2);
    ctx.fill();
  }

  const head = segments[0];

  // Animated forked tongue flick
  if (Math.sin(options.now * 0.008 + head.x * 0.01) > 0.35) {
    const tx = head.x + Math.cos(angle) * 16;
    const ty = head.y + Math.sin(angle) * 16;
    ctx.strokeStyle = '#FB7185';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(head.x + Math.cos(angle) * 9, head.y + Math.sin(angle) * 9);
    ctx.lineTo(tx, ty);
    ctx.lineTo(tx + Math.cos(angle + 0.45) * 4, ty + Math.sin(angle + 0.45) * 4);
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx + Math.cos(angle - 0.45) * 4, ty + Math.sin(angle - 0.45) * 4);
    ctx.stroke();
  }

  // Expressive eyes tracking movement vector
  const perp = angle + Math.PI / 2;
  for (const side of [-1, 1]) {
    const ex = head.x + Math.cos(angle) * 3.6 + Math.cos(perp) * 4.5 * side;
    const ey = head.y + Math.sin(angle) * 3.6 + Math.sin(perp) * 4.5 * side;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ex, ey, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#090D16';
    ctx.beginPath();
    ctx.arc(ex + Math.cos(angle) * 1.2, ey + Math.sin(angle) * 1.2, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Protective Shield aura around head
  if (options.shieldActive) {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(head.x, head.y, 17 + Math.sin(options.now * 0.01) * 1.5, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Crown & Nameplate
  if (options.isCrownLeader) {
    ctx.fillStyle = '#FACC15';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('♛', head.x, head.y - 17);
  }
  if (options.label) {
    ctx.fillStyle = 'rgba(226, 232, 240, 0.86)';
    ctx.font = '600 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(options.label, head.x, head.y + 22);
  }

  ctx.restore();
}

export const SnakeBattleGame: React.FC<GameComponentProps> = ({
  onComplete,
  initialRoomCode,
  initialMode,
}) => {
  const { user } = useAuth();
  const { socket } = useSocket();

  const [mode, setMode] = useState<Mode>(
    initialRoomCode || initialMode === 'friends' ? 'online' : 'solo'
  );
  const [speedPreset, setSpeedPreset] = useState<SpeedPreset>('classic');
  const [room, setRoom] = useState<RoomView | null>(null);
  const [score, setScore] = useState(0);
  const [kills, setKills] = useState(0);
  const [snakeLen, setSnakeLen] = useState(16);
  const [running, setRunning] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [moment, setMoment] = useState<GameMoment | null>(null);
  const [activeBuffs, setActiveBuffs] = useState<{
    magnetSec: number;
    shield: boolean;
    frenzySec: number;
    surgeSec: number;
  }>({ magnetSec: 0, shield: false, frenzySec: 0, surgeSec: 0 });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const speedPresetRef = useRef<SpeedPreset>('classic');
  speedPresetRef.current = speedPreset;

  const playerRef = useRef<{ segments: Vec2[]; angle: number; targetLen: number }>({
    segments: Array.from({ length: 16 }, (_, i) => ({ x: -i * SEG_SPACING, y: 0 })),
    angle: 0,
    targetLen: 16,
  });
  const cameraRef = useRef<Vec2>({ x: 0, y: 0 });
  const shakeRef = useRef(0);
  const rivalsRef = useRef<RivalSnake[]>([]);
  const orbsRef = useRef<Orb[]>([]);
  const powerUpsRef = useRef<PowerUpItem[]>([]);
  const popupsRef = useRef<FloatingPopup[]>([]);
  const particlesRef = useRef<BurstParticle[]>([]);
  const pointerAngleRef = useRef<number | null>(null);
  const keysDownRef = useRef<Set<string>>(new Set());
  const boostRef = useRef(false);
  const boostDrainRef = useRef(0);
  const scoreRef = useRef(0);
  const killsRef = useRef(0);
  const rngRef = useRef<() => number>(Math.random);
  const startRef = useRef<number>(Date.now());
  const lastSyncRef = useRef<number>(0);
  const wasLeaderRef = useRef(false);
  const momentIdRef = useRef(1);
  const nextPowerIdRef = useRef(1);
  const buffRef = useRef({
    magnetTimer: 0,
    shield: false,
    frenzyTimer: 0,
    surgeTimer: 0,
    invulnTimer: 0,
    nearMissCooldown: 0,
    wallWarnCooldown: 0,
    scavengeCooldown: 0,
    massWarnCooldown: 0,
    massMilestone: 16,
  });

  const pushMoment = useCallback(
    (headline: string, subtitle: string, tone: MomentTone = 'good') => {
      momentIdRef.current += 1;
      setMoment({ id: momentIdRef.current, headline, subtitle, tone });
    },
    []
  );

  const duelSeed =
    mode === 'online' && room?.state && (room.state as DuelRoomState).kind === 'duel'
      ? (room.state as DuelRoomState).seed
      : null;

  const syncDuel = useCallback(
    (pts: number, killCount: number, done: boolean) => {
      if (mode !== 'online' || !room || room.status !== 'playing' || !socket) return;
      socket.emit('game:move', {
        code: room.code,
        move: {
          type: 'progress',
          score: Math.floor(pts),
          detail: `${killCount} KOs · Len ${playerRef.current.targetLen}`,
          finished: done,
          won: false,
        },
      });
    },
    [mode, room, socket]
  );

  const spawnBurst = (x: number, y: number, color: string, count = 12) => {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 40 + Math.random() * 110;
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        color,
        radius: 2 + Math.random() * 2.5,
        life: 0.45 + Math.random() * 0.25,
      });
    }
  };

  const startBattle = useCallback(
    (seedOverride?: number | null) => {
      const rng = seedOverride ? createSeededRng(seedOverride) : Math.random;
      rngRef.current = rng;
      playerRef.current = {
        segments: Array.from({ length: 16 }, (_, i) => ({ x: -120 - i * SEG_SPACING, y: 0 })),
        angle: 0,
        targetLen: 16,
      };
      cameraRef.current = { x: -120, y: 0 };
      shakeRef.current = 0;
      rivalsRef.current = [0, 1, 2, 3, 4].map((idx) => makeRival(rng, idx, -120, 0));
      orbsRef.current = Array.from({ length: TARGET_ORBS }, () => spawnOrb(rng));
      powerUpsRef.current = Array.from({ length: TARGET_POWERUPS }, () => {
        nextPowerIdRef.current += 1;
        return spawnPowerUp(rng, nextPowerIdRef.current);
      });
      popupsRef.current = [];
      particlesRef.current = [];
      pointerAngleRef.current = null;
      keysDownRef.current.clear();
      boostRef.current = false;
      boostDrainRef.current = 0;
      scoreRef.current = 0;
      killsRef.current = 0;
      wasLeaderRef.current = false;
      buffRef.current = {
        magnetTimer: 0,
        shield: false,
        frenzyTimer: 0,
        surgeTimer: 0,
        invulnTimer: 2.0,
        nearMissCooldown: 0,
        wallWarnCooldown: 0,
        scavengeCooldown: 0,
        massWarnCooldown: 0,
        massMilestone: 16,
      };
      setScore(0);
      setKills(0);
      setSnakeLen(16);
      setActiveBuffs({ magnetSec: 0, shield: false, frenzySec: 0, surgeSec: 0 });
      setGameOver(false);
      setRunning(true);
      startRef.current = Date.now();
      pushMoment(
        'ARENA DEPLOYED!',
        'Explore the Gold Core for mega-orbs & power-ups, and cut off rivals for +150 KO loot!',
        'info'
      );
    },
    [pushMoment]
  );

  useEffect(() => {
    if (mode === 'online' && room?.status === 'playing' && duelSeed && !running && !gameOver) {
      startBattle(duelSeed);
    }
  }, [mode, room?.status, duelSeed, running, gameOver, startBattle]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!running) return;
      const key = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(key)) {
        e.preventDefault();
        pointerAngleRef.current = null;
        keysDownRef.current.add(key);
      } else if (e.key === ' ' || e.key === 'Shift') {
        e.preventDefault();
        boostRef.current = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      keysDownRef.current.delete(key);
      if (e.key === ' ' || e.key === 'Shift') boostRef.current = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [running]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let prevTime = performance.now();
    let hudSyncAccum = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;

      const cfg = SPEED_CONFIG[speedPresetRef.current];
      const p = playerRef.current;
      const buffs = buffRef.current;
      const canDash = running && !gameOver && boostRef.current && p.targetLen > 14;
      const isBoosting = canDash || (running && !gameOver && buffs.surgeTimer > 0);

      if (running && !gameOver) {
        buffs.magnetTimer = Math.max(0, buffs.magnetTimer - dt);
        buffs.frenzyTimer = Math.max(0, buffs.frenzyTimer - dt);
        buffs.surgeTimer = Math.max(0, buffs.surgeTimer - dt);
        buffs.invulnTimer = Math.max(0, buffs.invulnTimer - dt);
        buffs.nearMissCooldown = Math.max(0, buffs.nearMissCooldown - dt);
        buffs.wallWarnCooldown = Math.max(0, buffs.wallWarnCooldown - dt);
        buffs.scavengeCooldown = Math.max(0, buffs.scavengeCooldown - dt);
        buffs.massWarnCooldown = Math.max(0, buffs.massWarnCooldown - dt);

        // Compute desired keyboard vector if keys held
        let kx = 0;
        let ky = 0;
        const keys = keysDownRef.current;
        if (keys.has('arrowup') || keys.has('w')) ky -= 1;
        if (keys.has('arrowdown') || keys.has('s')) ky += 1;
        if (keys.has('arrowleft') || keys.has('a')) kx -= 1;
        if (keys.has('arrowright') || keys.has('d')) kx += 1;

        const targetAngle =
          kx !== 0 || ky !== 0 ? Math.atan2(ky, kx) : pointerAngleRef.current;

        if (targetAngle !== null) {
          const diff = normalizeAngle(targetAngle - p.angle);
          const maxStep = cfg.turnRate * dt;
          if (Math.abs(diff) <= maxStep) p.angle = targetAngle;
          else p.angle = normalizeAngle(p.angle + Math.sign(diff) * maxStep);
        }

        const moveSpeed = isBoosting ? cfg.boost : cfg.player;
        const nextHead = {
          x: p.segments[0].x + Math.cos(p.angle) * moveSpeed * dt,
          y: p.segments[0].y + Math.sin(p.angle) * moveSpeed * dt,
        };
        followSegments(p.segments, nextHead, p.targetLen);

        // Dash drains slight mass and leaves glowing trail crumbs behind tail
        if (canDash && buffs.surgeTimer <= 0) {
          boostDrainRef.current += dt;
          if (boostDrainRef.current >= 0.42 && p.targetLen > 14) {
            boostDrainRef.current = 0;
            p.targetLen -= 1;
            const tail = p.segments[p.segments.length - 1];
            orbsRef.current.push(spawnOrb(rngRef.current, tail.x, tail.y, 8, false));
            if (p.targetLen <= 15 && buffs.massWarnCooldown <= 0) {
              buffs.massWarnCooldown = 6.0;
              soundFx.badMove();
              pushMoment(
                'RISKY BOOST! LOW MASS',
                'Boost drained your snake down to minimum length — eat orbs before chasing KOs!',
                'danger'
              );
            }
          }
        }

        // Check Turbo Slipstream Pads
        for (const pad of SLIPSTREAM_PADS) {
          if (Math.hypot(nextHead.x - pad.x, nextHead.y - pad.y) < 38) {
            if (buffs.surgeTimer < 1.8) {
              buffs.surgeTimer = 2.6;
              soundFx.slipstreamWhoosh();
              pushMoment(
                'GOOD LINE! SLIPSTREAM SURGE',
                'Turbo floor pad hit — free 2.6s dash with zero mass loss!',
                'good'
              );
              popupsRef.current.push({
                x: nextHead.x,
                y: nextHead.y - 16,
                text: 'TURBO SURGE!',
                color: '#38BDF8',
                life: 1.0,
                maxLife: 1.0,
              });
            }
          }
        }

        const headDistFromCenter = Math.hypot(nextHead.x, nextHead.y);
        let crashed = headDistFromCenter >= WORLD_RADIUS - 10;

        if (!crashed && headDistFromCenter >= WORLD_RADIUS - 175 && buffs.wallWarnCooldown <= 0) {
          buffs.wallWarnCooldown = 3.5;
          soundFx.wallWarn();
          setTimeout(() => soundFx.badMove(), 95);
          pushMoment(
            'BAD LINE! PERIMETER DANGER',
            'Approaching the red laser arena wall — steer inward fast!',
            'danger'
          );
        }

        // Collect Orbs (with optional Magnet pull!)
        const rng = rngRef.current;
        const scoreMult = buffs.frenzyTimer > 0 ? 2 : 1;
        let gainedAny = false;
        let gainedMega = false;
        orbsRef.current = orbsRef.current.filter((o) => {
          const dx = nextHead.x - o.x;
          const dy = nextHead.y - o.y;
          const d = Math.hypot(dx, dy);
          if (buffs.magnetTimer > 0 && d < 145 && d > 1) {
            const pull = 240 * dt;
            o.x += (dx / d) * pull;
            o.y += (dy / d) * pull;
          }
          if (d < 19) {
            const pts = o.value * scoreMult;
            scoreRef.current += pts;
            p.targetLen = Math.min(110, p.targetLen + (o.value >= 25 ? 2 : 1));
            gainedAny = true;
            if (o.isMega) {
              gainedMega = true;
              popupsRef.current.push({
                x: o.x,
                y: o.y - 8,
                text: `+${pts}`,
                color: '#FACC15',
                life: 0.75,
                maxLife: 0.75,
              });
            }
            return false;
          }
          return true;
        });

        if (gainedAny) {
          setScore(scoreRef.current);
          soundFx.orbPop(gainedMega);
          if (p.targetLen >= 25 && buffs.massMilestone < 25) {
            buffs.massMilestone = 25;
            soundFx.moment('good');
            pushMoment('COIL GROWING!', 'Length 25 reached — start trapping smaller rivals!', 'good');
          } else if (p.targetLen >= 45 && buffs.massMilestone < 45) {
            buffs.massMilestone = 45;
            soundFx.moment('great');
            pushMoment('GIANT SERPENT!', 'Length 45+! Coil around rivals to lock them in!', 'great');
          } else if (p.targetLen >= 75 && buffs.massMilestone < 75) {
            buffs.massMilestone = 75;
            soundFx.moment('clutch');
            pushMoment('APEX LEVIATHAN!', 'Length 75+! Massive territory control across the arena!', 'clutch');
          }
        }
        while (orbsRef.current.length < TARGET_ORBS) {
          orbsRef.current.push(spawnOrb(rng));
        }

        // Collect Power-Ups
        powerUpsRef.current = powerUpsRef.current.filter((pu) => {
          if (Math.hypot(nextHead.x - pu.x, nextHead.y - pu.y) < 22) {
            soundFx.powerup(pu.kind);
            spawnBurst(pu.x, pu.y, '#38BDF8', 14);
            if (pu.kind === 'magnet') {
              buffs.magnetTimer = 9;
              pushMoment('ORB MAGNET ACTIVE!', 'Nearby orbs pull straight into your jaws for 9s!', 'info');
              popupsRef.current.push({ x: pu.x, y: pu.y, text: 'MAGNET 9s', color: '#38BDF8', life: 1.1, maxLife: 1.1 });
            } else if (pu.kind === 'shield') {
              buffs.shield = true;
              pushMoment('COIL SHIELD READY!', 'Next rival body impact will bounce safely instead of KO!', 'clutch');
              popupsRef.current.push({ x: pu.x, y: pu.y, text: 'SHIELD ON', color: '#A78BFA', life: 1.1, maxLife: 1.1 });
            } else {
              buffs.frenzyTimer = 10;
              pushMoment('2X SCORE FRENZY!', 'Double points on all orbs and rival KOs for 10s!', 'great');
              popupsRef.current.push({ x: pu.x, y: pu.y, text: '2X FRENZY!', color: '#FACC15', life: 1.1, maxLife: 1.1 });
            }
            return false;
          }
          return true;
        });
        while (powerUpsRef.current.length < TARGET_POWERUPS) {
          nextPowerIdRef.current += 1;
          powerUpsRef.current.push(spawnPowerUp(rng, nextPowerIdRef.current));
        }

        // Update Rival Snakes (AI steering + rival-vs-rival + player-vs-rival collisions)
        for (let idx = 0; idx < rivalsRef.current.length; idx++) {
          const r = rivalsRef.current[idx];
          r.spawnGrace = Math.max(0, r.spawnGrace - dt);
          r.boostTimer = Math.max(0, r.boostTimer - dt);
          const rHead = r.segments[0];
          const rCenterDist = Math.hypot(rHead.x, rHead.y);

          // 1. Wall avoidance
          if (rCenterDist > WORLD_RADIUS - 165) {
            const toCenter = Math.atan2(-rHead.y, -rHead.x);
            const diff = normalizeAngle(toCenter - r.angle);
            r.angle = normalizeAngle(r.angle + Math.sign(diff) * 4.2 * dt);
          } else {
            // 2. Lookahead body avoidance (check player & other rivals 65px ahead)
            const feelX = rHead.x + Math.cos(r.angle) * 62;
            const feelY = rHead.y + Math.sin(r.angle) * 62;
            let hazardSeg: Vec2 | null = null;

            for (let s = 0; s < p.segments.length; s += 2) {
              if (Math.hypot(feelX - p.segments[s].x, feelY - p.segments[s].y) < 34) {
                hazardSeg = p.segments[s];
                break;
              }
            }
            if (!hazardSeg) {
              for (let j = 0; j < rivalsRef.current.length; j++) {
                if (j === idx) continue;
                const other = rivalsRef.current[j];
                for (let s = 0; s < other.segments.length; s += 2) {
                  if (Math.hypot(feelX - other.segments[s].x, feelY - other.segments[s].y) < 30) {
                    hazardSeg = other.segments[s];
                    break;
                  }
                }
                if (hazardSeg) break;
              }
            }

            if (hazardSeg) {
              const away = Math.atan2(rHead.y - hazardSeg.y, rHead.x - hazardSeg.x);
              const diff = normalizeAngle(away - r.angle);
              r.angle = normalizeAngle(r.angle + Math.sign(diff) * 3.8 * dt);
            } else {
              // 3. Seek nearest orb (prefer mega orbs)
              let bestOrb: Orb | null = null;
              let bestScore = -Infinity;
              for (const o of orbsRef.current) {
                const d = Math.hypot(o.x - rHead.x, o.y - rHead.y);
                if (d < 230) {
                  const valScore = (o.isMega ? 160 : 40) - d * 0.5;
                  if (valScore > bestScore) {
                    bestScore = valScore;
                    bestOrb = o;
                  }
                }
              }
              if (bestOrb) {
                const aim = Math.atan2(bestOrb.y - rHead.y, bestOrb.x - rHead.x);
                const diff = normalizeAngle(aim - r.angle);
                r.angle = normalizeAngle(r.angle + Math.sign(diff) * Math.min(Math.abs(diff), 2.8 * dt));
                if (bestOrb.isMega && r.boostTimer <= 0 && rng() < 0.015) {
                  r.boostTimer = 0.9;
                }
              } else {
                r.angle = normalizeAngle(r.angle + (rng() - 0.5) * 1.4 * dt);
              }
            }
          }

          const rSpeed = r.boostTimer > 0 ? cfg.rival * 1.45 : cfg.rival;
          const nextRHead = {
            x: rHead.x + Math.cos(r.angle) * rSpeed * dt,
            y: rHead.y + Math.sin(r.angle) * rSpeed * dt,
          };
          followSegments(r.segments, nextRHead, r.targetLen);

          // Rival collects orbs
          orbsRef.current = orbsRef.current.filter((o) => {
            if (Math.hypot(nextRHead.x - o.x, nextRHead.y - o.y) < 16) {
              r.targetLen = Math.min(68, r.targetLen + (o.isMega ? 2 : 1));
              return false;
            }
            return true;
          });

          // Rival vs other rival crash
          let crashedIntoOtherRival = Math.hypot(nextRHead.x, nextRHead.y) >= WORLD_RADIUS - 12;
          let killerName = 'the arena laser';
          if (!crashedIntoOtherRival && r.spawnGrace <= 0) {
            for (let j = 0; j < rivalsRef.current.length; j++) {
              if (j === idx || rivalsRef.current[j].spawnGrace > 0) continue;
              const other = rivalsRef.current[j];
              for (let s = 1; s < other.segments.length; s++) {
                if (Math.hypot(nextRHead.x - other.segments[s].x, nextRHead.y - other.segments[s].y) < 12) {
                  crashedIntoOtherRival = true;
                  killerName = other.name;
                  other.targetLen = Math.min(72, other.targetLen + 3);
                  break;
                }
              }
              if (crashedIntoOtherRival) break;
            }
          }

          if (crashedIntoOtherRival) {
            for (let k = 0; k < r.segments.length; k += 2) {
              orbsRef.current.push(spawnOrb(rng, r.segments[k].x, r.segments[k].y, 25, true));
            }
            spawnBurst(nextRHead.x, nextRHead.y, r.colorSecondary, 10);
            if (
              Math.hypot(nextRHead.x - nextHead.x, nextRHead.y - nextHead.y) < 420 &&
              buffs.scavengeCooldown <= 0
            ) {
              buffs.scavengeCooldown = 4.5;
              pushMoment(
                'SCAVENGE LOOT DROP!',
                `${r.name} crashed into ${killerName} nearby — feast on the golden mega-orbs!`,
                'info'
              );
            }
            rivalsRef.current[idx] = makeRival(rng, idx, nextHead.x, nextHead.y);
            continue;
          }

          // Player head hits rival body (or Near Miss detection!)
          if (buffs.invulnTimer <= 0 && r.spawnGrace <= 0) {
            let minDistToRival = Infinity;
            for (let s = 0; s < r.segments.length; s++) {
              const d = Math.hypot(nextHead.x - r.segments[s].x, nextHead.y - r.segments[s].y);
              if (d < minDistToRival) minDistToRival = d;
              if (s >= 1 && d < 12.2) {
                if (buffs.shield) {
                  buffs.shield = false;
                  buffs.invulnTimer = 1.4;
                  shakeRef.current = 7;
                  const bounceAngle = Math.atan2(
                    nextHead.y - r.segments[s].y,
                    nextHead.x - r.segments[s].x
                  );
                  p.angle = bounceAngle;
                  soundFx.shieldDeflect();
                  spawnBurst(nextHead.x, nextHead.y, '#A78BFA', 14);
                  pushMoment(
                    'SHIELD SAVED!',
                    `Coil Shield deflected ${r.name}'s scales — keep slithering!`,
                    'clutch'
                  );
                  popupsRef.current.push({
                    x: nextHead.x,
                    y: nextHead.y - 14,
                    text: 'SHIELD SAVED!',
                    color: '#A78BFA',
                    life: 1.0,
                    maxLife: 1.0,
                  });
                } else {
                  crashed = true;
                }
                break;
              }
            }

            if (!crashed && minDistToRival >= 13 && minDistToRival < 24 && buffs.nearMissCooldown <= 0) {
              buffs.nearMissCooldown = 4.0;
              const nmPts = 25 * scoreMult;
              scoreRef.current += nmPts;
              setScore(scoreRef.current);
              soundFx.nearMissWhoosh(1);
              setTimeout(() => soundFx.goodMove(), 95);
              pushMoment(
                'GOOD MOVE! CLUTCH NEAR MISS',
                `Skimmed past ${r.name}'s coils with zero scratch — +${nmPts} style bonus!`,
                'clutch'
              );
              popupsRef.current.push({
                x: nextHead.x,
                y: nextHead.y - 16,
                text: `NEAR MISS +${nmPts}`,
                color: '#38BDF8',
                life: 0.9,
                maxLife: 0.9,
              });
            }
          }

          // Rival head hits player body -> Player KO!
          let rivalEliminated = false;
          if (r.spawnGrace <= 0) {
            for (let s = 1; s < p.segments.length; s++) {
              if (Math.hypot(nextRHead.x - p.segments[s].x, nextRHead.y - p.segments[s].y) < 13.5) {
                rivalEliminated = true;
                break;
              }
            }
          }

          if (rivalEliminated) {
            killsRef.current += 1;
            const koPts = 150 * scoreMult;
            scoreRef.current += koPts;
            shakeRef.current = 8;
            setKills(killsRef.current);
            setScore(scoreRef.current);
            spawnBurst(nextRHead.x, nextRHead.y, r.colorSecondary, 18);
            popupsRef.current.push({
              x: nextRHead.x,
              y: nextRHead.y - 10,
              text: `KO ${r.name}! +${koPts}`,
              color: '#FACC15',
              life: 1.35,
              maxLife: 1.35,
            });
            pushMoment(
              killsRef.current >= 3
                ? `BRILLIANT! ${killsRef.current}X RAMPAGE KO`
                : killsRef.current === 2
                ? `GOOD MOVE! DOUBLE KO (${r.name})`
                : `GOOD MOVE! CUTOFF KO (${r.name})`,
              `+${koPts} pts! Swallow the golden corpse loot trail fast!`,
              killsRef.current >= 2 ? 'great' : 'clutch'
            );
            soundFx.snakeKo();
            setTimeout(() => soundFx.brilliantMove(), 130);
            for (let k = 0; k < r.segments.length; k += 2) {
              orbsRef.current.push(spawnOrb(rng, r.segments[k].x, r.segments[k].y, 30, true));
            }
            rivalsRef.current[idx] = makeRival(rng, idx, nextHead.x, nextHead.y);
          }
        }

        if (crashed) {
          shakeRef.current = 12;
          spawnBurst(nextHead.x, nextHead.y, '#38BDF8', 22);
          setRunning(false);
          setGameOver(true);
          soundFx.lose();
          pushMoment(
            'ARENA ELIMINATION!',
            `Finished at Length ${p.targetLen} with ${scoreRef.current.toLocaleString()} pts & ${killsRef.current} KOs.`,
            'danger'
          );
          const dur = Math.max(3, Math.round((Date.now() - startRef.current) / 1000));
          syncDuel(scoreRef.current, killsRef.current, true);
          if (mode === 'solo') {
            onComplete({
              score: scoreRef.current,
              durationSec: dur,
              difficulty: speedPresetRef.current === 'fast' ? 'Hard' : 'Medium',
              outcome: scoreRef.current >= 600 ? 'win' : 'completed',
            });
          }
        } else if (Date.now() - lastSyncRef.current > 500) {
          lastSyncRef.current = Date.now();
          syncDuel(scoreRef.current, killsRef.current, false);
        }

        hudSyncAccum += dt;
        if (hudSyncAccum >= 0.25) {
          hudSyncAccum = 0;
          setSnakeLen(p.targetLen);
          setActiveBuffs({
            magnetSec: Math.ceil(buffs.magnetTimer),
            shield: buffs.shield,
            frenzySec: Math.ceil(buffs.frenzyTimer),
            surgeSec: Math.ceil(buffs.surgeTimer),
          });
        }
      }

      // Smooth camera tracking
      const head = p.segments[0] || { x: 0, y: 0 };
      cameraRef.current.x += (head.x - cameraRef.current.x) * Math.min(1, 10 * dt);
      cameraRef.current.y += (head.y - cameraRef.current.y) * Math.min(1, 10 * dt);
      shakeRef.current = Math.max(0, shakeRef.current - 26 * dt);
      const sx = shakeRef.current > 0 ? (Math.random() - 0.5) * shakeRef.current : 0;
      const sy = shakeRef.current > 0 ? (Math.random() - 0.5) * shakeRef.current : 0;
      const camX = cameraRef.current.x;
      const camY = cameraRef.current.y;

      // ==================== RENDER WORLD ====================
      ctx.fillStyle = '#03050C';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);

      ctx.save();
      ctx.translate(VIEW_W / 2 - camX + sx, VIEW_H / 2 - camY + sy);

      // Arena circular floor base
      const floorGrad = ctx.createRadialGradient(0, 0, 40, 0, 0, WORLD_RADIUS);
      floorGrad.addColorStop(0, '#101936');
      floorGrad.addColorStop(0.24, '#0B1328');
      floorGrad.addColorStop(0.82, '#070C1A');
      floorGrad.addColorStop(1, '#1A0A14');
      ctx.fillStyle = floorGrad;
      ctx.beginPath();
      ctx.arc(0, 0, WORLD_RADIUS, 0, Math.PI * 2);
      ctx.fill();

      // Clip floor details strictly inside circular arena
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, WORLD_RADIUS, 0, Math.PI * 2);
      ctx.clip();

      // Visible honeycomb hex grid (culled to viewport for crisp 60fps)
      const hexR = 30;
      const hexH = Math.sqrt(3) * hexR;
      const minX = camX - VIEW_W / 2 - hexR * 2;
      const maxX = camX + VIEW_W / 2 + hexR * 2;
      const minY = camY - VIEW_H / 2 - hexH * 2;
      const maxY = camY + VIEW_H / 2 + hexH * 2;
      const startCol = Math.floor(minX / (hexR * 1.5));
      const endCol = Math.ceil(maxX / (hexR * 1.5));
      const startRow = Math.floor(minY / hexH);
      const endRow = Math.ceil(maxY / hexH);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      for (let col = startCol; col <= endCol; col++) {
        for (let row = startRow; row <= endRow; row++) {
          const cx = col * hexR * 1.5;
          const cy = row * hexH + (Math.abs(col) % 2 === 1 ? hexH / 2 : 0);
          ctx.beginPath();
          for (let a = 0; a < 6; a++) {
            const ang = (Math.PI / 3) * a;
            const px = cx + Math.cos(ang) * hexR;
            const py = cy + Math.sin(ang) * hexR;
            if (a === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.stroke();
        }
      }

      // Gold Crown Core Zone (Center of Map)
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, GOLD_CORE_RADIUS, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(250, 204, 21, 0.12)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 95, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(250, 204, 21, 0.14)';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('CROWN CORE · MEGA LOOT', 0, -GOLD_CORE_RADIUS + 20);

      // Mid-Ring Sector Guide
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.1)';
      ctx.setLineDash([12, 16]);
      ctx.beginPath();
      ctx.arc(0, 0, 520, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // 4 Turbo Slipstream Floor Pads
      for (const pad of SLIPSTREAM_PADS) {
        const pulse = 32 + Math.sin(now * 0.006) * 3;
        ctx.save();
        ctx.translate(pad.x, pad.y);
        ctx.fillStyle = 'rgba(14, 165, 233, 0.12)';
        ctx.beginPath();
        ctx.arc(0, 0, pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.rotate(now * 0.0015);
        ctx.strokeStyle = '#7DD3FC';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-10, 4);
        ctx.lineTo(0, -8);
        ctx.lineTo(10, 4);
        ctx.moveTo(-7, 11);
        ctx.lineTo(0, 2);
        ctx.lineTo(7, 11);
        ctx.stroke();
        ctx.restore();
      }

      // Outer Danger Zone Warning Track
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.16)';
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.arc(0, 0, WORLD_RADIUS - 24, 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore(); // end floor clip

      // Glowing Red Laser Arena Containment Boundary
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, WORLD_RADIUS, 0, Math.PI * 2);
      ctx.stroke();

      // Energy Orbs (culled roughly to viewport)
      for (const o of orbsRef.current) {
        if (Math.abs(o.x - camX) > VIEW_W / 2 + 40 || Math.abs(o.y - camY) > VIEW_H / 2 + 40) {
          continue;
        }
        const baseR = o.isMega ? 7.2 : 4.4;
        const pulse = baseR + Math.sin(now * 0.008 + o.phase) * 1.1;
        ctx.fillStyle = o.color;
        ctx.globalAlpha = 0.25;
        ctx.beginPath();
        ctx.arc(o.x, o.y, pulse + 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(o.x, o.y, pulse, 0, Math.PI * 2);
        ctx.fill();
        if (o.isMega) {
          ctx.fillStyle = '#FEF9C3';
          ctx.beginPath();
          ctx.arc(o.x - 1.8, o.y - 1.8, pulse * 0.35, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Collectible Power-Ups
      for (const pu of powerUpsRef.current) {
        const bob = Math.sin(now * 0.005 + pu.phase) * 3;
        const puColor =
          pu.kind === 'magnet' ? '#38BDF8' : pu.kind === 'shield' ? '#A78BFA' : '#FACC15';
        const puLabel = pu.kind === 'magnet' ? 'M' : pu.kind === 'shield' ? 'S' : '2X';
        ctx.save();
        ctx.translate(pu.x, pu.y + bob);
        ctx.fillStyle = puColor;
        ctx.globalAlpha = 0.24;
        ctx.beginPath();
        ctx.arc(0, 0, 17, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#0B1224';
        ctx.strokeStyle = puColor;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 11.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = puColor;
        ctx.font = '900 10px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(puLabel, 0, 0.5);
        ctx.restore();
      }

      // Leaderboard Ranking
      const leaderboard = [
        { name: 'You', mass: p.targetLen * 10, isPlayer: true },
        ...rivalsRef.current.map((r) => ({
          name: r.name,
          mass: r.targetLen * 10,
          isPlayer: false,
        })),
      ].sort((a, b) => b.mass - a.mass);
      const leaderName = leaderboard[0]?.name;

      if (running && !gameOver) {
        if (leaderName === 'You' && !wasLeaderRef.current) {
          wasLeaderRef.current = true;
          soundFx.moment('great');
          pushMoment('NEW ARENA KING!', 'You hold the #1 Crown — guard your head!', 'great');
        } else if (leaderName !== 'You') {
          wasLeaderRef.current = false;
        }
      }

      // Rival Snakes
      for (const r of rivalsRef.current) {
        drawSnake(ctx, r.segments, r.angle, r.colorPrimary, r.colorSecondary, {
          boosting: r.boostTimer > 0,
          isCrownLeader: leaderName === r.name,
          invulnBlink: r.spawnGrace > 0,
          label: `${r.name} (${r.targetLen})`,
          now,
        });
      }

      // Player Snake
      drawSnake(ctx, p.segments, p.angle, '#7C3AED', '#38BDF8', {
        boosting: isBoosting,
        isCrownLeader: leaderName === 'You',
        shieldActive: buffs.shield,
        invulnBlink: buffs.invulnTimer > 0,
        now,
      });

      // Burst Particles
      particlesRef.current = particlesRef.current.filter((pt) => {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.life -= dt;
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life * 2);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return pt.life > 0;
      });

      // Floating World Popups
      popupsRef.current = popupsRef.current.filter((kp) => {
        kp.y -= 28 * dt;
        kp.life -= dt;
        ctx.save();
        ctx.globalAlpha = Math.min(1, kp.life / (kp.maxLife * 0.45));
        ctx.fillStyle = kp.color;
        ctx.font = '900 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(kp.text, kp.x, kp.y);
        ctx.restore();
        return kp.life > 0;
      });

      ctx.restore(); // end world transform

      // ==================== SCREEN-SPACE HUD ====================
      // 1. Live Corner Arena Leaderboard
      ctx.save();
      ctx.fillStyle = 'rgba(6, 9, 19, 0.78)';
      ctx.beginPath();
      ctx.roundRect(VIEW_W - 156, 12, 144, 124, 10);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.font = 'bold 9px sans-serif';
      ctx.fillStyle = '#94A3B8';
      ctx.textAlign = 'left';
      ctx.fillText('ARENA RANKS', VIEW_W - 144, 27);

      leaderboard.slice(0, 6).forEach((entry, idx) => {
        const y = 44 + idx * 15.5;
        ctx.font = entry.isPlayer ? 'bold 10px monospace' : '10px monospace';
        ctx.fillStyle = entry.isPlayer ? '#38BDF8' : '#E2E8F0';
        ctx.textAlign = 'left';
        ctx.fillText(`${idx + 1}. ${entry.name}`, VIEW_W - 144, y);
        ctx.textAlign = 'right';
        ctx.fillText(String(entry.mass), VIEW_W - 22, y);
      });
      ctx.restore();

      // 2. Circular Radar Minimap (Bottom-Left)
      const mapR = 46;
      const mapCx = 60;
      const mapCy = VIEW_H - 60;
      ctx.save();
      ctx.fillStyle = 'rgba(6, 9, 19, 0.8)';
      ctx.beginPath();
      ctx.arc(mapCx, mapCy, mapR + 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Gold Core on minimap
      ctx.fillStyle = 'rgba(250, 204, 21, 0.14)';
      ctx.beginPath();
      ctx.arc(mapCx, mapCy, (GOLD_CORE_RADIUS / WORLD_RADIUS) * mapR, 0, Math.PI * 2);
      ctx.fill();

      // Slipstream pad dots
      ctx.fillStyle = 'rgba(56, 189, 248, 0.55)';
      for (const pad of SLIPSTREAM_PADS) {
        ctx.beginPath();
        ctx.arc(
          mapCx + (pad.x / WORLD_RADIUS) * mapR,
          mapCy + (pad.y / WORLD_RADIUS) * mapR,
          1.8,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }

      // Rival dots on minimap
      for (const r of rivalsRef.current) {
        const rh = r.segments[0];
        if (!rh) continue;
        ctx.fillStyle = leaderName === r.name ? '#FACC15' : r.colorSecondary;
        ctx.beginPath();
        ctx.arc(
          mapCx + (rh.x / WORLD_RADIUS) * mapR,
          mapCy + (rh.y / WORLD_RADIUS) * mapR,
          leaderName === r.name ? 3.2 : 2.4,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }

      // Player dot on minimap
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc(
        mapCx + (head.x / WORLD_RADIUS) * mapR,
        mapCy + (head.y / WORLD_RADIUS) * mapR,
        3.5,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [running, gameOver, mode, onComplete, syncDuel, pushMoment]);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!running) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * VIEW_W;
    const py = ((e.clientY - rect.top) / rect.height) * VIEW_H;
    // Camera is centered on player's world head, so steer relative to head's screen position
    const head = playerRef.current.segments[0];
    const headScreenX = VIEW_W / 2 + (head.x - cameraRef.current.x);
    const headScreenY = VIEW_H / 2 + (head.y - cameraRef.current.y);
    if (Math.hypot(px - headScreenX, py - headScreenY) > 6) {
      pointerAngleRef.current = Math.atan2(py - headScreenY, px - headScreenX);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#060913] border border-white/10">
          {(
            [
              ['solo', 'Play Solo – Battle AI'],
              ['online', 'Play With Friends (Code / Link)'],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              onClick={() => {
                setMode(m);
                setRunning(false);
                setGameOver(false);
              }}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === m ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#060913] border border-white/10 text-[11px]">
            <Gauge className="w-3.5 h-3.5 text-sky-400 ml-1.5 mr-0.5" />
            {(['chill', 'classic', 'fast'] as SpeedPreset[]).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setSpeedPreset(preset)}
                className={`px-2.5 py-1 rounded font-semibold transition-colors ${
                  speedPreset === preset
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {SPEED_CONFIG[preset].label}
              </button>
            ))}
          </div>

          {mode === 'solo' && (
            <button
              onClick={() => startBattle(null)}
              className="px-4 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" /> {running ? 'Restart Battle' : 'Enter Arena'}
            </button>
          )}
        </div>
      </div>

      {mode === 'online' && (
        <>
          <MultiplayerLobby
            gameSlug="snake-battle"
            initialRoomCode={initialRoomCode}
            room={room}
            onRoomChange={setRoom}
          />
          <LiveDuelScoreboard room={room} myUserId={user?.id} />
        </>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#060913] border border-white/10 text-xs tabular-nums">
        <div className="flex flex-wrap items-center gap-5">
          <span>
            Score: <strong className="font-mono text-white">{score.toLocaleString()}</strong>
          </span>
          <span>
            Length: <strong className="font-mono text-sky-400">{snakeLen}</strong>
          </span>
          <span>
            Eliminations: <strong className="font-mono text-emerald-400">{kills}</strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeBuffs.shield && (
            <span className="px-2 py-1 rounded-md bg-violet-500/20 border border-violet-400/40 text-[11px] font-semibold text-violet-200 flex items-center gap-1">
              <Shield className="w-3 h-3" /> Shield Ready
            </span>
          )}
          {activeBuffs.magnetSec > 0 && (
            <span className="px-2 py-1 rounded-md bg-sky-500/20 border border-sky-400/40 text-[11px] font-semibold text-sky-200 flex items-center gap-1">
              <Magnet className="w-3 h-3" /> {activeBuffs.magnetSec}s
            </span>
          )}
          {activeBuffs.frenzySec > 0 && (
            <span className="px-2 py-1 rounded-md bg-amber-500/20 border border-amber-400/40 text-[11px] font-semibold text-amber-200 flex items-center gap-1">
              <Sparkles className="w-3 h-3" /> 2x {activeBuffs.frenzySec}s
            </span>
          )}
          <button
            type="button"
            onPointerDown={() => {
              boostRef.current = true;
            }}
            onPointerUp={() => {
              boostRef.current = false;
            }}
            onPointerLeave={() => {
              boostRef.current = false;
            }}
            onPointerCancel={() => {
              boostRef.current = false;
            }}
            className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white flex items-center gap-1.5 touch-none select-none"
          >
            <Zap className="w-3.5 h-3.5" /> Hold Dash Boost
          </button>
        </div>
      </div>

      {/* Live Moment Subtitle Bar */}
      <MomentSubtitleBar
        moment={moment}
        fallback="Steer smoothly with cursor or WASD, hit cyan Slipstream pads, collect Magnet/Shield/2x power-ups & cut off rival heads!"
      />

      <div className="relative flex justify-center">
        <canvas
          ref={canvasRef}
          width={VIEW_W}
          height={VIEW_H}
          onPointerMove={handlePointerMove}
          onPointerDown={() => {
            boostRef.current = true;
          }}
          onPointerUp={() => {
            boostRef.current = false;
          }}
          onPointerCancel={() => {
            boostRef.current = false;
          }}
          className="w-full max-w-[720px] rounded-2xl border border-white/15 shadow-2xl touch-none cursor-crosshair"
        />
        {!running && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#060913]/82 rounded-2xl p-6 text-center space-y-3">
            <h3 className="text-xl font-bold text-white">
              {gameOver ? `Eliminated! Score: ${score.toLocaleString()}` : 'Snake Battle Arena'}
            </h3>
            <p className="text-xs text-slate-300 max-w-md leading-relaxed">
              Roam the expansive circular Crown Core arena at smooth pace, grab Magnet, Shield &amp; 2x Frenzy pickups, ride cyan Slipstream pads, and cut across rival snakes for +150 KO loot bursts!
            </p>
            {(mode === 'solo' || room?.status === 'playing') && !gameOver && (
              <button
                onClick={() => startBattle(duelSeed)}
                className="px-5 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-bold text-white"
              >
                Start Snake Battle
              </button>
            )}
            {gameOver && mode === 'solo' && (
              <button
                onClick={() => startBattle(null)}
                className="px-5 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-bold text-white"
              >
                Play Again
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
