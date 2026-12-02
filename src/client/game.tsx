import './index.css';

import { navigateTo } from '@devvit/web/client';
import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  applyRotations,
  calculateStars,
  cloneTiles,
  formatShareText,
  generatePuzzle,
  getRotatableCoords,
  getUtcDateKey,
  simulateBeams,
  type Puzzle,
  type Tile,
} from '../shared/engine';
import type {
  CommunityStats,
  CompleteResponse,
  InitResponse,
  LeaderboardEntry,
  ShareCommentResponse,
} from '../shared/api';
import { OpticalBoard } from './components/OpticalBoard';
import { PuzzleForge } from './components/PuzzleForge';
import { sound } from './sound';

type TabMode = 'play' | 'archive' | 'leaderboard' | 'forge';

export const Game = () => {
  const [tab, setTab] = useState<TabMode>('play');
  const [loading, setLoading] = useState(true);
  const [username, setUsername] = useState('Redditor');
  const [todayDateKey, setTodayDateKey] = useState(() => getUtcDateKey());
  const [puzzle, setPuzzle] = useState<Puzzle>(() =>
    generatePuzzle(getUtcDateKey(), 'daily', getUtcDateKey())
  );
  const [tiles, setTiles] = useState<Tile[][]>(() => cloneTiles(puzzle.tiles));
  const [moves, setMoves] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [solved, setSolved] = useState(false);
  const [showVictory, setShowVictory] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [muted, setMuted] = useState(false);
  const [hintCoord, setHintCoord] = useState<[number, number] | null>(null);

  // Community / Redis state
  const [streak, setStreak] = useState(0);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [stats, setStats] = useState<CommunityStats>({
    totalSolvers: 0,
    parSolvers: 0,
    avgMoves: 0,
  });
  const [rank, setRank] = useState<number | null>(null);
  const [percentile, setPercentile] = useState<number | null>(null);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  const prevLitRef = useRef(0);

  // Load initial state from Devvit server (with seamless local fallback)
  useEffect(() => {
    let active = true;
    fetch('/api/init')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('No Devvit API'))))
      .then((data: InitResponse) => {
        if (!active) return;
        setUsername(data.username);
        setTodayDateKey(data.todayDateKey);
        setPuzzle(data.puzzle);
        setTiles(cloneTiles(data.puzzle.tiles));
        setStreak(data.streak);
        setLeaderboard(data.leaderboard);
        setStats(data.stats);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        // Standalone local preview mode
        const savedStreak = parseInt(localStorage.getItem('luma_streak') ?? '0', 10) || 0;
        setStreak(savedStreak);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Timer
  useEffect(() => {
    if (loading || solved || tab !== 'play') return;
    const id = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [loading, solved, tab]);

  const sim = useMemo(() => simulateBeams(tiles), [tiles]);

  const loadPuzzle = useCallback((nextPuzzle: Puzzle) => {
    setPuzzle(nextPuzzle);
    setTiles(cloneTiles(nextPuzzle.tiles));
    setMoves(0);
    setElapsed(0);
    setSolved(false);
    setShowVictory(false);
    setHintCoord(null);
    setShareStatus(null);
    prevLitRef.current = 0;
    setTab('play');
  }, []);

  const submitCompletion = useCallback(
    async (finalMoves: number, finalTime: number, currentPuzzle: Puzzle) => {
      try {
        const res = await fetch('/api/complete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            puzzleId: currentPuzzle.id,
            dateKey: currentPuzzle.dateKey,
            moves: finalMoves,
            par: currentPuzzle.par,
            timeSeconds: finalTime,
            isDaily: currentPuzzle.difficulty === 'daily' && currentPuzzle.dateKey === todayDateKey,
          }),
        });
        if (!res.ok) throw new Error('offline');
        const data = (await res.json()) as CompleteResponse;
        setStreak(data.streak);
        setLeaderboard(data.leaderboard);
        setStats(data.stats);
        setRank(data.rank);
        setPercentile(data.percentile);
      } catch {
        // Local fallback persistence
        if (currentPuzzle.difficulty === 'daily') {
          const nextStreak = Math.max(1, streak + (streak === 0 ? 1 : 0));
          setStreak(nextStreak);
          try {
            localStorage.setItem('luma_streak', String(nextStreak));
          } catch {
            // ignore
          }
        }
        setLeaderboard((prev) => {
          const entry: LeaderboardEntry = {
            username,
            moves: finalMoves,
            timeSeconds: finalTime,
            stars: calculateStars(finalMoves, currentPuzzle.par),
          };
          return [entry, ...prev.filter((e) => e.username !== username)]
            .sort((a, b) => a.moves - b.moves || a.timeSeconds - b.timeSeconds)
            .slice(0, 10);
        });
      }
    },
    [streak, todayDateKey, username]
  );

  const handleTileClick = (r: number, c: number) => {
    if (solved) return;
    const target = tiles[r]?.[c];
    if (!target || (target.kind !== 'mirror' && target.kind !== 'splitter')) return;

    const next = cloneTiles(tiles);
    const tile = next[r]![c]!;
    tile.rot = tile.rot === 0 ? 1 : 0;

    const nextMoves = moves + 1;
    const nextSim = simulateBeams(next);

    setTiles(next);
    setMoves(nextMoves);
    setHintCoord(null);

    if (nextSim.solved) {
      sound.playVictory();
      setSolved(true);
      window.setTimeout(() => setShowVictory(true), 420);
      void submitCompletion(nextMoves, elapsed, puzzle);
    } else if (nextSim.targetsLit > prevLitRef.current) {
      sound.playCrystal(nextSim.targetsLit);
    } else {
      sound.playRotate();
    }
    prevLitRef.current = nextSim.targetsLit;
  };

  const handleReset = () => {
    setTiles(applyRotations(puzzle.tiles, puzzle.initialRotations));
    setMoves(0);
    setHintCoord(null);
    setSolved(false);
    setShowVictory(false);
    prevLitRef.current = 0;
  };

  const handleHint = () => {
    if (solved) return;
    const coords = getRotatableCoords(tiles);
    for (let i = 0; i < coords.length; i++) {
      const [r, c] = coords[i]!;
      const curRot = tiles[r]![c]!.rot ?? 0;
      if (curRot !== puzzle.solutionRotations[i]) {
        setHintCoord([r, c]);
        return;
      }
    }
  };

  const shareText = useMemo(
    () =>
      formatShareText({
        title: puzzle.title,
        moves: Math.max(1, moves),
        par: puzzle.par,
        timeSeconds: elapsed,
        streak,
        tiles,
        cellColors: sim.cellColors,
      }),
    [puzzle.title, puzzle.par, moves, elapsed, streak, tiles, sim.cellColors]
  );

  const handlePostComment = async () => {
    setSharing(true);
    setShareStatus(null);
    try {
      const res = await fetch('/api/share-comment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: shareText }),
      });
      const data = (await res.json()) as ShareCommentResponse;
      if (data.ok) {
        setShareStatus('Posted to Reddit comments!');
      } else {
        await navigator.clipboard?.writeText(shareText);
        setShareStatus('Copied to clipboard (paste in comments)!');
      }
    } catch {
      await navigator.clipboard?.writeText(shareText).catch(() => {});
      setShareStatus('Copied result to clipboard!');
    } finally {
      setSharing(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setShareStatus('Copied to clipboard!');
    } catch {
      setShareStatus('Select and copy from preview above.');
    }
  };

  const toggleMute = () => {
    sound.muted = !muted;
    setMuted(!muted);
  };

  const formatTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  return (
    <div className="flex min-h-screen flex-col items-center bg-[#070b14] px-3 py-2 text-slate-100">
      <div className="flex w-full max-w-[420px] flex-col gap-2">
        {/* Top Header */}
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="bg-gradient-to-r from-rose-400 via-fuchsia-300 to-sky-400 bg-clip-text text-xl font-black tracking-tight text-transparent">
              LUMA
            </span>
            <span className="rounded-md border border-slate-800 bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
              {puzzle.title}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {streak > 0 && (
              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                🔥 {streak}
              </span>
            )}
            <button
              type="button"
              onClick={toggleMute}
              title={muted ? 'Unmute audio' : 'Mute audio'}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-xs text-slate-300 hover:border-slate-600 cursor-pointer"
            >
              {muted ? '🔇' : '🔊'}
            </button>
            <button
              type="button"
              onClick={() => setShowHelp(true)}
              title="How to play"
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-xs font-bold text-slate-300 hover:border-slate-600 cursor-pointer"
            >
              ?
            </button>
          </div>
        </header>

        {/* Navigation Tabs */}
        <nav className="grid grid-cols-4 gap-1 rounded-xl border border-slate-800/80 bg-slate-900/70 p-1">
          {(
            [
              ['play', 'Play'],
              ['archive', 'Archive'],
              ['leaderboard', 'Ranks'],
              ['forge', 'Forge'],
            ] as [TabMode, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-lg py-1.5 text-xs font-semibold transition cursor-pointer ${
                tab === id
                  ? 'bg-slate-800 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {/* PLAY TAB */}
        {tab === 'play' && (
          <>
            {/* Status HUD */}
            <div className="grid grid-cols-4 gap-2 rounded-xl border border-slate-800/80 bg-slate-900/60 px-3 py-2 text-center">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Moves</div>
                <div className="text-sm font-bold text-white">
                  {moves}
                  <span className="text-[11px] font-normal text-slate-400">/{puzzle.par}</span>
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Crystals</div>
                <div className="text-sm font-bold text-emerald-300">
                  {sim.targetsLit}/{sim.targetsTotal}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Time</div>
                <div className="text-sm font-bold text-sky-300">{formatTime(elapsed)}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Solvers</div>
                <div className="text-sm font-bold text-fuchsia-300">{stats.totalSolvers}</div>
              </div>
            </div>

            {/* Interactive Optical Board */}
            <OpticalBoard
              tiles={tiles}
              sim={sim}
              onTileClick={handleTileClick}
              hintCoord={hintCoord}
            />

            {/* Compact Color-Mixing Legend */}
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-xl border border-slate-800/70 bg-slate-900/50 px-3 py-1.5 text-[11px] text-slate-300">
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#ff3b5c]" />+
                <span className="h-2 w-2 rounded-full bg-[#38bdf8]" />=
                <span className="font-semibold text-[#e879f9]">Magenta</span>
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#ff3b5c]" />+
                <span className="h-2 w-2 rounded-full bg-[#22e58b]" />=
                <span className="font-semibold text-[#facc15]">Yellow</span>
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#22e58b]" />+
                <span className="h-2 w-2 rounded-full bg-[#38bdf8]" />=
                <span className="font-semibold text-[#2dd4bf]">Cyan</span>
              </span>
            </div>

            {/* Action Bar */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleReset}
                className="flex-1 rounded-xl border border-slate-800 bg-slate-900 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                ↺ Reset
              </button>
              <button
                type="button"
                onClick={handleHint}
                disabled={solved}
                className="flex-1 rounded-xl border border-amber-500/30 bg-amber-500/10 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/20 disabled:opacity-40 cursor-pointer"
              >
                💡 Hint
              </button>
              {solved && (
                <button
                  type="button"
                  onClick={() => setShowVictory(true)}
                  className="flex-1 rounded-xl bg-gradient-to-r from-emerald-500 to-sky-500 py-2 text-xs font-bold text-white cursor-pointer"
                >
                  🏆 Results
                </button>
              )}
            </div>
          </>
        )}

        {/* ARCHIVE & PRACTICE TAB */}
        {tab === 'archive' && (
          <div className="flex flex-col gap-3">
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
              <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-sky-300">
                Past 7 Daily Puzzles
              </h2>
              <div className="grid grid-cols-2 gap-2">
                {Array.from({ length: 7 }, (_, i) => {
                  const dk = getUtcDateKey(-i);
                  const p = generatePuzzle(dk, 'daily', dk);
                  return (
                    <button
                      key={dk}
                      type="button"
                      onClick={() => loadPuzzle(p)}
                      className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition cursor-pointer ${
                        puzzle.id === p.id
                          ? 'border-sky-400 bg-sky-500/15'
                          : 'border-slate-800 bg-slate-950/70 hover:border-slate-600'
                      }`}
                    >
                      <span className="text-xs font-bold text-white">
                        {i === 0 ? `Today · ${p.title}` : p.title}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {dk} · Par {p.par}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
              <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-fuchsia-300">
                Endless Practice Mode
              </h2>
              <div className="grid grid-cols-3 gap-2">
                {(['easy', 'medium', 'hard'] as const).map((diff) => (
                  <button
                    key={diff}
                    type="button"
                    onClick={() => {
                      const seed = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
                      loadPuzzle(generatePuzzle(seed, diff, todayDateKey));
                    }}
                    className="rounded-xl border border-slate-700 bg-slate-950/80 py-2.5 text-xs font-bold uppercase tracking-wide text-slate-200 hover:border-fuchsia-400 hover:text-white cursor-pointer"
                  >
                    {diff}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* LEADERBOARD TAB */}
        {tab === 'leaderboard' && (
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">🏆 {puzzle.title} Leaderboard</h2>
              <span className="text-[11px] text-slate-400">
                {stats.totalSolvers} solved · avg {stats.avgMoves || '-'} moves
              </span>
            </div>

            {leaderboard.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Be the first Redditor to solve this puzzle and claim #1!
              </div>
            ) : (
              <ul className="divide-y divide-slate-800/80">
                {leaderboard.map((entry, idx) => (
                  <li
                    key={`${entry.username}-${idx}`}
                    className={`flex items-center justify-between py-2 text-xs ${
                      entry.username === username ? 'text-sky-300 font-bold' : 'text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-5 text-slate-400">#{idx + 1}</span>
                      <span>u/{entry.username}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span>{'⭐'.repeat(entry.stars)}</span>
                      <span className="font-mono text-emerald-300">{entry.moves}m</span>
                      <span className="font-mono text-slate-400">{formatTime(entry.timeSeconds)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* PUZZLE FORGE TAB */}
        {tab === 'forge' && (
          <PuzzleForge
            onPublished={(url) => {
              try {
                navigateTo(url);
              } catch {
                // local mode
              }
            }}
          />
        )}
      </div>

      {/* VICTORY MODAL */}
      {showVictory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-[380px] rounded-2xl border border-slate-700 bg-[#0d1527] p-5 shadow-2xl">
            <div className="text-center">
              <div className="text-3xl tracking-widest">
                {'⭐'.repeat(calculateStars(moves, puzzle.par))}
                {'☆'.repeat(3 - calculateStars(moves, puzzle.par))}
              </div>
              <h2 className="mt-1 text-xl font-black text-white">Spectrum Aligned!</h2>
              <p className="text-xs text-slate-400">
                {puzzle.title} · {moves} moves (Par {puzzle.par}) · {formatTime(elapsed)}
              </p>
              {percentile !== null && (
                <p className="mt-1 text-xs font-semibold text-emerald-300">
                  Ranked #{rank} · Faster than {percentile}% of players!
                </p>
              )}
            </div>

            <pre className="my-3 overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/90 p-3 text-center text-[11px] leading-snug text-slate-200">
              {shareText}
            </pre>

            {shareStatus && (
              <div className="mb-2 text-center text-xs font-medium text-emerald-300">
                {shareStatus}
              </div>
            )}

            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={sharing}
                onClick={handlePostComment}
                className="w-full rounded-xl bg-gradient-to-r from-rose-500 via-fuchsia-500 to-sky-500 py-2.5 text-sm font-bold text-white shadow-lg transition hover:brightness-110 cursor-pointer"
              >
                {sharing ? 'Posting...' : '💬 Post Result to Comments'}
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="rounded-xl border border-slate-700 bg-slate-900 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
                >
                  📋 Copy Grid
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowVictory(false);
                    setTab('archive');
                  }}
                  className="rounded-xl border border-slate-700 bg-slate-900 py-2 text-xs font-semibold text-sky-300 hover:bg-slate-800 cursor-pointer"
                >
                  Play More →
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowVictory(false)}
                className="mt-1 text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* HOW TO PLAY MODAL */}
      {showHelp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-[360px] rounded-2xl border border-slate-700 bg-[#0d1527] p-5 shadow-2xl">
            <h2 className="text-lg font-black text-white">How to Play LUMA</h2>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-300">
              <li>
                <strong className="text-sky-300">1. Tap Mirrors (/ \)</strong> to flip them 90° and
                bounce laser beams across the grid.
              </li>
              <li>
                <strong className="text-fuchsia-300">2. Tap Splitters (½)</strong> to let a beam
                pass straight through <em>and</em> reflect 90° at the same time.
              </li>
              <li>
                <strong className="text-emerald-300">3. Blend Colors</strong>: Crossing beams mix
                additively (Red + Blue = Magenta, Red + Green = Yellow, Green + Blue = Cyan).
              </li>
              <li>
                <strong className="text-amber-300">4. Charge Every Crystal</strong> with its exact
                color in Par moves for ⭐⭐⭐!
              </li>
            </ul>
            <button
              type="button"
              onClick={() => setShowHelp(false)}
              className="mt-4 w-full rounded-xl bg-sky-500 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400 cursor-pointer"
            >
              Got it!
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Game />
  </StrictMode>
);
