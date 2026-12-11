import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, Hand } from 'lucide-react';
import { GameComponentProps } from './types';
import { MultiplayerLobby, RoomView } from '../components/MultiplayerLobby';
import { GameMoment, MomentSubtitleBar, MomentTone } from '../components/MomentSubtitle';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { soundFx } from '../lib/sound';
import { TableSyncState } from '../server/multiplayer';

type SpinType = 'follow' | 'center' | 'draw';

type Mode = 'ai' | 'online';

interface Ball {
  id: number; // 0 = cue, 1-7 = solid, 8 = eight, 9-15 = stripe
  x: number;
  y: number;
  vx: number;
  vy: number;
  potted: boolean;
}

const W = 740;
const H = 410;
const MARGIN = 32;
const R = 11;
const POCKET_RADIUS = 17.5;
const POCKETS: [number, number][] = [
  [MARGIN + 5, MARGIN + 5],
  [W / 2, MARGIN + 1],
  [W - MARGIN - 5, MARGIN + 5],
  [MARGIN + 5, H - MARGIN - 5],
  [W / 2, H - MARGIN - 1],
  [W - MARGIN - 5, H - MARGIN - 5],
];

const BALL_COLORS: Record<number, string> = {
  0: '#F8FAFC',
  1: '#EAB308',
  2: '#2563EB',
  3: '#DC2626',
  4: '#7C3AED',
  5: '#F97316',
  6: '#16A34A',
  7: '#991B1B',
  8: '#0F172A',
  9: '#EAB308',
  10: '#2563EB',
  11: '#DC2626',
  12: '#7C3AED',
  13: '#F97316',
  14: '#16A34A',
  15: '#991B1B',
};

function createRack(): Ball[] {
  const balls: Ball[] = [{ id: 0, x: 192, y: H / 2, vx: 0, vy: 0, potted: false }];
  const order = [1, 9, 2, 10, 8, 3, 11, 4, 12, 5, 13, 6, 14, 7, 15];
  let idx = 0;
  const startX = 520;
  const dx = R * 1.78;
  const dy = R * 2.04;
  for (let col = 0; col < 5; col++) {
    for (let row = 0; row <= col; row++) {
      const id = order[idx++];
      const x = startX + col * dx;
      const y = H / 2 + (row - col / 2) * dy;
      balls.push({ id, x, y, vx: 0, vy: 0, potted: false });
    }
  }
  return balls;
}

// Compute raycast collision against table cushions & active balls for Ghost Ball aiming guide
function computeRaycastGuide(
  cue: Ball,
  angle: number,
  balls: Ball[]
): {
  endX: number;
  endY: number;
  hitBall: Ball | null;
  targetEndX?: number;
  targetEndY?: number;
} {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);

  let bestT = Infinity;
  // Wall distance limits
  if (dx > 1e-5) bestT = Math.min(bestT, (W - MARGIN - R - cue.x) / dx);
  if (dx < -1e-5) bestT = Math.min(bestT, (MARGIN + R - cue.x) / dx);
  if (dy > 1e-5) bestT = Math.min(bestT, (H - MARGIN - R - cue.y) / dy);
  if (dy < -1e-5) bestT = Math.min(bestT, (MARGIN + R - cue.y) / dy);

  let hitBall: Ball | null = null;
  const minD = R * 2;

  for (const b of balls) {
    if (b.potted || b.id === 0) continue;
    const ocX = cue.x - b.x;
    const ocY = cue.y - b.y;
    const proj = ocX * dx + ocY * dy;
    const perpSq = ocX * ocX + ocY * ocY - proj * proj;
    const hitSq = minD * minD;
    if (perpSq <= hitSq) {
      const thc = Math.sqrt(hitSq - perpSq);
      const t = -proj - thc;
      if (t > 0.5 && t < bestT) {
        bestT = t;
        hitBall = b;
      }
    }
  }

  const endX = cue.x + dx * bestT;
  const endY = cue.y + dy * bestT;

  if (hitBall) {
    const nx = hitBall.x - endX;
    const ny = hitBall.y - endY;
    const nLen = Math.hypot(nx, ny) || 1;
    const ux = nx / nLen;
    const uy = ny / nLen;
    return {
      endX,
      endY,
      hitBall,
      targetEndX: hitBall.x + ux * 92,
      targetEndY: hitBall.y + uy * 92,
    };
  }

  return { endX, endY, hitBall: null };
}

export const EightBallPoolGame: React.FC<GameComponentProps> = ({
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
  const [p1Group, setP1Group] = useState<'solid' | 'stripe' | null>(null);
  const [scores, setScores] = useState<[number, number]>([0, 0]);
  const [pottedIds, setPottedIds] = useState<number[]>([]);
  const [statusText, setStatusText] = useState('Drag back from the table to aim with the Ghost Ball guide!');
  const [winnerSlot, setWinnerSlot] = useState<1 | 2 | null>(null);
  const [isMoving, setIsMoving] = useState(false);
  const [ballInHand, setBallInHand] = useState(false);
  const [shotPowerPct, setShotPowerPct] = useState(0);
  const [cueSpin, setCueSpin] = useState<SpinType>('center');
  const [moment, setMoment] = useState<GameMoment | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ballsRef = useRef<Ball[]>(createRack());
  const dragRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });
  const placingCueRef = useRef(false);
  const ballInHandRef = useRef(false);
  const shotPottedRef = useRef<number[]>([]);
  const movingRef = useRef(false);
  const turnRef = useRef<1 | 2>(1);
  const groupRef = useRef<'solid' | 'stripe' | null>(null);
  const scoresRef = useRef<[number, number]>([0, 0]);
  const shooterSlotRef = useRef<1 | 2>(1);
  const lastShotSeqRef = useRef<number>(0);
  const startRef = useRef<number>(Date.now());
  const submittedRef = useRef(false);
  const cueSpinRef = useRef<SpinType>('center');
  const shotDirRef = useRef<{ x: number; y: number; speed: number }>({ x: 1, y: 0, speed: 0 });
  const firstCueHitDoneRef = useRef(false);
  const shotCountRef = useRef(0);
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

  const myGroup =
    p1Group === null ? null : mySlot === 1 ? p1Group : p1Group === 'solid' ? 'stripe' : 'solid';

  const resetLocal = useCallback(() => {
    ballsRef.current = createRack();
    movingRef.current = false;
    ballInHandRef.current = false;
    setBallInHand(false);
    setIsMoving(false);
    turnRef.current = 1;
    setTurn(1);
    groupRef.current = null;
    setP1Group(null);
    scoresRef.current = [0, 0];
    setScores([0, 0]);
    setPottedIds([]);
    setWinnerSlot(null);
    setShotPowerPct(0);
    setCueSpin('center');
    cueSpinRef.current = 'center';
    shotCountRef.current = 0;
    setMoment(null);
    prevStatusNoteRef.current = '';
    setStatusText('Pull back on the cloth to aim and break the rack!');
    startRef.current = Date.now();
    submittedRef.current = false;
  }, []);

  // Apply remote room table snapshots and remote shot animations
  useEffect(() => {
    if (mode !== 'online' || !room?.state) return;
    const st = room.state as TableSyncState;
    if (st.kind !== 'table') return;

    if (st.lastShot && st.lastShot.seq > lastShotSeqRef.current) {
      lastShotSeqRef.current = st.lastShot.seq;
      if (st.lastShot.shooterSlot !== mySlot) {
        const cue = ballsRef.current.find((b) => b.id === 0);
        if (cue) {
          cue.potted = false;
          if (typeof st.lastShot.cueX === 'number') cue.x = st.lastShot.cueX;
          if (typeof st.lastShot.cueY === 'number') cue.y = st.lastShot.cueY;
          const speed = st.lastShot.power * 17.5;
          cue.vx = Math.cos(st.lastShot.angle) * speed;
          cue.vy = Math.sin(st.lastShot.angle) * speed;
          shotPottedRef.current = [];
          shooterSlotRef.current = st.lastShot.shooterSlot;
          movingRef.current = true;
          setIsMoving(true);
          soundFx.cueStrike(st.lastShot.power);
        }
      }
    }

    if (!movingRef.current && st.tableData) {
      const td = st.tableData as {
        balls?: Ball[];
        p1Group?: 'solid' | 'stripe' | null;
        ballInHandFor?: 1 | 2 | null;
      };
      if (Array.isArray(td.balls)) {
        ballsRef.current = td.balls.map((b) => ({ ...b }));
        setPottedIds(td.balls.filter((b) => b.potted && b.id > 0).map((b) => b.id));
      }
      if (td.p1Group !== undefined) {
        groupRef.current = td.p1Group;
        setP1Group(td.p1Group);
      }
      const bih = td.ballInHandFor === mySlot;
      ballInHandRef.current = bih;
      setBallInHand(bih);
    }

    turnRef.current = st.turn;
    setTurn(st.turn);
    scoresRef.current = [...st.scores] as [number, number];
    setScores([...st.scores] as [number, number]);
    setStatusText(st.statusNote);
    if (st.statusNote && st.statusNote !== prevStatusNoteRef.current) {
      prevStatusNoteRef.current = st.statusNote;
      const up = st.statusNote.toUpperCase();
      if (up.includes('WON') || up.includes('WINS')) {
        if (room.winnerSlot === mySlot) soundFx.win();
        else soundFx.lose();
        pushMoment('8-BALL FINISH!', st.statusNote, room.winnerSlot === mySlot ? 'great' : 'danger');
      } else if (up.includes('SCRATCH')) {
        soundFx.foulBuzzer();
        setTimeout(() => soundFx.blunder(), 110);
        pushMoment('BAD MOVE! SCRATCH FOUL', st.statusNote, 'danger');
      } else if (up.includes('RIVAL BALL')) {
        soundFx.badMove();
        pushMoment('BAD MOVE! SANK RIVAL BALL', st.statusNote, 'danger');
      } else if (up.includes('NICE POT')) {
        soundFx.goodMove();
        pushMoment('GOOD SHOT! CLEAN POT', st.statusNote, 'good');
      }
    }
    if (room.status === 'finished' && (room.winnerSlot === 1 || room.winnerSlot === 2)) {
      setWinnerSlot(room.winnerSlot);
    }
  }, [mode, room, mySlot, pushMoment]);

  const finalizeShot = useCallback(() => {
    movingRef.current = false;
    setIsMoving(false);

    const shooter = shooterSlotRef.current;
    const potted = shotPottedRef.current;
    const scratched = potted.includes(0);
    const pottedEight = potted.includes(8);
    const colored = potted.filter((id) => id !== 0 && id !== 8);

    const cue = ballsRef.current.find((b) => b.id === 0)!;
    if (scratched) {
      cue.potted = false;
      cue.x = 192;
      cue.y = H / 2;
      cue.vx = 0;
      cue.vy = 0;
    }

    let nextGroup = groupRef.current;
    if (!nextGroup && colored.length > 0 && !scratched) {
      const firstIsSolid = colored[0] <= 7;
      nextGroup =
        shooter === 1 ? (firstIsSolid ? 'solid' : 'stripe') : firstIsSolid ? 'stripe' : 'solid';
      groupRef.current = nextGroup;
      setP1Group(nextGroup);
    }

    const shooterGroup =
      nextGroup === null
        ? null
        : shooter === 1
        ? nextGroup
        : nextGroup === 'solid'
        ? 'stripe'
        : 'solid';

    const nextScores: [number, number] = [...scoresRef.current] as [number, number];
    let shooterPocketedOwn = false;
    let oppPocketedCount = 0;

    for (const id of colored) {
      const isSolid = id <= 7;
      if (
        shooterGroup === null ||
        (shooterGroup === 'solid' && isSolid) ||
        (shooterGroup === 'stripe' && !isSolid)
      ) {
        nextScores[shooter - 1] += 1;
        shooterPocketedOwn = true;
      } else {
        const opp = shooter === 1 ? 2 : 1;
        nextScores[opp - 1] += 1;
        oppPocketedCount += 1;
      }
    }
    scoresRef.current = nextScores;
    setScores(nextScores);
    setPottedIds(ballsRef.current.filter((b) => b.potted && b.id > 0).map((b) => b.id));

    let win: 1 | 2 | null = null;
    let note = '';

    if (pottedEight) {
      const clearedOwn =
        shooterGroup === 'solid'
          ? ballsRef.current.filter((b) => b.id >= 1 && b.id <= 7).every((b) => b.potted)
          : shooterGroup === 'stripe'
          ? ballsRef.current.filter((b) => b.id >= 9 && b.id <= 15).every((b) => b.potted)
          : false;
      if (!scratched && clearedOwn) {
        win = shooter;
        note = `Player ${shooter} sank the 8-ball cleanly and won!`;
      } else {
        win = shooter === 1 ? 2 : 1;
        note = `Foul on the 8-ball! Player ${win} wins!`;
      }
    }

    let nextTurn: 1 | 2 = shooter;
    let grantBallInHand: 1 | 2 | null = null;
    if (!win) {
      if (scratched) {
        nextTurn = shooter === 1 ? 2 : 1;
        grantBallInHand = nextTurn;
        note = `Scratch! Ball-in-Hand for Player ${nextTurn} — drag the cue ball anywhere.`;
      } else if (oppPocketedCount > 0 && !shooterPocketedOwn) {
        nextTurn = shooter === 1 ? 2 : 1;
        note = `Sank rival ball! Player ${nextTurn}'s turn.`;
      } else if (shooterPocketedOwn) {
        note = `Nice pot! Player ${shooter} keeps the table.`;
      } else {
        nextTurn = shooter === 1 ? 2 : 1;
        note = `Player ${nextTurn}'s turn.`;
      }
    }

    const bihForMe = (mode === 'ai' && nextTurn === 1 && grantBallInHand === 1) ||
      (mode === 'online' && grantBallInHand === mySlot);
    ballInHandRef.current = bihForMe;
    setBallInHand(bihForMe);

    turnRef.current = nextTurn;
    setTurn(nextTurn);
    setStatusText(note);
    if (win) setWinnerSlot(win);

    // Emit live moment subtitle + Good/Bad move audio cue for the completed shot
    shotCountRef.current += 1;
    const isBreak = shotCountRef.current === 1;
    const isMeShooter = shooter === mySlot;
    if (win) {
      if (win === mySlot) soundFx.win();
      else soundFx.lose();
      pushMoment(
        win === mySlot ? 'CLINICAL 8-BALL WIN!' : '8-BALL LOSS / FOUL',
        note,
        win === mySlot ? 'great' : 'danger'
      );
    } else if (scratched) {
      soundFx.foulBuzzer();
      setTimeout(() => soundFx.blunder(), 110);
      pushMoment(
        'BAD MOVE! SCRATCH FOUL',
        `Cue ball dropped! Player ${nextTurn} gets free Ball-in-Hand.`,
        'danger'
      );
    } else if (oppPocketedCount > 0 && !shooterPocketedOwn) {
      soundFx.badMove();
      pushMoment(
        'BAD MOVE! SANK RIVAL BALL',
        `${isMeShooter ? 'You' : `Player ${shooter}`} pocketed an opponent ball and lost the table!`,
        'danger'
      );
    } else if (colored.length >= 2 && shooterPocketedOwn) {
      soundFx.brilliantMove();
      pushMoment(
        isBreak ? 'BRILLIANT BREAK! MULTI-POT' : 'BRILLIANT SHOT! DOUBLE POT',
        `${isMeShooter ? 'You' : `Player ${shooter}`} sank ${colored.length} balls in one stroke!`,
        'great'
      );
    } else if (shooterPocketedOwn) {
      soundFx.goodMove();
      pushMoment(
        isBreak ? 'GOOD BREAK! SOLID POT' : 'GOOD SHOT! CLEAN POT',
        `${isMeShooter ? 'You' : `Player ${shooter}`} pocketed ball #${colored[0]} and keep the table.`,
        'good'
      );
    } else {
      if (!isBreak && isMeShooter) soundFx.badMove();
      pushMoment(
        isBreak ? 'OPENING BREAK' : 'MISSED POCKET — TURN LOST',
        isBreak
          ? `Rack broken cleanly — Player ${nextTurn} steps up.`
          : `No ball pocketed — table passes to Player ${nextTurn}.`,
        'info'
      );
    }

    if (mode === 'online' && room && socket && shooter === mySlot) {
      socket.emit('game:move', {
        code: room.code,
        move: {
          action: 'commit',
          tableData: {
            balls: ballsRef.current,
            p1Group: nextGroup,
            ballInHandFor: grantBallInHand,
          },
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
        score: win === 1 ? 750 + nextScores[0] * 60 : 120 + nextScores[0] * 40,
        durationSec: dur,
        difficulty: 'Medium',
        outcome: win === 1 ? 'win' : 'loss',
      });
    }
  }, [mode, room, socket, mySlot, onComplete, pushMoment]);

  // Solo AI shot automation
  useEffect(() => {
    if (mode !== 'ai' || turn !== 2 || winnerSlot || isMoving) return;
    const timer = setTimeout(() => {
      const cue = ballsRef.current.find((b) => b.id === 0);
      if (!cue || cue.potted) return;

      const aiGroup =
        groupRef.current === 'solid' ? 'stripe' : groupRef.current === 'stripe' ? 'solid' : null;
      let targets = ballsRef.current.filter((b) => {
        if (b.potted || b.id === 0) return false;
        if (!aiGroup) return b.id !== 8;
        return aiGroup === 'solid' ? b.id <= 7 : b.id >= 9;
      });
      if (targets.length === 0) {
        targets = ballsRef.current.filter((b) => b.id === 8 && !b.potted);
      }

      let bestAngle = 0;
      let bestScore = Infinity;
      for (const t of targets) {
        for (const [px, py] of POCKETS) {
          const toPocketX = px - t.x;
          const toPocketY = py - t.y;
          const pDist = Math.hypot(toPocketX, toPocketY) || 1;
          const ghostX = t.x - (toPocketX / pDist) * (R * 2);
          const ghostY = t.y - (toPocketY / pDist) * (R * 2);
          const shotAngle = Math.atan2(ghostY - cue.y, ghostX - cue.x);
          const pocketAngle = Math.atan2(toPocketY, toPocketX);
          const cutDiff = Math.abs(
            Math.atan2(Math.sin(shotAngle - pocketAngle), Math.cos(shotAngle - pocketAngle))
          );
          const totalScore =
            cutDiff * 240 + Math.hypot(ghostX - cue.x, ghostY - cue.y) * 0.4 + pDist * 0.3;
          if (totalScore < bestScore) {
            bestScore = totalScore;
            bestAngle = shotAngle;
          }
        }
      }

      const jitter = (Math.random() - 0.5) * 0.05;
      const angle = bestAngle + jitter;
      const power = 0.74;
      const speed = power * 17.5;
      cue.vx = Math.cos(angle) * speed;
      cue.vy = Math.sin(angle) * speed;
      shotDirRef.current = { x: Math.cos(angle), y: Math.sin(angle), speed };
      firstCueHitDoneRef.current = true;
      shotPottedRef.current = [];
      shooterSlotRef.current = 2;
      movingRef.current = true;
      setIsMoving(true);
      soundFx.cueStrike(power);
    }, 780);
    return () => clearTimeout(timer);
  }, [mode, turn, winnerSlot, isMoving]);

  // 60fps Billiards Physics & Tournament Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const step = () => {
      const balls = ballsRef.current;
      let anyMoving = false;

      if (movingRef.current) {
        for (let sub = 0; sub < 3; sub++) {
          for (const b of balls) {
            if (b.potted) continue;
            b.x += b.vx / 3;
            b.y += b.vy / 3;

            if (b.x - R < MARGIN) {
              b.x = MARGIN + R;
              b.vx = Math.abs(b.vx) * 0.87;
            }
            if (b.x + R > W - MARGIN) {
              b.x = W - MARGIN - R;
              b.vx = -Math.abs(b.vx) * 0.87;
            }
            if (b.y - R < MARGIN) {
              b.y = MARGIN + R;
              b.vy = Math.abs(b.vy) * 0.87;
            }
            if (b.y + R > H - MARGIN) {
              b.y = H - MARGIN - R;
              b.vy = -Math.abs(b.vy) * 0.87;
            }

            for (const [px, py] of POCKETS) {
              if (Math.hypot(b.x - px, b.y - py) < POCKET_RADIUS + 2) {
                b.potted = true;
                b.vx = 0;
                b.vy = 0;
                if (!shotPottedRef.current.includes(b.id)) {
                  shotPottedRef.current.push(b.id);
                  if (b.id === 0) soundFx.foulBuzzer();
                  else soundFx.pocketDrop(b.id === 8);
                }
                break;
              }
            }
          }

          for (let i = 0; i < balls.length; i++) {
            const a = balls[i];
            if (a.potted) continue;
            for (let j = i + 1; j < balls.length; j++) {
              const b = balls[j];
              if (b.potted) continue;
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const dist = Math.hypot(dx, dy);
              const minD = R * 2;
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
                  a.vx -= vn * nx * 0.94;
                  a.vy -= vn * ny * 0.94;
                  b.vx += vn * nx * 0.94;
                  b.vy += vn * ny * 0.94;
                  if (vn > 0.6) {
                    soundFx.clack(Math.min(1, vn / 12));
                  }

                  // Apply Top Follow / Back Draw English on the cue ball's first object collision
                  if (!firstCueHitDoneRef.current && (a.id === 0 || b.id === 0)) {
                    firstCueHitDoneRef.current = true;
                    const cueBall = a.id === 0 ? a : b;
                    const spinMode = cueSpinRef.current;
                    if (spinMode === 'follow') {
                      cueBall.vx += shotDirRef.current.x * shotDirRef.current.speed * 0.34;
                      cueBall.vy += shotDirRef.current.y * shotDirRef.current.speed * 0.34;
                    } else if (spinMode === 'draw') {
                      cueBall.vx -= shotDirRef.current.x * shotDirRef.current.speed * 0.44;
                      cueBall.vy -= shotDirRef.current.y * shotDirRef.current.speed * 0.44;
                    }
                  }
                }
              }
            }
          }
        }

        for (const b of balls) {
          if (b.potted) continue;
          b.vx *= 0.985;
          b.vy *= 0.985;
          if (Math.hypot(b.vx, b.vy) < 0.08) {
            b.vx = 0;
            b.vy = 0;
          } else {
            anyMoving = true;
          }
        }

        if (!anyMoving) {
          finalizeShot();
        }
      }

      // 1. Beveled Mahogany Wooden Rails
      const railGrad = ctx.createLinearGradient(0, 0, W, H);
      railGrad.addColorStop(0, '#4E2A1E');
      railGrad.addColorStop(0.5, '#6B3B28');
      railGrad.addColorStop(1, '#3B1E14');
      ctx.fillStyle = railGrad;
      ctx.fillRect(0, 0, W, H);

      // Inner dark cushion lip
      ctx.fillStyle = '#073B23';
      ctx.fillRect(MARGIN - 5, MARGIN - 5, W - (MARGIN - 5) * 2, H - (MARGIN - 5) * 2);

      // 2. Emerald Tournament Cloth with radial lighting
      const feltGrad = ctx.createRadialGradient(W / 2, H / 2, 30, W / 2, H / 2, W * 0.6);
      feltGrad.addColorStop(0, '#148150');
      feltGrad.addColorStop(0.65, '#0F633D');
      feltGrad.addColorStop(1, '#094329');
      ctx.fillStyle = feltGrad;
      ctx.fillRect(MARGIN, MARGIN, W - MARGIN * 2, H - MARGIN * 2);

      // Baulk line & D-arc + Foot spot
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(192, MARGIN);
      ctx.lineTo(192, H - MARGIN);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(192, H / 2, 54, Math.PI / 2, -Math.PI / 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.beginPath();
      ctx.arc(520, H / 2, 3, 0, Math.PI * 2);
      ctx.fill();

      // Diamond Rail Sights
      ctx.fillStyle = '#FDE68A';
      for (let i = 1; i <= 7; i++) {
        if (i === 4) continue;
        const dx = MARGIN + ((W - MARGIN * 2) / 8) * i;
        ctx.beginPath();
        ctx.arc(dx, MARGIN * 0.45, 2.5, 0, Math.PI * 2);
        ctx.arc(dx, H - MARGIN * 0.45, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let i = 1; i <= 3; i++) {
        const dy = MARGIN + ((H - MARGIN * 2) / 4) * i;
        ctx.beginPath();
        ctx.arc(MARGIN * 0.45, dy, 2.5, 0, Math.PI * 2);
        ctx.arc(W - MARGIN * 0.45, dy, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. Brass-rimmed Leather Pockets
      for (const [px, py] of POCKETS) {
        ctx.fillStyle = '#D97706';
        ctx.beginPath();
        ctx.arc(px, py, POCKET_RADIUS + 3, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#05070D';
        ctx.beginPath();
        ctx.arc(px, py, POCKET_RADIUS, 0, Math.PI * 2);
        ctx.fill();
      }

      // 4. 3D Shaded Glossy Billiard Balls
      for (const b of balls) {
        if (b.potted) continue;

        // Soft contact shadow
        ctx.fillStyle = 'rgba(0,0,0,0.42)';
        ctx.beginPath();
        ctx.arc(b.x + 2.2, b.y + 3.2, R, 0, Math.PI * 2);
        ctx.fill();

        // Base fill (ivory for stripes/cue, color for solids/8)
        ctx.save();
        ctx.beginPath();
        ctx.arc(b.x, b.y, R, 0, Math.PI * 2);
        ctx.fillStyle = b.id >= 9 ? '#F8FAFC' : BALL_COLORS[b.id];
        ctx.fill();

        if (b.id >= 9) {
          ctx.clip();
          ctx.fillStyle = BALL_COLORS[b.id];
          ctx.fillRect(b.x - R, b.y - R * 0.48, R * 2, R * 0.96);
        }

        // 3D Spherical shading gradient
        const sphereGrad = ctx.createRadialGradient(
          b.x - R * 0.35,
          b.y - R * 0.35,
          R * 0.1,
          b.x,
          b.y,
          R
        );
        sphereGrad.addColorStop(0, 'rgba(255,255,255,0.52)');
        sphereGrad.addColorStop(0.35, 'rgba(255,255,255,0.08)');
        sphereGrad.addColorStop(0.85, 'rgba(0,0,0,0.22)');
        sphereGrad.addColorStop(1, 'rgba(0,0,0,0.55)');
        ctx.fillStyle = sphereGrad;
        ctx.beginPath();
        ctx.arc(b.x, b.y, R, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (b.id > 0) {
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(b.x, b.y, 4.7, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#0F172A';
          ctx.font = 'bold 7.5px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(b.id), b.x, b.y + 0.4);
        }
      }

      // Ball-in-Hand halo
      const cue = balls.find((b) => b.id === 0);
      if (ballInHandRef.current && cue && !cue.potted && !movingRef.current) {
        ctx.save();
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(cue.x, cue.y, R + 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 5. Raycast Ghost Ball Aim Guide & Tapered Wooden Cue Stick
      if (dragRef.current.active && cue && !cue.potted && !movingRef.current) {
        const dx = cue.x - dragRef.current.x;
        const dy = cue.y - dragRef.current.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 8) {
          const angle = Math.atan2(dy, dx);
          const power = Math.min(1, dist / 150);

          const guide = computeRaycastGuide(cue, angle, balls);
          const badTarget =
            guide.hitBall &&
            ((myGroup === 'solid' && guide.hitBall.id >= 9) ||
              (myGroup === 'stripe' && guide.hitBall.id <= 7 && guide.hitBall.id > 0));

          // Main cue path line
          ctx.save();
          ctx.setLineDash([6, 5]);
          ctx.strokeStyle = badTarget ? 'rgba(244,63,94,0.85)' : 'rgba(255,255,255,0.82)';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(cue.x, cue.y);
          ctx.lineTo(guide.endX, guide.endY);
          ctx.stroke();

          // Ghost Ball circle at collision point
          ctx.setLineDash([]);
          ctx.strokeStyle = badTarget ? '#F43F5E' : 'rgba(255,255,255,0.9)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(guide.endX, guide.endY, R, 0, Math.PI * 2);
          ctx.stroke();

          // Expected Object Ball travel vector
          if (guide.hitBall && guide.targetEndX !== undefined && guide.targetEndY !== undefined) {
            ctx.strokeStyle = badTarget ? '#F43F5E' : '#38BDF8';
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.moveTo(guide.hitBall.x, guide.hitBall.y);
            ctx.lineTo(guide.targetEndX, guide.targetEndY);
            ctx.stroke();
          }
          ctx.restore();

          // Realistic Tapered Cue Stick with Blue Chalk Tip + Maple Shaft + Walnut Butt
          const pullBack = 16 + power * 58;
          const stickLen = 155;
          const sx1 = cue.x - Math.cos(angle) * pullBack;
          const sy1 = cue.y - Math.sin(angle) * pullBack;
          const sx2 = cue.x - Math.cos(angle) * (pullBack + stickLen);
          const sy2 = cue.y - Math.sin(angle) * (pullBack + stickLen);
          const midX = cue.x - Math.cos(angle) * (pullBack + 85);
          const midY = cue.y - Math.sin(angle) * (pullBack + 85);
          const tipX = cue.x - Math.cos(angle) * (pullBack + 5);
          const tipY = cue.y - Math.sin(angle) * (pullBack + 5);

          ctx.save();
          ctx.lineCap = 'round';
          // Butt (walnut)
          ctx.strokeStyle = '#78350F';
          ctx.lineWidth = 6.5;
          ctx.beginPath();
          ctx.moveTo(midX, midY);
          ctx.lineTo(sx2, sy2);
          ctx.stroke();
          // Maple shaft
          ctx.strokeStyle = '#FDE68A';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(tipX, tipY);
          ctx.lineTo(midX, midY);
          ctx.stroke();
          // Blue chalk tip
          ctx.strokeStyle = '#38BDF8';
          ctx.lineWidth = 3.8;
          ctx.beginPath();
          ctx.moveTo(sx1, sy1);
          ctx.lineTo(tipX, tipY);
          ctx.stroke();
          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [finalizeShot, myGroup]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * W,
      y: ((e.clientY - rect.top) / rect.height) * H,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isMyTurn || movingRef.current) return;
    const pt = getCanvasPoint(e);
    const cue = ballsRef.current.find((b) => b.id === 0);

    // If Ball-in-Hand active and clicking close to cue ball, pick up cue ball to move it
    if (ballInHandRef.current && cue && Math.hypot(pt.x - cue.x, pt.y - cue.y) < R * 2.6) {
      placingCueRef.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    dragRef.current = { active: true, x: pt.x, y: pt.y };
    setShotPowerPct(0);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e);
    if (placingCueRef.current) {
      const cue = ballsRef.current.find((b) => b.id === 0);
      if (cue) {
        const clampedX = Math.max(MARGIN + R + 2, Math.min(W - MARGIN - R - 2, pt.x));
        const clampedY = Math.max(MARGIN + R + 2, Math.min(H - MARGIN - R - 2, pt.y));
        const overlaps = ballsRef.current.some(
          (b) => !b.potted && b.id !== 0 && Math.hypot(b.x - clampedX, b.y - clampedY) < R * 2.1
        );
        if (!overlaps) {
          cue.x = clampedX;
          cue.y = clampedY;
        }
      }
      return;
    }

    if (!dragRef.current.active) return;
    dragRef.current.x = pt.x;
    dragRef.current.y = pt.y;
    const cue = ballsRef.current.find((b) => b.id === 0);
    if (cue) {
      const dist = Math.hypot(cue.x - pt.x, cue.y - pt.y);
      setShotPowerPct(Math.round(Math.min(1, dist / 150) * 100));
    }
  };

  const handlePointerUp = () => {
    if (placingCueRef.current) {
      placingCueRef.current = false;
      return;
    }
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    setShotPowerPct(0);
    if (!isMyTurn || movingRef.current) return;

    const cue = ballsRef.current.find((b) => b.id === 0);
    if (!cue || cue.potted) return;

    const dx = cue.x - dragRef.current.x;
    const dy = cue.y - dragRef.current.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 10) return;

    ballInHandRef.current = false;
    setBallInHand(false);

    const angle = Math.atan2(dy, dx);
    const power = Math.max(0.15, Math.min(1, dist / 150));
    const speed = power * 17.5;

    cue.vx = Math.cos(angle) * speed;
    cue.vy = Math.sin(angle) * speed;
    cueSpinRef.current = cueSpin;
    shotDirRef.current = { x: Math.cos(angle), y: Math.sin(angle), speed };
    firstCueHitDoneRef.current = false;
    shotPottedRef.current = [];
    shooterSlotRef.current = mySlot;
    movingRef.current = true;
    setIsMoving(true);
    soundFx.cueStrike(power);

    if (mode === 'online' && room && socket) {
      socket.emit('game:move', {
        code: room.code,
        move: { action: 'shoot', angle, power, cueX: cue.x, cueY: cue.y },
      });
    }
  };

  const pottedSet = new Set(pottedIds);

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
            <RotateCcw className="w-3.5 h-3.5" /> Re-Rack
          </button>
        )}
      </div>

      {mode === 'online' && (
        <MultiplayerLobby
          gameSlug="eight-ball-pool"
          initialRoomCode={initialRoomCode}
          room={room}
          onRoomChange={setRoom}
        />
      )}

      {/* Tournament Rack & Status HUD */}
      <div className="rounded-xl bg-[#060913] border border-white/10 px-4 py-3 space-y-2.5 text-xs tabular-nums">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-semibold text-white">
            {ballInHand && (
              <span className="inline-flex items-center gap-1 text-sky-400 font-bold">
                <Hand className="w-3.5 h-3.5" /> Ball-in-Hand:
              </span>
            )}
            <span>{statusText}</span>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            {/* Cue Spin / English Selector */}
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Cue Spin:</span>
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-900 border border-white/10">
                {(
                  [
                    ['follow', 'Top'],
                    ['center', 'Center'],
                    ['draw', 'Back'],
                  ] as const
                ).map(([sp, label]) => (
                  <button
                    key={sp}
                    type="button"
                    disabled={!isMyTurn || isMoving}
                    onClick={() => {
                      setCueSpin(sp);
                      cueSpinRef.current = sp;
                    }}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold flex items-center gap-1 transition-colors ${
                      cueSpin === sp
                        ? 'bg-sky-500/25 text-sky-200 border border-sky-400/50'
                        : 'text-slate-400 hover:text-white border border-transparent'
                    }`}
                  >
                    <span className="relative w-3 h-3 rounded-full bg-white inline-block shrink-0">
                      <span
                        className={`absolute left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-rose-600 ${
                          sp === 'follow'
                            ? 'top-0.5'
                            : sp === 'draw'
                            ? 'bottom-0.5'
                            : 'top-1/2 -translate-y-1/2'
                        }`}
                      />
                    </span>
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-slate-400">Shot Power:</span>
              <div className="w-24 h-2.5 rounded-full bg-slate-800 overflow-hidden border border-white/10">
                <div
                  style={{ width: `${shotPowerPct}%` }}
                  className="h-full bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500 transition-all duration-75"
                />
              </div>
              <span className="font-mono text-white w-9 text-right">{shotPowerPct}%</span>
            </div>
          </div>
        </div>

        {/* Remaining Balls Rack Tray */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-2">
          <div className="flex items-center gap-1.5">
            <span className="text-slate-400 mr-1">
              P1 ({p1Group ? p1Group : 'Open'}) · {scores[0]}/7:
            </span>
            {[1, 2, 3, 4, 5, 6, 7].map((id) => (
              <span
                key={id}
                style={{ backgroundColor: BALL_COLORS[id] }}
                className={`w-4 h-4 rounded-full text-[9px] font-mono font-bold text-white flex items-center justify-center border border-white/40 transition-opacity ${
                  pottedSet.has(id) ? 'opacity-20 scale-75' : 'opacity-100'
                }`}
              >
                {id}
              </span>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-400 mr-1">
              P2 ({p1Group ? (p1Group === 'solid' ? 'stripe' : 'solid') : 'Open'}) · {scores[1]}/7:
            </span>
            {[9, 10, 11, 12, 13, 14, 15].map((id) => (
              <span
                key={id}
                style={{ borderColor: BALL_COLORS[id] }}
                className={`w-4 h-4 rounded-full text-[8px] font-mono font-bold bg-white text-slate-900 border-2 flex items-center justify-center transition-opacity ${
                  pottedSet.has(id) ? 'opacity-20 scale-75' : 'opacity-100'
                }`}
              >
                {id}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Live Moment Subtitle Bar */}
      <MomentSubtitleBar
        moment={moment}
        fallback="Select Cue Spin (Top / Center / Back) and pull back with the Ghost Ball guide!"
      />

      <div className="flex justify-center">
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          className="w-full max-w-[740px] rounded-2xl border-2 border-amber-900/60 shadow-[0_24px_60px_rgba(0,0,0,0.75)] touch-none cursor-crosshair"
        />
      </div>
    </div>
  );
};
