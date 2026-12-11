export type GameGenre = 'Tactical' | 'Racing' | 'Puzzle' | 'Adventure';

export interface GameTitle {
  id: string;
  title: string;
  genre: GameGenre;
  releaseStatus: string;
  platforms: string;
  ratingSummary: string;
  tagline: string;
  description: string;
  imageSrc: string;
  imageAlt: string;
  featured?: boolean;
  playableInBrowser?: boolean;
  highlights: string[];
  specs: {
    engine: string;
    targetFramerate: string;
    players: string;
  };
}

export interface StudioUpdate {
  id: string;
  index: string;
  title: string;
  category: string;
  date: string;
  readTime: string;
  summary: string;
  notes: string[];
}

export const HERO_KEY_ART = '/src/assets/images/hero_flagship_bastion_1796540431003.jpg';

export const GAME_CATALOG: GameTitle[] = [
  {
    id: 'iron-bastion',
    title: 'Iron Bastion',
    genre: 'Tactical',
    releaseStatus: 'Available Now',
    platforms: 'Browser · Windows · macOS',
    ratingSummary: '94% Positive (14,200 reviews)',
    tagline: 'Hold the canyon perimeter with modular turrets and kinetic interceptors.',
    description:
      'Command a fortified basalt outpost across escalating siege waves. Balance generator power between long-range rail turrets, point-defense interceptors, and perimeter shield capacitors.',
    imageSrc: '/src/assets/images/game_cover_bastion_1796540431245.jpg',
    imageAlt: 'Isometric tactical command bunker with amber-lit turrets on dark basalt cliffs',
    featured: true,
    playableInBrowser: true,
    highlights: [
      'Real-time ballistic interception and radial sector defense',
      'Instant playable browser arcade edition included below',
      'Full keyboard, mouse, and touch aiming support at 60 FPS',
    ],
    specs: {
      engine: 'Strata WebGL / HTML5 Canvas',
      targetFramerate: '60 FPS Locked',
      players: 'Single-Player & Local High Scores',
    },
  },
  {
    id: 'driftline-73',
    title: 'Driftline 73',
    genre: 'Racing',
    releaseStatus: 'Early Access',
    platforms: 'Windows · Steam Deck',
    ratingSummary: '91% Positive (5,840 reviews)',
    tagline: 'Point-to-point gravel rally built around weight transfer and surface wear.',
    description:
      'Race rugged rear-wheel and all-wheel rally builds across 18 mountain switchback stages. Dynamic gravel ruts deform with every pass, demanding clean throttle modulation and late braking.',
    imageSrc: '/src/assets/images/game_cover_driftline_1796540429919.jpg',
    imageAlt: 'Matte slate rally car drifting around a sunlit mountain gravel hairpin turn',
    highlights: [
      'Custom suspension telemetry and deformable loose-gravel stages',
      'Time-trial ghost leaderboards with split-sector comparisons',
      'Zero microtransactions or locked car upgrades',
    ],
    specs: {
      engine: 'Custom C++ Physics Core',
      targetFramerate: '120 FPS Uncapped',
      players: 'Solo Time Trial & Ghost Rivals',
    },
  },
  {
    id: 'silent-monolith',
    title: 'Silent Monolith',
    genre: 'Puzzle',
    releaseStatus: 'Available Now',
    platforms: 'Windows · macOS · Linux',
    ratingSummary: '96% Positive (8,110 reviews)',
    tagline: 'Acoustic resonance and stone-carved logic puzzles beneath a misty pine ravine.',
    description:
      'Explore an ancient subterranean survey site where carved obsidian pillars respond to harmonic frequencies and lantern shadows. Every chamber introduces a single mechanical rule without tutorials or clutter.',
    imageSrc: '/src/assets/images/game_cover_monolith_1796540430714.jpg',
    imageAlt: 'Carved dark stone monolith illuminated by warm lanterns inside a misty forest ravine',
    highlights: [
      '36 non-linear chambers connected across three subterranean strata',
      'Diegetic acoustic clues with full visual subtitle parity',
      'Instant chamber reset and zero-penalty experimentation',
    ],
    specs: {
      engine: 'Forward+ Lighting Renderer',
      targetFramerate: '60 FPS',
      players: 'Single-Player',
    },
  },
  {
    id: 'skyward-courier',
    title: 'Skyward Courier',
    genre: 'Adventure',
    releaseStatus: 'Playtest Open',
    platforms: 'Windows · Console',
    ratingSummary: 'Closed Beta (3,400 testers)',
    tagline: 'Chart crosswinds, haul freight, and maintain your airship across high-altitude archipelagos.',
    description:
      'Captain a canvas-and-steel courier rig delivering vital parts between isolated mountain settlements. Read barometric shifts, trim ballast for heavy cargo, and outmaneuver ridge squalls.',
    imageSrc: '/src/assets/images/game_cover_skyward_1796540430420.jpg',
    imageAlt: 'Articulated canvas-and-steel courier airship flying over sunlit mountain peaks and clouds',
    highlights: [
      'Physical wind-shear simulation and manual rigging repairs mid-flight',
      'Branching contract routes across 12 floating highland ports',
      'Co-op crew roles currently in weekend playtesting',
    ],
    specs: {
      engine: 'Custom Atmospheric Solver',
      targetFramerate: '60 FPS',
      players: '1–2 Players Co-op',
    },
  },
];

export const STUDIO_METRICS = [
  {
    value: '420,000+',
    label: 'Monthly Active Players',
    context: 'Across web arcade and desktop',
  },
  {
    value: '94%',
    label: 'Positive Player Rating',
    context: '31,550 verified player reviews',
  },
  {
    value: '60 FPS',
    label: 'Zero-Install Browser Core',
    context: 'Instant canvas & Web Audio play',
  },
  {
    value: '4 Titles',
    label: 'Original Studio Releases',
    context: 'Built independently since 2023',
  },
];

export const STUDIO_UPDATES: StudioUpdate[] = [
  {
    id: 'patch-1-4',
    index: '01.',
    title: 'Iron Bastion Update 1.4: Endless Siege & Precision Aiming',
    category: 'Patch Notes',
    date: 'December 2026',
    readTime: '3 min read',
    summary:
      'Wave scaling after Sector 5 now introduces armored flankers alongside faster interceptor cadence and cleaner keyboard-only controls.',
    notes: [
      'Reduced turret rotation latency to 16ms for sharper flick shots on 120Hz displays.',
      'Added combo multiplier bonus (+25% points per 5 consecutive hits without missed shots).',
      'Rebalanced wave 4+ drone velocity curves so lateral strafing stays readable on mobile touchscreens.',
    ],
  },
  {
    id: 'driftline-gravel',
    index: '02.',
    title: 'Driftline 73 Devlog: Tuning Loose Gravel Traction Curves',
    category: 'Engineering',
    date: 'November 2026',
    readTime: '4 min read',
    summary:
      'How we replaced static grip multipliers with a two-layer surface heightmap that rewards scandinavian flicks and clean apex exits.',
    notes: [
      'Separated top-crust loose dust from packed clay base layers across all 18 stages.',
      'Improved steering force-feedback damping during high-angle slides over washboard ruts.',
      'Added deterministic sector splits for fair daily ghost challenges.',
    ],
  },
  {
    id: 'skyward-playtest',
    index: '03.',
    title: 'Skyward Courier Weekend Playtest Wave 3 Signups',
    category: 'Playtest',
    date: 'October 2026',
    readTime: '2 min read',
    summary:
      'Inviting 1,500 new pilots and riggers to stress-test the Alpine Ridge freight route and two-player ballast mechanics.',
    notes: [
      'Unlocked the High-Altitude Repair Dock and emergency flare signaling.',
      'Added customizable keybinds for throttle trim and rudder lock.',
      'Playtest invitations roll out every Friday via the community waitlist below.',
    ],
  },
];
