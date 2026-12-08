import { describe, expect, it } from 'vitest';
import { transform, type Entity } from '../components';
import { Grid } from '../grid/grid';
import type { Stance } from '../grid/tiles';
import { EMPTY_INPUT, type ButtonAction, type InputSnapshot } from '../input';
import { Sim } from '../sim';
import { footstepSystem } from '../systems/footsteps';
import { movementSystem } from '../systems/movement';
import { playerInputSystem, yawOf } from '../systems/playerInput';
import { PLAYER } from './tuning';
import { peekDirection, pushNormal } from './wallPress';

const DT = 1 / 60;
const N = { x: 0, z: -1 };
const S = { x: 0, z: 1 };
const E = { x: 1, z: 0 };
const W = { x: -1, z: 0 };

const input = (move: { x: number; z: number }, pressed: ButtonAction[] = []): InputSnapshot => ({
  ...EMPTY_INPUT,
  move,
  held: new Set(pressed),
  pressed: new Set(pressed),
});

/**
 * A wall along the north edge that ends at x = 5 (an outer corner), a low wall at x 7-8
 * and an inner corner at the west end.
 */
const ROWS = [
  '##########', //
  '#####.==.#',
  '#........#',
  '#........#',
  '##########',
];

function setup(x: number, z: number, stance: Stance = 'stand') {
  const sim = new Sim([playerInputSystem, movementSystem, footstepSystem]);
  sim.grid = Grid.fromRows(ROWS);
  const p = sim.world.add({
    transform: transform(x, z),
    velocity: { x: 0, z: 0 },
    collider: {
      halfWidth: PLAYER.collider.halfWidth,
      halfDepth: PLAYER.collider.halfDepth,
      height: PLAYER.collider.standHeight,
    },
    stance,
    locomotion: { running: false, travelled: 0 },
    player: true as const,
  } satisfies Entity);
  const run = (move: { x: number; z: number }, seconds: number) => {
    for (let t = 0; t < seconds - 1e-9; t += DT) sim.step(DT, input(move));
  };
  return { sim, p, run };
}

describe('pushNormal', () => {
  it('reads a push mostly along one axis as the normal of the wall it meets', () => {
    expect(pushNormal(N)).toEqual({ nx: 0, nz: 1 });
    expect(pushNormal(E)).toEqual({ nx: -1, nz: 0 });
    expect(pushNormal({ x: 0.7, z: 0.7 })).toBeNull(); // diagonal
    expect(pushNormal({ x: 0, z: 0 })).toBeNull();
  });
});

describe('wall-press', () => {
  it('snaps to the wall after a short push into it, facing out', () => {
    const { p, run } = setup(3.5, 2.5);
    run(N, 0.1); // reach the wall at z = 2 (0.2 away)
    expect(p.wallPress).toBeFalsy();
    run(N, PLAYER.wallPress.hold + 2 * DT);
    expect(p.wallPress).toMatchObject({ nx: 0, nz: 1 });
    expect(p.transform.yaw).toBeCloseTo(yawOf(0, 1));
    expect(p.transform.z).toBeCloseTo(2 + PLAYER.collider.halfDepth);
  });

  it('does not press from a diagonal push or a push into open floor', () => {
    const diag = setup(3.5, 2.5);
    diag.run({ x: 0.6, z: -0.8 * 0.9 }, 2);
    expect(diag.p.wallPress).toBeFalsy();
    const open = setup(5.5, 3.5);
    open.run(E, 0.2); // moving, but nothing ahead
    expect(open.p.wallPress).toBeFalsy();
  });

  /** Pressed against the north wall at x. */
  function pressed(x: number, stance: Stance = 'stand') {
    const s = setup(x, 2.31, stance);
    s.run(N, PLAYER.wallPress.hold + 0.2);
    expect(s.p.wallPress).toBeTruthy();
    return s;
  }

  it('slides along the wall slowly and silently, without turning', () => {
    const { sim, p, run } = pressed(2.5);
    const noise: unknown[] = [];
    sim.events.on('noise', (e) => noise.push(e));
    const z = p.transform.z;
    run(E, 1);
    expect(p.transform.x).toBeCloseTo(2.5 + PLAYER.wallPress.slideSpeed, 1);
    expect(p.transform.z).toBeCloseTo(z);
    expect(p.transform.yaw).toBeCloseTo(yawOf(0, 1));
    expect(noise).toHaveLength(0);
  });

  it('stops at an outer corner and peeks while pushing past it', () => {
    const { p, run } = pressed(4);
    run(E, 2);
    expect(p.transform.x).toBeCloseTo(5, 2); // centre at the corner, half the body past it
    expect(p.wallPress).toBeTruthy();
    expect(peekDirection(p.wallPress)).toEqual(E);
    run({ x: 0, z: 0 }, DT);
    expect(peekDirection(p.wallPress)).toBeNull();
    run(W, 0.5);
    expect(p.transform.x).toBeLessThan(5);
    expect(peekDirection(p.wallPress)).toBeNull();
  });

  it('does not peek at an inner corner', () => {
    const { p, run } = pressed(2);
    run(W, 2);
    expect(p.transform.x).toBeCloseTo(1 + PLAYER.collider.halfWidth);
    expect(peekDirection(p.wallPress)).toBeNull();
  });

  it('leaves the wall when pushing away from it or dropping to a crawl', () => {
    const away = pressed(3);
    away.run(S, 0.3);
    expect(away.p.wallPress).toBeNull();
    expect(away.p.transform.z).toBeGreaterThan(2.31 + 0.2);

    const crawl = pressed(3);
    crawl.sim.step(DT, input({ x: 0, z: 0 }, ['crouch']));
    for (let t = 0; t < PLAYER.crawlHold + 0.1; t += DT)
      crawl.sim.step(DT, { ...input({ x: 0, z: 0 }), held: new Set(['crouch']) });
    expect(crawl.p.stance).toBe('crawl');
    expect(crawl.p.wallPress).toBeNull();
  });

  it('takes a crouched press behind a low wall, but not a standing one', () => {
    const standing = setup(6.5, 2.5);
    standing.run(N, 1);
    expect(standing.p.wallPress).toBeFalsy();

    const { sim, p, run } = setup(6.5, 2.5, 'crouch');
    run(N, 1);
    expect(p.wallPress).toMatchObject({ nx: 0, nz: 1 });
    // slides to the low wall's west end (x = 6) and peeks; the full wall at x = 5 is on row 1
    // only beyond the gap, so the run ends at the gap
    run(W, 2);
    expect(p.transform.x).toBeCloseTo(6, 2);
    expect(peekDirection(p.wallPress)).toEqual(W);
    // standing up behind it ends the press
    sim.step(DT, input({ x: 0, z: 0 }, ['crouch']));
    sim.step(DT, input({ x: 0, z: 0 }));
    expect(p.stance).toBe('stand');
    sim.step(DT, input({ x: 0, z: 0 }));
    expect(p.wallPress).toBeNull();
  });
});
