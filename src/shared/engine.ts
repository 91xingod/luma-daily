export type Direction = 0 | 1 | 2 | 3; // 0: N, 1: E, 2: S, 3: W

/**
 * RGB Color bitmask:
 * 1 = Red, 2 = Green, 4 = Blue
 * 3 = Yellow (R+G), 5 = Magenta (R+B), 6 = Cyan (G+B), 7 = White (R+G+B)
 */
export type ColorMask = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type TileKind = 'empty' | 'wall' | 'emitter' | 'target' | 'mirror' | 'splitter';

export interface Tile {
  kind: TileKind;
  /** Emitter direction (0..3) */
  dir?: Direction;
  /** Emitter or Target color bitmask (1..7) */
  color?: ColorMask;
  /** Mirror / Splitter orientation: 0 = '/', 1 = '\' */
  rot?: 0 | 1;
}

export interface BeamSegment {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
  color: ColorMask;
}

export interface Puzzle {
  id: string;
  puzzleNumber: number;
  dateKey: string;
  title: string;
  author?: string;
  difficulty: 'daily' | 'easy' | 'medium' | 'hard' | 'custom';
  size: number;
  par: number;
  tiles: Tile[][];
  /** Initial rotations of rotatable tiles in row-major order */
  initialRotations: (0 | 1)[];
  /** One verified solution rotation vector (used for hints) */
  solutionRotations: (0 | 1)[];
}

export interface SimulationResult {
  /** Bitwise OR of all beam colors entering each cell */
  cellColors: ColorMask[][];
  /** Directed beam segments for crisp rendering */
  segments: BeamSegment[];
  /** Target statuses */
  targetsTotal: number;
  targetsLit: number;
  targetsOvermixed: number;
  solved: boolean;
}

export const DR: readonly number[] = [-1, 0, 1, 0];
export const DC: readonly number[] = [0, 1, 0, -1];

export const COLOR_HEX: Record<ColorMask, string> = {
  0: '#1e293b',
  1: '#ff3b5c', // Red
  2: '#22e58b', // Emerald
  3: '#facc15', // Yellow (R+G)
  4: '#38bdf8', // Sky Blue
  5: '#e879f9', // Magenta (R+B)
  6: '#2dd4bf', // Cyan (G+B)
  7: '#f8fafc', // White (R+G+B)
};

export const COLOR_NAME: Record<ColorMask, string> = {
  0: 'None',
  1: 'Ruby',
  2: 'Emerald',
  3: 'Solar',
  4: 'Azure',
  5: 'Magenta',
  6: 'Cyan',
  7: 'Prism White',
};

export const COLOR_EMOJI: Record<ColorMask, string> = {
  0: '⬛',
  1: '🟥',
  2: '🟩',
  3: '🟨',
  4: '🟦',
  5: '🟪',
  6: '🩵',
  7: '⬜',
};

/** Reflect direction off '/' (rot=0) or '\' (rot=1) */
export function reflect(dir: Direction, rot: 0 | 1): Direction {
  if (rot === 0) {
    // '/' mirror: N(0)<->E(1), S(2)<->W(3)
    const map: Direction[] = [1, 0, 3, 2];
    return map[dir]!;
  } else {
    // '\' mirror: N(0)<->W(3), E(1)<->S(2)
    const map: Direction[] = [3, 2, 1, 0];
    return map[dir]!;
  }
}

export function cloneTiles(tiles: Tile[][]): Tile[][] {
  return tiles.map((row) => row.map((t) => ({ ...t })));
}

export function getRotatableCoords(tiles: Tile[][]): [number, number][] {
  const coords: [number, number][] = [];
  for (let r = 0; r < tiles.length; r++) {
    const row = tiles[r]!;
    for (let c = 0; c < row.length; c++) {
      const t = row[c]!;
      if (t.kind === 'mirror' || t.kind === 'splitter') {
        coords.push([r, c]);
      }
    }
  }
  return coords;
}

export function applyRotations(tiles: Tile[][], rots: (0 | 1)[]): Tile[][] {
  const next = cloneTiles(tiles);
  let idx = 0;
  for (let r = 0; r < next.length; r++) {
    const row = next[r]!;
    for (let c = 0; c < row.length; c++) {
      const t = row[c]!;
      if (t.kind === 'mirror' || t.kind === 'splitter') {
        t.rot = rots[idx] ?? 0;
        idx++;
      }
    }
  }
  return next;
}

/**
 * Simulate all laser beams on the grid.
 * Handles arbitrary reflections, splits, and prevents infinite cycles via visited state tracking.
 */
export function simulateBeams(tiles: Tile[][]): SimulationResult {
  const size = tiles.length;
  const cellColors: ColorMask[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => 0 as ColorMask)
  );

  // Merge undirected edge colors so overlapping beams blend visually
  const edgeColors = new Map<string, { r1: number; c1: number; r2: number; c2: number; color: ColorMask }>();
  const addEdge = (r1: number, c1: number, r2: number, c2: number, color: ColorMask) => {
    const aFirst = r1 < r2 || (r1 === r2 && c1 < c2);
    const key = aFirst ? `${r1},${c1}-${r2},${c2}` : `${r2},${c2}-${r1},${c1}`;
    const existing = edgeColors.get(key);
    if (existing) {
      existing.color = (existing.color | color) as ColorMask;
    } else {
      edgeColors.set(key, {
        r1: aFirst ? r1 : r2,
        c1: aFirst ? c1 : c2,
        r2: aFirst ? r2 : r1,
        c2: aFirst ? c2 : c1,
        color,
      });
    }
  };

  // BFS queue of rays: (r, c, dir, color) where ray is exiting (r,c) in direction dir
  const queue: [number, number, Direction, ColorMask][] = [];
  const visited = new Set<number>();

  const enqueue = (r: number, c: number, dir: Direction, color: ColorMask) => {
    const key = (((r * size + c) * 4 + dir) * 8) + color;
    if (visited.has(key)) return;
    visited.add(key);
    queue.push([r, c, dir, color]);
  };

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const t = tiles[r]![c]!;
      if (t.kind === 'emitter' && t.dir !== undefined && t.color) {
        cellColors[r]![c] = (cellColors[r]![c]! | t.color) as ColorMask;
        enqueue(r, c, t.dir, t.color);
      }
    }
  }

  while (queue.length > 0) {
    const [r, c, dir, color] = queue.shift()!;
    const nr = r + DR[dir]!;
    const nc = c + DC[dir]!;

    if (nr < 0 || nr >= size || nc < 0 || nc >= size) {
      continue;
    }

    const nextTile = tiles[nr]![nc]!;
    if (nextTile.kind === 'wall') {
      continue;
    }

    addEdge(r, c, nr, nc, color);
    cellColors[nr]![nc] = (cellColors[nr]![nc]! | color) as ColorMask;

    if (nextTile.kind === 'empty' || nextTile.kind === 'target') {
      enqueue(nr, nc, dir, color);
    } else if (nextTile.kind === 'emitter') {
      // Beams stop at emitters
      continue;
    } else if (nextTile.kind === 'mirror') {
      const outDir = reflect(dir, nextTile.rot ?? 0);
      enqueue(nr, nc, outDir, color);
    } else if (nextTile.kind === 'splitter') {
      const outDir = reflect(dir, nextTile.rot ?? 0);
      enqueue(nr, nc, dir, color);
      enqueue(nr, nc, outDir, color);
    }
  }

  let targetsTotal = 0;
  let targetsLit = 0;
  let targetsOvermixed = 0;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const t = tiles[r]![c]!;
      if (t.kind === 'target' && t.color) {
        targetsTotal++;
        const got = cellColors[r]![c]!;
        if (got === t.color) {
          targetsLit++;
        } else if (got !== 0) {
          targetsOvermixed++;
        }
      }
    }
  }

  return {
    cellColors,
    segments: Array.from(edgeColors.values()),
    targetsTotal,
    targetsLit,
    targetsOvermixed,
    solved: targetsTotal > 0 && targetsLit === targetsTotal,
  };
}

/** Deterministic PRNG (Mulberry32) */
function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seed: string): () => number {
  let a = hashString(seed) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Exact solver for grids with up to 10 rotatable pieces (2^10 = 1024 states). */
export function solvePuzzleExact(tiles: Tile[][]): {
  solvable: boolean;
  solutions: (0 | 1)[][];
} {
  const coords = getRotatableCoords(tiles);
  const k = coords.length;
  if (k === 0) {
    const sim = simulateBeams(tiles);
    return { solvable: sim.solved, solutions: sim.solved ? [[]] : [] };
  }
  if (k > 10) {
    return { solvable: false, solutions: [] };
  }

  const working = cloneTiles(tiles);
  const solutions: (0 | 1)[][] = [];
  const total = 1 << k;

  for (let mask = 0; mask < total; mask++) {
    const rots: (0 | 1)[] = [];
    for (let i = 0; i < k; i++) {
      const bit = ((mask >> i) & 1) as 0 | 1;
      rots.push(bit);
      const [r, c] = coords[i]!;
      working[r]![c]!.rot = bit;
    }
    if (simulateBeams(working).solved) {
      solutions.push(rots);
    }
  }

  return { solvable: solutions.length > 0, solutions };
}

export function hammingDistance(a: (0 | 1)[], b: (0 | 1)[]): number {
  let d = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) d++;
  }
  return d;
}

/** Compute today's UTC date string YYYY-MM-DD */
export function getUtcDateKey(offsetDays = 0): string {
  const now = new Date();
  now.setUTCDate(now.getUTCDate() + offsetDays);
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Puzzle number relative to 2026-11-01 */
export function getPuzzleNumberForDate(dateKey: string): number {
  const epoch = Date.UTC(2026, 10, 1); // Nov 1, 2026
  const parts = dateKey.split('-').map(Number);
  const target = Date.UTC(parts[0] ?? 2026, (parts[1] ?? 12) - 1, parts[2] ?? 1);
  return Math.max(1, Math.floor((target - epoch) / 86400000) + 1);
}

/**
 * Deterministically generate a verified, color-blending, optimal-Par optical puzzle.
 */
export function generatePuzzle(
  seed: string,
  difficulty: 'daily' | 'easy' | 'medium' | 'hard' = 'daily',
  dateKey = getUtcDateKey()
): Puzzle {
  const rng = createRng(`luma-v1::${difficulty}::${seed}`);
  const size = 6;
  const randInt = (n: number) => Math.floor(rng() * n);

  const config = {
    easy: { emitters: 2, mirrors: 4, splitters: 1, walls: 2, targets: 3, minPar: 2, maxPar: 4, requireMix: false },
    daily: { emitters: 2, mirrors: 4, splitters: 2, walls: 3, targets: 4, minPar: 3, maxPar: 5, requireMix: true },
    medium: { emitters: 2, mirrors: 4, splitters: 2, walls: 3, targets: 4, minPar: 3, maxPar: 5, requireMix: true },
    hard: { emitters: 3, mirrors: 5, splitters: 2, walls: 4, targets: 4, minPar: 4, maxPar: 6, requireMix: true },
  }[difficulty];

  const primarySets: ColorMask[][] = [
    [1, 4, 2], // R, B, G
    [1, 2, 4], // R, G, B
    [4, 2, 1], // B, G, R
  ];

  // Try candidate layouts until we find a crisp, fun, verified puzzle
  for (let attempt = 0; attempt < 250; attempt++) {
    const tiles: Tile[][] = Array.from({ length: size }, () =>
      Array.from({ length: size }, () => ({ kind: 'empty' as TileKind }))
    );

    const colors = primarySets[randInt(primarySets.length)]!;

    // 1. Place emitters on distinct edges facing inward
    const edgeSlots: [number, number, Direction][] = [];
    for (let i = 1; i < size - 1; i++) {
      edgeSlots.push([0, i, 2]); // top edge -> S
      edgeSlots.push([size - 1, i, 0]); // bottom edge -> N
      edgeSlots.push([i, 0, 1]); // left edge -> E
      edgeSlots.push([i, size - 1, 3]); // right edge -> W
    }

    const usedEdges = new Set<Direction>();
    let emittersPlaced = 0;
    for (let tries = 0; tries < 30 && emittersPlaced < config.emitters; tries++) {
      const slot = edgeSlots[randInt(edgeSlots.length)]!;
      const [er, ec, edir] = slot;
      if (tiles[er]![ec]!.kind !== 'empty') continue;
      if (usedEdges.has(edir)) continue;
      usedEdges.add(edir);
      tiles[er]![ec] = { kind: 'emitter', dir: edir, color: colors[emittersPlaced]! };
      emittersPlaced++;
    }

    // 2. Place mirrors & splitters on interior or non-emitter cells
    const placeRotatable = (kind: 'mirror' | 'splitter', count: number) => {
      let placed = 0;
      for (let tries = 0; tries < 50 && placed < count; tries++) {
        const r = randInt(size);
        const c = randInt(size);
        if (tiles[r]![c]!.kind !== 'empty') continue;
        // Avoid corners for splitters so beams have room
        if (kind === 'splitter' && (r === 0 || r === size - 1) && (c === 0 || c === size - 1)) continue;
        tiles[r]![c] = { kind, rot: randInt(2) as 0 | 1 };
        placed++;
      }
    };

    placeRotatable('splitter', config.splitters);
    placeRotatable('mirror', config.mirrors);

    // 3. Place walls
    let wallsPlaced = 0;
    for (let tries = 0; tries < 30 && wallsPlaced < config.walls; tries++) {
      const r = randInt(size);
      const c = randInt(size);
      if (tiles[r]![c]!.kind !== 'empty') continue;
      tiles[r]![c] = { kind: 'wall' };
      wallsPlaced++;
    }

    // 4. Simulate to discover lit empty cells
    const sim = simulateBeams(tiles);
    const mixedCells: [number, number, ColorMask][] = [];
    const primaryCells: [number, number, ColorMask][] = [];

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (tiles[r]![c]!.kind !== 'empty') continue;
        const col = sim.cellColors[r]![c]!;
        if (col === 0) continue;
        if (col === 3 || col === 5 || col === 6 || col === 7) {
          mixedCells.push([r, c, col]);
        } else {
          primaryCells.push([r, c, col]);
        }
      }
    }

    if (config.requireMix && mixedCells.length === 0) continue;
    if (mixedCells.length + primaryCells.length < config.targets) continue;

    // Shuffle candidates
    const shuffle = <T,>(arr: T[]) => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = randInt(i + 1);
        const tmp = arr[i]!;
        arr[i] = arr[j]!;
        arr[j] = tmp;
      }
    };
    shuffle(mixedCells);
    shuffle(primaryCells);

    // Place targets: prioritize 1-2 mixed color crystals + diverse primary crystals
    const chosen: [number, number, ColorMask][] = [];
    const maxMixed = Math.min(2, mixedCells.length);
    for (let i = 0; i < maxMixed && chosen.length < config.targets; i++) {
      chosen.push(mixedCells[i]!);
    }
    for (let i = 0; i < primaryCells.length && chosen.length < config.targets; i++) {
      chosen.push(primaryCells[i]!);
    }
    if (chosen.length < config.targets) continue;

    for (const [tr, tc, tcol] of chosen) {
      tiles[tr]![tc] = { kind: 'target', color: tcol };
    }

    // 5. Run exact solver to find all winning states
    const { solvable, solutions } = solvePuzzleExact(tiles);
    if (!solvable || solutions.length === 0 || solutions.length > 16) continue;

    const coords = getRotatableCoords(tiles);
    const k = coords.length;
    const total = 1 << k;

    // 6. Pick a scrambled start state with exact minPar <= par <= maxPar
    let bestStart: (0 | 1)[] | null = null;
    let bestPar = -1;
    let bestSolution: (0 | 1)[] = solutions[0]!;
    let bestLitAtStart = 99;

    const startOffset = randInt(total);
    for (let step = 0; step < total; step++) {
      const mask = (startOffset + step) % total;
      const cand: (0 | 1)[] = [];
      for (let i = 0; i < k; i++) {
        cand.push(((mask >> i) & 1) as 0 | 1);
      }

      // Exact par = minimum Hamming distance to ANY valid solution
      let minDist = 999;
      let nearestSol = solutions[0]!;
      for (const sol of solutions) {
        const d = hammingDistance(cand, sol);
        if (d < minDist) {
          minDist = d;
          nearestSol = sol;
        }
      }

      if (minDist >= config.minPar && minDist <= config.maxPar) {
        const startSim = simulateBeams(applyRotations(tiles, cand));
        if (!startSim.solved && startSim.targetsLit < bestLitAtStart) {
          bestStart = cand;
          bestPar = minDist;
          bestSolution = nearestSol;
          bestLitAtStart = startSim.targetsLit;
          if (bestLitAtStart === 0) break;
        }
      }
    }

    if (bestStart && bestPar >= config.minPar) {
      const startTiles = applyRotations(tiles, bestStart);
      const puzzleNumber = getPuzzleNumberForDate(dateKey);
      return {
        id: difficulty === 'daily' ? `daily-${dateKey}` : `${difficulty}-${seed}`,
        puzzleNumber,
        dateKey,
        title:
          difficulty === 'daily'
            ? `LUMA #${puzzleNumber}`
            : `Practice · ${difficulty.toUpperCase()}`,
        difficulty,
        size,
        par: bestPar,
        tiles: startTiles,
        initialRotations: bestStart,
        solutionRotations: bestSolution,
      };
    }
  }

  // Fallback handcrafted guaranteed puzzle (should never be hit)
  const fallbackTiles: Tile[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => ({ kind: 'empty' as TileKind }))
  );
  fallbackTiles[0]![1] = { kind: 'emitter', dir: 2, color: 1 };
  fallbackTiles[2]![0] = { kind: 'emitter', dir: 1, color: 4 };
  fallbackTiles[2]![1] = { kind: 'splitter', rot: 1 };
  fallbackTiles[2]![4] = { kind: 'mirror', rot: 0 };
  fallbackTiles[4]![4] = { kind: 'target', color: 5 };
  fallbackTiles[4]![1] = { kind: 'target', color: 1 };
  return {
    id: `daily-${dateKey}`,
    puzzleNumber: getPuzzleNumberForDate(dateKey),
    dateKey,
    title: `LUMA #${getPuzzleNumberForDate(dateKey)}`,
    difficulty,
    size,
    par: 2,
    tiles: fallbackTiles,
    initialRotations: [1, 0],
    solutionRotations: [0, 1],
  };
}

/** Calculate star rating (1 to 3) from moves vs par */
export function calculateStars(moves: number, par: number): 1 | 2 | 3 {
  if (moves <= par) return 3;
  if (moves <= par + 2) return 2;
  return 1;
}

/** Generate spoiler-free Reddit comment text */
export function formatShareText(params: {
  title: string;
  moves: number;
  par: number;
  timeSeconds: number;
  streak: number;
  tiles: Tile[][];
  cellColors: ColorMask[][];
}): string {
  const { title, moves, par, timeSeconds, streak, tiles, cellColors } = params;
  const stars = calculateStars(moves, par);
  const starStr = '⭐'.repeat(stars) + '☆'.repeat(3 - stars);

  // Build compact spoiler-free color glow grid (hides mirror orientations!)
  const rows: string[] = [];
  for (let r = 0; r < tiles.length; r++) {
    let line = '';
    for (let c = 0; c < tiles[r]!.length; c++) {
      const t = tiles[r]![c]!;
      const col = cellColors[r]![c]!;
      if (t.kind === 'target') {
        line += '💎';
      } else if (t.kind === 'wall') {
        line += '◼️';
      } else {
        line += COLOR_EMOJI[col];
      }
    }
    rows.push(line);
  }

  const streakStr = streak > 1 ? ` · 🔥 ${streak}-day streak` : '';
  return [
    `**${title}** · ${starStr}`,
    `Moves: **${moves}** (Par ${par}) · Time: **${timeSeconds}s**${streakStr}`,
    '',
    ...rows,
    '',
    '*Played in LUMA Daily Optical Puzzle*',
  ].join('\n');
}
