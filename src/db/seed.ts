import { notInArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  achievements,
  challenges,
  gameCategories,
  games,
  platformSettings,
} from './schema.ts';
import {
  ACHIEVEMENTS_SEED,
  CHALLENGES_SEED,
  GAME_CATALOG,
  GAME_CATEGORIES,
} from '../shared/gamesCatalog.ts';

let seedPromise: Promise<void> | null = null;
let seeded = false;

export async function ensureCatalogSeeded(): Promise<void> {
  if (seeded) return;
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    try {
      const activeCategorySlugs = GAME_CATEGORIES.map((c) => c.slug);
      await db
        .delete(gameCategories)
        .where(notInArray(gameCategories.slug, activeCategorySlugs));

      for (const cat of GAME_CATEGORIES) {
        await db
          .insert(gameCategories)
          .values({
            slug: cat.slug,
            name: cat.name,
            description: cat.description,
            sortOrder: cat.sortOrder,
          })
          .onConflictDoUpdate({
            target: gameCategories.slug,
            set: {
              name: cat.name,
              description: cat.description,
              sortOrder: cat.sortOrder,
            },
          });
      }

      const activeGameSlugs = GAME_CATALOG.map((g) => g.slug);
      await db.delete(games).where(notInArray(games.slug, activeGameSlugs));

      for (const game of GAME_CATALOG) {
        await db
          .insert(games)
          .values({
            slug: game.slug,
            title: game.title,
            tagline: game.tagline,
            description: game.description,
            instructions: game.instructions,
            controls: game.controls,
            categorySlug: game.categorySlug,
            difficulty: game.difficulty,
            isMultiplayer: game.isMultiplayer,
            minPlayers: game.minPlayers,
            maxPlayers: game.maxPlayers,
            thumbnailUrl: game.thumbnailUrl,
            isFeatured: game.isFeatured,
            isEnabled: true,
            sortOrder: game.sortOrder,
          })
          .onConflictDoUpdate({
            target: games.slug,
            set: {
              title: game.title,
              tagline: game.tagline,
              description: game.description,
              instructions: game.instructions,
              controls: game.controls,
              categorySlug: game.categorySlug,
              difficulty: game.difficulty,
              isMultiplayer: game.isMultiplayer,
              minPlayers: game.minPlayers,
              maxPlayers: game.maxPlayers,
              thumbnailUrl: game.thumbnailUrl,
              isFeatured: game.isFeatured,
              sortOrder: game.sortOrder,
            },
          });
      }

      const activeAchievementSlugs = ACHIEVEMENTS_SEED.map((a) => a.slug);
      await db
        .delete(achievements)
        .where(notInArray(achievements.slug, activeAchievementSlugs));

      for (const ach of ACHIEVEMENTS_SEED) {
        await db
          .insert(achievements)
          .values({
            slug: ach.slug,
            title: ach.title,
            description: ach.description,
            category: ach.category,
            xpReward: ach.xpReward,
            coinReward: ach.coinReward,
            iconName: ach.iconName,
            requirementType: ach.requirementType,
            requirementTarget: ach.requirementTarget,
          })
          .onConflictDoUpdate({
            target: achievements.slug,
            set: {
              title: ach.title,
              description: ach.description,
              category: ach.category,
              xpReward: ach.xpReward,
              coinReward: ach.coinReward,
              iconName: ach.iconName,
              requirementType: ach.requirementType,
              requirementTarget: ach.requirementTarget,
            },
          });
      }

      const activeChallengeSlugs = CHALLENGES_SEED.map((c) => c.slug);
      await db
        .delete(challenges)
        .where(notInArray(challenges.slug, activeChallengeSlugs));

      for (const ch of CHALLENGES_SEED) {
        await db
          .insert(challenges)
          .values({
            slug: ch.slug,
            title: ch.title,
            description: ch.description,
            gameSlug: ch.gameSlug,
            targetType: ch.targetType,
            targetValue: ch.targetValue,
            xpReward: ch.xpReward,
            coinReward: ch.coinReward,
            isActive: ch.isActive,
            activeDate: ch.activeDate,
          })
          .onConflictDoUpdate({
            target: challenges.slug,
            set: {
              title: ch.title,
              description: ch.description,
              gameSlug: ch.gameSlug,
              targetType: ch.targetType,
              targetValue: ch.targetValue,
              xpReward: ch.xpReward,
              coinReward: ch.coinReward,
              isActive: ch.isActive,
            },
          });
      }

      const defaultSettings = [
        { key: 'platform_name', value: 'GAMEVERSE' },
        { key: 'tagline', value: 'One Platform. Multiple Games. Endless Fun.' },
        { key: 'announcement', value: 'New Arena Live — Ludo King, 8 Ball Pool, Carrom Pool, UNO Cards, Asphalt Legends & Snake Battle!' },
        { key: 'maintenance_mode', value: 'false' },
        { key: 'registration_enabled', value: 'true' },
      ];

      for (const setting of defaultSettings) {
        await db
          .insert(platformSettings)
          .values(setting)
          .onConflictDoNothing({ target: platformSettings.key });
      }

      await db.execute(sql`SELECT 1`);
      seeded = true;
    } catch (err) {
      console.error('Catalog seed error:', err);
      seedPromise = null;
      throw err;
    }
  })();

  return seedPromise;
}
