import type { Entity } from '../components';
import { overlapsBlocked } from '../grid/collision';
import type { Grid } from '../grid/grid';
import { stanceMask, type Stance } from '../grid/tiles';
import { wrapAngle } from '../math';
import { aimStep } from '../player/aim';
import { PLAYER } from '../player/tuning';
import { wallPressStep } from '../player/wallPress';
import type { InputSnapshot } from '../input';
import type { System } from '../sim';

/** Yaw that faces along (x, z). Inverse of forward = (-sin yaw, -cos yaw). */
export function yawOf(x: number, z: number): number {
  return Math.atan2(-x, -z);
}

/** Rotates `from` toward `to` by at most `maxStep` radians, along the shorter arc. */
export function turnToward(from: number, to: number, maxStep: number): number {
  const diff = wrapAngle(to - from);
  return Math.abs(diff) <= maxStep ? to : wrapAngle(from + Math.sign(diff) * maxStep);
}

function heightOf(stance: Stance): number {
  const c = PLAYER.collider;
  return stance === 'crawl' ? c.crawlHeight : stance === 'crouch' ? c.crouchHeight : c.standHeight;
}

/** Whether the body has room to take `stance` where it is (nothing low overhead). */
function fits(e: Entity, grid: Grid | null, stance: Stance): boolean {
  const t = e.transform;
  return !grid || !t || !e.collider || !overlapsBlocked(grid, t.x, t.z, e.collider, stanceMask(stance));
}

/**
 * The crouch button drives all three stances:
 *
 * - From standing, a press crouches at once; keep holding and you drop to a crawl.
 * - From crouching, a tap stands you up (on release); a hold drops to a crawl.
 * - From crawling, a press rises to a crouch.
 *
 * Rising only happens with headroom: under a crawlspace or in a vent you stay down.
 */
function nextStance(
  e: Entity & { stance: Stance },
  grid: Grid | null,
  input: InputSnapshot,
  dt: number,
): Stance {
  const press = e.crouchPress;
  if (input.pressed.has('crouch')) {
    e.crouchPress = { from: e.stance, held: 0, done: false };
    if (e.stance === 'stand') return 'crouch';
    if (e.stance === 'crawl') {
      e.crouchPress.done = true;
      return fits(e, grid, 'crouch') ? 'crouch' : 'crawl';
    }
    return e.stance;
  }
  if (!press) return e.stance;
  if (input.held.has('crouch')) {
    press.held += dt;
    if (!press.done && press.held >= PLAYER.crawlHold) {
      press.done = true;
      return 'crawl';
    }
    return e.stance;
  }
  // released
  e.crouchPress = null;
  if (!press.done && press.from === 'crouch' && e.stance === 'crouch' && fits(e, grid, 'stand'))
    return 'stand';
  return e.stance;
}

/**
 * Player controller: input snapshot → stance, velocity and facing. Runs before
 * `movement`, which applies the velocity with collision.
 *
 * - Analog: speed scales with stick deflection; keys give full speed.
 * - Run (held) only while standing; crouching and crawling ignore it.
 * - The body turns toward the move direction at `PLAYER.turnRate`.
 * - Holding aim locks movement for first-person look (`aimStep`); stance still works.
 * - Pressed against a wall, `wallPressStep` takes over: it slides you along the wall and
 *   keeps you facing out of it.
 */
export const playerInputSystem: System = {
  name: 'playerInput',
  update({ world, input, grid }, dt) {
    for (const e of world.with('player', 'velocity', 'transform', 'stance').without('dead')) {
      const stance = nextStance(e, grid, input, dt);
      if (stance !== e.stance) {
        e.stance = stance;
        if (e.collider) e.collider.height = heightOf(stance);
      }

      if (aimStep(e, input)) {
        e.velocity.x = 0;
        e.velocity.z = 0;
        if (e.locomotion) e.locomotion.running = false;
        continue;
      }

      const pressed = wallPressStep(e, grid, input.move, dt);
      if (pressed && e.wallPress) {
        e.velocity.x = pressed.x;
        e.velocity.z = pressed.z;
        e.transform.yaw = yawOf(e.wallPress.nx, e.wallPress.nz);
        if (e.locomotion) e.locomotion.running = false;
        continue;
      }

      const { x, z } = input.move;
      const amount = Math.min(1, Math.hypot(x, z));
      const moving = amount > PLAYER.moveThreshold;
      const running = moving && stance === 'stand' && input.held.has('run');
      const top = running
        ? PLAYER.speed.run
        : stance === 'crawl'
          ? PLAYER.speed.crawl
          : stance === 'crouch'
            ? PLAYER.speed.crouch
            : PLAYER.speed.walk;

      if (moving) {
        const scale = (top * amount) / Math.hypot(x, z);
        e.velocity.x = x * scale;
        e.velocity.z = z * scale;
        e.transform.yaw = turnToward(e.transform.yaw, yawOf(x, z), PLAYER.turnRate * dt);
      } else {
        e.velocity.x = 0;
        e.velocity.z = 0;
      }
      if (e.locomotion) e.locomotion.running = running;
    }
  },
};
