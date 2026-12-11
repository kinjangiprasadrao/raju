export type GameCategorySlug =
  | 'board'
  | 'sports'
  | 'cards'
  | 'racing'
  | 'arcade'
  | 'strategy'
  | 'multiplayer'
  | 'casual';

export const MULTIPLAYER_GAME_SLUGS = [
  'ludo-king',
  'eight-ball-pool',
  'carrom-pool',
  'uno-cards',
  'asphalt-legends',
  'snake-battle',
  'chess-blitz',
  'battleship-armada',
  'tic-tac-toe',
  'rock-paper-scissors',
] as const;

export type MultiplayerGameSlug = (typeof MULTIPLAYER_GAME_SLUGS)[number];

export function isMultiplayerGameSlug(slug: string): slug is MultiplayerGameSlug {
  return (MULTIPLAYER_GAME_SLUGS as readonly string[]).includes(slug);
}

export interface GameCatalogItem {
  slug: string;
  title: string;
  tagline: string;
  description: string;
  instructions: string;
  controls: string;
  categorySlug: GameCategorySlug;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  isMultiplayer: boolean;
  minPlayers: number;
  maxPlayers: number;
  thumbnailUrl: string;
  isFeatured: boolean;
  sortOrder: number;
  maxValidScore: number;
}

export const GAME_CATEGORIES = [
  {
    slug: 'board',
    name: 'Board & Table',
    description: 'Classic tabletop strategy and striker board battles.',
    sortOrder: 1,
  },
  {
    slug: 'sports',
    name: 'Cue Sports',
    description: 'Precision physics billiards and pocket cue competitions.',
    sortOrder: 2,
  },
  {
    slug: 'cards',
    name: 'Card Games',
    description: 'Fast shedding decks, action cards, and wild color combos.',
    sortOrder: 3,
  },
  {
    slug: 'racing',
    name: 'Racing',
    description: 'High-speed nitro street racing and rival time attacks.',
    sortOrder: 4,
  },
  {
    slug: 'arcade',
    name: 'Arcade Battle',
    description: 'Arena survival, boost combos, and high-score showdowns.',
    sortOrder: 5,
  },
  {
    slug: 'strategy',
    name: 'Strategy',
    description: 'Tactical warfare, grandmaster chess, and naval foresight.',
    sortOrder: 6,
  },
  {
    slug: 'multiplayer',
    name: 'Classic Duels',
    description: 'Quick turn-based duels vs AI or online friends.',
    sortOrder: 7,
  },
  {
    slug: 'casual',
    name: 'Casual',
    description: 'Instant-play rounds built for rapid head-to-head fun.',
    sortOrder: 8,
  },
] as const;

export const GAME_CATALOG: GameCatalogItem[] = [
  {
    slug: 'ludo-king',
    title: 'Ludo King',
    tagline: '2-4 player royal cross-board battles vs AI, Local Pass & Play, or Friends',
    description:
      'Classic 4-color 15x15 Ludo featuring 3D tumbling dice, step-by-step pawn hops, captures, safe star squares, Easy/Medium/Hard bots, Local Pass & Play, and 2-4 player private online rooms.',
    instructions:
      'Roll a 6 to deploy a token from your yard. Follow the clockwise path into your colored home stretch and roll the exact number to enter the Home Crown. Capturing opponents or reaching Home grants a bonus roll.',
    controls: 'Tap Roll Dice (or press Space), then click a highlighted token (or press 1-4) to move.',
    categorySlug: 'board',
    difficulty: 'Medium',
    isMultiplayer: true,
    minPlayers: 1,
    maxPlayers: 4,
    thumbnailUrl: '/src/assets/images/thumb_3d_ludo_king_1796707053074.jpg',
    isFeatured: true,
    sortOrder: 1,
    maxValidScore: 5000,
  },
  {
    slug: 'eight-ball-pool',
    title: '8 Ball Pool',
    tagline: 'Precision 2D billiards physics vs Cue Bot or live friend table',
    description:
      'Line up bank shots, clear your assigned solids or stripes group with authentic ball physics, and sink the black 8-ball cleanly to claim the rack.',
    instructions:
      'Drag back from the cue ball (or aim anywhere around it) to set direction and shot power, then release to strike. Pocket your ball group before sinking the 8-ball.',
    controls: 'Click/drag from the cue ball to aim & power your shot. Place cue ball cleanly on a scratch.',
    categorySlug: 'sports',
    difficulty: 'Medium',
    isMultiplayer: true,
    minPlayers: 1,
    maxPlayers: 2,
    thumbnailUrl: '/src/assets/images/thumb_3d_eight_ball_pool_1796707053332.jpg',
    isFeatured: true,
    sortOrder: 2,
    maxValidScore: 6000,
  },
  {
    slug: 'carrom-pool',
    title: 'Carrom Pool',
    tagline: 'Strike & pocket pucks plus the Red Queen vs AI or online friend',
    description:
      'Slide your striker along the baseline, aim crisp angles across the wooden board, pot your carrom men, and pocket + cover the 50-pt Red Queen.',
    instructions:
      'Position your striker using the baseline slider, drag back from the striker to aim & charge power, and release to fire. Pot the Queen and cover her immediately with one of your pucks for a 50-pt bonus!',
    controls: 'Baseline slider positions striker; drag & release on the board to aim and strike.',
    categorySlug: 'board',
    difficulty: 'Medium',
    isMultiplayer: true,
    minPlayers: 1,
    maxPlayers: 2,
    thumbnailUrl: '/src/assets/images/thumb_3d_carrom_pool_1796707054078.jpg',
    isFeatured: true,
    sortOrder: 3,
    maxValidScore: 6000,
  },
  {
    slug: 'uno-cards',
    title: 'UNO Cards',
    tagline: 'Classic color & action card shedding vs AI Bot or live friends',
    description:
      'Match color or rank, drop Skip, Reverse, Draw +2, and Wild +4 action cards, call UNO on your final card, and empty your hand first.',
    instructions:
      'Play a card matching the active color, number, or symbol (or play a Wild card anytime). Draw a card if no move is available. First player to 0 cards wins!',
    controls: 'Click any glowing playable card in your hand or click the Draw Deck.',
    categorySlug: 'cards',
    difficulty: 'Easy',
    isMultiplayer: true,
    minPlayers: 1,
    maxPlayers: 2,
    thumbnailUrl: '/src/assets/images/thumb_3d_uno_cards_1796707053836.jpg',
    isFeatured: true,
    sortOrder: 4,
    maxValidScore: 5000,
  },
  {
    slug: 'asphalt-legends',
    title: 'Asphalt Legends',
    tagline: 'High-speed nitro street racing vs rival traffic or friend duel',
    description:
      'Weave through multi-lane highway traffic at 320+ KM/H, hit nitro boosts and turbo ramps, and outpace friends on the exact same synchronized track seed.',
    instructions:
      'Steer left/right across four asphalt lanes, collect blue Nitro tanks and amber boost pads, and trigger Nitro to blast past traffic. Highest distance & speed score wins Friend Duel!',
    controls: 'Left/Right Arrows or A/D to steer, Space/Up for Nitro Boost (or touch controls).',
    categorySlug: 'racing',
    difficulty: 'Medium',
    isMultiplayer: true,
    minPlayers: 1,
    maxPlayers: 2,
    thumbnailUrl: '/src/assets/images/thumb_3d_asphalt_legends_1796707055058.jpg',
    isFeatured: true,
    sortOrder: 5,
    maxValidScore: 30000,
  },
  {
    slug: 'snake-battle',
    title: 'Snake Battle',
    tagline: 'Circular Slither arena with Crown Core loot, power-ups & rival cutoffs',
    description:
      'Roam a vast circular hex arena with live radar, ride Turbo Slipstream pads, collect Magnet, Shield & 2x Frenzy pickups, and cut across rival snakes for mega-loot bursts.',
    instructions:
      'Steer smoothly toward orbs and golden Crown Core loot to grow. Choose Chill, Classic, or Fast pace, grab power-ups, and cut across rival snake heads to trigger +150 KO bursts!',
    controls: 'Move cursor/touch or press Arrow keys / WASD to steer; hold Click, Space, or Shift to dash boost.',
    categorySlug: 'arcade',
    difficulty: 'Medium',
    isMultiplayer: true,
    minPlayers: 1,
    maxPlayers: 2,
    thumbnailUrl: '/src/assets/images/thumb_arcade_arena_1796540955533.jpg',
    isFeatured: true,
    sortOrder: 6,
    maxValidScore: 25000,
  },
  {
    slug: 'chess-blitz',
    title: 'Chess Blitz',
    tagline: 'Full-rules tactical chess vs AI engine or live online friend',
    description:
      'Command pawns, knights, bishops, rooks, queens, and kings with legal move validation, castling, pawn promotion, and live checkmate detection.',
    instructions:
      'Select any piece to highlight legal squares and move or capture. Protect your King from checkmate while cornering your opponent’s King.',
    controls: 'Click a piece then click a highlighted legal destination square.',
    categorySlug: 'strategy',
    difficulty: 'Hard',
    isMultiplayer: true,
    minPlayers: 1,
    maxPlayers: 2,
    thumbnailUrl: '/src/assets/images/thumb_3d_chess_blitz_1796707058663.jpg',
    isFeatured: false,
    sortOrder: 7,
    maxValidScore: 6000,
  },
  {
    slug: 'battleship-armada',
    title: 'Battleship Armada',
    tagline: '10x10 naval fleet radar warfare vs Tactical AI or live friend',
    description:
      'Deploy your five-ship naval armada on a secret 10x10 grid, fire precision radar salvos, track hits and sunk vessels, and wipe out the enemy fleet first.',
    instructions:
      'Randomize or customize your fleet layout, confirm deployment, then take turns firing at enemy radar coordinates. Sink all 5 rival warships first to win!',
    controls: 'Click coordinates on the Enemy Radar grid to fire salvos.',
    categorySlug: 'strategy',
    difficulty: 'Medium',
    isMultiplayer: true,
    minPlayers: 1,
    maxPlayers: 2,
    thumbnailUrl: '/src/assets/images/thumb_strategy_board_1796540957577.jpg',
    isFeatured: false,
    sortOrder: 8,
    maxValidScore: 5000,
  },
  {
    slug: 'tic-tac-toe',
    title: 'Tic Tac Toe',
    tagline: 'Tactical 3x3 duels vs AI, local friend, or live online opponent',
    description:
      'Outsmart the unbeatable minimax AI, challenge a friend on one device, or create a live multiplayer room with instant room codes.',
    instructions:
      'Players take turns placing X and O marks on a 3x3 grid. Align three marks horizontally, vertically, or diagonally to win the round.',
    controls: 'Click or tap any open cell. Use keyboard Tab + Enter for accessibility.',
    categorySlug: 'multiplayer',
    difficulty: 'Easy',
    isMultiplayer: true,
    minPlayers: 1,
    maxPlayers: 2,
    thumbnailUrl: '/src/assets/images/thumb_strategy_board_1796540957577.jpg',
    isFeatured: false,
    sortOrder: 9,
    maxValidScore: 1000,
  },
  {
    slug: 'rock-paper-scissors',
    title: 'Rock Paper Scissors',
    tagline: 'Best-of-5 psychological showdown in solo or online rooms',
    description:
      'Read your opponent across five intense rounds. Play against an adaptive bot or enter a real-time room where choices lock simultaneously.',
    instructions:
      'Rock crushes Scissors, Scissors cuts Paper, and Paper covers Rock. First player to 3 round wins claims the match.',
    controls: 'Click Rock, Paper, or Scissors (or press 1, 2, 3 keys).',
    categorySlug: 'casual',
    difficulty: 'Easy',
    isMultiplayer: true,
    minPlayers: 1,
    maxPlayers: 2,
    thumbnailUrl: '/src/assets/images/thumb_arcade_arena_1796540955533.jpg',
    isFeatured: false,
    sortOrder: 10,
    maxValidScore: 1500,
  },
];

export const ACHIEVEMENTS_SEED = [
  {
    slug: 'first-game',
    title: 'First Drop',
    description: 'Complete your very first game on GAMEVERSE.',
    category: 'Milestone',
    xpReward: 50,
    coinReward: 25,
    iconName: 'Gamepad2',
    requirementType: 'total_games',
    requirementTarget: 1,
  },
  {
    slug: 'first-victory',
    title: 'First Victory',
    description: 'Secure your first verified win in any game.',
    category: 'Combat',
    xpReward: 75,
    coinReward: 40,
    iconName: 'Trophy',
    requirementType: 'total_wins',
    requirementTarget: 1,
  },
  {
    slug: 'winning-streak',
    title: 'Unstoppable',
    description: 'Achieve a 3-match winning streak.',
    category: 'Combat',
    xpReward: 150,
    coinReward: 80,
    iconName: 'Flame',
    requirementType: 'best_streak',
    requirementTarget: 3,
  },
  {
    slug: 'game-explorer',
    title: 'Verse Explorer',
    description: 'Play at least 5 different games across the library.',
    category: 'Explorer',
    xpReward: 180,
    coinReward: 100,
    iconName: 'Compass',
    requirementType: 'distinct_games',
    requirementTarget: 5,
  },
  {
    slug: 'snake-battle-king',
    title: 'Apex Slither',
    description: 'Score 500 or higher in Snake Battle.',
    category: 'Mastery',
    xpReward: 130,
    coinReward: 65,
    iconName: 'Zap',
    requirementType: 'game_score:snake-battle',
    requirementTarget: 500,
  },
  {
    slug: 'asphalt-legend',
    title: 'Nitro Legend',
    description: 'Reach 1,500+ points in Asphalt Legends.',
    category: 'Mastery',
    xpReward: 150,
    coinReward: 80,
    iconName: 'Gauge',
    requirementType: 'game_score:asphalt-legends',
    requirementTarget: 1500,
  },
  {
    slug: 'cue-master',
    title: 'Cue & Striker Pro',
    description: 'Win a match in 8 Ball Pool or Carrom Pool.',
    category: 'Mastery',
    xpReward: 140,
    coinReward: 75,
    iconName: 'Target',
    requirementType: 'cue_master',
    requirementTarget: 1,
  },
  {
    slug: 'multiplayer-champion',
    title: 'Arena Champion',
    description: 'Win an online multiplayer match against a friend or rival.',
    category: 'Multiplayer',
    xpReward: 200,
    coinReward: 120,
    iconName: 'Swords',
    requirementType: 'multiplayer_wins',
    requirementTarget: 1,
  },
  {
    slug: 'daily-player',
    title: 'Dedicated Competitor',
    description: 'Play 10 total matches across any mode.',
    category: 'Milestone',
    xpReward: 160,
    coinReward: 90,
    iconName: 'CalendarCheck',
    requirementType: 'total_games',
    requirementTarget: 10,
  },
] as const;

export const CHALLENGES_SEED = [
  {
    slug: 'daily-ludo-win',
    title: 'Royal Ludo Crown',
    description: 'Win 1 match of Ludo King.',
    gameSlug: 'ludo-king',
    targetType: 'win_count',
    targetValue: 1,
    xpReward: 110,
    coinReward: 55,
    isActive: true,
    activeDate: 'daily',
  },
  {
    slug: 'daily-pool-break',
    title: 'Corner Pocket Break',
    description: 'Score at least 300 points in 8 Ball Pool.',
    gameSlug: 'eight-ball-pool',
    targetType: 'min_score',
    targetValue: 300,
    xpReward: 100,
    coinReward: 50,
    isActive: true,
    activeDate: 'daily',
  },
  {
    slug: 'daily-uno-play',
    title: 'Wild Card Shedder',
    description: 'Complete a match of UNO Cards.',
    gameSlug: 'uno-cards',
    targetType: 'play_count',
    targetValue: 1,
    xpReward: 85,
    coinReward: 45,
    isActive: true,
    activeDate: 'daily',
  },
  {
    slug: 'daily-asphalt-run',
    title: 'Highway Nitro',
    description: 'Score at least 1,200 points in Asphalt Legends.',
    gameSlug: 'asphalt-legends',
    targetType: 'min_score',
    targetValue: 1200,
    xpReward: 100,
    coinReward: 50,
    isActive: true,
    activeDate: 'daily',
  },
] as const;

export function getGameBySlug(slug: string): GameCatalogItem | undefined {
  return GAME_CATALOG.find((g) => g.slug === slug);
}

export function calculateLevelFromXp(xp: number): {
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPercent: number;
} {
  const safeXp = Math.max(0, xp);
  const level = Math.floor(Math.sqrt(safeXp / 100)) + 1;
  const currentFloor = Math.pow(level - 1, 2) * 100;
  const nextFloor = Math.pow(level, 2) * 100;
  const span = Math.max(1, nextFloor - currentFloor);
  const progressPercent = Math.min(100, Math.round(((safeXp - currentFloor) / span) * 100));
  return {
    level,
    currentLevelXp: safeXp - currentFloor,
    nextLevelXp: nextFloor - currentFloor,
    progressPercent,
  };
}
