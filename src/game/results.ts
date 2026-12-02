import type { Level } from '../sim/level/model';
import { rate, type Rating } from '../sim/rating/rate';
import type { RunStats } from '../sim/rating/stats';
import type { BestResult, SaveGame } from './save';

/** Everything the results screen shows about a cleared level. */
export interface LevelClear {
  readonly levelId: string;
  readonly rating: Rating;
  readonly stats: Readonly<RunStats>;
  /** True when this run beat the saved best (or there was none). */
  readonly newRecord: boolean;
  /** The best result before this run, if any. */
  readonly previousBest: BestResult | undefined;
  /** The next level in campaign order, or null after the final one. */
  readonly nextLevel: string | null;
}

/**
 * Rates a cleared run, saves it (completion, unlock, record) and reports what happened.
 * `levelOrder` is the campaign order. A level outside the campaign (dev tools) is rated
 * but not saved.
 */
export function clearLevel(
  save: SaveGame,
  levelOrder: readonly string[],
  levelId: string,
  level: Pick<Level, 'parTime' | 'rankThresholds' | 'objective'>,
  stats: Readonly<RunStats>,
): LevelClear {
  const rating = rate(stats, level);
  const index = levelOrder.indexOf(levelId);
  const previousBest = save.bestResult(levelId);
  let newRecord = false;
  if (index >= 0) {
    const result: BestResult = {
      rank: rating.rank,
      score: rating.score,
      time: stats.time,
      stats: { ...stats },
      breakdown: rating.breakdown.map((l) => ({ ...l })),
    };
    newRecord = save.recordClear(levelId, result).newRecord;
  }
  const nextLevel = index >= 0 ? (levelOrder[index + 1] ?? null) : null;
  return { levelId, rating, stats: { ...stats }, newRecord, previousBest, nextLevel };
}
