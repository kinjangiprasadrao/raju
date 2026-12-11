import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. users
export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    username: text('username').notNull().unique(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash'),
    role: text('role').notNull().default('user'), // 'user' | 'admin'
    status: text('status').notNull().default('active'), // 'active' | 'suspended'
    isVerified: boolean('is_verified').notNull().default(true),
    failedLoginAttempts: integer('failed_login_attempts').notNull().default(0),
    lockedUntil: timestamp('locked_until'),
    lastSeenAt: timestamp('last_seen_at').defaultNow(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('users_email_idx').on(t.email), index('users_username_idx').on(t.username)]
);

// 2. user_profiles
export const userProfiles = pgTable('user_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  displayName: text('display_name').notNull(),
  bio: text('bio').notNull().default(''),
  avatarUrl: text('avatar_url')
    .notNull()
    .default('/src/assets/images/avatar_gamer_alpha_1796540957867.jpg'),
  country: text('country').notNull().default('Global'),
  xp: integer('xp').notNull().default(0),
  level: integer('level').notNull().default(1),
  coins: integer('coins').notNull().default(100),
  totalGamesPlayed: integer('total_games_played').notNull().default(0),
  totalPlaytimeSec: integer('total_playtime_sec').notNull().default(0),
  highestScore: integer('highest_score').notNull().default(0),
  wins: integer('wins').notNull().default(0),
  losses: integer('losses').notNull().default(0),
  draws: integer('draws').notNull().default(0),
  winStreak: integer('win_streak').notNull().default(0),
  bestStreak: integer('best_streak').notNull().default(0),
  privacyPublic: boolean('privacy_public').notNull().default(true),
  notificationsEnabled: boolean('notifications_enabled').notNull().default(true),
  soundEnabled: boolean('sound_enabled').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 3. sessions
export const sessions = pgTable(
  'sessions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at').notNull(),
    revokedAt: timestamp('revoked_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)]
);

// 4. password_reset_tokens
export const passwordResetTokens = pgTable('password_reset_tokens', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 5. game_categories
export const gameCategories = pgTable('game_categories', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  sortOrder: integer('sort_order').notNull().default(0),
});

// 6. games
export const games = pgTable('games', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  tagline: text('tagline').notNull().default(''),
  description: text('description').notNull(),
  instructions: text('instructions').notNull(),
  controls: text('controls').notNull(),
  categorySlug: text('category_slug').notNull(),
  difficulty: text('difficulty').notNull().default('Medium'), // Easy | Medium | Hard
  isMultiplayer: boolean('is_multiplayer').notNull().default(false),
  minPlayers: integer('min_players').notNull().default(1),
  maxPlayers: integer('max_players').notNull().default(1),
  thumbnailUrl: text('thumbnail_url').notNull(),
  isFeatured: boolean('is_featured').notNull().default(false),
  isEnabled: boolean('is_enabled').notNull().default(true),
  playCount: integer('play_count').notNull().default(0),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 7. game_favorites
export const gameFavorites = pgTable(
  'game_favorites',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    gameSlug: text('game_slug').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('game_favorites_user_slug_uidx').on(t.userId, t.gameSlug)]
);

// 8. game_scores
export const gameScores = pgTable(
  'game_scores',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    gameSlug: text('game_slug').notNull(),
    score: integer('score').notNull(),
    durationSec: integer('duration_sec').notNull().default(0),
    difficulty: text('difficulty').notNull().default('Medium'),
    outcome: text('outcome').notNull().default('completed'), // win | loss | draw | completed
    isFlagged: boolean('is_flagged').notNull().default(false),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    index('game_scores_game_score_idx').on(t.gameSlug, t.score),
    index('game_scores_user_idx').on(t.userId),
    index('game_scores_created_idx').on(t.createdAt),
  ]
);

// 9. matches
export const matches = pgTable(
  'matches',
  {
    id: serial('id').primaryKey(),
    roomCode: text('room_code'),
    gameSlug: text('game_slug').notNull(),
    mode: text('mode').notNull().default('online'), // solo | local | online
    status: text('status').notNull().default('waiting'), // waiting | ready | playing | completed | abandoned
    winnerUserId: integer('winner_user_id').references(() => users.id, { onDelete: 'set null' }),
    resultSummary: text('result_summary').notNull().default(''),
    startedAt: timestamp('started_at'),
    endedAt: timestamp('ended_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('matches_game_idx').on(t.gameSlug), index('matches_room_idx').on(t.roomCode)]
);

// 10. match_players
export const matchPlayers = pgTable(
  'match_players',
  {
    id: serial('id').primaryKey(),
    matchId: integer('match_id')
      .references(() => matches.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    slot: integer('slot').notNull().default(1),
    score: integer('score').notNull().default(0),
    outcome: text('outcome').notNull().default('pending'),
    isReady: boolean('is_ready').notNull().default(false),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('match_players_match_user_uidx').on(t.matchId, t.userId)]
);

// 11. multiplayer_rooms
export const multiplayerRooms = pgTable(
  'multiplayer_rooms',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull().unique(),
    gameSlug: text('game_slug').notNull(),
    hostUserId: integer('host_user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('open'), // open | playing | closed
    maxPlayers: integer('max_players').notNull().default(2),
    gameState: jsonb('game_state').$type<Record<string, unknown>>().default({}),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('multiplayer_rooms_status_idx').on(t.status)]
);

// 12. friend_requests
export const friendRequests = pgTable(
  'friend_requests',
  {
    id: serial('id').primaryKey(),
    senderId: integer('sender_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    receiverId: integer('receiver_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('pending'), // pending | accepted | rejected
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('friend_requests_pair_uidx').on(t.senderId, t.receiverId)]
);

// 13. friendships
export const friendships = pgTable(
  'friendships',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    friendId: integer('friend_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('friendships_pair_uidx').on(t.userId, t.friendId)]
);

// 14. achievements
export const achievements = pgTable('achievements', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull().default('General'),
  xpReward: integer('xp_reward').notNull().default(50),
  coinReward: integer('coin_reward').notNull().default(25),
  iconName: text('icon_name').notNull().default('Trophy'),
  requirementType: text('requirement_type').notNull(),
  requirementTarget: integer('requirement_target').notNull().default(1),
});

// 15. user_achievements
export const userAchievements = pgTable(
  'user_achievements',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    achievementId: integer('achievement_id')
      .references(() => achievements.id, { onDelete: 'cascade' })
      .notNull(),
    unlockedAt: timestamp('unlocked_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('user_achievements_uidx').on(t.userId, t.achievementId)]
);

// 16. challenges
export const challenges = pgTable('challenges', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  gameSlug: text('game_slug').notNull(),
  targetType: text('target_type').notNull(), // play_count | win_count | min_score
  targetValue: integer('target_value').notNull().default(1),
  xpReward: integer('xp_reward').notNull().default(75),
  coinReward: integer('coin_reward').notNull().default(40),
  isActive: boolean('is_active').notNull().default(true),
  activeDate: text('active_date').notNull().default('daily'),
});

// 17. user_challenges
export const userChallenges = pgTable(
  'user_challenges',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    challengeId: integer('challenge_id')
      .references(() => challenges.id, { onDelete: 'cascade' })
      .notNull(),
    progress: integer('progress').notNull().default(0),
    completed: boolean('completed').notNull().default(false),
    completedAt: timestamp('completed_at'),
  },
  (t) => [uniqueIndex('user_challenges_uidx').on(t.userId, t.challengeId)]
);

// 18. xp_transactions
export const xpTransactions = pgTable('xp_transactions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  amount: integer('amount').notNull(),
  reason: text('reason').notNull(),
  referenceId: text('reference_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 19. coin_transactions
export const coinTransactions = pgTable('coin_transactions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  amount: integer('amount').notNull(),
  reason: text('reason').notNull(),
  referenceId: text('reference_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 20. notifications
export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    type: text('type').notNull().default('info'),
    title: text('title').notNull(),
    message: text('message').notNull(),
    link: text('link').notNull().default(''),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('notifications_user_idx').on(t.userId)]
);

// 21. reports
export const reports = pgTable('reports', {
  id: serial('id').primaryKey(),
  reporterId: integer('reporter_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  targetUserId: integer('target_user_id').references(() => users.id, { onDelete: 'set null' }),
  gameSlug: text('game_slug'),
  scoreId: integer('score_id').references(() => gameScores.id, { onDelete: 'set null' }),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('open'), // open | resolved | dismissed
  reviewedBy: integer('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 22. admin_audit_logs
export const adminAuditLogs = pgTable('admin_audit_logs', {
  id: serial('id').primaryKey(),
  adminUserId: integer('admin_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id').notNull(),
  details: text('details').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 23. platform_settings
export const platformSettings = pgTable('platform_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Drizzle Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  profile: one(userProfiles, {
    fields: [users.id],
    references: [userProfiles.userId],
  }),
  scores: many(gameScores),
  achievements: many(userAchievements),
  challenges: many(userChallenges),
}));

export const userProfilesRelations = relations(userProfiles, ({ one }) => ({
  user: one(users, {
    fields: [userProfiles.userId],
    references: [users.id],
  }),
}));

export const gameScoresRelations = relations(gameScores, ({ one }) => ({
  user: one(users, {
    fields: [gameScores.userId],
    references: [users.id],
  }),
}));
