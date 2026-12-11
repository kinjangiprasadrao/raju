import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  achievements,
  challenges,
  coinTransactions,
  gameScores,
  notifications,
  userAchievements,
  userChallenges,
  userProfiles,
  xpTransactions,
} from '../db/schema.ts';
import { calculateLevelFromXp, getGameBySlug } from '../shared/gamesCatalog.ts';

export interface ScoreSubmissionInput {
  userId: number;
  gameSlug: string;
  score: number;
  durationSec: number;
  difficulty: string;
  outcome: 'win' | 'loss' | 'draw' | 'completed';
  isMultiplayerMatch?: boolean;
  metadata?: Record<string, unknown>;
}

export interface ProgressionResult {
  scoreId: number;
  xpEarned: number;
  coinsEarned: number;
  newXp: number;
  newLevel: number;
  newCoins: number;
  leveledUp: boolean;
  unlockedAchievements: { slug: string; title: string; xpReward: number; coinReward: number }[];
  completedChallenges: { slug: string; title: string; xpReward: number; coinReward: number }[];
  flagged: boolean;
}

export async function recordGameScoreAndRewards(
  input: ScoreSubmissionInput
): Promise<ProgressionResult> {
  const catalogGame = getGameBySlug(input.gameSlug);
  if (!catalogGame) {
    throw new Error('Unknown game slug.');
  }

  const sanitizedScore = Math.max(0, Math.floor(input.score));
  const sanitizedDuration = Math.max(1, Math.min(86400, Math.floor(input.durationSec || 1)));

  // Server-side suspicious score detection
  let flagged = false;
  if (sanitizedScore > catalogGame.maxValidScore) {
    flagged = true;
  }
  if (
    (input.gameSlug === 'snake-battle' || input.gameSlug === 'asphalt-legends') &&
    sanitizedScore > sanitizedDuration * 350
  ) {
    flagged = true;
  }

  const insertedScore = await db
    .insert(gameScores)
    .values({
      userId: input.userId,
      gameSlug: input.gameSlug,
      score: sanitizedScore,
      durationSec: sanitizedDuration,
      difficulty: input.difficulty || 'Medium',
      outcome: input.outcome,
      isFlagged: flagged,
      metadata: input.metadata || {},
    })
    .returning();

  const scoreRecord = insertedScore[0];
  const refId = `score:${scoreRecord.id}`;

  // Fetch or ensure profile exists
  let profileRows = await db
    .select()
    .from(userProfiles)
    .where(eq(userProfiles.userId, input.userId))
    .limit(1);

  if (profileRows.length === 0) {
    profileRows = await db
      .insert(userProfiles)
      .values({
        userId: input.userId,
        displayName: `Player ${input.userId}`,
      })
      .returning();
  }

  const profile = profileRows[0];
  const prevLevel = profile.level;

  // Base rewards (zeroed if flagged)
  let baseXp = 0;
  let baseCoins = 0;

  if (!flagged) {
    baseXp = 20 + Math.min(60, Math.floor(sanitizedScore / 40));
    if (input.outcome === 'win') {
      baseXp += 35;
      baseCoins += 15;
    } else if (input.outcome === 'draw') {
      baseXp += 15;
      baseCoins += 5;
    } else {
      baseCoins += 5;
    }
    if (input.isMultiplayerMatch) {
      baseXp += 20;
      baseCoins += 10;
    }
  }

  const nextWinStreak =
    input.outcome === 'win' ? profile.winStreak + 1 : input.outcome === 'loss' ? 0 : profile.winStreak;
  const nextBestStreak = Math.max(profile.bestStreak, nextWinStreak);
  const nextWins = profile.wins + (input.outcome === 'win' ? 1 : 0);
  const nextLosses = profile.losses + (input.outcome === 'loss' ? 1 : 0);
  const nextDraws = profile.draws + (input.outcome === 'draw' ? 1 : 0);
  const nextGamesPlayed = profile.totalGamesPlayed + 1;
  const nextPlaytime = profile.totalPlaytimeSec + sanitizedDuration;
  const nextHighest = flagged
    ? profile.highestScore
    : Math.max(profile.highestScore, sanitizedScore);

  let totalXpAdded = baseXp;
  let totalCoinsAdded = baseCoins;

  if (baseXp > 0) {
    await db.insert(xpTransactions).values({
      userId: input.userId,
      amount: baseXp,
      reason: `Played ${catalogGame.title} (${input.outcome})`,
      referenceId: refId,
    });
  }
  if (baseCoins > 0) {
    await db.insert(coinTransactions).values({
      userId: input.userId,
      amount: baseCoins,
      reason: `Match reward: ${catalogGame.title}`,
      referenceId: refId,
    });
  }

  // Evaluate daily challenges
  const completedChallenges: {
    slug: string;
    title: string;
    xpReward: number;
    coinReward: number;
  }[] = [];

  if (!flagged) {
    const activeChallenges = await db
      .select()
      .from(challenges)
      .where(and(eq(challenges.isActive, true), eq(challenges.gameSlug, input.gameSlug)));

    for (const ch of activeChallenges) {
      const existingUc = await db
        .select()
        .from(userChallenges)
        .where(
          and(eq(userChallenges.userId, input.userId), eq(userChallenges.challengeId, ch.id))
        )
        .limit(1);

      const currentProgress = existingUc[0]?.progress ?? 0;
      const alreadyCompleted = existingUc[0]?.completed ?? false;
      if (alreadyCompleted) continue;

      let nextProgress = currentProgress;
      if (ch.targetType === 'play_count') {
        nextProgress += 1;
      } else if (ch.targetType === 'win_count' && input.outcome === 'win') {
        nextProgress += 1;
      } else if (ch.targetType === 'min_score') {
        nextProgress = Math.max(currentProgress, sanitizedScore);
      }

      const nowCompleted = nextProgress >= ch.targetValue;
      await db
        .insert(userChallenges)
        .values({
          userId: input.userId,
          challengeId: ch.id,
          progress: nextProgress,
          completed: nowCompleted,
          completedAt: nowCompleted ? new Date() : null,
        })
        .onConflictDoUpdate({
          target: [userChallenges.userId, userChallenges.challengeId],
          set: {
            progress: nextProgress,
            completed: nowCompleted,
            completedAt: nowCompleted ? new Date() : null,
          },
        });

      if (nowCompleted) {
        totalXpAdded += ch.xpReward;
        totalCoinsAdded += ch.coinReward;
        completedChallenges.push({
          slug: ch.slug,
          title: ch.title,
          xpReward: ch.xpReward,
          coinReward: ch.coinReward,
        });
        await db.insert(xpTransactions).values({
          userId: input.userId,
          amount: ch.xpReward,
          reason: `Daily Challenge: ${ch.title}`,
          referenceId: `challenge:${ch.id}:${input.userId}`,
        });
        await db.insert(coinTransactions).values({
          userId: input.userId,
          amount: ch.coinReward,
          reason: `Daily Challenge: ${ch.title}`,
          referenceId: `challenge:${ch.id}:${input.userId}`,
        });
        await db.insert(notifications).values({
          userId: input.userId,
          type: 'reward',
          title: 'Daily Challenge Completed',
          message: `${ch.title} cleared (+${ch.xpReward} XP, +${ch.coinReward} coins)`,
          link: '/dashboard',
        });
      }
    }
  }

  // Evaluate achievements
  const unlockedAchievements: {
    slug: string;
    title: string;
    xpReward: number;
    coinReward: number;
  }[] = [];

  if (!flagged) {
    const allAchievements = await db.select().from(achievements);
    const unlockedRows = await db
      .select({ achievementId: userAchievements.achievementId })
      .from(userAchievements)
      .where(eq(userAchievements.userId, input.userId));
    const unlockedSet = new Set(unlockedRows.map((r) => r.achievementId));

    const distinctGamesRes = await db
      .select({ count: sql<number>`COUNT(DISTINCT ${gameScores.gameSlug})::int` })
      .from(gameScores)
      .where(eq(gameScores.userId, input.userId));
    const distinctGamesCount = distinctGamesRes[0]?.count ?? 1;

    for (const ach of allAchievements) {
      if (unlockedSet.has(ach.id)) continue;

      let qualified = false;
      if (ach.requirementType === 'total_games') {
        qualified = nextGamesPlayed >= ach.requirementTarget;
      } else if (ach.requirementType === 'total_wins') {
        qualified = nextWins >= ach.requirementTarget;
      } else if (ach.requirementType === 'best_streak') {
        qualified = nextBestStreak >= ach.requirementTarget;
      } else if (ach.requirementType === 'distinct_games') {
        qualified = distinctGamesCount >= ach.requirementTarget;
      } else if (ach.requirementType === 'game_score:snake-battle') {
        qualified = input.gameSlug === 'snake-battle' && sanitizedScore >= ach.requirementTarget;
      } else if (ach.requirementType === 'game_score:asphalt-legends') {
        qualified = input.gameSlug === 'asphalt-legends' && sanitizedScore >= ach.requirementTarget;
      } else if (ach.requirementType === 'cue_master') {
        qualified =
          (input.gameSlug === 'eight-ball-pool' || input.gameSlug === 'carrom-pool') &&
          input.outcome === 'win';
      } else if (ach.requirementType === 'multiplayer_wins') {
        qualified = Boolean(input.isMultiplayerMatch && input.outcome === 'win');
      }

      if (qualified) {
        await db
          .insert(userAchievements)
          .values({
            userId: input.userId,
            achievementId: ach.id,
          })
          .onConflictDoNothing();

        totalXpAdded += ach.xpReward;
        totalCoinsAdded += ach.coinReward;
        unlockedAchievements.push({
          slug: ach.slug,
          title: ach.title,
          xpReward: ach.xpReward,
          coinReward: ach.coinReward,
        });

        await db.insert(xpTransactions).values({
          userId: input.userId,
          amount: ach.xpReward,
          reason: `Achievement Unlocked: ${ach.title}`,
          referenceId: `ach:${ach.id}:${input.userId}`,
        });
        await db.insert(coinTransactions).values({
          userId: input.userId,
          amount: ach.coinReward,
          reason: `Achievement Unlocked: ${ach.title}`,
          referenceId: `ach:${ach.id}:${input.userId}`,
        });
        await db.insert(notifications).values({
          userId: input.userId,
          type: 'achievement',
          title: `Achievement: ${ach.title}`,
          message: `${ach.description} (+${ach.xpReward} XP, +${ach.coinReward} coins)`,
          link: '/dashboard',
        });
      }
    }
  }

  const finalXp = profile.xp + totalXpAdded;
  const finalCoins = profile.coins + totalCoinsAdded;
  const { level: finalLevel } = calculateLevelFromXp(finalXp);

  await db
    .update(userProfiles)
    .set({
      xp: finalXp,
      level: finalLevel,
      coins: finalCoins,
      totalGamesPlayed: nextGamesPlayed,
      totalPlaytimeSec: nextPlaytime,
      highestScore: nextHighest,
      wins: nextWins,
      losses: nextLosses,
      draws: nextDraws,
      winStreak: nextWinStreak,
      bestStreak: nextBestStreak,
      updatedAt: new Date(),
    })
    .where(eq(userProfiles.userId, input.userId));

  // Update play_count in games table
  await db.execute(
    sql`UPDATE games SET play_count = play_count + 1 WHERE slug = ${input.gameSlug}`
  );

  return {
    scoreId: scoreRecord.id,
    xpEarned: totalXpAdded,
    coinsEarned: totalCoinsAdded,
    newXp: finalXp,
    newLevel: finalLevel,
    newCoins: finalCoins,
    leveledUp: finalLevel > prevLevel,
    unlockedAchievements,
    completedChallenges,
    flagged,
  };
}
