import { describe, expect, it } from 'vitest';
import { transform } from '../components';
import { playerWeaponSystem } from '../combat/playerWeapon';
import { Grid } from '../grid/grid';
import type { Stance } from '../grid/tiles';
import { EMPTY_INPUT, type ButtonAction, type InputSnapshot } from '../input';
import { Sim } from '../sim';
import { movementSystem } from '../systems/movement';
import { playerInputSystem } from '../systems/playerInput';
import { PLAYER } from './tuning';

const DT = 1 / 60;

const input = (
  over: Partial<Pick<InputSnapshot, 'move' | 'turn'>> = {},
  held: ButtonAction[] = ['aim'],
  pressed: ButtonAction[] = [],
): InputSnapshot => ({ ...EMPTY_INPUT, ...over, held: new Set(held), pressed: new Set(pressed) });

function setup() {
  const sim = new Sim([playerInputSystem, playerWeaponSystem, movementSystem]);
  sim.grid = Grid.fromRows(['#######', '#.....#', '#.....#', '#######']);
  const p = sim.world.add({
    transform: transform(2.5, 1.5, 0),
    velocity: { x: 0, z: 0 },
    collider: { halfWidth: 0.3, halfDepth: 0.3, height: PLAYER.collider.standHeight },
    stance: 'stand' as Stance,
    player: true as const,
  });
  return { sim, p };
}

describe('first-person aim', () => {
  it('starts looking where the body faces and locks movement while held', () => {
    const { sim, p } = setup();
    p.transform.yaw = 0.5;
    sim.step(DT, input({ move: { x: 1, z: 0 } }));
    expect(p.aim).toEqual({ yaw: 0.5, pitch: 0 });
    for (let i = 0; i < 30; i++) sim.step(DT, input({ move: { x: 1, z: 0 } }));
    expect(p.transform.x).toBeCloseTo(2.5);
  });

  it('turns the view and the body with the turn input, and clamps pitch', () => {
    const { sim, p } = setup();
    sim.step(DT, input({ turn: { yaw: -0.3, pitch: 0.2 } }));
    expect(p.aim?.yaw).toBeCloseTo(-0.3);
    expect(p.aim?.pitch).toBeCloseTo(0.2);
    expect(p.transform.yaw).toBeCloseTo(-0.3);
    for (let i = 0; i < 20; i++) sim.step(DT, input({ turn: { yaw: 0, pitch: 0.5 } }));
    expect(p.aim?.pitch).toBeCloseTo(PLAYER.aim.maxPitch);
  });

  it('turns slower through a scope', () => {
    const { sim, p } = setup();
    p.scope = { zoom: 4 };
    sim.step(DT, input({ turn: { yaw: 0.4, pitch: 0 } }));
    expect(p.aim?.yaw).toBeCloseTo(0.1);
  });

  it('ends on release, keeping the new facing, and movement resumes', () => {
    const { sim, p } = setup();
    sim.step(DT, input({ turn: { yaw: -Math.PI / 2, pitch: 0 } })); // now facing east
    sim.step(DT, input({}, []));
    expect(p.aim).toBeNull();
    expect(p.transform.yaw).toBeCloseTo(-Math.PI / 2);
    for (let i = 0; i < 20; i++) sim.step(DT, input({ move: { x: 1, z: 0 } }, []));
    expect(p.transform.x).toBeGreaterThan(2.5);
  });

  it('fires along the view', () => {
    const { sim } = setup();
    const target = sim.world.add({
      transform: transform(5.5, 1.5),
      collider: { halfWidth: 0.3, halfDepth: 0.3, height: 1.6 },
      health: { current: 100, max: 100, invulnerable: 0, invulnerableFor: 0 },
    });
    sim.step(DT, input({ turn: { yaw: -Math.PI / 2, pitch: 0 } })); // look east at the target
    sim.step(DT, input({}, ['aim', 'attack'], ['attack']));
    expect(target.health.current).toBe(100 - PLAYER.weapon.damage);
  });

  it('looks up less while crawling', () => {
    const { sim, p } = setup();
    p.stance = 'crawl';
    for (let i = 0; i < 10; i++) sim.step(DT, input({ turn: { yaw: 0, pitch: 0.5 } }));
    expect(p.aim?.pitch).toBeCloseTo(PLAYER.aim.crawlMaxPitch);
  });
});
