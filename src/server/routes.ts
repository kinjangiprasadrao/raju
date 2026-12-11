import crypto from 'crypto';
import { Router, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { and, desc, eq, gte, ilike, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { ensureCatalogSeeded } from '../db/seed.ts';
import {
  achievements,
  adminAuditLogs,
  challenges,
  coinTransactions,
  friendRequests,
  friendships,
  gameCategories,
  gameFavorites,
  gameScores,
  games,
  matches,
  matchPlayers,
  notifications,
  passwordResetTokens,
  platformSettings,
  reports,
  sessions,
  userAchievements,
  userChallenges,
  userProfiles,
  users,
  xpTransactions,
} from '../db/schema.ts';
import {
  type AuthRequest,
  createSessionToken,
  hashPassword,
  hashToken,
  optionalAuth,
  requireAdmin,
  requireAuth,
  revokeSessionToken,
  verifyPassword,
} from './auth.ts';
import {
  createMultiplayerRoom,
  getPublicRoomsList,
  isUserOnline,
} from './multiplayer.ts';
import { recordGameScoreAndRewards } from './rewards.ts';
import { calculateLevelFromXp, isMultiplayerGameSlug } from '../shared/gamesCatalog.ts';

export const apiRouter = Router();

// Ensure catalog seed exists before API requests touch catalog/settings tables
apiRouter.use(async (_req, _res, next) => {
  try {
    await ensureCatalogSeeded();
  } catch (err) {
    console.error('Seed middleware error:', err);
  }
  next();
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again later.' },
});

const scoreLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Score submission rate limit reached. Slow down slightly.' },
});

function handleRouteError(res: Response, error: unknown, fallbackMessage: string) {
  const detail = error instanceof Error ? error.message : String(error);
  console.error(`${fallbackMessage} (${detail})`);
  res.status(500).json({ error: fallbackMessage });
}

// Health check
apiRouter.get('/health', async (_req, res) => {
  try {
    await db.execute(sql`SELECT 1`);
    res.json({ status: 'ok', database: 'connected', timestamp: new Date().toISOString() });
  } catch {
    res.status(503).json({ status: 'degraded', database: 'unreachable' });
  }
});

// ==================== AUTH ROUTES ====================
const registerSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(20)
    .regex(/^[a-zA-Z0-9_]+$/, 'Username may only contain letters, numbers, and underscores.'),
  email: z.string().trim().email().max(120),
  password: z.string().min(8).max(128),
  displayName: z.string().trim().min(2).max(40).optional(),
});

apiRouter.post('/auth/register', authLimiter, async (req, res) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data.' });
      return;
    }

    const { username, email, password, displayName } = parsed.data;
    const normEmail = email.toLowerCase();
    const normUsername = username.toLowerCase();

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(or(eq(users.email, normEmail), eq(users.username, normUsername)))
      .limit(1);

    if (existing.length > 0) {
      res.status(409).json({ error: 'Username or email is already registered.' });
      return;
    }

    const passwordHash = await hashPassword(password);
    const uid = `local_${crypto.randomUUID()}`;

    const [created] = await db
      .insert(users)
      .values({
        uid,
        username: normUsername,
        email: normEmail,
        passwordHash,
        role: 'user',
        status: 'active',
        isVerified: true,
      })
      .returning();

    await db.insert(userProfiles).values({
      userId: created.id,
      displayName: displayName || username,
      bio: 'Ready to compete on GAMEVERSE.',
    });

    const token = await createSessionToken(created.id);
    res.status(201).json({
      token,
      user: {
        id: created.id,
        uid: created.uid,
        username: created.username,
        email: created.email,
        role: created.role,
      },
    });
  } catch (error) {
    handleRouteError(res, error, 'Registration failed.');
  }
});

const guestSchema = z.object({
  nickname: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .regex(/^[a-zA-Z0-9_ ]+$/, 'Nickname may only contain letters, numbers, spaces, and underscores.'),
});

apiRouter.post('/auth/guest', authLimiter, async (req, res) => {
  try {
    const parsed = guestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter a valid nickname (2-20 characters).' });
      return;
    }

    const displayName = parsed.data.nickname;
    const base = displayName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) || 'guest';
    const suffix = crypto.randomBytes(3).toString('hex');
    const username = `${base}_${suffix}`;
    const uid = `guest_${crypto.randomUUID()}`;
    const email = `${uid}@guest.gameverse.local`;

    const [created] = await db
      .insert(users)
      .values({
        uid,
        username,
        email,
        role: 'user',
        status: 'active',
        isVerified: false,
      })
      .returning();

    await db.insert(userProfiles).values({
      userId: created.id,
      displayName,
      bio: 'Guest competitor on GAMEVERSE.',
    });

    const token = await createSessionToken(created.id);
    res.status(201).json({
      token,
      user: {
        id: created.id,
        uid: created.uid,
        username: created.username,
        email: created.email,
        role: created.role,
      },
    });
  } catch (error) {
    handleRouteError(res, error, 'Could not start guest session.');
  }
});

const loginSchema = z.object({
  identifier: z.string().trim().min(3).max(120),
  password: z.string().min(1).max(128),
});

apiRouter.post('/auth/login', authLimiter, async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter your username/email and password.' });
      return;
    }

    const ident = parsed.data.identifier.toLowerCase();
    const rows = await db
      .select()
      .from(users)
      .where(or(eq(users.email, ident), eq(users.username, ident)))
      .limit(1);

    if (rows.length === 0) {
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    const user = rows[0];
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      res.status(429).json({
        error: 'Account temporarily locked due to repeated failed attempts. Try again in 15 minutes.',
      });
      return;
    }

    if (user.status !== 'active') {
      res.status(403).json({ error: 'This account has been suspended.' });
      return;
    }

    if (!user.passwordHash) {
      res.status(401).json({
        error: 'This account uses Google Sign-In. Please continue with Google.',
      });
      return;
    }

    const valid = await verifyPassword(parsed.data.password, user.passwordHash);
    if (!valid) {
      const nextFails = user.failedLoginAttempts + 1;
      const lockDate = nextFails >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null;
      await db
        .update(users)
        .set({
          failedLoginAttempts: nextFails,
          lockedUntil: lockDate,
        })
        .where(eq(users.id, user.id));

      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    await db
      .update(users)
      .set({
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastSeenAt: new Date(),
      })
      .where(eq(users.id, user.id));

    const token = await createSessionToken(user.id);
    res.json({
      token,
      user: {
        id: user.id,
        uid: user.uid,
        username: user.username,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    handleRouteError(res, error, 'Login failed.');
  }
});

apiRouter.post('/auth/logout', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer gv1.')) {
      await revokeSessionToken(authHeader.slice(7).trim());
    }
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error, 'Logout failed.');
  }
});

apiRouter.post('/auth/forgot-password', authLimiter, async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) {
      res.status(400).json({ error: 'Email is required.' });
      return;
    }
    const rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (rows.length > 0) {
      const rawToken = crypto.randomBytes(24).toString('hex');
      const tokenHash = hashToken(rawToken);
      await db.insert(passwordResetTokens).values({
        userId: rows[0].id,
        tokenHash,
        expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      });
    }
    res.json({
      ok: true,
      message:
        'If an account exists for that email, a password reset instruction has been issued.',
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to process password reset request.');
  }
});

apiRouter.post('/auth/reset-password', authLimiter, async (req, res) => {
  try {
    const token = String(req.body?.token || '').trim();
    const newPassword = String(req.body?.newPassword || '');
    if (!token || newPassword.length < 8) {
      res.status(400).json({ error: 'Valid reset token and 8+ character password required.' });
      return;
    }
    const tokenHash = hashToken(token);
    const rows = await db
      .select()
      .from(passwordResetTokens)
      .where(
        and(
          eq(passwordResetTokens.tokenHash, tokenHash),
          gte(passwordResetTokens.expiresAt, new Date())
        )
      )
      .limit(1);

    if (rows.length === 0 || rows[0].usedAt) {
      res.status(400).json({ error: 'Reset token is invalid or expired.' });
      return;
    }

    const passwordHash = await hashPassword(newPassword);
    await db
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(users.id, rows[0].userId));

    await db
      .update(passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(eq(passwordResetTokens.id, rows[0].id));

    await db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(eq(sessions.userId, rows[0].userId));

    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error, 'Failed to reset password.');
  }
});

apiRouter.post('/auth/change-password', requireAuth, async (req: AuthRequest, res) => {
  try {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, req.authUser!.id))
      .limit(1);

    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    if (user.passwordHash) {
      const ok = await verifyPassword(currentPassword, user.passwordHash);
      if (!ok) {
        res.status(401).json({ error: 'Current password is incorrect.' });
        return;
      }
    }

    const passwordHash = await hashPassword(newPassword);
    await db
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(users.id, user.id));

    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update password.');
  }
});

apiRouter.post('/auth/claim-admin', requireAuth, async (req: AuthRequest, res) => {
  try {
    const passcode = String(req.body?.passcode || '');
    const envPasscode = process.env.ADMIN_PASSCODE || '';

    if (envPasscode) {
      if (passcode !== envPasscode) {
        res.status(403).json({ error: 'Invalid admin passcode.' });
        return;
      }
    } else {
      const existingAdmins = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.role, 'admin'))
        .limit(1);
      if (existingAdmins.length > 0) {
        res.status(403).json({ error: 'An administrator already exists for this workspace.' });
        return;
      }
    }

    await db
      .update(users)
      .set({ role: 'admin', updatedAt: new Date() })
      .where(eq(users.id, req.authUser!.id));

    await db.insert(adminAuditLogs).values({
      adminUserId: req.authUser!.id,
      action: 'CLAIM_ADMIN',
      targetType: 'user',
      targetId: String(req.authUser!.id),
      details: 'Administrator role claimed',
    });

    res.json({ ok: true, role: 'admin' });
  } catch (error) {
    handleRouteError(res, error, 'Failed to verify admin access.');
  }
});

apiRouter.get('/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.authUser!.id;
    const [profile] = await db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1);

    const adminCheck = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.role, 'admin'))
      .limit(1);

    const xpInfo = calculateLevelFromXp(profile?.xp || 0);

    res.json({
      user: {
        ...req.authUser,
        hasAdminInSystem: adminCheck.length > 0,
      },
      profile: profile || null,
      xpProgress: xpInfo,
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to fetch current user.');
  }
});

apiRouter.delete('/auth/account', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db.delete(users).where(eq(users.id, req.authUser!.id));
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error, 'Failed to delete account.');
  }
});

// ==================== USERS & PROFILES ====================
apiRouter.get('/users/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [profile] = await db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, req.authUser!.id))
      .limit(1);
    res.json({ user: req.authUser, profile });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load profile.');
  }
});

const updateProfileSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(20)
    .regex(/^[a-zA-Z0-9_]+$/)
    .optional(),
  displayName: z.string().trim().min(2).max(40).optional(),
  bio: z.string().trim().max(240).optional(),
  avatarUrl: z.string().trim().max(300).optional(),
  country: z.string().trim().max(50).optional(),
  privacyPublic: z.boolean().optional(),
  notificationsEnabled: z.boolean().optional(),
  soundEnabled: z.boolean().optional(),
});

apiRouter.put('/users/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid profile update input.' });
      return;
    }

    const userId = req.authUser!.id;
    const data = parsed.data;

    if (data.username && data.username.toLowerCase() !== req.authUser!.username) {
      const nextU = data.username.toLowerCase();
      const taken = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.username, nextU), ne(users.id, userId)))
        .limit(1);
      if (taken.length > 0) {
        res.status(409).json({ error: 'That username is already taken.' });
        return;
      }
      await db
        .update(users)
        .set({ username: nextU, updatedAt: new Date() })
        .where(eq(users.id, userId));
    }

    // Validate avatarUrl to safe relative asset paths or https URLs
    let safeAvatar = data.avatarUrl;
    if (safeAvatar !== undefined) {
      if (
        !safeAvatar.startsWith('/src/assets/') &&
        !safeAvatar.startsWith('https://')
      ) {
        res.status(400).json({ error: 'Invalid avatar URL.' });
        return;
      }
    }

    const updateFields: Record<string, unknown> = { updatedAt: new Date() };
    if (data.displayName !== undefined) updateFields.displayName = data.displayName;
    if (data.bio !== undefined) updateFields.bio = data.bio;
    if (safeAvatar !== undefined) updateFields.avatarUrl = safeAvatar;
    if (data.country !== undefined) updateFields.country = data.country;
    if (data.privacyPublic !== undefined) updateFields.privacyPublic = data.privacyPublic;
    if (data.notificationsEnabled !== undefined)
      updateFields.notificationsEnabled = data.notificationsEnabled;
    if (data.soundEnabled !== undefined) updateFields.soundEnabled = data.soundEnabled;

    const [updated] = await db
      .update(userProfiles)
      .set(updateFields)
      .where(eq(userProfiles.userId, userId))
      .returning();

    res.json({ profile: updated });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update profile.');
  }
});

apiRouter.get('/users/search', requireAuth, async (req: AuthRequest, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const rows = await db
      .select({
        id: users.id,
        username: users.username,
        displayName: userProfiles.displayName,
        avatarUrl: userProfiles.avatarUrl,
        level: userProfiles.level,
        xp: userProfiles.xp,
        wins: userProfiles.wins,
        totalGamesPlayed: userProfiles.totalGamesPlayed,
        privacyPublic: userProfiles.privacyPublic,
      })
      .from(users)
      .innerJoin(userProfiles, eq(users.id, userProfiles.userId))
      .where(
        and(
          ne(users.id, req.authUser!.id),
          eq(users.status, 'active'),
          q
            ? or(
                ilike(users.username, `%${q}%`),
                ilike(userProfiles.displayName, `%${q}%`)
              )
            : sql`true`
        )
      )
      .limit(20);

    res.json({
      users: rows.map((u) => ({
        ...u,
        online: isUserOnline(u.id),
      })),
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to search users.');
  }
});

apiRouter.get('/users/:id/stats', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId)) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }

    const rows = await db
      .select({
        id: users.id,
        username: users.username,
        createdAt: users.createdAt,
        displayName: userProfiles.displayName,
        bio: userProfiles.bio,
        avatarUrl: userProfiles.avatarUrl,
        country: userProfiles.country,
        xp: userProfiles.xp,
        level: userProfiles.level,
        totalGamesPlayed: userProfiles.totalGamesPlayed,
        totalPlaytimeSec: userProfiles.totalPlaytimeSec,
        highestScore: userProfiles.highestScore,
        wins: userProfiles.wins,
        losses: userProfiles.losses,
        draws: userProfiles.draws,
        bestStreak: userProfiles.bestStreak,
        privacyPublic: userProfiles.privacyPublic,
      })
      .from(users)
      .innerJoin(userProfiles, eq(users.id, userProfiles.userId))
      .where(eq(users.id, targetId))
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ error: 'Player not found.' });
      return;
    }

    const player = rows[0];
    if (!player.privacyPublic && req.authUser?.id !== targetId) {
      res.json({
        player: {
          id: player.id,
          username: player.username,
          displayName: player.displayName,
          avatarUrl: player.avatarUrl,
          privacyPublic: false,
          online: isUserOnline(player.id),
        },
        recentScores: [],
        achievements: [],
      });
      return;
    }

    const recentScores = await db
      .select()
      .from(gameScores)
      .where(eq(gameScores.userId, targetId))
      .orderBy(desc(gameScores.createdAt))
      .limit(10);

    const unlocked = await db
      .select({
        slug: achievements.slug,
        title: achievements.title,
        description: achievements.description,
        iconName: achievements.iconName,
        unlockedAt: userAchievements.unlockedAt,
      })
      .from(userAchievements)
      .innerJoin(achievements, eq(userAchievements.achievementId, achievements.id))
      .where(eq(userAchievements.userId, targetId));

    res.json({
      player: { ...player, online: isUserOnline(player.id) },
      recentScores,
      achievements: unlocked,
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to fetch player stats.');
  }
});

// ==================== GAMES & CATALOG ====================
apiRouter.get('/games', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const category = String(req.query.category || '').trim();
    const search = String(req.query.search || '').trim();
    const sort = String(req.query.sort || 'featured');

    const allGames = await db
      .select()
      .from(games)
      .where(eq(games.isEnabled, true));

    let filtered = allGames;
    if (category && category !== 'all') {
      filtered = filtered.filter((g) => g.categorySlug === category);
    }
    if (search) {
      const q = search.toLowerCase();
      filtered = filtered.filter(
        (g) =>
          g.title.toLowerCase().includes(q) ||
          g.description.toLowerCase().includes(q) ||
          g.categorySlug.toLowerCase().includes(q)
      );
    }

    if (sort === 'popular') {
      filtered.sort((a, b) => b.playCount - a.playCount || a.sortOrder - b.sortOrder);
    } else if (sort === 'name') {
      filtered.sort((a, b) => a.title.localeCompare(b.title));
    } else {
      filtered.sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured) || a.sortOrder - b.sortOrder);
    }

    let favoriteSlugs: string[] = [];
    if (req.authUser) {
      const favRows = await db
        .select({ gameSlug: gameFavorites.gameSlug })
        .from(gameFavorites)
        .where(eq(gameFavorites.userId, req.authUser.id));
      favoriteSlugs = favRows.map((f) => f.gameSlug);
    }

    res.json({
      games: filtered.map((g) => ({
        ...g,
        isFavorite: favoriteSlugs.includes(g.slug),
      })),
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to fetch games.');
  }
});

apiRouter.get('/games/categories', async (_req, res) => {
  try {
    const cats = await db
      .select()
      .from(gameCategories)
      .orderBy(gameCategories.sortOrder);
    res.json({ categories: cats });
  } catch (error) {
    handleRouteError(res, error, 'Failed to fetch game categories.');
  }
});

apiRouter.get('/games/recent', requireAuth, async (req: AuthRequest, res) => {
  try {
    const recent = await db
      .select({
        gameSlug: gameScores.gameSlug,
        lastPlayed: sql<string>`MAX(${gameScores.createdAt})`,
        bestScore: sql<number>`MAX(${gameScores.score})::int`,
      })
      .from(gameScores)
      .where(eq(gameScores.userId, req.authUser!.id))
      .groupBy(gameScores.gameSlug)
      .orderBy(sql`MAX(${gameScores.createdAt}) DESC`)
      .limit(6);

    res.json({ recent });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load recently played games.');
  }
});

apiRouter.get('/games/:slug', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const slug = req.params.slug;
    const [game] = await db
      .select()
      .from(games)
      .where(eq(games.slug, slug))
      .limit(1);

    if (!game || !game.isEnabled) {
      res.status(404).json({ error: 'Game not found.' });
      return;
    }

    const topScores = await db
      .select({
        score: gameScores.score,
        username: users.username,
        displayName: userProfiles.displayName,
        avatarUrl: userProfiles.avatarUrl,
        createdAt: gameScores.createdAt,
      })
      .from(gameScores)
      .innerJoin(users, eq(gameScores.userId, users.id))
      .innerJoin(userProfiles, eq(users.id, userProfiles.userId))
      .where(and(eq(gameScores.gameSlug, slug), eq(gameScores.isFlagged, false)))
      .orderBy(desc(gameScores.score))
      .limit(10);

    let personalBest = 0;
    let isFavorite = false;
    if (req.authUser) {
      const pbRows = await db
        .select({ best: sql<number>`COALESCE(MAX(${gameScores.score}), 0)::int` })
        .from(gameScores)
        .where(
          and(
            eq(gameScores.userId, req.authUser.id),
            eq(gameScores.gameSlug, slug),
            eq(gameScores.isFlagged, false)
          )
        );
      personalBest = pbRows[0]?.best ?? 0;

      const fav = await db
        .select({ id: gameFavorites.id })
        .from(gameFavorites)
        .where(
          and(
            eq(gameFavorites.userId, req.authUser.id),
            eq(gameFavorites.gameSlug, slug)
          )
        )
        .limit(1);
      isFavorite = fav.length > 0;
    }

    res.json({
      game: { ...game, isFavorite },
      personalBest,
      topScores,
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to fetch game details.');
  }
});

apiRouter.post('/games/:slug/favorite', requireAuth, async (req: AuthRequest, res) => {
  try {
    const slug = req.params.slug;
    const userId = req.authUser!.id;
    const existing = await db
      .select()
      .from(gameFavorites)
      .where(and(eq(gameFavorites.userId, userId), eq(gameFavorites.gameSlug, slug)))
      .limit(1);

    if (existing.length > 0) {
      await db.delete(gameFavorites).where(eq(gameFavorites.id, existing[0].id));
      res.json({ isFavorite: false });
    } else {
      await db.insert(gameFavorites).values({ userId, gameSlug: slug });
      res.json({ isFavorite: true });
    }
  } catch (error) {
    handleRouteError(res, error, 'Failed to toggle favorite.');
  }
});

// ==================== SCORES & LEADERBOARDS ====================
const submitScoreSchema = z.object({
  gameSlug: z.string().min(1).max(60),
  score: z.number().int().min(0).max(500000),
  durationSec: z.number().int().min(1).max(86400),
  difficulty: z.string().max(30).default('Medium'),
  outcome: z.enum(['win', 'loss', 'draw', 'completed']),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

apiRouter.post('/scores', requireAuth, scoreLimiter, async (req: AuthRequest, res) => {
  try {
    const parsed = submitScoreSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid score payload.' });
      return;
    }

    const result = await recordGameScoreAndRewards({
      userId: req.authUser!.id,
      ...parsed.data,
    });

    res.status(201).json(result);
  } catch (error) {
    handleRouteError(res, error, 'Failed to submit game score.');
  }
});

apiRouter.get('/scores/leaderboard', async (req, res) => {
  try {
    const gameSlug = String(req.query.game || 'all');
    const period = String(req.query.period || 'all'); // all | weekly | monthly

    let cutoffDate: Date | null = null;
    if (period === 'weekly') {
      cutoffDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    } else if (period === 'monthly') {
      cutoffDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    }

    if (gameSlug !== 'all') {
      const conditions = [
        eq(gameScores.gameSlug, gameSlug),
        eq(gameScores.isFlagged, false),
        eq(users.status, 'active'),
      ];
      if (cutoffDate) conditions.push(gte(gameScores.createdAt, cutoffDate));

      const rows = await db
        .select({
          userId: users.id,
          username: users.username,
          displayName: userProfiles.displayName,
          avatarUrl: userProfiles.avatarUrl,
          level: userProfiles.level,
          bestScore: sql<number>`MAX(${gameScores.score})::int`,
          gamesPlayed: sql<number>`COUNT(*)::int`,
          wins: sql<number>`SUM(CASE WHEN ${gameScores.outcome} = 'win' THEN 1 ELSE 0 END)::int`,
        })
        .from(gameScores)
        .innerJoin(users, eq(gameScores.userId, users.id))
        .innerJoin(userProfiles, eq(users.id, userProfiles.userId))
        .where(and(...conditions))
        .groupBy(
          users.id,
          users.username,
          userProfiles.displayName,
          userProfiles.avatarUrl,
          userProfiles.level
        )
        .orderBy(sql`MAX(${gameScores.score}) DESC`)
        .limit(50);

      res.json({
        entries: rows.map((r, idx) => ({
          rank: idx + 1,
          userId: r.userId,
          username: r.username,
          displayName: r.displayName,
          avatarUrl: r.avatarUrl,
          level: r.level,
          points: r.bestScore,
          gamesPlayed: r.gamesPlayed,
          winRate: r.gamesPlayed > 0 ? Math.round((r.wins / r.gamesPlayed) * 100) : 0,
        })),
      });
      return;
    }

    // Global rankings
    if (cutoffDate) {
      const rows = await db
        .select({
          userId: users.id,
          username: users.username,
          displayName: userProfiles.displayName,
          avatarUrl: userProfiles.avatarUrl,
          level: userProfiles.level,
          points: sql<number>`COALESCE(SUM(${gameScores.score}), 0)::int`,
          gamesPlayed: sql<number>`COUNT(*)::int`,
          wins: sql<number>`SUM(CASE WHEN ${gameScores.outcome} = 'win' THEN 1 ELSE 0 END)::int`,
        })
        .from(gameScores)
        .innerJoin(users, eq(gameScores.userId, users.id))
        .innerJoin(userProfiles, eq(users.id, userProfiles.userId))
        .where(
          and(
            eq(gameScores.isFlagged, false),
            eq(users.status, 'active'),
            gte(gameScores.createdAt, cutoffDate)
          )
        )
        .groupBy(
          users.id,
          users.username,
          userProfiles.displayName,
          userProfiles.avatarUrl,
          userProfiles.level
        )
        .orderBy(sql`SUM(${gameScores.score}) DESC`)
        .limit(50);

      res.json({
        entries: rows.map((r, idx) => ({
          rank: idx + 1,
          userId: r.userId,
          username: r.username,
          displayName: r.displayName,
          avatarUrl: r.avatarUrl,
          level: r.level,
          points: r.points,
          gamesPlayed: r.gamesPlayed,
          winRate: r.gamesPlayed > 0 ? Math.round((r.wins / r.gamesPlayed) * 100) : 0,
        })),
      });
      return;
    }

    const globalRows = await db
      .select({
        userId: users.id,
        username: users.username,
        displayName: userProfiles.displayName,
        avatarUrl: userProfiles.avatarUrl,
        level: userProfiles.level,
        xp: userProfiles.xp,
        wins: userProfiles.wins,
        gamesPlayed: userProfiles.totalGamesPlayed,
      })
      .from(users)
      .innerJoin(userProfiles, eq(users.id, userProfiles.userId))
      .where(eq(users.status, 'active'))
      .orderBy(desc(userProfiles.xp), desc(userProfiles.wins))
      .limit(50);

    res.json({
      entries: globalRows.map((r, idx) => ({
        rank: idx + 1,
        userId: r.userId,
        username: r.username,
        displayName: r.displayName,
        avatarUrl: r.avatarUrl,
        level: r.level,
        points: r.xp,
        gamesPlayed: r.gamesPlayed,
        winRate: r.gamesPlayed > 0 ? Math.round((r.wins / r.gamesPlayed) * 100) : 0,
      })),
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to fetch leaderboard.');
  }
});

apiRouter.get('/scores/history', requireAuth, async (req: AuthRequest, res) => {
  try {
    const history = await db
      .select()
      .from(gameScores)
      .where(eq(gameScores.userId, req.authUser!.id))
      .orderBy(desc(gameScores.createdAt))
      .limit(40);

    const xpLogs = await db
      .select()
      .from(xpTransactions)
      .where(eq(xpTransactions.userId, req.authUser!.id))
      .orderBy(desc(xpTransactions.createdAt))
      .limit(20);

    const coinLogs = await db
      .select()
      .from(coinTransactions)
      .where(eq(coinTransactions.userId, req.authUser!.id))
      .orderBy(desc(coinTransactions.createdAt))
      .limit(20);

    res.json({ history, xpLogs, coinLogs });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load score history.');
  }
});

apiRouter.post('/scores/report', requireAuth, async (req: AuthRequest, res) => {
  try {
    const reason = String(req.body?.reason || '').trim().slice(0, 300);
    if (!reason) {
      res.status(400).json({ error: 'Report reason is required.' });
      return;
    }
    await db.insert(reports).values({
      reporterId: req.authUser!.id,
      targetUserId: req.body?.targetUserId ? Number(req.body.targetUserId) : null,
      gameSlug: req.body?.gameSlug ? String(req.body.gameSlug) : null,
      scoreId: req.body?.scoreId ? Number(req.body.scoreId) : null,
      reason,
    });
    res.status(201).json({ ok: true });
  } catch (error) {
    handleRouteError(res, error, 'Failed to submit report.');
  }
});

// ==================== FRIENDS & SOCIAL ====================
apiRouter.get('/friends', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.authUser!.id;

    const friendRows = await db
      .select({
        id: users.id,
        username: users.username,
        displayName: userProfiles.displayName,
        avatarUrl: userProfiles.avatarUrl,
        level: userProfiles.level,
        xp: userProfiles.xp,
        wins: userProfiles.wins,
        totalGamesPlayed: userProfiles.totalGamesPlayed,
      })
      .from(friendships)
      .innerJoin(users, eq(friendships.friendId, users.id))
      .innerJoin(userProfiles, eq(users.id, userProfiles.userId))
      .where(eq(friendships.userId, uid));

    const incomingRequests = await db
      .select({
        requestId: friendRequests.id,
        senderId: users.id,
        username: users.username,
        displayName: userProfiles.displayName,
        avatarUrl: userProfiles.avatarUrl,
        level: userProfiles.level,
        createdAt: friendRequests.createdAt,
      })
      .from(friendRequests)
      .innerJoin(users, eq(friendRequests.senderId, users.id))
      .innerJoin(userProfiles, eq(users.id, userProfiles.userId))
      .where(
        and(eq(friendRequests.receiverId, uid), eq(friendRequests.status, 'pending'))
      );

    const outgoingRequests = await db
      .select({
        requestId: friendRequests.id,
        receiverId: users.id,
        username: users.username,
        displayName: userProfiles.displayName,
        createdAt: friendRequests.createdAt,
      })
      .from(friendRequests)
      .innerJoin(users, eq(friendRequests.receiverId, users.id))
      .innerJoin(userProfiles, eq(users.id, userProfiles.userId))
      .where(
        and(eq(friendRequests.senderId, uid), eq(friendRequests.status, 'pending'))
      );

    // Recent activity from friends
    const friendIds = friendRows.map((f) => f.id);
    let friendActivity: {
      username: string;
      displayName: string;
      gameSlug: string;
      score: number;
      outcome: string;
      createdAt: Date;
    }[] = [];

    if (friendIds.length > 0) {
      friendActivity = await db
        .select({
          username: users.username,
          displayName: userProfiles.displayName,
          gameSlug: gameScores.gameSlug,
          score: gameScores.score,
          outcome: gameScores.outcome,
          createdAt: gameScores.createdAt,
        })
        .from(gameScores)
        .innerJoin(users, eq(gameScores.userId, users.id))
        .innerJoin(userProfiles, eq(users.id, userProfiles.userId))
        .innerJoin(
          friendships,
          and(eq(friendships.userId, uid), eq(friendships.friendId, users.id))
        )
        .orderBy(desc(gameScores.createdAt))
        .limit(12);
    }

    res.json({
      friends: friendRows.map((f) => ({ ...f, online: isUserOnline(f.id) })),
      incomingRequests,
      outgoingRequests,
      friendActivity,
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to fetch friends list.');
  }
});

apiRouter.post('/friends/request', requireAuth, async (req: AuthRequest, res) => {
  try {
    const senderId = req.authUser!.id;
    const receiverId = Number(req.body?.userId);
    if (!Number.isInteger(receiverId) || receiverId === senderId) {
      res.status(400).json({ error: 'Invalid target player.' });
      return;
    }

    const existingFriend = await db
      .select()
      .from(friendships)
      .where(and(eq(friendships.userId, senderId), eq(friendships.friendId, receiverId)))
      .limit(1);
    if (existingFriend.length > 0) {
      res.status(409).json({ error: 'You are already friends with this player.' });
      return;
    }

    const existingReq = await db
      .select()
      .from(friendRequests)
      .where(
        and(
          eq(friendRequests.senderId, senderId),
          eq(friendRequests.receiverId, receiverId),
          eq(friendRequests.status, 'pending')
        )
      )
      .limit(1);
    if (existingReq.length > 0) {
      res.status(409).json({ error: 'Friend request already sent.' });
      return;
    }

    await db
      .insert(friendRequests)
      .values({ senderId, receiverId, status: 'pending' })
      .onConflictDoUpdate({
        target: [friendRequests.senderId, friendRequests.receiverId],
        set: { status: 'pending', updatedAt: new Date() },
      });

    await db.insert(notifications).values({
      userId: receiverId,
      type: 'friend',
      title: 'New Friend Request',
      message: `${req.authUser!.username} sent you a friend request.`,
      link: '/friends',
    });

    res.status(201).json({ ok: true });
  } catch (error) {
    handleRouteError(res, error, 'Failed to send friend request.');
  }
});

apiRouter.post('/friends/accept', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.authUser!.id;
    const requestId = Number(req.body?.requestId);

    const [reqRow] = await db
      .select()
      .from(friendRequests)
      .where(and(eq(friendRequests.id, requestId), eq(friendRequests.receiverId, uid)))
      .limit(1);

    if (!reqRow || reqRow.status !== 'pending') {
      res.status(404).json({ error: 'Friend request not found.' });
      return;
    }

    await db
      .update(friendRequests)
      .set({ status: 'accepted', updatedAt: new Date() })
      .where(eq(friendRequests.id, requestId));

    await db
      .insert(friendships)
      .values([
        { userId: reqRow.senderId, friendId: reqRow.receiverId },
        { userId: reqRow.receiverId, friendId: reqRow.senderId },
      ])
      .onConflictDoNothing();

    await db.insert(notifications).values({
      userId: reqRow.senderId,
      type: 'friend',
      title: 'Friend Request Accepted',
      message: `${req.authUser!.username} accepted your friend request.`,
      link: '/friends',
    });

    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error, 'Failed to accept friend request.');
  }
});

apiRouter.post('/friends/reject', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.authUser!.id;
    const requestId = Number(req.body?.requestId);
    await db
      .update(friendRequests)
      .set({ status: 'rejected', updatedAt: new Date() })
      .where(and(eq(friendRequests.id, requestId), eq(friendRequests.receiverId, uid)));
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error, 'Failed to reject friend request.');
  }
});

apiRouter.delete('/friends/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.authUser!.id;
    const friendId = Number(req.params.id);
    await db
      .delete(friendships)
      .where(
        or(
          and(eq(friendships.userId, uid), eq(friendships.friendId, friendId)),
          and(eq(friendships.userId, friendId), eq(friendships.friendId, uid))
        )
      );
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error, 'Failed to remove friend.');
  }
});

// ==================== MULTIPLAYER REST HELPERS ====================
apiRouter.get('/matches/rooms', (_req, res) => {
  res.json({ rooms: getPublicRoomsList() });
});

apiRouter.post('/matches/create', requireAuth, async (req: AuthRequest, res) => {
  try {
    const gameSlug = String(req.body?.gameSlug || '');
    if (!isMultiplayerGameSlug(gameSlug)) {
      res.status(400).json({ error: 'Selected game is unavailable for multiplayer.' });
      return;
    }
    const room = await createMultiplayerRoom(gameSlug, req.authUser!);
    res.status(201).json({ code: room.code, gameSlug: room.gameSlug });
  } catch (error) {
    handleRouteError(res, error, 'Failed to create match room.');
  }
});

apiRouter.get('/matches/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const matchId = Number(req.params.id);
    const [match] = await db
      .select()
      .from(matches)
      .where(eq(matches.id, matchId))
      .limit(1);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const players = await db
      .select({
        userId: matchPlayers.userId,
        username: users.username,
        slot: matchPlayers.slot,
        score: matchPlayers.score,
        outcome: matchPlayers.outcome,
      })
      .from(matchPlayers)
      .innerJoin(users, eq(matchPlayers.userId, users.id))
      .where(eq(matchPlayers.matchId, matchId));
    res.json({ match, players });
  } catch (error) {
    handleRouteError(res, error, 'Failed to fetch match details.');
  }
});

// ==================== ACHIEVEMENTS, CHALLENGES, NOTIFICATIONS & HOME STATS ====================
apiRouter.get('/achievements', async (_req, res) => {
  try {
    const list = await db.select().from(achievements);
    res.json({ achievements: list });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load achievements.');
  }
});

apiRouter.get('/users/achievements', requireAuth, async (req: AuthRequest, res) => {
  try {
    const all = await db.select().from(achievements);
    const unlocked = await db
      .select()
      .from(userAchievements)
      .where(eq(userAchievements.userId, req.authUser!.id));
    const unlockedMap = new Map(unlocked.map((u) => [u.achievementId, u.unlockedAt]));
    res.json({
      achievements: all.map((a) => ({
        ...a,
        unlocked: unlockedMap.has(a.id),
        unlockedAt: unlockedMap.get(a.id) || null,
      })),
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load user achievements.');
  }
});

apiRouter.get('/challenges', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const active = await db
      .select()
      .from(challenges)
      .where(eq(challenges.isActive, true));

    if (!req.authUser) {
      res.json({
        challenges: active.map((c) => ({ ...c, progress: 0, completed: false })),
      });
      return;
    }

    const userRows = await db
      .select()
      .from(userChallenges)
      .where(eq(userChallenges.userId, req.authUser.id));
    const map = new Map(userRows.map((u) => [u.challengeId, u]));

    res.json({
      challenges: active.map((c) => ({
        ...c,
        progress: map.get(c.id)?.progress ?? 0,
        completed: map.get(c.id)?.completed ?? false,
      })),
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to fetch challenges.');
  }
});

apiRouter.get('/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const list = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.authUser!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(20);
    res.json({ notifications: list });
  } catch (error) {
    handleRouteError(res, error, 'Failed to fetch notifications.');
  }
});

apiRouter.post('/notifications/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, req.authUser!.id));
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error, 'Failed to mark notifications read.');
  }
});

apiRouter.get('/platform/summary', async (_req, res) => {
  try {
    const [playerCount] = await db
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(users);
    const [scoreCount] = await db
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(gameScores);
    const [matchCount] = await db
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(matches);
    const [gameCount] = await db
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(games)
      .where(eq(games.isEnabled, true));

    const settingsRows = await db.select().from(platformSettings);
    const settings: Record<string, string> = {};
    for (const s of settingsRows) settings[s.key] = s.value;

    const topPlayers = await db
      .select({
        userId: users.id,
        username: users.username,
        displayName: userProfiles.displayName,
        avatarUrl: userProfiles.avatarUrl,
        xp: userProfiles.xp,
        level: userProfiles.level,
        wins: userProfiles.wins,
      })
      .from(users)
      .innerJoin(userProfiles, eq(users.id, userProfiles.userId))
      .where(eq(users.status, 'active'))
      .orderBy(desc(userProfiles.xp))
      .limit(5);

    res.json({
      stats: {
        totalPlayers: playerCount?.count ?? 0,
        totalPlays: scoreCount?.count ?? 0,
        totalMatches: matchCount?.count ?? 0,
        activeGames: gameCount?.count ?? 10,
      },
      settings,
      topPlayers,
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to fetch platform summary.');
  }
});

// ==================== ADMIN DASHBOARD API ====================
apiRouter.get('/admin/dashboard', requireAdmin, async (_req, res) => {
  try {
    const [userStats] = await db
      .select({
        total: sql<number>`COUNT(*)::int`,
        active: sql<number>`SUM(CASE WHEN ${users.status} = 'active' THEN 1 ELSE 0 END)::int`,
      })
      .from(users);
    const [scoreStats] = await db
      .select({
        total: sql<number>`COUNT(*)::int`,
        flagged: sql<number>`SUM(CASE WHEN ${gameScores.isFlagged} = true THEN 1 ELSE 0 END)::int`,
      })
      .from(gameScores);
    const [matchStats] = await db
      .select({ total: sql<number>`COUNT(*)::int` })
      .from(matches);

    const popularGames = await db
      .select()
      .from(games)
      .orderBy(desc(games.playCount))
      .limit(10);

    const recentScores = await db
      .select({
        id: gameScores.id,
        gameSlug: gameScores.gameSlug,
        score: gameScores.score,
        outcome: gameScores.outcome,
        isFlagged: gameScores.isFlagged,
        createdAt: gameScores.createdAt,
        username: users.username,
      })
      .from(gameScores)
      .innerJoin(users, eq(gameScores.userId, users.id))
      .orderBy(desc(gameScores.createdAt))
      .limit(20);

    const openReports = await db
      .select()
      .from(reports)
      .orderBy(desc(reports.createdAt))
      .limit(25);

    res.json({
      overview: {
        totalUsers: userStats?.total ?? 0,
        activeUsers: userStats?.active ?? 0,
        totalGamesPlayed: scoreStats?.total ?? 0,
        flaggedScores: scoreStats?.flagged ?? 0,
        totalMatches: matchStats?.total ?? 0,
      },
      popularGames,
      recentScores,
      openReports,
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load admin overview.');
  }
});

apiRouter.get('/admin/users', requireAdmin, async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const rows = await db
      .select({
        id: users.id,
        username: users.username,
        email: users.email,
        role: users.role,
        status: users.status,
        createdAt: users.createdAt,
        level: userProfiles.level,
        xp: userProfiles.xp,
        coins: userProfiles.coins,
        totalGamesPlayed: userProfiles.totalGamesPlayed,
      })
      .from(users)
      .leftJoin(userProfiles, eq(users.id, userProfiles.userId))
      .where(
        q
          ? or(ilike(users.username, `%${q}%`), ilike(users.email, `%${q}%`))
          : sql`true`
      )
      .orderBy(desc(users.createdAt))
      .limit(100);

    res.json({ users: rows });
  } catch (error) {
    handleRouteError(res, error, 'Failed to list users.');
  }
});

apiRouter.patch('/admin/users/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const targetId = Number(req.params.id);
    const status = req.body?.status;
    const role = req.body?.role;

    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (status === 'active' || status === 'suspended') updates.status = status;
    if (role === 'user' || role === 'admin') updates.role = role;

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, targetId))
      .returning();

    await db.insert(adminAuditLogs).values({
      adminUserId: req.authUser!.id,
      action: 'UPDATE_USER',
      targetType: 'user',
      targetId: String(targetId),
      details: JSON.stringify(updates),
    });

    res.json({ user: updated });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update user.');
  }
});

apiRouter.get('/admin/games', requireAdmin, async (_req, res) => {
  try {
    const list = await db.select().from(games).orderBy(games.sortOrder);
    res.json({ games: list });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load games for admin.');
  }
});

apiRouter.patch('/admin/games/:slug', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const slug = req.params.slug;
    const updates: Record<string, unknown> = {};
    if (typeof req.body?.isEnabled === 'boolean') updates.isEnabled = req.body.isEnabled;
    if (typeof req.body?.isFeatured === 'boolean') updates.isFeatured = req.body.isFeatured;
    if (typeof req.body?.difficulty === 'string') updates.difficulty = req.body.difficulty;
    if (typeof req.body?.title === 'string') updates.title = req.body.title.trim();
    if (typeof req.body?.tagline === 'string') updates.tagline = req.body.tagline.trim();

    const [updated] = await db
      .update(games)
      .set(updates)
      .where(eq(games.slug, slug))
      .returning();

    await db.insert(adminAuditLogs).values({
      adminUserId: req.authUser!.id,
      action: 'UPDATE_GAME',
      targetType: 'game',
      targetId: slug,
      details: JSON.stringify(updates),
    });

    res.json({ game: updated });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update game settings.');
  }
});

apiRouter.get('/admin/matches', requireAdmin, async (_req, res) => {
  try {
    const list = await db
      .select()
      .from(matches)
      .orderBy(desc(matches.createdAt))
      .limit(50);
    res.json({ matches: list });
  } catch (error) {
    handleRouteError(res, error, 'Failed to fetch matches.');
  }
});

apiRouter.patch('/admin/scores/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const scoreId = Number(req.params.id);
    const isFlagged = Boolean(req.body?.isFlagged);
    await db
      .update(gameScores)
      .set({ isFlagged })
      .where(eq(gameScores.id, scoreId));

    await db.insert(adminAuditLogs).values({
      adminUserId: req.authUser!.id,
      action: isFlagged ? 'FLAG_SCORE' : 'APPROVE_SCORE',
      targetType: 'score',
      targetId: String(scoreId),
      details: `Flagged set to ${isFlagged}`,
    });

    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update score flag.');
  }
});

apiRouter.patch('/admin/reports/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const reportId = Number(req.params.id);
    const status = req.body?.status;
    if (status !== 'resolved' && status !== 'dismissed' && status !== 'open') {
      res.status(400).json({ error: 'Invalid report status.' });
      return;
    }

    await db
      .update(reports)
      .set({ status, reviewedBy: req.authUser!.id })
      .where(eq(reports.id, reportId));

    await db.insert(adminAuditLogs).values({
      adminUserId: req.authUser!.id,
      action: 'REVIEW_REPORT',
      targetType: 'report',
      targetId: String(reportId),
      details: `Status -> ${status}`,
    });

    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update report.');
  }
});

apiRouter.get('/admin/settings', requireAdmin, async (_req, res) => {
  try {
    const rows = await db.select().from(platformSettings);
    const logs = await db
      .select({
        id: adminAuditLogs.id,
        action: adminAuditLogs.action,
        targetType: adminAuditLogs.targetType,
        targetId: adminAuditLogs.targetId,
        details: adminAuditLogs.details,
        createdAt: adminAuditLogs.createdAt,
        adminUsername: users.username,
      })
      .from(adminAuditLogs)
      .innerJoin(users, eq(adminAuditLogs.adminUserId, users.id))
      .orderBy(desc(adminAuditLogs.createdAt))
      .limit(30);

    res.json({ settings: rows, auditLogs: logs });
  } catch (error) {
    handleRouteError(res, error, 'Failed to fetch platform settings.');
  }
});

apiRouter.put('/admin/settings', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const updates = req.body?.settings as Record<string, string> | undefined;
    if (!updates || typeof updates !== 'object') {
      res.status(400).json({ error: 'Settings object required.' });
      return;
    }

    for (const [key, value] of Object.entries(updates)) {
      await db
        .insert(platformSettings)
        .values({ key, value: String(value), updatedAt: new Date() })
        .onConflictDoUpdate({
          target: platformSettings.key,
          set: { value: String(value), updatedAt: new Date() },
        });
    }

    await db.insert(adminAuditLogs).values({
      adminUserId: req.authUser!.id,
      action: 'UPDATE_PLATFORM_SETTINGS',
      targetType: 'settings',
      targetId: 'global',
      details: Object.keys(updates).join(', '),
    });

    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error, 'Failed to save platform settings.');
  }
});
