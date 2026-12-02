import type { Puzzle, Tile } from './engine';

export interface LeaderboardEntry {
  username: string;
  moves: number;
  timeSeconds: number;
  stars: 1 | 2 | 3;
}

export interface CommunityStats {
  totalSolvers: number;
  parSolvers: number;
  avgMoves: number;
}

export interface PlayerRecord {
  moves: number;
  timeSeconds: number;
  stars: 1 | 2 | 3;
}

export interface InitResponse {
  postId: string;
  username: string;
  subredditName: string;
  todayDateKey: string;
  puzzle: Puzzle;
  isCustomPost: boolean;
  streak: number;
  bestRecord: PlayerRecord | null;
  leaderboard: LeaderboardEntry[];
  stats: CommunityStats;
}

export interface CompleteRequest {
  puzzleId: string;
  dateKey: string;
  moves: number;
  par: number;
  timeSeconds: number;
  isDaily: boolean;
}

export interface CompleteResponse {
  ok: true;
  streak: number;
  rank: number | null;
  percentile: number;
  leaderboard: LeaderboardEntry[];
  stats: CommunityStats;
}

export interface ShareCommentRequest {
  text: string;
}

export interface ShareCommentResponse {
  ok: boolean;
  commentId?: string;
  message?: string;
}

export interface ForgeRequest {
  title: string;
  tiles: Tile[][];
}

export interface ForgeResponse {
  ok: boolean;
  postId?: string;
  url?: string;
  par?: number;
  message?: string;
}
