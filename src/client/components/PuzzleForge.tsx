import React, { useMemo, useState } from 'react';
import {
  COLOR_HEX,
  COLOR_NAME,
  cloneTiles,
  getRotatableCoords,
  simulateBeams,
  solvePuzzleExact,
  type ColorMask,
  type Direction,
  type Tile,
} from '../../shared/engine';
import type { ForgeResponse } from '../../shared/api';
import { OpticalBoard } from './OpticalBoard';

interface PuzzleForgeProps {
  onPublished: (url: string, par: number) => void;
}

type ToolKind = 'emitter' | 'mirror' | 'splitter' | 'target' | 'wall' | 'erase';

function makeStarterGrid(): Tile[][] {
  const tiles: Tile[][] = Array.from({ length: 6 }, () =>
    Array.from({ length: 6 }, () => ({ kind: 'empty' }))
  );
  tiles[0]![1] = { kind: 'emitter', dir: 2, color: 1 };
  tiles[3]![0] = { kind: 'emitter', dir: 1, color: 4 };
  tiles[3]![1] = { kind: 'splitter', rot: 1 };
  tiles[3]![4] = { kind: 'mirror', rot: 1 };
  tiles[5]![4] = { kind: 'target', color: 5 };
  tiles[5]![1] = { kind: 'target', color: 1 };
  return tiles;
}

export const PuzzleForge: React.FC<PuzzleForgeProps> = ({ onPublished }) => {
  const [tiles, setTiles] = useState<Tile[][]>(() => makeStarterGrid());
  const [tool, setTool] = useState<ToolKind>('mirror');
  const [selectedColor, setSelectedColor] = useState<ColorMask>(1);
  const [title, setTitle] = useState('Prism Crossroads');
  const [publishing, setPublishing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const sim = useMemo(() => simulateBeams(tiles), [tiles]);
  const analysis = useMemo(() => {
    const rotCount = getRotatableCoords(tiles).length;
    if (rotCount < 1 || rotCount > 10) {
      return { ok: false, reason: 'Use 1 to 10 mirrors/splitters.' };
    }
    if (sim.targetsTotal === 0) {
      return { ok: false, reason: 'Place at least 1 target crystal.' };
    }
    const exact = solvePuzzleExact(tiles);
    if (!exact.solvable) {
      return { ok: false, reason: 'No valid solution found yet.' };
    }
    return { ok: true, reason: `Verified solvable (${exact.solutions.length} solution${exact.solutions.length > 1 ? 's' : ''})!` };
  }, [tiles, sim.targetsTotal]);

  const handleCellClick = (r: number, c: number) => {
    setStatusMsg(null);
    setTiles((prev) => {
      const next = cloneTiles(prev);
      const cur = next[r]![c]!;

      if (tool === 'erase') {
        next[r]![c] = { kind: 'empty' };
      } else if (tool === 'wall') {
        next[r]![c] = cur.kind === 'wall' ? { kind: 'empty' } : { kind: 'wall' };
      } else if (tool === 'mirror') {
        if (cur.kind === 'mirror') {
          cur.rot = cur.rot === 0 ? 1 : 0;
        } else {
          next[r]![c] = { kind: 'mirror', rot: 0 };
        }
      } else if (tool === 'splitter') {
        if (cur.kind === 'splitter') {
          cur.rot = cur.rot === 0 ? 1 : 0;
        } else {
          next[r]![c] = { kind: 'splitter', rot: 0 };
        }
      } else if (tool === 'emitter') {
        const primary: ColorMask =
          selectedColor === 1 || selectedColor === 2 || selectedColor === 4 ? selectedColor : 1;
        if (cur.kind === 'emitter') {
          cur.dir = (((cur.dir ?? 0) + 1) % 4) as Direction;
          cur.color = primary;
        } else {
          next[r]![c] = { kind: 'emitter', dir: 1, color: primary };
        }
      } else if (tool === 'target') {
        next[r]![c] = { kind: 'target', color: selectedColor };
      }
      return next;
    });
  };

  const handlePublish = async () => {
    if (!analysis.ok) return;
    setPublishing(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/forge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, tiles }),
      });
      const data = (await res.json()) as ForgeResponse;
      if (data.ok && data.url) {
        setStatusMsg(`Published! Optimal Par: ${data.par}`);
        onPublished(data.url, data.par ?? 2);
      } else {
        setStatusMsg(data.message ?? 'Could not publish puzzle.');
      }
    } catch {
      setStatusMsg('Local preview mode: connect to Reddit via devvit playtest to publish posts.');
    } finally {
      setPublishing(false);
    }
  };

  const emitterColors: ColorMask[] = [1, 2, 4];
  const targetColors: ColorMask[] = [1, 2, 4, 3, 5, 6, 7];

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-fuchsia-300">
            Community Puzzle Forge
          </span>
          <span
            className={`text-xs font-medium px-2 py-0.5 rounded-full ${
              analysis.ok
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
            }`}
          >
            {analysis.reason}
          </span>
        </div>

        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={60}
          placeholder="Puzzle title..."
          className="w-full rounded-lg border border-slate-700 bg-slate-950/90 px-3 py-1.5 text-sm text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
        />
      </div>

      {/* Tool Palette */}
      <div className="grid grid-cols-6 gap-1.5">
        {(
          [
            ['mirror', 'Mirror /'],
            ['splitter', 'Split ½'],
            ['emitter', 'Laser'],
            ['target', 'Crystal'],
            ['wall', 'Wall'],
            ['erase', 'Erase'],
          ] as [ToolKind, string][]
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTool(k)}
            className={`rounded-lg py-1.5 text-[11px] font-semibold transition cursor-pointer border ${
              tool === k
                ? 'border-sky-400 bg-sky-500/20 text-white'
                : 'border-slate-800 bg-slate-900/80 text-slate-400 hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Color selector for emitters & targets */}
      {(tool === 'emitter' || tool === 'target') && (
        <div className="flex items-center justify-center gap-2 rounded-lg border border-slate-800 bg-slate-900/60 py-1.5 px-2">
          <span className="text-[11px] text-slate-400">Color:</span>
          {(tool === 'emitter' ? emitterColors : targetColors).map((col) => (
            <button
              key={col}
              type="button"
              title={COLOR_NAME[col]}
              onClick={() => setSelectedColor(col)}
              className={`h-5 w-5 rounded-full border-2 transition cursor-pointer ${
                selectedColor === col ? 'scale-115 border-white' : 'border-transparent opacity-70'
              }`}
              style={{ backgroundColor: COLOR_HEX[col] }}
            />
          ))}
        </div>
      )}

      <OpticalBoard tiles={tiles} sim={sim} onTileClick={handleCellClick} />

      <p className="text-center text-[11px] text-slate-400">
        Tap a tile to place. Tap an existing Laser, Mirror, or Splitter to rotate it.
      </p>

      {statusMsg && (
        <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-center text-xs text-sky-200">
          {statusMsg}
        </div>
      )}

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() =>
            setTiles(
              Array.from({ length: 6 }, () =>
                Array.from({ length: 6 }, () => ({ kind: 'empty' }))
              )
            )
          }
          className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer"
        >
          Clear
        </button>
        <button
          type="button"
          disabled={!analysis.ok || publishing}
          onClick={handlePublish}
          className="flex-1 rounded-xl bg-gradient-to-r from-fuchsia-500 to-sky-500 py-2.5 text-sm font-bold text-white shadow-lg shadow-sky-500/20 transition hover:brightness-110 disabled:opacity-40 cursor-pointer"
        >
          {publishing ? 'Publishing to Subreddit...' : '🚀 Publish Puzzle as Reddit Post'}
        </button>
      </div>
    </div>
  );
};
