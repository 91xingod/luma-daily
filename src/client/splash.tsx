import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import {
  applyRotations,
  generatePuzzle,
  getUtcDateKey,
  simulateBeams,
} from '../shared/engine';
import { OpticalBoard } from './components/OpticalBoard';

export const Splash = () => {
  const dateKey = getUtcDateKey();
  const preview = useMemo(() => {
    const puzzle = generatePuzzle(dateKey, 'daily', dateKey);
    // Show solved glowing preview beams on the splash card for maximum visual pop in the Reddit feed
    const solvedTiles = applyRotations(puzzle.tiles, puzzle.solutionRotations);
    const sim = simulateBeams(solvedTiles);
    return { puzzle, solvedTiles, sim };
  }, [dateKey]);

  const username = context?.username;

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#070b14] px-4 py-6 text-slate-100">
      {/* Ambient prism aura */}
      <div
        className="pointer-events-none absolute -top-24 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full blur-3xl opacity-25"
        style={{ background: 'linear-gradient(135deg, #ff3b5c, #e879f9, #38bdf8)' }}
      />

      <div className="relative z-10 flex w-full max-w-md flex-col items-center gap-4">
        {/* Header badge */}
        <div className="flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-500/10 px-3 py-1 text-[11px] font-semibold tracking-wider text-sky-300 uppercase">
          <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
          Daily Puzzle #{preview.puzzle.puzzleNumber} · {dateKey}
        </div>

        {/* Title */}
        <div className="text-center">
          <h1 className="bg-gradient-to-r from-rose-400 via-fuchsia-300 to-sky-400 bg-clip-text text-4xl font-black tracking-tight text-transparent">
            LUMA
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Rotate mirrors · Blend laser colors · Charge every crystal
          </p>
        </div>

        {/* Live Glowing Board Preview */}
        <div className="w-full animate-float">
          <OpticalBoard
            tiles={preview.solvedTiles}
            sim={preview.sim}
            interactive={false}
            compact={true}
          />
        </div>

        {/* CTA Button */}
        <button
          type="button"
          onClick={(e) => {
            try {
              requestExpandedMode(e.nativeEvent, 'game');
            } catch {
              window.location.href = '/game.html';
            }
          }}
          className="group relative flex w-full max-w-[260px] items-center justify-center gap-2 rounded-full bg-gradient-to-r from-rose-500 via-fuchsia-500 to-sky-500 px-6 py-3 text-sm font-bold text-white shadow-[0_0_25px_rgba(232,121,249,0.4)] transition hover:scale-[1.03] active:scale-[0.98] cursor-pointer"
        >
          <span>Play Today&apos;s Puzzle</span>
          <span className="transition-transform group-hover:translate-x-1">→</span>
        </button>

        {/* Sub-meta */}
        <div className="flex items-center gap-3 text-[11px] text-slate-400">
          <span>Par {preview.puzzle.par}</span>
          <span>•</span>
          <span>6×6 Optical Grid</span>
          {username && (
            <>
              <span>•</span>
              <span className="text-slate-300">u/{username}</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
