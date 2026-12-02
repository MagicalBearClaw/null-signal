import type { BreakdownLine } from '../../sim/rating/rate';
import { formatPoints, formatStatValue, statLabel } from '../format';

/** One formatted row of a rating breakdown. */
export interface BreakdownRow {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  readonly points: string;
  /** Whether the line cost or earned anything; zero rows are drawn dimmed. */
  readonly counts: boolean;
}

/** Formats a rating breakdown for the results and Records screens, in its own order. */
export function breakdownRows(lines: readonly BreakdownLine[]): BreakdownRow[] {
  return lines.map((l) => ({
    key: l.key,
    label: statLabel(l.key),
    value: formatStatValue(l.key, l.value),
    points: formatPoints(l.points),
    counts: Math.round(l.points) !== 0,
  }));
}

/** The line under the score: a new record, or the best to beat. */
export function recordNote(
  newRecord: boolean,
  previous: { rank: string; score: number } | undefined,
): string {
  if (newRecord)
    return previous ? `NEW RECORD  ·  PREVIOUS ${previous.rank} ${previous.score}` : 'NEW RECORD';
  return previous ? `BEST  ${previous.rank} ${previous.score}` : '';
}
