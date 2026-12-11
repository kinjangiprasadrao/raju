import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, Flame, ArrowLeft, ArrowRight } from 'lucide-react';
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

interface TrafficCar {
  id: number;
  x: number;
  y: number;
  speed: number;
  kind: 'traffic' | 'nitro' | 'boost';
  color: string;
  nearMissed?: boolean;
}

interface FloatingPopup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
}

const W = 680;
const H = 420;
const ROAD_LEFT = 104;
const ROAD_RIGHT = W - 104;
const LANES = [164, 274, 406, 516];

function drawSupercar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  tilt: number,
  primaryColor: string,
  accentColor: string,
  isPlayer: boolean,
  shockwave: boolean,
  nitroOn: boolean,
  time: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);

  // Soft chassis shadow
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.roundRect(-19, -29, 42, 64, 10);
  ctx.fill();

  if (isPlayer) {
    // Dual LED headlight beams on asphalt
    const beamGrad = ctx.createLinearGradient(0, -28, 0, -135);
    beamGrad.addColorStop(0, shockwave ? 'rgba(56, 189, 248, 0.42)' : 'rgba(255, 255, 230, 0.34)');
    beamGrad.addColorStop(1, 'rgba(255, 255, 230, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(-14, -26);
    ctx.lineTo(-34, -135);
    ctx.lineTo(-2, -135);
    ctx.lineTo(-7, -26);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(7, -26);
    ctx.lineTo(2, -135);
    ctx.lineTo(34, -135);
    ctx.lineTo(14, -26);
    ctx.closePath();
    ctx.fill();
  }

  // Twin Nitro Exhaust Flames
  if (isPlayer && nitroOn) {
    const flameLen = (shockwave ? 38 : 24) + Math.sin(time * 0.04) * 7;
    for (const ex of [-9, 9]) {
      const fGrad = ctx.createLinearGradient(ex, 28, ex, 28 + flameLen);
      fGrad.addColorStop(0, '#FFFFFF');
      fGrad.addColorStop(0.3, shockwave ? '#E879F9' : '#38BDF8');
      fGrad.addColorStop(1, 'rgba(59, 130, 246, 0)');
      ctx.fillStyle = fGrad;
      ctx.beginPath();
      ctx.moveTo(ex - 4, 28);
      ctx.lineTo(ex, 28 + flameLen);
      fGrad && ctx.lineTo(ex + 4, 28);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Shockwave Sonic Aura Ring
  if (shockwave) {
    ctx.strokeStyle = 'rgba(232, 121, 249, 0.7)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, 28 + Math.sin(time * 0.025) * 3, 40, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Main aerodynamic body
  const bodyGrad = ctx.createLinearGradient(-18, -30, 18, 30);
  bodyGrad.addColorStop(0, accentColor);
  bodyGrad.addColorStop(0.5, primaryColor);
  bodyGrad.addColorStop(1, '#0F172A');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(-13, -30);
  ctx.quadraticCurveTo(0, -35, 13, -30);
  ctx.lineTo(19, -12);
  ctx.lineTo(19, 24);
  ctx.quadraticCurveTo(18, 30, 13, 30);
  ctx.lineTo(-13, 30);
  ctx.quadraticCurveTo(-18, 30, -19, 24);
  ctx.lineTo(-19, -12);
  ctx.closePath();
  ctx.fill();

  // Carbon center racing stripe
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.fillRect(-5, -31, 10, 58);

  // Panoramic Windshield & Cockpit
  ctx.fillStyle = '#090D16';
  ctx.beginPath();
  ctx.moveTo(-12, -14);
  ctx.lineTo(12, -14);
  ctx.lineTo(10, 6);
  ctx.lineTo(-10, 6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Rear Carbon Spoiler Wing
  if (isPlayer) {
    ctx.fillStyle = '#020617';
    ctx.fillRect(-20, 22, 40, 6);
    ctx.fillStyle = shockwave ? '#F472B6' : '#38BDF8';
    ctx.fillRect(-20, 22, 4, 6);
    ctx.fillRect(16, 22, 4, 6);
  }

  // Headlights & Taillights
  ctx.fillStyle = '#FEF9C3';
  ctx.fillRect(-14, -30, 6, 3);
  ctx.fillRect(8, -30, 6, 3);

  ctx.fillStyle = '#EF4444';
  ctx.fillRect(-15, 28, 8, 2.5);
  ctx.fillRect(7, 28, 8, 2.5);

  ctx.restore();
}

export const AsphaltLegendsGame: React.FC<GameComponentProps> = ({
  onComplete,
  initialRoomCode,
  initialMode,
}) => {
  const { user } = useAuth();
  const { socket } = useSocket();

  const [mode, setMode] = useState<Mode>(
    initialRoomCode || initialMode === 'friends' ? 'online' : 'solo'
  );
  const [room, setRoom] = useState<RoomView | null>(null);
  const [score, setScore] = useState(0);
  const [speedKmh, setSpeedKmh] = useState(210);
  const [nitro, setNitro] = useState(75);
  const [hull, setHull] = useState(3);
  const [combo, setCombo] = useState(1);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [moment, setMoment] = useState<GameMoment | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playerXRef = useRef(LANES[1]);
  const playerVxRef = useRef(0);
  const steerInputRef = useRef<-1 | 0 | 1>(0);
  const nitroActiveRef = useRef(false);
  const shockwaveRef = useRef(false);
  const nitroValRef = useRef(75);
  const hullRef = useRef(3);
  const scoreRef = useRef(0);
  const trafficRef = useRef<TrafficCar[]>([]);
  const popupsRef = useRef<FloatingPopup[]>([]);
  const sparksRef = useRef<Spark[]>([]);
  const roadOffsetRef = useRef(0);
  const shakeRef = useRef(0);
  const nextIdRef = useRef(1);
  const rngRef = useRef<() => number>(Math.random);
  const startRef = useRef<number>(Date.now());
  const lastSyncRef = useRef<number>(0);
  const comboRef = useRef(1);
  const lastComboAtRef = useRef(0);
  const hyperAnnouncedRef = useRef(false);
  const shockAnnouncedRef = useRef(false);
  const railWarnCooldownRef = useRef(0);
  const momentIdRef = useRef(1);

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
    (pts: number, kmh: number, done: boolean, won = false) => {
      if (mode !== 'online' || !room || room.status !== 'playing' || !socket) return;
      socket.emit('game:move', {
        code: room.code,
        move: {
          type: 'progress',
          score: Math.floor(pts),
          detail: `${kmh} KM/H`,
          finished: done,
          won,
        },
      });
    },
    [mode, room, socket]
  );

  const startRace = useCallback((seedOverride?: number | null) => {
    rngRef.current = seedOverride ? createSeededRng(seedOverride) : Math.random;
    playerXRef.current = LANES[1];
    playerVxRef.current = 0;
    steerInputRef.current = 0;
    nitroActiveRef.current = false;
    shockwaveRef.current = false;
    nitroValRef.current = 75;
    hullRef.current = 3;
    scoreRef.current = 0;
    trafficRef.current = [];
    popupsRef.current = [];
    sparksRef.current = [];
    roadOffsetRef.current = 0;
    shakeRef.current = 0;
    setScore(0);
    setNitro(75);
    setHull(3);
    setCombo(1);
    comboRef.current = 1;
    lastComboAtRef.current = 0;
    hyperAnnouncedRef.current = false;
    shockAnnouncedRef.current = false;
    railWarnCooldownRef.current = 0;
    setSpeedKmh(210);
    setFinished(false);
    setRunning(true);
    startRef.current = Date.now();
    pushMoment('LIGHTS OUT — RACE ON!', 'Skim traffic for Near Misses and charge Shockwave Nitro!', 'info');
  }, [pushMoment]);

  useEffect(() => {
    if (mode === 'online' && room?.status === 'playing' && duelSeed && !running && !finished) {
      startRace(duelSeed);
    }
  }, [mode, room?.status, duelSeed, running, finished, startRace]);

  useEffect(() => {
    const keysHeld = new Set<string>();
    const updateSteer = () => {
      const left = keysHeld.has('ArrowLeft') || keysHeld.has('a') || keysHeld.has('A');
      const right = keysHeld.has('ArrowRight') || keysHeld.has('d') || keysHeld.has('D');
      steerInputRef.current = left && !right ? -1 : right && !left ? 1 : 0;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (!running) return;
      if (['ArrowLeft', 'ArrowRight', 'a', 'A', 'd', 'D'].includes(e.key)) {
        e.preventDefault();
        keysHeld.add(e.key);
        updateSteer();
      } else if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'Shift') {
        e.preventDefault();
        if (!nitroActiveRef.current && nitroValRef.current >= 65) {
          shockwaveRef.current = true;
        }
        nitroActiveRef.current = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (['ArrowLeft', 'ArrowRight', 'a', 'A', 'd', 'D'].includes(e.key)) {
        keysHeld.delete(e.key);
        updateSteer();
      } else if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'Shift') {
        nitroActiveRef.current = false;
        shockwaveRef.current = false;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [running]);

  // 60fps High-Speed Arcade Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let frameCount = 0;

    const tick = (now: number) => {
      frameCount++;

      if (running && !finished) {
        const elapsedSec = (Date.now() - startRef.current) / 1000;
        const usingNitro = nitroActiveRef.current && nitroValRef.current > 1;
        if (usingNitro) {
          nitroValRef.current = Math.max(0, nitroValRef.current - 0.55);
          if (nitroValRef.current <= 1) shockwaveRef.current = false;
        } else {
          shockwaveRef.current = false;
          nitroValRef.current = Math.min(100, nitroValRef.current + 0.09);
        }

        const isShock = usingNitro && shockwaveRef.current;
        if (isShock && !shockAnnouncedRef.current) {
          shockAnnouncedRef.current = true;
          soundFx.nitroBoost();
          pushMoment('SHOCKWAVE NITRO!', 'Maximum boost engaged — smash traffic for +180 Takedowns!', 'clutch');
        } else if (!isShock) {
          shockAnnouncedRef.current = false;
        }

        const baseSpeed = 6.8 + Math.min(4.8, elapsedSec * 0.09);
        const curSpeed = isShock ? baseSpeed * 1.85 : usingNitro ? baseSpeed * 1.5 : baseSpeed;
        const kmh = Math.round(curSpeed * 33);
        if (kmh >= 350 && !hyperAnnouncedRef.current) {
          hyperAnnouncedRef.current = true;
          soundFx.moment('great');
          pushMoment('350+ KM/H HYPER SPEED!', 'Blistering highway pace — keep your line razor sharp!', 'great');
        }
        roadOffsetRef.current = (roadOffsetRef.current + curSpeed * 2.4) % 64;

        if (comboRef.current > 1 && Date.now() - lastComboAtRef.current > 4200) {
          comboRef.current = 1;
          setCombo(1);
          soundFx.badMove();
          pushMoment(
            'COMBO DROPPED! KEEP WEAVING',
            '4s combo timer expired — skim closer to traffic to chain multipliers!',
            'info'
          );
        }

        scoreRef.current += curSpeed * (isShock ? 1.05 : usingNitro ? 0.78 : 0.45);
        if (frameCount % 5 === 0) {
          setScore(Math.floor(scoreRef.current));
          setSpeedKmh(kmh);
          setNitro(Math.round(nitroValRef.current));
        }

        // Smooth continuous car physics + drift friction
        playerVxRef.current += steerInputRef.current * 0.92;
        playerVxRef.current *= 0.84;
        const rawNextX = playerXRef.current + playerVxRef.current;
        const clampedX = Math.max(ROAD_LEFT + 28, Math.min(ROAD_RIGHT - 28, rawNextX));
        if (
          rawNextX !== clampedX &&
          Math.abs(playerVxRef.current) > 1.8 &&
          now - railWarnCooldownRef.current > 3500
        ) {
          railWarnCooldownRef.current = now;
          soundFx.badMove();
          pushMoment(
            'BAD LINE! GUARDRAIL SCRAPE',
            'Hugging the neon rail scrubs speed — hold the center racing lanes!',
            'danger'
          );
        }
        playerXRef.current = clampedX;
        if (Math.abs(playerVxRef.current) > 3.2) {
          sparksRef.current.push({
            x: playerXRef.current + (Math.random() - 0.5) * 16,
            y: H - 52,
            vx: -playerVxRef.current * 0.35 + (Math.random() - 0.5) * 1.4,
            vy: 3.5 + Math.random() * 2,
            color: '#FACC15',
            life: 16,
          });
        }

        // Spawn traffic, nitro bottles & ramp boosts
        if (frameCount % 25 === 0) {
          const rng = rngRef.current;
          const lane = Math.floor(rng() * 4);
          const roll = rng();
          const kind: TrafficCar['kind'] = roll < 0.16 ? 'nitro' : roll < 0.25 ? 'boost' : 'traffic';
          const colors = ['#EF4444', '#F59E0B', '#10B981', '#E2E8F0', '#38BDF8'];
          trafficRef.current.push({
            id: nextIdRef.current++,
            x: LANES[lane],
            y: -60,
            speed: kind === 'traffic' ? 2.5 + rng() * 2.2 : 0,
            kind,
            color: colors[Math.floor(rng() * colors.length)],
          });
        }

        const py = H - 78;
        const nextTraffic: TrafficCar[] = [];
        for (const item of trafficRef.current) {
          item.y += curSpeed - item.speed;
          const dx = Math.abs(playerXRef.current - item.x);
          const dy = Math.abs(item.y - py);
          const hit = dx < 33 && dy < 48;

          if (!hit && item.kind === 'traffic' && !item.nearMissed && dy < 38 && dx < 56) {
            item.nearMissed = true;
            const nowMs = Date.now();
            comboRef.current =
              nowMs - lastComboAtRef.current <= 4200 ? Math.min(5, comboRef.current + 1) : 1;
            lastComboAtRef.current = nowMs;
            setCombo(comboRef.current);
            const bonus = 75 * comboRef.current;
            scoreRef.current += bonus;
            nitroValRef.current = Math.min(100, nitroValRef.current + 10);
            popupsRef.current.push({
              x: playerXRef.current,
              y: py - 42,
              text: comboRef.current > 1 ? `NEAR MISS x${comboRef.current} +${bonus}` : `NEAR MISS +${bonus}`,
              color: '#38BDF8',
              life: 36,
            });
            pushMoment(
              comboRef.current >= 2
                ? `GOOD LINE! NEAR MISS x${comboRef.current}`
                : 'GOOD LINE! CLEAN DODGE',
              `Thread the needle for +${bonus} pts & +10% Nitro!`,
              comboRef.current >= 2 ? 'great' : 'good'
            );
            soundFx.nearMissWhoosh(comboRef.current);
            setTimeout(() => soundFx.goodMove(), 85);
          }

          if (hit) {
            if (item.kind === 'nitro') {
              nitroValRef.current = Math.min(100, nitroValRef.current + 38);
              scoreRef.current += 90;
              popupsRef.current.push({
                x: item.x,
                y: item.y,
                text: 'NITRO +38%',
                color: '#38BDF8',
                life: 34,
              });
              soundFx.powerup('magnet');
              continue;
            }
            if (item.kind === 'boost') {
              scoreRef.current += 150;
              nitroValRef.current = Math.min(100, nitroValRef.current + 22);
              popupsRef.current.push({
                x: item.x,
                y: item.y,
                text: 'SPEED RAMP +150',
                color: '#FBBF24',
                life: 36,
              });
              pushMoment('GOOD LINE! AIRBORNE BOOST', 'Hit the highway ramp for +150 & Nitro!', 'good');
              soundFx.rampJump();
              setTimeout(() => soundFx.goodMove(), 95);
              continue;
            }
            if (!usingNitro) {
              hullRef.current -= 1;
              comboRef.current = 1;
              setCombo(1);
              shakeRef.current = 12;
              setHull(hullRef.current);
              soundFx.carHit();
              for (let k = 0; k < 12; k++) {
                sparksRef.current.push({
                  x: item.x,
                  y: item.y,
                  vx: (Math.random() - 0.5) * 6,
                  vy: (Math.random() - 0.5) * 6,
                  color: '#F43F5E',
                  life: 24,
                });
              }
              if (hullRef.current <= 0) {
                const finalScore = Math.floor(scoreRef.current);
                setScore(finalScore);
                setRunning(false);
                setFinished(true);
                soundFx.lose();
                pushMoment('CHASSIS WRECKED!', `Final Street Run score: ${finalScore.toLocaleString()} pts.`, 'danger');
                syncDuel(finalScore, kmh, true, false);
                if (mode === 'solo') {
                  onComplete({
                    score: finalScore,
                    durationSec: Math.max(3, Math.round(elapsedSec)),
                    difficulty: 'Medium',
                    outcome: finalScore >= 1500 ? 'win' : 'completed',
                  });
                }
              } else {
                setTimeout(() => soundFx.badMove(), 110);
                pushMoment(
                  'BAD LINE! TRAFFIC COLLISION',
                  `Shield dropped to ${hullRef.current}/3 — combo reset!`,
                  'danger'
                );
              }
              continue;
            } else {
              // Nitro / Shockwave Takedown!
              const nowMs = Date.now();
              comboRef.current =
                nowMs - lastComboAtRef.current <= 4200 ? Math.min(5, comboRef.current + 1) : 1;
              lastComboAtRef.current = nowMs;
              setCombo(comboRef.current);
              const pts = 180 * comboRef.current;
              scoreRef.current += pts;
              shakeRef.current = 7;
              popupsRef.current.push({
                x: item.x,
                y: item.y - 14,
                text: `TAKEDOWN +${pts}!`,
                color: '#E879F9',
                life: 40,
              });
              pushMoment(
                comboRef.current >= 2
                  ? `BRILLIANT! TAKEDOWN x${comboRef.current}`
                  : 'GOOD MOVE! RIVAL TAKEDOWN',
                `Smashed traffic under Nitro for +${pts} bonus pts!`,
                'great'
              );
              for (let k = 0; k < 14; k++) {
                sparksRef.current.push({
                  x: item.x,
                  y: item.y,
                  vx: (Math.random() - 0.5) * 7,
                  vy: (Math.random() - 0.5) * 7,
                  color: '#38BDF8',
                  life: 26,
                });
              }
              soundFx.takedownCrash(comboRef.current);
              setTimeout(() => soundFx.brilliantMove(), 110);
              continue;
            }
          }

          if (item.y < H + 85) nextTraffic.push(item);
        }
        trafficRef.current = nextTraffic;

        if (Date.now() - lastSyncRef.current > 450) {
          lastSyncRef.current = Date.now();
          syncDuel(scoreRef.current, kmh, false, false);
        }
      }

      // Render Arcade Highway Scene
      ctx.save();
      if (shakeRef.current > 0) {
        ctx.translate(
          (Math.random() - 0.5) * shakeRef.current,
          (Math.random() - 0.5) * shakeRef.current
        );
        shakeRef.current *= 0.85;
        if (shakeRef.current < 0.4) shakeRef.current = 0;
      }

      // Night cityscape shoulders
      ctx.fillStyle = '#050814';
      ctx.fillRect(0, 0, W, H);

      // Asphalt surface gradient
      const roadGrad = ctx.createLinearGradient(ROAD_LEFT, 0, ROAD_RIGHT, 0);
      roadGrad.addColorStop(0, '#0F172A');
      roadGrad.addColorStop(0.5, '#1E293B');
      roadGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = roadGrad;
      ctx.fillRect(ROAD_LEFT, 0, ROAD_RIGHT - ROAD_LEFT, H);

      // Glowing Neon Guard Rails + Scrolling Streetlight Pools
      ctx.fillStyle = '#7C3AED';
      ctx.fillRect(ROAD_LEFT - 5, 0, 5, H);
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(ROAD_RIGHT, 0, 5, H);

      for (let y = roadOffsetRef.current * 2 - 128; y < H + 64; y += 128) {
        // Left & Right Light Gantries
        const lampL = ctx.createRadialGradient(ROAD_LEFT, y, 4, ROAD_LEFT + 35, y, 65);
        lampL.addColorStop(0, 'rgba(139, 92, 246, 0.25)');
        lampL.addColorStop(1, 'rgba(139, 92, 246, 0)');
        ctx.fillStyle = lampL;
        ctx.fillRect(ROAD_LEFT, y - 65, 110, 130);

        const lampR = ctx.createRadialGradient(ROAD_RIGHT, y, 4, ROAD_RIGHT - 35, y, 65);
        lampR.addColorStop(0, 'rgba(56, 189, 248, 0.25)');
        lampR.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = lampR;
        ctx.fillRect(ROAD_RIGHT - 110, y - 65, 110, 130);

        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(ROAD_LEFT - 12, y - 3, 12, 6);
        ctx.fillRect(ROAD_RIGHT, y - 3, 12, 6);
      }

      // Dashed Highway Lane Markings
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      for (const divX of [219, 340, 461]) {
        for (let y = roadOffsetRef.current - 64; y < H; y += 64) {
          ctx.fillRect(divX - 2, y, 4, 30);
        }
      }

      // High-speed edge warp lines when boosting
      const usingNitro = nitroActiveRef.current && nitroValRef.current > 1;
      if (usingNitro && running) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = 2;
        for (let i = 0; i < 6; i++) {
          const lx = i < 3 ? 25 + i * 22 : ROAD_RIGHT + 20 + (i - 3) * 22;
          const ly = ((now * 0.9 + i * 80) % (H + 80)) - 40;
          ctx.beginPath();
          ctx.moveTo(lx, ly);
          ctx.lineTo(lx, ly + 42);
          ctx.stroke();
        }
      }

      // Pickups & Traffic Supercars
      for (const item of trafficRef.current) {
        if (item.kind === 'nitro') {
          const pulse = 14 + Math.sin(now * 0.01) * 2;
          ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
          ctx.beginPath();
          ctx.arc(item.x, item.y, pulse + 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#0284C7';
          ctx.beginPath();
          ctx.arc(item.x, item.y, 13, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#BAE6FD';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'bold 9px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('N2O', item.x, item.y);
        } else if (item.kind === 'boost') {
          ctx.fillStyle = '#F59E0B';
          ctx.beginPath();
          ctx.roundRect(item.x - 20, item.y - 12, 40, 24, 5);
          ctx.fill();
          ctx.fillStyle = '#060913';
          ctx.font = '900 12px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('>>>', item.x, item.y + 1);
        } else {
          drawSupercar(ctx, item.x, item.y, 0, item.color, '#E2E8F0', false, false, false, now);
        }
      }

      // Sparks
      sparksRef.current = sparksRef.current.filter((s) => {
        s.x += s.vx;
        s.y += s.vy;
        s.life -= 1;
        ctx.fillStyle = s.color;
        ctx.globalAlpha = Math.max(0, s.life / 24);
        ctx.beginPath();
        ctx.arc(s.x, s.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        return s.life > 0;
      });

      // Player Hypercar with dynamic roll tilt
      const tilt = Math.max(-0.24, Math.min(0.24, playerVxRef.current * 0.045));
      const isShock = usingNitro && shockwaveRef.current;
      drawSupercar(
        ctx,
        playerXRef.current,
        H - 78,
        tilt,
        isShock ? '#D946EF' : '#7C3AED',
        isShock ? '#F0ABFC' : '#38BDF8',
        true,
        isShock,
        usingNitro,
        now
      );

      // Floating Arcade Score Popups
      popupsRef.current = popupsRef.current.filter((p) => {
        p.y -= 1.1;
        p.life -= 1;
        ctx.save();
        ctx.globalAlpha = Math.min(1, p.life / 18);
        ctx.font = '900 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, p.x, p.y);
        ctx.restore();
        return p.life > 0;
      });

      ctx.restore();

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [running, finished, mode, onComplete, syncDuel, pushMoment]);

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!running || e.buttons === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const diff = px - playerXRef.current;
    steerInputRef.current = diff < -12 ? -1 : diff > 12 ? 1 : 0;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#060913] border border-white/10">
          {(
            [
              ['solo', 'Play Solo – Street Run'],
              ['online', 'Play With Friends (Code / Link)'],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              onClick={() => {
                setMode(m);
                setRunning(false);
                setFinished(false);
              }}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === m ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {mode === 'solo' && (
          <button
            onClick={() => startRace(null)}
            className="px-4 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" /> {running ? 'Restart Race' : 'Start Race'}
          </button>
        )}
      </div>

      {mode === 'online' && (
        <>
          <MultiplayerLobby
            gameSlug="asphalt-legends"
            initialRoomCode={initialRoomCode}
            room={room}
            onRoomChange={setRoom}
          />
          <LiveDuelScoreboard room={room} myUserId={user?.id} />
        </>
      )}

      {/* Arcade Telemetry Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 px-4 py-3 rounded-xl bg-[#060913] border border-white/10 text-xs tabular-nums">
        <div>
          <span className="text-slate-400 block">Distance Score</span>
          <span className="font-mono font-bold text-white text-base">{score.toLocaleString()}</span>
        </div>
        <div>
          <span className="text-slate-400 block">Speedometer</span>
          <span className="font-mono font-bold text-sky-300 text-base">{speedKmh} KM/H</span>
        </div>
        <div>
          <span className="text-slate-400 block">Skill Combo</span>
          <span className={`font-mono font-bold text-base ${combo >= 2 ? 'text-amber-300' : 'text-slate-300'}`}>
            x{combo}
          </span>
        </div>
        <div>
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span>{nitro >= 65 ? 'Shockwave Ready' : 'Nitro'}</span>
            <span className="font-mono text-cyan-300">{nitro}%</span>
          </div>
          <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
            <div
              style={{ width: `${nitro}%` }}
              className={`h-full transition-all duration-100 ${
                nitro >= 65
                  ? 'bg-gradient-to-r from-cyan-400 to-fuchsia-500'
                  : 'bg-cyan-500'
              }`}
            />
          </div>
        </div>
        <div>
          <span className="text-slate-400 block">Shield Armor</span>
          <div className="flex items-center gap-1.5 mt-1">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className={`h-2.5 flex-1 rounded-sm ${
                  i < hull ? 'bg-emerald-400' : 'bg-slate-800'
                }`}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Live Moment Subtitle Bar */}
      <MomentSubtitleBar
        moment={moment}
        fallback="Chain Near Misses and Nitro Takedowns within 4s to stack up to x5 Combo!"
      />

      {/* Highway Viewport */}
      <div className="relative flex justify-center">
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={() => { steerInputRef.current = 0; }}
          onPointerCancel={() => { steerInputRef.current = 0; }}
          className="w-full max-w-[680px] rounded-2xl border border-white/15 shadow-2xl touch-none"
        />
        {!running && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#060913]/82 rounded-2xl p-6 text-center space-y-3">
            <h3 className="text-xl font-bold text-white">
              {finished ? `Run Complete: ${score.toLocaleString()} pts` : 'Asphalt Legends Ready'}
            </h3>
            <p className="text-xs text-slate-300 max-w-md">
              Steer smoothly with Left/Right Arrows or A/D. Skim traffic for Near Miss bonuses and hold Space for Shockwave Nitro Takedowns!
            </p>
            {(mode === 'solo' || room?.status === 'playing') && !finished && (
              <button
                onClick={() => startRace(duelSeed)}
                className="px-5 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-bold text-white"
              >
                Hit the Asphalt
              </button>
            )}
            {finished && mode === 'solo' && (
              <button
                onClick={() => startRace(null)}
                className="px-5 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-bold text-white"
              >
                Race Again
              </button>
            )}
          </div>
        )}
      </div>

      {/* Smooth Touch Steering & Shockwave Controls */}
      <div className="flex items-center justify-center gap-3">
        <button
          type="button"
          onPointerDown={() => { steerInputRef.current = -1; }}
          onPointerUp={() => { steerInputRef.current = 0; }}
          onPointerLeave={() => { steerInputRef.current = 0; }}
          onPointerCancel={() => { steerInputRef.current = 0; }}
          className="px-5 py-2.5 rounded-lg bg-[#060913] border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 select-none touch-none"
        >
          <ArrowLeft className="w-4 h-4" /> Hold Left
        </button>
        <button
          type="button"
          onPointerDown={() => {
            if (nitroValRef.current >= 65) shockwaveRef.current = true;
            nitroActiveRef.current = true;
          }}
          onPointerUp={() => {
            nitroActiveRef.current = false;
            shockwaveRef.current = false;
          }}
          onPointerLeave={() => {
            nitroActiveRef.current = false;
            shockwaveRef.current = false;
          }}
          onPointerCancel={() => {
            nitroActiveRef.current = false;
            shockwaveRef.current = false;
          }}
          className="px-5 py-2.5 rounded-lg bg-gradient-to-r from-cyan-600 to-fuchsia-600 hover:brightness-110 text-xs font-bold text-white flex items-center gap-1.5 select-none touch-none"
        >
          <Flame className="w-4 h-4" /> Hold Nitro
        </button>
        <button
          type="button"
          onPointerDown={() => { steerInputRef.current = 1; }}
          onPointerUp={() => { steerInputRef.current = 0; }}
          onPointerLeave={() => { steerInputRef.current = 0; }}
          onPointerCancel={() => { steerInputRef.current = 0; }}
          className="px-5 py-2.5 rounded-lg bg-[#060913] border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 select-none touch-none"
        >
          Hold Right <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
