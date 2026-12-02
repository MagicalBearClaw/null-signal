import type { Level } from '../level/model';
import type { Rank } from './rank';
import type { RunStats } from './stats';
import { RATING_WEIGHTS, type RatingWeights } from './weights';

export { RANKS, type Rank } from './rank';

/** One row of the results screen: what was measured and what it was worth. */
export interface BreakdownLine {
  /** Which part of the score, e.g. "time", "kills". Stable keys; the UI labels them. */
  readonly key: string;
  /** The raw stat behind it (seconds, count, health...). */
  readonly value: number;
  /** Points this line adds (positive) or costs (negative). */
  readonly points: number;
}

export interface Rating {
  readonly score: number;
  readonly rank: Rank;
  readonly breakdown: readonly BreakdownLine[];
  /** True when a rule (sneak: no kills, no alerts) knocked an S down to A. */
  readonly capped: boolean;
}

/** The level data the rating reads. */
export type RatedLevel = Pick<Level, 'parTime' | 'rankThresholds' | 'objective'>;

/** Penalty lines in results-screen order: the stat they read and the weight per unit. */
const PENALTIES = [
  ['kills', 'kill'],
  ['neutralized', 'neutralized'],
  ['alerts', 'alert'],
  ['spotted', 'spotted'],
  ['damageTaken', 'damageTaken'],
  ['continues', 'continue'],
  ['itemsUsed', 'itemUsed'],
  ['ammoUsed', 'ammoUsed'],
] as const satisfies readonly (readonly [keyof RunStats, keyof RatingWeights])[];

/**
 * The scoring formula: turns a run into breakdown lines whose points add up to the score.
 * The score is clamped at 0 afterwards, so lines may push it negative.
 *
 * - `base`: a flawless run at par is worth `w.base`.
 * - `time`: linear either side of par. Every second over costs `overParPerSecond`; every
 *   second under earns the smaller `underParPerSecond`, up to `underParCap`, so speed is a
 *   tiebreaker and never outweighs playing clean.
 * - One line per penalty stat: `-(count × weight)`. Every line is always present (at 0
 *   when clean) so the results screen has a fixed layout.
 */
export function scoreLines(stats: RunStats, level: RatedLevel, w: RatingWeights): BreakdownLine[] {
  const delta = stats.time - level.parTime;
  const timePoints =
    delta > 0 ? -delta * w.overParPerSecond : Math.min(-delta * w.underParPerSecond, w.underParCap);
  const lines: BreakdownLine[] = [
    { key: 'base', value: level.parTime, points: w.base },
    { key: 'time', value: stats.time, points: timePoints || 0 },
  ];
  for (const [stat, weight] of PENALTIES) {
    const count = stats[stat];
    lines.push({ key: stat, value: count, points: count === 0 ? 0 : -count * w[weight] });
  }
  return lines;
}

/** Letter rank for a score: the first threshold it reaches, else D. */
export function rankFor(score: number, t: RatedLevel['rankThresholds']): Rank {
  if (score >= t.S) return 'S';
  if (score >= t.A) return 'A';
  if (score >= t.B) return 'B';
  if (score >= t.C) return 'C';
  return 'D';
}

/**
 * Rank rules on top of the score. On a `sneak` level an S needs 0 kills and 0 alerts;
 * otherwise the best rank is A.
 */
export function applyRankRules(
  rank: Rank,
  stats: RunStats,
  objective: string,
): { rank: Rank; capped: boolean } {
  const dirty = stats.kills > 0 || stats.alerts > 0;
  if (rank === 'S' && objective === 'sneak' && dirty) return { rank: 'A', capped: true };
  return { rank, capped: false };
}

/** Rates a finished run. Pure: same stats and level, same result. */
export function rate(stats: RunStats, level: RatedLevel, weights: RatingWeights = RATING_WEIGHTS): Rating {
  const breakdown = scoreLines(stats, level, weights);
  const score = Math.max(0, Math.round(breakdown.reduce((sum, l) => sum + l.points, 0)));
  const ruled = applyRankRules(rankFor(score, level.rankThresholds), stats, level.objective.type);
  return { score, breakdown, ...ruled };
}
