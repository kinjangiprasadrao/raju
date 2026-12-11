import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { sessions, userProfiles, users } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';

const OWNER_ADMIN_EMAIL = 'kinjangiprasadrao@gmail.com';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// Use env secret if provided, else cryptographically strong ephemeral runtime secret
const RUNTIME_SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

export interface AuthenticatedUser {
  id: number;
  uid: string;
  username: string;
  email: string;
  role: string;
  status: string;
}

export interface AuthRequest extends Request {
  authUser?: AuthenticatedUser;
}

export function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

export function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const parts = storedHash.split(':');
    if (parts.length !== 2) return resolve(false);
    const [salt, keyHex] = parts;
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return reject(err);
      const keyBuf = Buffer.from(keyHex, 'hex');
      if (keyBuf.length !== derivedKey.length) return resolve(false);
      resolve(crypto.timingSafeEqual(keyBuf, derivedKey));
    });
  });
}

export function hashToken(rawToken: string): string {
  return crypto
    .createHmac('sha256', RUNTIME_SESSION_SECRET)
    .update(rawToken)
    .digest('hex');
}

export async function createSessionToken(userId: number): Promise<string> {
  const rawToken = `gv1.${crypto.randomBytes(32).toString('hex')}`;
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(sessions).values({
    userId,
    tokenHash,
    expiresAt,
  });

  return rawToken;
}

export async function revokeSessionToken(rawToken: string): Promise<void> {
  const tokenHash = hashToken(rawToken);
  await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(eq(sessions.tokenHash, tokenHash));
}

function sanitizeUsernameBase(input: string): string {
  const cleaned = input
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 16);
  return cleaned.length >= 3 ? cleaned : `player${crypto.randomInt(1000, 9999)}`;
}

async function generateUniqueUsername(base: string): Promise<string> {
  const candidate = sanitizeUsernameBase(base);
  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.username, candidate))
    .limit(1);
  if (existing.length === 0) return candidate;

  for (let i = 0; i < 6; i++) {
    const suffix = crypto.randomInt(100, 9999);
    const next = `${candidate.slice(0, 14)}${suffix}`;
    const check = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, next))
      .limit(1);
    if (check.length === 0) return next;
  }
  return `player_${crypto.randomBytes(4).toString('hex')}`;
}

export async function getOrCreateFirebaseUser(
  uid: string,
  email: string,
  displayName?: string
): Promise<AuthenticatedUser> {
  const normalizedEmail = email.toLowerCase().trim();
  const isOwner = normalizedEmail === OWNER_ADMIN_EMAIL.toLowerCase();

  // Check if user exists by uid or email
  const existing = await db
    .select()
    .from(users)
    .where(eq(users.uid, uid))
    .limit(1);

  if (existing.length > 0) {
    const u = existing[0];
    const nextRole = isOwner ? 'admin' : u.role;
    await db
      .update(users)
      .set({
        lastSeenAt: new Date(),
        updatedAt: new Date(),
        role: nextRole,
      })
      .where(eq(users.id, u.id));
    return {
      id: u.id,
      uid: u.uid,
      username: u.username,
      email: u.email,
      role: nextRole,
      status: u.status,
    };
  }

  // Check if a local user with the same email already exists — link uid
  const byEmail = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (byEmail.length > 0) {
    const u = byEmail[0];
    const nextRole = isOwner ? 'admin' : u.role;
    await db
      .update(users)
      .set({
        uid,
        role: nextRole,
        lastSeenAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(users.id, u.id));
    return {
      id: u.id,
      uid,
      username: u.username,
      email: u.email,
      role: nextRole,
      status: u.status,
    };
  }

  const baseName = displayName || normalizedEmail.split('@')[0] || 'player';
  const username = await generateUniqueUsername(baseName);

  const inserted = await db
    .insert(users)
    .values({
      uid,
      username,
      email: normalizedEmail,
      role: isOwner ? 'admin' : 'user',
      status: 'active',
      isVerified: true,
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email: normalizedEmail,
        lastSeenAt: new Date(),
      },
    })
    .returning();

  const created = inserted[0];

  await db
    .insert(userProfiles)
    .values({
      userId: created.id,
      displayName: displayName?.trim() || username,
      bio: 'Ready to compete on GAMEVERSE.',
      avatarUrl: '/src/assets/images/avatar_gamer_alpha_1796540957867.jpg',
    })
    .onConflictDoNothing({ target: userProfiles.userId });

  return {
    id: created.id,
    uid: created.uid,
    username: created.username,
    email: created.email,
    role: created.role,
    status: created.status,
  };
}

export async function verifyBearerToken(rawToken: string): Promise<AuthenticatedUser | null> {
  if (!rawToken) return null;

  // 1. Check local session token (`gv1.`)
  if (rawToken.startsWith('gv1.')) {
    const tokenHash = hashToken(rawToken);
    const now = new Date();
    const rows = await db
      .select({
        id: users.id,
        uid: users.uid,
        username: users.username,
        email: users.email,
        role: users.role,
        status: users.status,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(
        and(
          eq(sessions.tokenHash, tokenHash),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, now)
        )
      )
      .limit(1);

    if (rows.length === 0) return null;
    await db
      .update(users)
      .set({ lastSeenAt: new Date() })
      .where(eq(users.id, rows[0].id));
    return rows[0];
  }

  // 2. Verify Firebase ID token
  try {
    const decoded = await adminAuth.verifyIdToken(rawToken);
    const email = decoded.email || `${decoded.uid}@firebase.local`;
    const displayName =
      typeof decoded.name === 'string' ? decoded.name : undefined;
    return await getOrCreateFirebaseUser(decoded.uid, email, displayName);
  } catch {
    return null;
  }
}

export async function optionalAuth(
  req: AuthRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const user = await verifyBearerToken(token);
    if (user && user.status === 'active') {
      req.authUser = user;
    }
  }
  next();
}

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const token = authHeader.slice(7).trim();
  const user = await verifyBearerToken(token);
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return;
  }

  if (user.status !== 'active') {
    res.status(403).json({ error: 'This account has been suspended.' });
    return;
  }

  req.authUser = user;
  next();
}

export async function requireAdmin(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  await requireAuth(req, res, async () => {
    if (!req.authUser || req.authUser.role !== 'admin') {
      res.status(403).json({ error: 'Administrator privileges required.' });
      return;
    }
    next();
  });
}
