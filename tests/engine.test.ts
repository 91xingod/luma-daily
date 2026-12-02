import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRotations,
  calculateStars,
  formatShareText,
  generatePuzzle,
  getUtcDateKey,
  simulateBeams,
  solvePuzzleExact,
} from '../src/shared/engine.ts';

describe('LUMA Optical Engine', () => {
  it('generates 30 consecutive daily puzzles that are all unsolved at start and solvable in exact Par', () => {
    for (let dayOffset = -15; dayOffset < 15; dayOffset++) {
      const dateKey = getUtcDateKey(dayOffset);
      const puzzle = generatePuzzle(dateKey, 'daily', dateKey);

      assert.equal(puzzle.size, 6);
      assert.ok(puzzle.par >= 2, `par too small for ${dateKey}: ${puzzle.par}`);

      const startSim = simulateBeams(puzzle.tiles);
      assert.equal(startSim.solved, false, `puzzle ${dateKey} should not start solved`);

      const solvedTiles = applyRotations(puzzle.tiles, puzzle.solutionRotations);
      const solvedSim = simulateBeams(solvedTiles);
      assert.equal(solvedSim.solved, true, `solution failed for ${dateKey}`);
      assert.equal(solvedSim.targetsLit, solvedSim.targetsTotal);

      const exact = solvePuzzleExact(puzzle.tiles);
      assert.equal(exact.solvable, true);
    }
  });

  it('produces identical daily puzzles for the same date seed', () => {
    const a = generatePuzzle('2026-12-02', 'daily', '2026-12-02');
    const b = generatePuzzle('2026-12-02', 'daily', '2026-12-02');
    assert.deepEqual(a, b);
  });

  it('computes star ratings and spoiler-free share text', () => {
    assert.equal(calculateStars(4, 4), 3);
    assert.equal(calculateStars(6, 4), 2);
    assert.equal(calculateStars(8, 4), 1);

    const puzzle = generatePuzzle('2026-12-02', 'daily', '2026-12-02');
    const solvedTiles = applyRotations(puzzle.tiles, puzzle.solutionRotations);
    const sim = simulateBeams(solvedTiles);
    const text = formatShareText({
      title: puzzle.title,
      moves: puzzle.par,
      par: puzzle.par,
      timeSeconds: 18,
      streak: 3,
      tiles: solvedTiles,
      cellColors: sim.cellColors,
    });
    assert.match(text, /⭐⭐⭐/);
    assert.match(text, /🔥 3-day streak/);
  });
});
