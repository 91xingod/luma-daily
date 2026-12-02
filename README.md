# 🔦 LUMA — Daily Optical Prism Puzzle

- **Play Live on Reddit**: https://www.reddit.com/r/luma_daily_dev
- **Devvit App Listing**: https://developers.reddit.com/apps/luma-daily
- **1080p Demo Video**: https://github.com/91xingod/luma-daily/releases/tag/v1.0.0

**LUMA** is a bite-sized, tactile daily optical logic game built natively for Reddit using **Devvit Web (React + Hono + Redis)**.

Tap mirrors (`/ \`) and beam splitters (`½`) to refract, split, and blend glowing RGB laser beams until every crystal on the 6×6 optical table is charged with its exact color — in as few moves as possible.

---

## ✨ Features

- **Instant, Zero-Tutorial Gameplay**: Tap any mirror or splitter to rotate it 90° and watch glowing laser beams update in real time with additive RGB color blending (`Red + Blue = Magenta`, `Red + Green = Yellow`, `Green + Blue = Cyan`, `R + G + B = White`).
- **Deterministic Daily Puzzles with Exact Optimal Par**: Every UTC day generates the exact same puzzle for all Redditors worldwide. A built-in exact state-space solver verifies every generated puzzle is solvable and calculates the mathematically optimal **Par** move count.
- **Native Reddit Community Loop**:
  - **Subreddit Daily Leaderboard** powered by Devvit Redis Sorted Sets (ranked by fewest moves, tiebroken by solve time).
  - **Daily Streaks & Community Stats** (total solvers, average moves, percentile rank).
  - **One-Click Spoiler-Free Comment Sharing**: Post your star rating, move count, streak, and emoji light-map directly to the Reddit comment thread via `reddit.submitComment`.
  - **Community Puzzle Forge**: Design your own 6×6 optical puzzle, verify solvability live with the built-in solver, and publish it directly as a brand-new Interactive Reddit Post (`reddit.submitCustomPost`).
- **7-Day Archive & Endless Practice Mode**: Catch up on the past week's daily puzzles or play generated Easy, Medium, and Hard puzzles anytime.
- **Synthesized Web Audio**: Zero-dependency Web Audio API harmonics — crisp glass clicks, ascending pentatonic crystal chimes, and victory chords (with mute toggle).

---

## 🛠️ Tech Stack

- **Platform**: Reddit Devvit Web (`@devvit/web`, `@devvit/start`)
- **Frontend**: React 19, TypeScript, Tailwind CSS v4, SVG multi-layer neon bloom rendering, Web Audio API
- **Backend**: Hono server + Devvit Redis (`zAdd`, `zRange`, `zRank`, `hIncrBy`) + Devvit Reddit API (`getCurrentUsername`, `submitComment`, `submitCustomPost`)

---

## 🚀 Local Development & Deployment

```bash
npm install
npm run test:unit     # Run optical physics & 30-day generator tests
npm run test:types    # TypeScript check
npm run lint          # ESLint check
npm run build         # Production build (client + server)
npm run login         # Authenticate with your Reddit developer account
npm run dev           # Launch live Devvit playtest in your test subreddit
```

> **Hackathon Note**: Per Reddit's Game of the Day Hackathon guidelines, keep the app unlisted/uploaded (`npm run deploy` / `devvit upload`) during judging rather than submitting for public app review.
