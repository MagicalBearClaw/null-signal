import { describe, expect, it } from 'vitest';
import { transform } from '../components';
import { Grid } from '../grid/grid';
import { EMPTY_INPUT, type InputSnapshot } from '../input';
import { PLAYER } from '../player/tuning';
import { Sim } from '../sim';
import { knockSystem } from './knock';

const DT = 1 / 60;
const press: InputSnapshot = { ...EMPTY_INPUT, held: new Set(['action']), pressed: new Set(['action']) };

function setup(pressed: boolean) {
  const sim = new Sim([knockSystem]);
  sim.grid = Grid.fromRows(['#####', '#...#', '#####']);
  sim.world.add({
    transform: transform(1.5, 1.3, Math.PI),
    collider: { halfWidth: 0.3, halfDepth: 0.3, height: 1.6 },
    stance: 'stand',
    player: true as const,
    // back against the north wall, facing south
    wallPress: pressed ? { nx: 0, nz: 1, peek: 0 } : null,
  });
  const knocks = () => [...sim.events.ofType('noise')].filter((n) => n.kind === 'knock');
  return { sim, knocks };
}

describe('knockSystem', () => {
  it('knocks on the wall the player is pressed against, at the wall', () => {
    const { sim, knocks } = setup(true);
    sim.step(DT, press); // emitted and flushed this tick
    const k = knocks();
    expect(k).toHaveLength(1);
    expect(k[0]?.radius).toBe(PLAYER.knock.radius);
    expect(k[0]?.at.z).toBeCloseTo(1);
    expect(k[0]?.at.x).toBeCloseTo(1.5);
  });

  it('does nothing unless pressed against a wall', () => {
    const { sim, knocks } = setup(false);
    sim.step(DT, press);
    expect(knocks()).toHaveLength(0);
  });

  it('waits out a cooldown between knocks', () => {
    const { sim, knocks } = setup(true);
    let total = 0;
    for (let i = 0; i < 10; i++) {
      sim.step(DT, press);
      total += knocks().length;
    }
    sim.step(DT);
    total += knocks().length;
    expect(total).toBe(1);
  });
});
