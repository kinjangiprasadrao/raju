import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { GameComponentProps } from './types';
import { MultiplayerLobby, RoomView } from '../components/MultiplayerLobby';
import { GameMoment, MomentSubtitleBar, MomentTone } from '../components/MomentSubtitle';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { soundFx } from '../lib/sound';
import { TableSyncState } from '../server/multiplayer';

type Mode = 'ai' | 'online';

interface CarromPuck {
  id: number; // 0 = striker, 1..9 = white, 10..18 = black, 99 = queen
  kind: 'striker' | 'white' | 'black' | 'queen';
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  potted: boolean;
}

const SIZE = 500;
const FRAME = 30;
const POCKETS: [number, number][] = [
  [FRAME + 15, FRAME + 15],
  [SIZE - FRAME - 15, FRAME + 15],
  [FRAME + 15, SIZE - FRAME - 15],
  [SIZE - FRAME - 15, SIZE - FRAME - 15],
];

function createCarromRack(): CarromPuck[] {
  const pucks: CarromPuck[] = [
    { id: 0, kind: 'striker', x: SIZE / 2, y: SIZE - 88, vx: 0, vy: 0, r: 14.5, potted: false },
    { id: 99, kind: 'queen', x: SIZE / 2, y: SIZE / 2, vx: 0, vy: 0, r: 10.5, potted: false },
  ];

  let whiteId = 1;
  let blackId = 10;
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const isWhite = i % 2 === 0;
    pucks.push({
      id: isWhite ? whiteId++ : blackId++,
      kind: isWhite ? 'white' : 'black',
      x: SIZE / 2 + Math.cos(a) * 23,
      y: SIZE / 2 + Math.sin(a) * 23,
      vx: 0,
      vy: 0,
      r: 10.5,
      potted: false,
    });
  }
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    const isWhite = i % 2 === 0;
    pucks.push({
      id: isWhite ? whiteId++ : blackId++,
      kind: isWhite ? 'white' : 'black',
      x: SIZE / 2 + Math.cos(a) * 45,
      y: SIZE / 2 + Math.sin(a) * 45,
      vx: 0,
      vy: 0,
      r: 10.5,
      potted: false,
    });
  }
  return pucks;
}

export const CarromPoolGame: React.FC<GameComponentProps> = ({
  onComplete,
  initialRoomCode,
  initialMode,
}) => {
  const { user } = useAuth();
  const { socket } = useSocket();

  const [mode, setMode] = useState<Mode>(
    initialRoomCode || initialMode === 'friends' ? 'online' : 'ai'
  );
  const [room, setRoom] = useState<RoomView | null>(null);
  const [turn, setTurn] = useState<1 | 2>(1);
  const [scores, setScores] = useState<[number, number]>([0, 0]);
  const [strikerX, setStrikerX] = useState(SIZE / 2);
  const [strikerBlocked, setStrikerBlocked] = useState(false);
  const [remainingCounts, setRemainingCounts] = useState({ white: 9, black: 9, queen: true });
  const [statusText, setStatusText] = useState('Slide striker onto a clear spot, pull back, and strike!');
  const [winnerSlot, setWinnerSlot] = useState<1 | 2 | null>(null);
  const [isMoving, setIsMoving] = useState(false);
  const [moment, setMoment] = useState<GameMoment | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pucksRef = useRef<CarromPuck[]>(createCarromRack());
  const dragRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });
  const movingRef = useRef(false);
  const turnRef = useRef<1 | 2>(1);
  const scoresRef = useRef<[number, number]>([0, 0]);
  const shotPottedRef = useRef<CarromPuck['kind'][]>([]);
  const shooterSlotRef = useRef<1 | 2>(1);
  const queenPendingRef = useRef<1 | 2 | null>(null);
  const lastShotSeqRef = useRef<number>(0);
  const startRef = useRef<number>(Date.now());
  const submittedRef = useRef(false);
  const strikerBlockedRef = useRef(false);
  const momentIdRef = useRef(1);
  const prevStatusNoteRef = useRef('');

  const pushMoment = useCallback(
    (headline: string, subtitle: string, tone: MomentTone = 'good') => {
      momentIdRef.current += 1;
      setMoment({ id: momentIdRef.current, headline, subtitle, tone });
    },
    []
  );

  const mySlot =
    mode === 'online'
      ? room?.players.find((p) => p.userId === user?.id)?.slot ?? 1
      : 1;

  const isMyTurn =
    mode === 'online'
      ? room?.status === 'playing' && turn === mySlot && !winnerSlot
      : turn === 1 && !winnerSlot;

  const checkStrikerOverlap = useCallback((x: number, y: number) => {
    const blocked = pucksRef.current.some(
      (p) => !p.potted && p.id !== 0 && Math.hypot(p.x - x, p.y - y) < p.r + 14.5
    );
    strikerBlockedRef.current = blocked;
    setStrikerBlocked(blocked);
    return blocked;
  }, []);

  const resetStriker = useCallback(
    (forSlot: 1 | 2, xOverride?: number) => {
      const striker = pucksRef.current.find((p) => p.id === 0)!;
      striker.potted = false;
      striker.vx = 0;
      striker.vy = 0;
      striker.x = xOverride ?? SIZE / 2;
      striker.y = forSlot === 1 ? SIZE - 88 : 88;
      setStrikerX(striker.x);
      checkStrikerOverlap(striker.x, striker.y);
    },
    [checkStrikerOverlap]
  );

  const refreshCounts = useCallback(() => {
    setRemainingCounts({
      white: pucksRef.current.filter((p) => p.kind === 'white' && !p.potted).length,
      black: pucksRef.current.filter((p) => p.kind === 'black' && !p.potted).length,
      queen: pucksRef.current.some((p) => p.kind === 'queen' && !p.potted),
    });
  }, []);

  const resetLocal = useCallback(() => {
    pucksRef.current = createCarromRack();
    movingRef.current = false;
    setIsMoving(false);
    turnRef.current = 1;
    setTurn(1);
    scoresRef.current = [0, 0];
    setScores([0, 0]);
    queenPendingRef.current = null;
    setWinnerSlot(null);
    setMoment(null);
    prevStatusNoteRef.current = '';
    resetStriker(1, SIZE / 2);
    refreshCounts();
    setStatusText('Slide striker onto a clear spot, pull back on board, and strike!');
    startRef.current = Date.now();
    submittedRef.current = false;
  }, [resetStriker, refreshCounts]);

  // Sync live online room state
  useEffect(() => {
    if (mode !== 'online' || !room?.state) return;
    const st = room.state as TableSyncState;
    if (st.kind !== 'table') return;

    if (st.lastShot && st.lastShot.seq > lastShotSeqRef.current) {
      lastShotSeqRef.current = st.lastShot.seq;
      if (st.lastShot.shooterSlot !== mySlot) {
        resetStriker(st.lastShot.shooterSlot, st.lastShot.strikerX ?? SIZE / 2);
        const striker = pucksRef.current.find((p) => p.id === 0)!;
        const speed = st.lastShot.power * 18.5;
        striker.vx = Math.cos(st.lastShot.angle) * speed;
        striker.vy = Math.sin(st.lastShot.angle) * speed;
        shotPottedRef.current = [];
        shooterSlotRef.current = st.lastShot.shooterSlot;
        movingRef.current = true;
        setIsMoving(true);
        soundFx.cueStrike(st.lastShot.power);
      }
    }

    if (!movingRef.current && st.tableData) {
      const td = st.tableData as { pucks?: CarromPuck[]; queenPending?: 1 | 2 | null };
      if (Array.isArray(td.pucks)) {
        pucksRef.current = td.pucks.map((p) => ({ ...p }));
        resetStriker(st.turn, SIZE / 2);
        refreshCounts();
      }
      if (td.queenPending !== undefined) queenPendingRef.current = td.queenPending;
    }

    turnRef.current = st.turn;
    setTurn(st.turn);
    scoresRef.current = [...st.scores] as [number, number];
    setScores([...st.scores] as [number, number]);
    setStatusText(st.statusNote);
    if (st.statusNote && st.statusNote !== prevStatusNoteRef.current) {
      prevStatusNoteRef.current = st.statusNote;
      const up = st.statusNote.toUpperCase();
      if (up.includes('WINS')) {
        if (room.winnerSlot === mySlot) soundFx.win();
        else soundFx.lose();
        pushMoment('CARROM VICTORY!', st.statusNote, room.winnerSlot === mySlot ? 'great' : 'danger');
      } else if (up.includes('FOUL')) {
        soundFx.foulBuzzer();
        setTimeout(() => soundFx.blunder(), 110);
        pushMoment('BAD MOVE! STRIKER FOUL (-10)', st.statusNote, 'danger');
      } else if (up.includes('ASSISTED RIVAL')) {
        soundFx.badMove();
        pushMoment('BAD MOVE! ASSISTED RIVAL', st.statusNote, 'danger');
      } else if (up.includes('RETURNED')) {
        soundFx.badMove();
        pushMoment('BAD BREAK! QUEEN RETURNED', st.statusNote, 'danger');
      } else if (up.includes('QUEEN')) {
        soundFx.goodMove();
        pushMoment('GOOD SHOT! RED QUEEN', st.statusNote, 'clutch');
      } else if (up.includes('CLEAN POT')) {
        soundFx.goodMove();
        pushMoment('GOOD MOVE! CLEAN POCKET', st.statusNote, 'good');
      }
    }
    if (room.status === 'finished' && (room.winnerSlot === 1 || room.winnerSlot === 2)) {
      setWinnerSlot(room.winnerSlot);
    }
  }, [mode, room, mySlot, resetStriker, refreshCounts, pushMoment]);

  const finalizeCarromShot = useCallback(() => {
    movingRef.current = false;
    setIsMoving(false);

    const shooter = shooterSlotRef.current;
    const potted = shotPottedRef.current;
    const nextScores: [number, number] = [...scoresRef.current] as [number, number];
    const foul = potted.includes('striker');
    const pottedQueen = potted.includes('queen');
    const ownKind = shooter === 1 ? 'white' : 'black';
    const pottedOwn = potted.filter((k) => k === ownKind).length;
    const pottedOpp = potted.filter((k) => k === (shooter === 1 ? 'black' : 'white')).length;

    if (pottedOwn > 0) nextScores[shooter - 1] += pottedOwn * 20;
    if (pottedOpp > 0) nextScores[(shooter === 1 ? 2 : 1) - 1] += pottedOpp * 20;

    const queenPendingBefore = queenPendingRef.current === shooter;
    let queenCovered = false;
    if (pottedQueen && !foul) {
      if (pottedOwn > 0) {
        nextScores[shooter - 1] += 50;
        queenPendingRef.current = null;
        queenCovered = true;
      } else {
        queenPendingRef.current = shooter;
      }
    } else if (queenPendingBefore) {
      if (pottedOwn > 0 && !foul) {
        nextScores[shooter - 1] += 50;
        queenPendingRef.current = null;
        queenCovered = true;
      } else {
        const q = pucksRef.current.find((p) => p.id === 99);
        if (q) {
          q.potted = false;
          q.x = SIZE / 2;
          q.y = SIZE / 2;
          q.vx = 0;
          q.vy = 0;
        }
        queenPendingRef.current = null;
      }
    }
    const queenMissedCover = queenPendingBefore && !pottedQueen && !queenCovered;

    if (foul) {
      nextScores[shooter - 1] = Math.max(0, nextScores[shooter - 1] - 10);
    }

    scoresRef.current = nextScores;
    setScores(nextScores);
    refreshCounts();

    const whiteLeft = pucksRef.current.filter((p) => p.kind === 'white' && !p.potted).length;
    const blackLeft = pucksRef.current.filter((p) => p.kind === 'black' && !p.potted).length;

    let win: 1 | 2 | null = null;
    if (whiteLeft === 0) win = 1;
    else if (blackLeft === 0) win = 2;

    const keepTurn = !foul && (pottedOwn > 0 || (pottedQueen && queenPendingRef.current === shooter));
    const nextTurn: 1 | 2 = win ? shooter : keepTurn ? shooter : shooter === 1 ? 2 : 1;
    const note = win
      ? `Player ${win} cleared all carrom men and wins!`
      : foul
      ? `Striker pocketed! Foul (-10 pts). Player ${nextTurn}'s turn.`
      : pottedQueen && queenPendingRef.current === shooter
      ? `Queen pocketed! Sink a ${ownKind} coin on this bonus shot to cover it!`
      : queenMissedCover
      ? `Queen returned to center — Player ${nextTurn}'s turn.`
      : pottedOpp > 0 && pottedOwn === 0
      ? `Assisted rival's coin (+20)! Player ${nextTurn}'s turn.`
      : keepTurn
      ? `Clean pot! Player ${shooter} shoots again.`
      : `Player ${nextTurn}'s turn.`;

    turnRef.current = nextTurn;
    setTurn(nextTurn);
    setStatusText(note);
    resetStriker(nextTurn, SIZE / 2);
    if (win) setWinnerSlot(win);

    // Emit live Carrom Moment Subtitle + Good/Bad Move Audio Cue
    const isMeShooter = shooter === mySlot;
    if (win) {
      if (win === mySlot) soundFx.win();
      else soundFx.lose();
      pushMoment(
        win === mySlot ? 'CARROM VICTORY!' : 'BOARD CLEARED',
        note,
        win === mySlot ? 'great' : 'danger'
      );
    } else if (foul) {
      soundFx.foulBuzzer();
      setTimeout(() => soundFx.blunder(), 110);
      pushMoment('BAD MOVE! STRIKER FOUL (-10)', 'Striker fell into the pocket — turn passes!', 'danger');
    } else if (queenCovered) {
      soundFx.brilliantMove();
      pushMoment(
        'BRILLIANT SHOT! QUEEN COVERED',
        `${isMeShooter ? 'You' : `Player ${shooter}`} covered the Red Queen (+50) cleanly!`,
        'great'
      );
    } else if (queenMissedCover) {
      soundFx.badMove();
      pushMoment(
        'BAD BREAK! QUEEN RETURNED',
        'Failed to cover the Red Queen — it returned to the center circle!',
        'danger'
      );
    } else if (pottedQueen && queenPendingRef.current === shooter) {
      soundFx.goodMove();
      pushMoment(
        'GOOD SHOT! RED QUEEN POCKETED',
        `Sink a ${ownKind} coin on this bonus strike to claim +50!`,
        'clutch'
      );
    } else if (pottedOpp > 0 && pottedOwn === 0) {
      soundFx.badMove();
      pushMoment(
        'BAD MOVE! ASSISTED RIVAL',
        `${isMeShooter ? 'You' : `Player ${shooter}`} pocketed an opponent's coin and lost the strike!`,
        'danger'
      );
    } else if (pottedOwn >= 2) {
      soundFx.brilliantMove();
      pushMoment(
        'BRILLIANT SHOT! DOUBLE POT',
        `${isMeShooter ? 'You' : `Player ${shooter}`} sank ${pottedOwn} coins in one strike!`,
        'great'
      );
    } else if (pottedOwn === 1) {
      soundFx.goodMove();
      pushMoment(
        'GOOD MOVE! CLEAN POCKET',
        `${isMeShooter ? 'You' : `Player ${shooter}`} pocketed a ${ownKind} coin and keep the strike.`,
        'good'
      );
    } else {
      if (isMeShooter) soundFx.badMove();
      pushMoment(
        'MISSED SHOT — NO COIN',
        `No carrom men pocketed — Player ${nextTurn} steps up to the baseline.`,
        'info'
      );
    }

    if (mode === 'online' && room && socket && shooter === mySlot) {
      socket.emit('game:move', {
        code: room.code,
        move: {
          action: 'commit',
          tableData: { pucks: pucksRef.current, queenPending: queenPendingRef.current },
          scores: nextScores,
          nextTurn,
          winnerSlot: win,
          summary: note,
        },
      });
    } else if (mode === 'ai' && win && !submittedRef.current) {
      submittedRef.current = true;
      const dur = Math.max(5, Math.round((Date.now() - startRef.current) / 1000));
      onComplete({
        score: win === 1 ? 500 + nextScores[0] : 100 + nextScores[0],
        durationSec: dur,
        difficulty: 'Medium',
        outcome: win === 1 ? 'win' : 'loss',
      });
    }
  }, [mode, room, socket, mySlot, onComplete, resetStriker, refreshCounts, pushMoment]);

  // Solo AI turn (Black coins, top baseline)
  useEffect(() => {
    if (mode !== 'ai' || turn !== 2 || winnerSlot || isMoving) return;
    const timer = setTimeout(() => {
      const blacks = pucksRef.current.filter((p) => p.kind === 'black' && !p.potted);
      const target = blacks[Math.floor(Math.random() * blacks.length)];
      if (!target) return;

      const sx = Math.max(120, Math.min(SIZE - 120, target.x + (Math.random() - 0.5) * 35));
      resetStriker(2, sx);
      const striker = pucksRef.current.find((p) => p.id === 0)!;
      const angle =
        Math.atan2(target.y - striker.y, target.x - striker.x) + (Math.random() - 0.5) * 0.08;
      const power = 0.8;
      striker.vx = Math.cos(angle) * power * 18.5;
      striker.vy = Math.sin(angle) * power * 18.5;
      shotPottedRef.current = [];
      shooterSlotRef.current = 2;
      movingRef.current = true;
      setIsMoving(true);
      soundFx.cueStrike(power);
    }, 750);
    return () => clearTimeout(timer);
  }, [mode, turn, winnerSlot, isMoving, resetStriker]);

  // Physics + Handcrafted Carrom Board Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const step = () => {
      const pucks = pucksRef.current;
      let anyMoving = false;

      if (movingRef.current) {
        for (let sub = 0; sub < 3; sub++) {
          for (const p of pucks) {
            if (p.potted) continue;
            p.x += p.vx / 3;
            p.y += p.vy / 3;

            if (p.x - p.r < FRAME) {
              p.x = FRAME + p.r;
              p.vx = Math.abs(p.vx) * 0.85;
            }
            if (p.x + p.r > SIZE - FRAME) {
              p.x = SIZE - FRAME - p.r;
              p.vx = -Math.abs(p.vx) * 0.85;
            }
            if (p.y - p.r < FRAME) {
              p.y = FRAME + p.r;
              p.vy = Math.abs(p.vy) * 0.85;
            }
            if (p.y + p.r > SIZE - FRAME) {
              p.y = SIZE - FRAME - p.r;
              p.vy = -Math.abs(p.vy) * 0.85;
            }

            for (const [px, py] of POCKETS) {
              if (Math.hypot(p.x - px, p.y - py) < 19) {
                p.potted = true;
                p.vx = 0;
                p.vy = 0;
                shotPottedRef.current.push(p.kind);
                if (p.kind === 'striker') soundFx.foulBuzzer();
                else soundFx.pocketDrop(p.kind === 'queen');
                break;
              }
            }
          }

          for (let i = 0; i < pucks.length; i++) {
            const a = pucks[i];
            if (a.potted) continue;
            for (let j = i + 1; j < pucks.length; j++) {
              const b = pucks[j];
              if (b.potted) continue;
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const dist = Math.hypot(dx, dy);
              const minD = a.r + b.r;
              if (dist > 0 && dist < minD) {
                const nx = dx / dist;
                const ny = dy / dist;
                const overlap = (minD - dist) * 0.5;
                a.x -= nx * overlap;
                a.y -= ny * overlap;
                b.x += nx * overlap;
                b.y += ny * overlap;

                const dvx = a.vx - b.vx;
                const dvy = a.vy - b.vy;
                const vn = dvx * nx + dvy * ny;
                if (vn > 0) {
                  a.vx -= vn * nx * 0.92;
                  a.vy -= vn * ny * 0.92;
                  b.vx += vn * nx * 0.92;
                  b.vy += vn * ny * 0.92;
                  if (vn > 0.6) {
                    soundFx.clack(Math.min(1, vn / 12));
                  }
                }
              }
            }
          }
        }

        for (const p of pucks) {
          if (p.potted) continue;
          p.vx *= 0.982;
          p.vy *= 0.982;
          if (Math.hypot(p.vx, p.vy) < 0.08) {
            p.vx = 0;
            p.vy = 0;
          } else {
            anyMoving = true;
          }
        }

        if (!anyMoving) finalizeCarromShot();
      }

      // 1. Lacquered Rosewood Outer Frame
      const woodGrad = ctx.createLinearGradient(0, 0, SIZE, SIZE);
      woodGrad.addColorStop(0, '#4E261A');
      woodGrad.addColorStop(0.5, '#6C3524');
      woodGrad.addColorStop(1, '#3B1B12');
      ctx.fillStyle = woodGrad;
      ctx.fillRect(0, 0, SIZE, SIZE);

      // Inner dark bezel
      ctx.strokeStyle = '#2A120B';
      ctx.lineWidth = 3;
      ctx.strokeRect(FRAME - 1, FRAME - 1, SIZE - FRAME * 2 + 2, SIZE - FRAME * 2 + 2);

      // 2. Warm Birchwood Playing Surface with Varnish Radial Glow
      const birchGrad = ctx.createRadialGradient(
        SIZE / 2,
        SIZE / 2,
        24,
        SIZE / 2,
        SIZE / 2,
        SIZE * 0.55
      );
      birchGrad.addColorStop(0, '#F6E7CB');
      birchGrad.addColorStop(0.7, '#EAD2AA');
      birchGrad.addColorStop(1, '#DCB985');
      ctx.fillStyle = birchGrad;
      ctx.fillRect(FRAME, FRAME, SIZE - FRAME * 2, SIZE - FRAME * 2);

      // Subtle birch grain streaks
      ctx.strokeStyle = 'rgba(146, 64, 14, 0.045)';
      ctx.lineWidth = 1;
      for (let y = FRAME + 12; y < SIZE - FRAME; y += 14) {
        ctx.beginPath();
        ctx.moveTo(FRAME, y);
        ctx.lineTo(SIZE - FRAME, y);
        ctx.stroke();
      }

      // 3. Ornate 8-Point Central Mandala Compass
      const cx = SIZE / 2;
      const cy = SIZE / 2;
      ctx.save();
      ctx.translate(cx, cy);
      for (let k = 0; k < 8; k++) {
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = k % 2 === 0 ? 'rgba(153, 27, 27, 0.85)' : 'rgba(180, 83, 9, 0.45)';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-8, -32);
        ctx.lineTo(0, -56);
        ctx.lineTo(8, -32);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      ctx.strokeStyle = '#991B1B';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 58, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 12.5, 0, Math.PI * 2);
      ctx.fillStyle = '#DC2626';
      ctx.fill();

      // 4. Diagonal Foul Corner Arrows
      ctx.strokeStyle = '#7C2D12';
      ctx.lineWidth = 1.6;
      const corners = [
        [1, 1],
        [-1, 1],
        [1, -1],
        [-1, -1],
      ];
      for (const [sx, sy] of corners) {
        const ax1 = cx + sx * 92;
        const ay1 = cy + sy * 92;
        const ax2 = cx + sx * 165;
        const ay2 = cy + sy * 165;
        ctx.beginPath();
        ctx.moveTo(ax1, ay1);
        ctx.lineTo(ax2, ay2);
        ctx.stroke();

        // Decorative curved arc near pocket
        const arcCenterX = ax2 - sx * 12;
        const arcCenterY = ay2 - sy * 12;
        const baseAng = Math.atan2(sy, sx);
        ctx.beginPath();
        ctx.arc(arcCenterX, arcCenterY, 20, baseAng - 1.1, baseAng + 1.1);
        ctx.stroke();
      }

      // 5. All 4 Tournament Baselines
      const drawBaseline = (isHorizontal: boolean, pos: number) => {
        ctx.strokeStyle = '#7C2D12';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        if (isHorizontal) {
          ctx.moveTo(112, pos - 11.5);
          ctx.lineTo(SIZE - 112, pos - 11.5);
          ctx.moveTo(112, pos + 11.5);
          ctx.lineTo(SIZE - 112, pos + 11.5);
        } else {
          ctx.moveTo(pos - 11.5, 112);
          ctx.lineTo(pos - 11.5, SIZE - 112);
          ctx.moveTo(pos + 11.5, 112);
          ctx.lineTo(pos + 11.5, SIZE - 112);
        }
        ctx.stroke();

        for (const endPos of [112, SIZE - 112]) {
          const ex = isHorizontal ? endPos : pos;
          const ey = isHorizontal ? pos : endPos;
          ctx.fillStyle = '#DC2626';
          ctx.beginPath();
          ctx.arc(ex, ey, 11, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#FDE047';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(ex, ey, 5.5, 0, Math.PI * 2);
          ctx.stroke();
        }
      };
      drawBaseline(true, 88);
      drawBaseline(true, SIZE - 88);
      drawBaseline(false, 88);
      drawBaseline(false, SIZE - 88);

      // 6. Corner Leather Pockets
      for (const [px, py] of POCKETS) {
        ctx.fillStyle = '#451A03';
        ctx.beginPath();
        ctx.arc(px, py, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#070A12';
        ctx.beginPath();
        ctx.arc(px, py, 17, 0, Math.PI * 2);
        ctx.fill();
      }

      // 7. Concentric Turned Carrom Men, Ruby Queen & Precision Striker
      for (const p of pucks) {
        if (p.potted) continue;

        // Soft shadow
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath();
        ctx.arc(p.x + 1.8, p.y + 2.5, p.r, 0, Math.PI * 2);
        ctx.fill();

        if (p.kind === 'striker') {
          const strikerGrad = ctx.createRadialGradient(p.x - 3, p.y - 3, 2, p.x, p.y, p.r);
          if (strikerBlockedRef.current && !movingRef.current) {
            strikerGrad.addColorStop(0, '#FCA5A5');
            strikerGrad.addColorStop(1, '#DC2626');
          } else {
            strikerGrad.addColorStop(0, '#60A5FA');
            strikerGrad.addColorStop(0.65, '#1D4ED8');
            strikerGrad.addColorStop(1, '#1E3A8A');
          }
          ctx.fillStyle = strikerGrad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = strikerBlockedRef.current ? '#FEE2E2' : '#FACC15';
          ctx.lineWidth = 2.5;
          ctx.stroke();

          ctx.strokeStyle = 'rgba(255,255,255,0.65)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * 0.55, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.fillStyle =
            p.kind === 'white' ? '#FFFBEB' : p.kind === 'black' ? '#1E293B' : '#E11D48';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle =
            p.kind === 'white' ? '#B45309' : p.kind === 'black' ? '#475569' : '#FDA4AF';
          ctx.lineWidth = 1.4;
          ctx.stroke();

          // Concentric turned wood rings
          ctx.strokeStyle =
            p.kind === 'white'
              ? 'rgba(180, 83, 9, 0.35)'
              : p.kind === 'black'
              ? 'rgba(255,255,255,0.22)'
              : 'rgba(253, 224, 71, 0.65)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * 0.64, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * 0.3, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // 8. Circular Power Gauge & Pull Aim Guide around Striker
      const striker = pucks.find((p) => p.id === 0);
      if (dragRef.current.active && striker && !movingRef.current && !strikerBlockedRef.current) {
        const dx = striker.x - dragRef.current.x;
        const dy = striker.y - dragRef.current.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 8) {
          const angle = Math.atan2(dy, dx);
          const power = Math.min(1, dist / 140);

          // Power Ring Gauge centered on Striker
          ctx.save();
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.3)';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.arc(striker.x, striker.y, 26, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = power > 0.75 ? '#EF4444' : power > 0.4 ? '#F59E0B' : '#10B981';
          ctx.lineWidth = 5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(striker.x, striker.y, 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * power);
          ctx.stroke();

          // Raycast Forward Contact Ghost Circle
          const rdx = Math.cos(angle);
          const rdy = Math.sin(angle);
          let bestT = 90 + power * 130;
          let hitPuck: CarromPuck | null = null;
          for (const cp of pucks) {
            if (cp.potted || cp.id === 0) continue;
            const ocX = striker.x - cp.x;
            const ocY = striker.y - cp.y;
            const proj = ocX * rdx + ocY * rdy;
            const perpSq = ocX * ocX + ocY * ocY - proj * proj;
            const minD = striker.r + cp.r;
            if (perpSq <= minD * minD) {
              const thc = Math.sqrt(minD * minD - perpSq);
              const t = -proj - thc;
              if (t > 1 && t < bestT) {
                bestT = t;
                hitPuck = cp;
              }
            }
          }
          const endX = striker.x + rdx * bestT;
          const endY = striker.y + rdy * bestT;

          // Forward Aim Guide Line
          ctx.setLineDash([6, 5]);
          ctx.strokeStyle = '#7C3AED';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(striker.x, striker.y);
          ctx.lineTo(endX, endY);
          ctx.stroke();

          if (hitPuck) {
            ctx.setLineDash([]);
            ctx.strokeStyle = 'rgba(124, 58, 237, 0.85)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(endX, endY, striker.r, 0, Math.PI * 2);
            ctx.stroke();

            const nx = hitPuck.x - endX;
            const ny = hitPuck.y - endY;
            const nLen = Math.hypot(nx, ny) || 1;
            ctx.strokeStyle = '#059669';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(hitPuck.x, hitPuck.y);
            ctx.lineTo(hitPuck.x + (nx / nLen) * 55, hitPuck.y + (ny / nLen) * 55);
            ctx.stroke();
          }

          // Pull-back tension cord
          ctx.setLineDash([]);
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(striker.x, striker.y);
          ctx.lineTo(dragRef.current.x, dragRef.current.y);
          ctx.stroke();

          // Power Percentage badge
          ctx.fillStyle = '#0F172A';
          ctx.beginPath();
          ctx.roundRect(striker.x - 19, striker.y + 32, 38, 16, 6);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'bold 9px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`${Math.round(power * 100)}%`, striker.x, striker.y + 40);
          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [finalizeCarromShot]);

  const handleSliderChange = (x: number) => {
    if (!isMyTurn || movingRef.current) return;
    setStrikerX(x);
    const striker = pucksRef.current.find((p) => p.id === 0);
    if (striker) {
      striker.x = x;
      checkStrikerOverlap(x, striker.y);
    }
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * SIZE,
      y: ((e.clientY - rect.top) / rect.height) * SIZE,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isMyTurn || movingRef.current || strikerBlockedRef.current) return;
    const pt = getCanvasPoint(e);
    dragRef.current = { active: true, x: pt.x, y: pt.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active) return;
    const pt = getCanvasPoint(e);
    dragRef.current.x = pt.x;
    dragRef.current.y = pt.y;
  };

  const handlePointerUp = () => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    if (!isMyTurn || movingRef.current || strikerBlockedRef.current) return;

    const striker = pucksRef.current.find((p) => p.id === 0);
    if (!striker) return;
    const dx = striker.x - dragRef.current.x;
    const dy = striker.y - dragRef.current.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 10) return;

    const angle = Math.atan2(dy, dx);
    const power = Math.max(0.2, Math.min(1, dist / 140));
    striker.vx = Math.cos(angle) * power * 18.5;
    striker.vy = Math.sin(angle) * power * 18.5;
    shotPottedRef.current = [];
    shooterSlotRef.current = mySlot;
    movingRef.current = true;
    setIsMoving(true);
    soundFx.cueStrike(power);

    if (mode === 'online' && room && socket) {
      socket.emit('game:move', {
        code: room.code,
        move: { action: 'shoot', angle, power, strikerX: striker.x },
      });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#060913] border border-white/10">
          {(
            [
              ['ai', 'Play Solo – Computer'],
              ['online', 'Play With Friends (Code / Link)'],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              onClick={() => {
                setMode(m);
                resetLocal();
              }}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === m ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {mode === 'ai' && (
          <button
            onClick={resetLocal}
            className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-semibold text-white flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset Board
          </button>
        )}
      </div>

      {mode === 'online' && (
        <MultiplayerLobby
          gameSlug="carrom-pool"
          initialRoomCode={initialRoomCode}
          room={room}
          onRoomChange={setRoom}
        />
      )}

      {/* Carrom Score & Coins Strip */}
      <div className="rounded-xl bg-[#060913] border border-white/10 px-4 py-3 space-y-2 text-xs tabular-nums">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="font-semibold text-white">
            {strikerBlocked && isMyTurn
              ? 'Striker overlaps a coin — slide onto an open spot!'
              : statusText}
          </span>
          <div className="flex items-center gap-4 text-slate-300">
            <span>
              White (P1): <strong className="text-amber-200">{scores[0]}</strong>
            </span>
            <span>
              Black (P2): <strong className="text-sky-300">{scores[1]}</strong>
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-400 border-t border-white/10 pt-2">
          <span>White Left: {remainingCounts.white}/9</span>
          <span>Black Left: {remainingCounts.black}/9</span>
          <span className={remainingCounts.queen ? 'text-rose-400 font-semibold' : 'text-emerald-400 font-semibold'}>
            Red Queen: {remainingCounts.queen ? 'On Board (+50)' : 'Pocketed'}
          </span>
        </div>
      </div>

      {/* Live Moment Subtitle Bar */}
      <MomentSubtitleBar
        moment={moment}
        fallback="Align the striker on the baseline, line up the ghost ring, and strike!"
      />

      <div className="flex flex-col items-center gap-3">
        <canvas
          ref={canvasRef}
          width={SIZE}
          height={SIZE}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          className="w-full max-w-[480px] aspect-square rounded-2xl border-2 border-amber-900/60 shadow-[0_24px_60px_rgba(0,0,0,0.75)] touch-none cursor-crosshair"
        />

        <div className="w-full max-w-[480px] flex items-center gap-2.5 px-4 py-3 rounded-xl bg-[#060913] border border-white/10 text-xs">
          <span className="text-slate-300 font-semibold shrink-0">Baseline:</span>
          <button
            type="button"
            disabled={!isMyTurn || isMoving}
            onClick={() => handleSliderChange(Math.max(112, strikerX - 4))}
            className="px-2 py-1 rounded bg-white/5 hover:bg-white/10 disabled:opacity-40 font-mono text-slate-200"
          >
            -4
          </button>
          <input
            type="range"
            min={112}
            max={SIZE - 112}
            value={strikerX}
            disabled={!isMyTurn || isMoving}
            onChange={(e) => handleSliderChange(Number(e.target.value))}
            className="flex-1 accent-amber-400 cursor-pointer"
          />
          <button
            type="button"
            disabled={!isMyTurn || isMoving}
            onClick={() => handleSliderChange(Math.min(SIZE - 112, strikerX + 4))}
            className="px-2 py-1 rounded bg-white/5 hover:bg-white/10 disabled:opacity-40 font-mono text-slate-200"
          >
            +4
          </button>
        </div>
      </div>
    </div>
  );
};
