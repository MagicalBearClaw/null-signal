import type { Collider, Entity, Transform } from '../components';
import type { Grid } from '../grid/grid';
import type { Stance, Tile } from '../grid/tiles';
import { PLAYER } from './tuning';

/**
 * Wall-press (DESIGN.md §3.1, §7): back flat against a wall, sliding along it, peeking
 * past its end.
 *
 * - Push straight into a wall for `PLAYER.wallPress.hold` seconds and the player snaps to
 *   it, facing out of the wall.
 * - While pressed, only the part of the stick along the wall moves you, slowly, and you
 *   can't slide off its end: the body stops with its centre at the corner.
 * - Keep pushing past an outer corner and you peek (`peek` = ±1); the camera reads that.
 * - Push away from the wall, drop to a crawl, or lose the wall behind you (a door opens,
 *   you stand up behind a low wall) and the press ends.
 *
 * Full walls and closed doors take a press standing or crouched. Low walls only take a
 * crouched press: standing, they come up to your waist.
 */

/** An active press. `n` is the unit wall normal (axis-aligned, pointing out of the wall). */
export interface WallPress {
  readonly nx: number;
  readonly nz: number;
  /** -1 or +1 along {@link wallTangent} while peeking past the wall's end, else 0. */
  peek: -1 | 0 | 1;
}

/** Pushing into a wall, not pressed yet. */
export interface WallPush {
  readonly nx: number;
  readonly nz: number;
  held: number;
}

/** How far behind the body's edge to look for the wall. Collision leaves it flush. */
const PROBE = 0.05;
/** The body's centre stops this short of the wall's end, so the wall stays behind it. */
const EDGE_MARGIN = 1e-3;
/** Within this of the end, pushing toward it counts as peeking. */
const PEEK_SLACK = 0.02;

export function pressable(tile: Tile, stance: Stance): boolean {
  if (stance === 'crawl') return false;
  if (tile === 'wall' || tile === 'door') return true;
  return tile === 'lowWall' && stance === 'crouch';
}

/** The direction along the wall that `peek` = +1 refers to. */
export function wallTangent(n: { nx: number; nz: number }): { x: number; z: number } {
  return { x: 0 - n.nz, z: n.nx };
}

/** World direction of the peek, or null when not peeking. */
export function peekDirection(press: WallPress | null | undefined): { x: number; z: number } | null {
  if (!press || press.peek === 0) return null;
  const t = wallTangent(press);
  return { x: t.x * press.peek || 0, z: t.z * press.peek || 0 };
}

function halfAlong(c: Collider, n: { nx: number; nz: number }): number {
  return n.nx !== 0 ? c.halfWidth : c.halfDepth;
}

/** The point just behind the body's back on the wall side (n points away from the wall). */
export function wallPoint(t: Transform, c: Collider, n: { nx: number; nz: number }, extra = 0) {
  const d = halfAlong(c, n) + extra;
  return { x: t.x - n.nx * d, z: t.z - n.nz * d };
}

/** Whether a pressable wall touches the body's side opposite `n`, behind its centre. */
export function wallBehind(
  grid: Grid,
  t: Transform,
  c: Collider,
  n: { nx: number; nz: number },
  stance: Stance,
): boolean {
  const p = wallPoint(t, c, n, PROBE);
  return pressable(grid.tileAt(Math.floor(p.x), Math.floor(p.z)), stance);
}

/** The axis normal the stick pushes into (pointing back at the player), if it is mostly along one axis. */
export function pushNormal(move: { x: number; z: number }): { nx: number; nz: number } | null {
  const len = Math.hypot(move.x, move.z);
  if (len <= PLAYER.moveThreshold) return null;
  if (Math.abs(move.x) / len >= PLAYER.wallPress.pushCos) return { nx: -Math.sign(move.x), nz: 0 };
  if (Math.abs(move.z) / len >= PLAYER.wallPress.pushCos) return { nx: 0, nz: -Math.sign(move.z) };
  return null;
}

/**
 * How far the centre can slide along the wall in direction `s` (±1 along the tangent)
 * and still have pressable wall behind it. Looks no further than `limit`.
 */
export function slideRoom(
  grid: Grid,
  t: Transform,
  c: Collider,
  n: { nx: number; nz: number },
  s: 1 | -1,
  stance: Stance,
  limit: number,
): number {
  const tan = wallTangent(n);
  const behind = wallPoint(t, c, n, PROBE);
  const alongX = tan.x !== 0;
  const dir = (alongX ? tan.x : tan.z) * s;
  const at = alongX ? t.x : t.z;
  const line = Math.floor(alongX ? behind.z : behind.x);
  for (let i = Math.floor(at); ; i += dir) {
    const tile = alongX ? grid.tileAt(i, line) : grid.tileAt(line, i);
    if (!pressable(tile, stance)) return Math.abs((dir > 0 ? i : i + 1) - at);
    const covered = Math.abs((dir > 0 ? i + 1 : i) - at);
    if (covered > limit) return covered;
  }
}

type Presser = Entity & { transform: Transform; stance: Stance };

/**
 * Runs the wall-press rules for one tick, before normal movement. Returns the velocity
 * to use while pressed, or null to move normally (not pressed, or the press just ended).
 */
export function wallPressStep(
  e: Presser,
  grid: Grid | null,
  move: { x: number; z: number },
  dt: number,
): { x: number; z: number } | null {
  const c = e.collider;
  if (!grid || !c || e.stance === 'crawl') {
    e.wallPress = null;
    e.wallPush = null;
    return null;
  }
  const len = Math.hypot(move.x, move.z);
  const tune = PLAYER.wallPress;

  const press = e.wallPress;
  if (press) {
    const away =
      len > PLAYER.moveThreshold && (move.x * press.nx + move.z * press.nz) / len > tune.releaseDot;
    if (away || !wallBehind(grid, e.transform, c, press, e.stance)) {
      e.wallPress = null;
      return null;
    }
    const tan = wallTangent(press);
    const along = Math.max(-1, Math.min(1, move.x * tan.x + move.z * tan.z));
    if (Math.abs(along) <= PLAYER.moveThreshold) {
      press.peek = 0;
      return { x: 0, z: 0 };
    }
    const s = along > 0 ? 1 : -1;
    const speed = e.stance === 'crouch' ? tune.crouchSlideSpeed : tune.slideSpeed;
    const want = speed * Math.abs(along) * dt;
    const room = Math.max(0, slideRoom(grid, e.transform, c, press, s, e.stance, want + 1) - EDGE_MARGIN);
    const step = Math.min(want, room);
    press.peek = room - step <= PEEK_SLACK ? s : 0;
    return { x: (tan.x * s * step) / dt, z: (tan.z * s * step) / dt };
  }

  const n = pushNormal(move);
  if (!n || !wallBehind(grid, e.transform, c, n, e.stance)) {
    e.wallPush = null;
    return null;
  }
  const push =
    e.wallPush && e.wallPush.nx === n.nx && e.wallPush.nz === n.nz ? e.wallPush : { ...n, held: 0 };
  push.held += dt;
  e.wallPush = push;
  if (push.held < tune.hold) return null;
  e.wallPush = null;
  e.wallPress = { nx: n.nx, nz: n.nz, peek: 0 };
  return { x: 0, z: 0 };
}
