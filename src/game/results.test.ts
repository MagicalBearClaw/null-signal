import { describe, expect, it } from 'vitest';
import { emptyStats, type RunStats } from '../sim/rating/stats';
import { clearLevel } from './results';
import { SaveGame } from './save';
import { memoryStore } from './storage';

const ORDER = ['one', 'two', 'three'];
const level = {
  parTime: 100,
  rankThresholds: { S: 9000, A: 7000, B: 5000, C: 3000 },
  objective: { type: 'collectThenExit', params: {} },
};
const run = (over: Partial<RunStats> = {}): RunStats => ({ ...emptyStats(), time: 100, ...over });

function fresh() {
  const save = new SaveGame(memoryStore(), ORDER);
  save.newGame();
  return save;
}

describe('clearLevel', () => {
  it('rates the run, saves it as the record and unlocks the next level', () => {
    const save = fresh();
    const c = clearLevel(save, ORDER, 'one', level, run());
    expect(c.rating.rank).toBe('S');
    expect(c.newRecord).toBe(true);
    expect(c.previousBest).toBeUndefined();
    expect(c.nextLevel).toBe('two');
    expect(save.isCompleted('one')).toBe(true);
    expect(save.isUnlocked('two')).toBe(true);
    expect(save.bestResult('one')).toMatchObject({ rank: 'S', score: c.rating.score, time: 100 });
    expect(save.bestResult('one')?.breakdown).toEqual(c.rating.breakdown);
  });

  it('keeps the better result and reports the previous best', () => {
    const save = fresh();
    const best = clearLevel(save, ORDER, 'one', level, run());
    const worse = clearLevel(save, ORDER, 'one', level, run({ kills: 3 }));
    expect(worse.newRecord).toBe(false);
    expect(worse.previousBest?.score).toBe(best.rating.score);
    expect(save.bestResult('one')?.score).toBe(best.rating.score);
  });

  it('has no next level after the final one', () => {
    expect(clearLevel(fresh(), ORDER, 'three', level, run()).nextLevel).toBeNull();
  });

  it('rates but does not save a level outside the campaign', () => {
    const save = fresh();
    const c = clearLevel(save, ORDER, 'fixture', level, run());
    expect(c.newRecord).toBe(false);
    expect(c.nextLevel).toBeNull();
    expect(save.bestResult('fixture')).toBeUndefined();
    expect(save.isCompleted('fixture')).toBe(false);
  });

  it('snapshots the stats, so later play does not change the result', () => {
    const stats = run();
    const c = clearLevel(fresh(), ORDER, 'one', level, stats);
    stats.kills = 9;
    expect(c.stats.kills).toBe(0);
  });
});
