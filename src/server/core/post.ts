import { reddit } from '@devvit/web/server';
import { getPuzzleNumberForDate, getUtcDateKey } from '../../shared/engine';

export const createPost = async (customTitle?: string) => {
  const dateKey = getUtcDateKey();
  const num = getPuzzleNumberForDate(dateKey);
  const title = customTitle ?? `🔦 LUMA #${num} — Daily Optical Prism Puzzle (${dateKey})`;

  return await reddit.submitCustomPost({
    title,
  });
};
