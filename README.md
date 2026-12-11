# GAMEVERSE

**One Platform. Multiple Games. Endless Fun.**

GAMEVERSE is a full-stack competitive gaming hub built with React, TypeScript, Tailwind CSS, Express, Socket.IO, Drizzle ORM, Cloud SQL (PostgreSQL), and Firebase Authentication.

## Architecture

- **Frontend (`src/`)**: React 19 + Vite SPA, Tailwind CSS v4, Framer Motion (`motion/react`), Lucide icons, HTML5 Canvas, and Web Audio API synthesized sound effects.
- **Backend (`server.ts`, `src/server/`)**: Express REST APIs (`/api/*`), Zod input validation, `helmet` security headers, `express-rate-limit` throttling, and Socket.IO real-time multiplayer server on port `3000`.
- **Database (`src/db/`)**: PostgreSQL (Cloud SQL) managed with Drizzle ORM (`src/db/schema.ts`), 23 relational tables covering users, profiles, sessions, games, scores, matches, multiplayer rooms, friendships, achievements, daily challenges, XP/coin ledgers, notifications, reports, and admin audit logs.
- **Authentication**: Firebase Google Sign-In (`signInWithPopup` + `firebase-admin` verification) and `scrypt`-hashed local email/username accounts with server-issued Bearer session tokens (`gv1.*`).

## Playable Game Library

1. **Tic Tac Toe** — vs AI (Easy/Medium/Hard Minimax), 2P Local, and Live Online Multiplayer
2. **Rock Paper Scissors** — Best-of-5 vs AI and Simultaneous Hidden-Commit Online Challenge
3. **Neon Grid Snake** — HTML5 Canvas with speed scaling, golden bonus cores, pause/resume, and mobile D-pad
4. **Memory Match** — Easy (4x3), Medium (4x4), and Hard (5x4) decks with timer & efficiency scoring
5. **2048 Fusion** — Full merging mechanics, Undo stack (up to 3 moves), swipe gestures, and keyboard controls
6. **Sky Hop Arcade** — 60fps `requestAnimationFrame` delta-timed barrier flight game
7. **Number Slide Puzzle** — Mathematically guaranteed solvable 3x3, 4x4, and 5x5 grids
8. **Word Cipher** — 5-letter Daily Challenge & Endless Mode with tactical hints and QWERTY keyboard
9. **Minesweeper Tactical** — 9x9, 12x12, and 16x14 grids with safe first click, flood-fill, and Flag Mode
10. **Connect Four Arena** — vs Tactical AI, 2P Local, and Live Online Multiplayer

## Adding a New Game

GAMEVERSE uses a modular registry so new games require no changes to routing or progression APIs:

1. Add the game metadata and `maxValidScore` ceiling in `src/shared/gamesCatalog.ts`.
2. Create your game component implementing `GameComponentProps` (`onComplete`, `initialRoomCode`) inside `src/games/`.
3. Register the slug-to-component mapping in `src/games/registry.ts`.

## Local Development & Production

```bash
npm install
npm run dev       # Starts Express + Socket.IO + Vite dev middleware on port 3000
npm run lint      # Runs TypeScript type-checking (tsc --noEmit)
npm run build     # Builds production frontend assets into dist/
NODE_ENV=production npm start
```

See `.env.example` for optional configuration variables (`GEMINI_API_KEY`, `APP_URL`, `ADMIN_PASSCODE`). Database connection variables (`SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`) are injected by Cloud SQL runtime configuration.
