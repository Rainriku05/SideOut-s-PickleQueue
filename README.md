# SideOut's PickleQueue

SideOut's PickleQueue is a mobile-first offline pickleball queue app for casual sessions with friends. It is built to be opened on an iPhone, added to the Home Screen, and used beside the court with minimal tapping.

Subtitle: **Pickle ball games, chismissan, fair games less waiting.**

## Technology Stack

- React
- TypeScript
- Vite
- Progressive Web App manifest and service worker
- IndexedDB persistence with a small storage abstraction
- Pure TypeScript queue, matchmaking, ranking, and undo services
- Vitest unit tests

No backend, login, cloud database, analytics, or paid APIs are required.

## Directory Structure

- `src/App.tsx` - main app shell and user workflows
- `src/components/` - reusable UI pieces
- `src/config/` - app and queue algorithm configuration
- `src/hooks/` - persistence hook
- `src/queue/` - player priority, queue selection, multi-court allocation
- `src/matchmaking/` - team combinations and team penalty scoring
- `src/ranking/` - session and all-time leaderboard calculations
- `src/services/storage/` - IndexedDB load/save/import validation
- `src/services/undo.ts` - undo snapshot helpers
- `src/tests/` - unit tests for queueing, matchmaking, rankings, and undo
- `public/manifest.webmanifest` - PWA manifest
- `public/sw.js` - offline service worker

## Local Development

```bash
npm install
npm run dev
```

Open the local Vite URL shown in the terminal. The app also works in desktop browsers for testing.

## Production Build

```bash
npm run build
```

The static build is written to `dist/` and can be deployed to GitHub Pages, Cloudflare Pages, Vercel, or any static host.

## Testing

```bash
npm test
npm run typecheck
```

The most important tests cover:

- FIFO-first selection
- consecutive game prevention when enough rested players are waiting
- allowing consecutive games when only four players exist
- late players not jumping the line
- fewer-games fairness adjustment
- paused/left players being excluded
- two-court allocation
- repeated partner avoidance
- ranking eligibility and W-L calculations
- undo snapshot restoration

## Queue Fairness

Queueing and ranking are intentionally separate.

`Ranking != Queue Priority`

Queue selection uses waiting players only. The Fair Rotation algorithm scores players from:

- waiting time
- games sat out
- lower games played adjustment
- rest bonus
- consecutive game penalty

FIFO/waiting time remains the dominant signal. If a player has waited significantly longer, they should almost always be selected before someone who arrived later.

The tunable weights live in `src/config/queueAlgorithmConfig.ts`.

## Matchmaking

The app makes two separate decisions:

1. Who gets to play next
2. How those four players are divided into teams

Team generation evaluates the three possible doubles pairings and chooses the lowest penalty. Penalties consider:

- repeated partners
- partners from a previous match
- repeated opponents
- optional skill balance in Balanced Teams mode

Rankings may be used only as a fallback signal for team balance when a manual skill rating is missing. Rankings never decide who gets selected from the queue.

## Rankings

The Rankings screen supports:

- Session leaderboard
- All Time leaderboard
- minimum ranked games
- games played
- wins
- losses
- W-L differential
- win percentage

Games finished without a winner still count as games played, but they do not affect wins, losses, win percentage, or ranking eligibility.

## Local Storage

All app data is stored locally in IndexedDB under one app snapshot:

- saved players
- sessions
- session players
- courts
- matches
- settings
- undo snapshot

Timers are calculated from timestamps, so closing Safari, locking the phone, or restarting the device does not lose elapsed match time.

## Backup and Restore

Use **More -> Backup** to export all local data as JSON.

Use **More -> Restore** to import a backup. The app validates that the file looks like SideOut's PickleQueue data before replacing the local database.

Use **Session JSON** or **Session CSV** to export the current session.

## Install on iPhone

1. Open the deployed site in Safari.
2. Tap Share.
3. Tap Add to Home Screen.
4. Open SideOut's PickleQueue from the Home Screen.

After the first successful load, the service worker caches the app shell so the core experience remains usable offline.
