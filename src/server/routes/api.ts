import { Hono } from 'hono';
import { context, redis, reddit } from '@devvit/web/server';
import {
  applyRotations,
  calculateStars,
  generatePuzzle,
  getPuzzleNumberForDate,
  getRotatableCoords,
  getUtcDateKey,
  hammingDistance,
  simulateBeams,
  solvePuzzleExact,
  type Puzzle,
} from '../../shared/engine';
import type {
  CommunityStats,
  CompleteRequest,
  CompleteResponse,
  ForgeRequest,
  ForgeResponse,
  InitResponse,
  LeaderboardEntry,
  PlayerRecord,
  ShareCommentRequest,
  ShareCommentResponse,
} from '../../shared/api';

type ErrorResponse = {
  status: 'error';
  message: string;
};

export const api = new Hono();

const encodeScore = (moves: number, timeSeconds: number): number =>
  Math.max(1, Math.floor(moves)) * 10000 + Math.min(9999, Math.max(0, Math.floor(timeSeconds)));

const decodeScore = (score: number): { moves: number; timeSeconds: number } => ({
  moves: Math.floor(score / 10000),
  timeSeconds: Math.floor(score % 10000),
});

async function fetchLeaderboard(puzzleId: string, par: number): Promise<LeaderboardEntry[]> {
  const raw = await redis.zRange(`luma:lb:${puzzleId}`, 0, 9, { by: 'rank' });
  return raw.map((entry) => {
    const { moves, timeSeconds } = decodeScore(entry.score);
    return {
      username: entry.member,
      moves,
      timeSeconds,
      stars: calculateStars(moves, par),
    };
  });
}

async function fetchStats(puzzleId: string): Promise<CommunityStats> {
  const raw = await redis.hGetAll(`luma:stats:${puzzleId}`);
  const totalSolvers = parseInt(raw['solvers'] ?? '0', 10) || 0;
  const parSolvers = parseInt(raw['parSolvers'] ?? '0', 10) || 0;
  const totalMoves = parseInt(raw['totalMoves'] ?? '0', 10) || 0;
  return {
    totalSolvers,
    parSolvers,
    avgMoves: totalSolvers > 0 ? Math.round((totalMoves / totalSolvers) * 10) / 10 : 0,
  };
}

api.get('/init', async (c) => {
  const { postId, subredditName } = context;

  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Missing postId in context' }, 400);
  }

  try {
    const todayDateKey = getUtcDateKey();
    const [usernameRaw, customJson] = await Promise.all([
      reddit.getCurrentUsername(),
      redis.get(`luma:post:${postId}:custom`),
    ]);

    const username = usernameRaw ?? 'anonymous';
    let puzzle: Puzzle;
    let isCustomPost = false;

    if (customJson) {
      puzzle = JSON.parse(customJson) as Puzzle;
      isCustomPost = true;
    } else {
      puzzle = generatePuzzle(todayDateKey, 'daily', todayDateKey);
    }

    const [streakRaw, bestScoreRaw, leaderboard, stats] = await Promise.all([
      redis.get(`luma:user:${username}:streak`),
      redis.zScore(`luma:lb:${puzzle.id}`, username),
      fetchLeaderboard(puzzle.id, puzzle.par),
      fetchStats(puzzle.id),
    ]);

    let bestRecord: PlayerRecord | null = null;
    if (bestScoreRaw !== undefined && bestScoreRaw !== null) {
      const { moves, timeSeconds } = decodeScore(bestScoreRaw);
      bestRecord = {
        moves,
        timeSeconds,
        stars: calculateStars(moves, puzzle.par),
      };
    }

    return c.json<InitResponse>({
      postId,
      username,
      subredditName: subredditName ?? 'devvit',
      todayDateKey,
      puzzle,
      isCustomPost,
      streak: parseInt(streakRaw ?? '0', 10) || 0,
      bestRecord,
      leaderboard,
      stats,
    });
  } catch (error) {
    console.error('LUMA init error:', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: error instanceof Error ? error.message : 'Init failed' },
      500
    );
  }
});

api.post('/complete', async (c) => {
  try {
    const body = await c.req.json<CompleteRequest>();
    const username = (await reddit.getCurrentUsername()) ?? 'anonymous';
    const { puzzleId, dateKey, moves, par, timeSeconds, isDaily } = body;

    if (!puzzleId || moves < 1 || timeSeconds < 0) {
      return c.json<ErrorResponse>({ status: 'error', message: 'Invalid completion payload' }, 400);
    }

    const lbKey = `luma:lb:${puzzleId}`;
    const statsKey = `luma:stats:${puzzleId}`;
    const newScore = encodeScore(moves, timeSeconds);

    const existingScore = await redis.zScore(lbKey, username);
    const isFirstSolve = existingScore === undefined || existingScore === null;

    if (isFirstSolve || newScore < existingScore) {
      await redis.zAdd(lbKey, { member: username, score: newScore });
    }

    if (isFirstSolve) {
      await redis.hIncrBy(statsKey, 'solvers', 1);
      await redis.hIncrBy(statsKey, 'totalMoves', moves);
      if (moves <= par) {
        await redis.hIncrBy(statsKey, 'parSolvers', 1);
      }
    }

    // Update daily streak
    let streak = parseInt((await redis.get(`luma:user:${username}:streak`)) ?? '0', 10) || 0;
    if (isDaily) {
      const lastDate = await redis.get(`luma:user:${username}:lastDate`);
      const yesterday = getUtcDateKey(-1);
      if (lastDate !== dateKey) {
        streak = lastDate === yesterday ? streak + 1 : 1;
        await Promise.all([
          redis.set(`luma:user:${username}:streak`, String(streak)),
          redis.set(`luma:user:${username}:lastDate`, dateKey),
        ]);
      }
    }

    const [rankRaw, totalCard, leaderboard, stats] = await Promise.all([
      redis.zRank(lbKey, username),
      redis.zCard(lbKey),
      fetchLeaderboard(puzzleId, par),
      fetchStats(puzzleId),
    ]);

    const rank = rankRaw !== undefined && rankRaw !== null ? rankRaw + 1 : null;
    const percentile =
      rank && totalCard > 1
        ? Math.max(1, Math.min(99, Math.round(((totalCard - rank) / (totalCard - 1)) * 100)))
        : 100;

    return c.json<CompleteResponse>({
      ok: true,
      streak,
      rank,
      percentile,
      leaderboard,
      stats,
    });
  } catch (error) {
    console.error('LUMA complete error:', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: error instanceof Error ? error.message : 'Failed to save score' },
      500
    );
  }
});

api.post('/share-comment', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ShareCommentResponse>({ ok: false, message: 'No active post context' }, 400);
  }

  try {
    const { text } = await c.req.json<ShareCommentRequest>();
    if (!text || text.trim().length === 0) {
      return c.json<ShareCommentResponse>({ ok: false, message: 'Empty share text' }, 400);
    }

    const comment = await reddit.submitComment({
      id: postId,
      text: text.slice(0, 1500),
    });

    return c.json<ShareCommentResponse>({
      ok: true,
      commentId: comment.id,
    });
  } catch (error) {
    console.error('Share comment error:', error);
    return c.json<ShareCommentResponse>({
      ok: false,
      message: error instanceof Error ? error.message : 'Could not post comment',
    });
  }
});

api.post('/forge', async (c) => {
  const { subredditName } = context;
  try {
    const { title, tiles } = await c.req.json<ForgeRequest>();
    const username = (await reddit.getCurrentUsername()) ?? 'anonymous';

    if (!tiles || tiles.length !== 6) {
      return c.json<ForgeResponse>({ ok: false, message: 'Grid must be 6x6' }, 400);
    }

    const coords = getRotatableCoords(tiles);
    if (coords.length < 1 || coords.length > 10) {
      return c.json<ForgeResponse>(
        { ok: false, message: 'Place between 1 and 10 mirrors/splitters.' },
        400
      );
    }

    const { solvable, solutions } = solvePuzzleExact(tiles);
    if (!solvable || solutions.length === 0) {
      return c.json<ForgeResponse>(
        { ok: false, message: 'Puzzle has no valid solution! Check your beam paths and colors.' },
        400
      );
    }

    // Find a scrambled start state with max distance (up to 5) that is NOT already solved
    const k = coords.length;
    const total = 1 << k;
    let bestStart: (0 | 1)[] | null = null;
    let bestPar = 0;
    let bestSol = solutions[0]!;

    for (let mask = 0; mask < total; mask++) {
      const cand: (0 | 1)[] = [];
      for (let i = 0; i < k; i++) cand.push(((mask >> i) & 1) as 0 | 1);

      let minDist = 999;
      let nearestSol = solutions[0]!;
      for (const sol of solutions) {
        const d = hammingDistance(cand, sol);
        if (d < minDist) {
          minDist = d;
          nearestSol = sol;
        }
      }

      if (minDist >= 1 && minDist > bestPar && minDist <= 6) {
        const sim = simulateBeams(applyRotations(tiles, cand));
        if (!sim.solved) {
          bestStart = cand;
          bestPar = minDist;
          bestSol = nearestSol;
        }
      }
    }

    if (!bestStart) {
      return c.json<ForgeResponse>(
        { ok: false, message: 'Puzzle is always solved regardless of mirror angles.' },
        400
      );
    }

    const cleanTitle = (title || 'Optical Challenge').trim().slice(0, 60);
    const post = await reddit.submitCustomPost({
      title: `🔮 LUMA Forge: ${cleanTitle} (Par ${bestPar} · by u/${username})`,
    });

    const dateKey = getUtcDateKey();
    const customPuzzle: Puzzle = {
      id: `custom-${post.id}`,
      puzzleNumber: getPuzzleNumberForDate(dateKey),
      dateKey,
      title: cleanTitle,
      author: username,
      difficulty: 'custom',
      size: 6,
      par: bestPar,
      tiles: applyRotations(tiles, bestStart),
      initialRotations: bestStart,
      solutionRotations: bestSol,
    };

    await redis.set(`luma:post:${post.id}:custom`, JSON.stringify(customPuzzle));

    return c.json<ForgeResponse>({
      ok: true,
      postId: post.id,
      par: bestPar,
      url: `https://reddit.com/r/${subredditName}/comments/${post.id}`,
    });
  } catch (error) {
    console.error('Forge error:', error);
    return c.json<ForgeResponse>(
      { ok: false, message: error instanceof Error ? error.message : 'Failed to publish puzzle' },
      500
    );
  }
});
