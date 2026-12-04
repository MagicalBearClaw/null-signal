import { describe, expect, it } from 'vitest';
import { startLevel } from '../../sim/level/spawn';
import { rate } from '../../sim/rating/rate';
import { StatsTracker } from '../../sim/rating/stats';
import { SnapshotTracker } from '../input/mapping';
import { createGameSim } from '../gameSim';
import { CAMPAIGN } from '../levels';
import { createRouteBot, type RouteStep } from './routeBot';
import { PLAYTEST_ROUTES } from './routes';

const DT = 1 / 60;

/** Plays a level along a route with every system the game runs, guards and cameras included. */
function playthrough(levelId: string, route: readonly RouteStep[]) {
  const level = CAMPAIGN.find((l) => l.id === levelId)?.load();
  if (!level) throw new Error(`${levelId} is not in the campaign`);
  const sim = createGameSim();
  const stats = new StatsTracker();
  stats.attach(sim.events);
  const log: string[] = [];
  let done = false;
  let died = false;
  sim.events.on('objectiveComplete', () => (done = true));
  sim.events.on('playerDied', () => (died = true));
  sim.events.onAny((e) => {
    if (e.type === 'spotted' || e.type === 'alertChanged' || e.type === 'pickup' || e.type === 'door')
      log.push(`${stats.stats.time.toFixed(1)}s ${bot.step}: ${JSON.stringify(e)}`);
  });
  stats.beginAttempt();
  startLevel(sim, level);
  const bot = createRouteBot(route);
  const snapshots = new SnapshotTracker();
  for (let t = 0; t < 400 && !done && !died && bot.status !== 'stuck'; t += DT) {
    sim.step(DT, snapshots.next(bot.next(sim, DT)));
    stats.elapse(DT);
  }
  const p = sim.world.with('player', 'transform').first?.transform;
  return {
    level,
    stats: stats.stats,
    done,
    died,
    bot,
    log,
    at: p && `(${p.x.toFixed(2)}, ${p.z.toFixed(2)})`,
  };
}

describe.each(Object.entries(PLAYTEST_ROUTES))('%s playthrough', (levelId, route) => {
  it('can be cleared unseen for an S rank', () => {
    const r = playthrough(levelId, route);
    const summary = [`bot ${r.bot.status} at "${r.bot.step}" ${r.at}`, ...r.log].join('\n');
    expect(r.done, summary).toBe(true);
    expect(r.stats.alerts, summary).toBe(0);
    expect(r.stats.spotted, summary).toBe(0);
    expect(rate(r.stats, r.level).rank, summary).toBe('S');
  });
});
