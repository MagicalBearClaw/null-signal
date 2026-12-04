import type { Stance } from '../../sim/grid/tiles';
import type { ButtonAction } from '../../sim/input';
import type { Sim } from '../../sim/sim';
import type { MappedInput } from '../input/mapping';

/**
 * A scripted player for playtests: follows a route of waypoints, changes stance with the
 * same crouch button a person uses, and waits on conditions (a guard looking away, a
 * camera sweeping past). It reads the sim and returns the input a person would give, so
 * the same route runs headless in a test and live in the dev build.
 *
 * Dev and test only: nothing in the shipped game imports it.
 */

export type RouteStep =
  | {
      readonly label: string;
      /** Walk to here (tiles). */
      readonly to: { readonly x: number; readonly z: number };
      /** Stance to move in; the bot settles into it before setting off. Default stand. */
      readonly stance?: Stance;
      readonly run?: boolean;
      /** How close counts as arrived. Default 0.15. */
      readonly within?: number;
    }
  | {
      readonly label: string;
      /** Stand still (in the current stance) until this holds. */
      readonly until: (sim: Sim) => boolean;
      /** Give up and fail after this long. Default 60 s. */
      readonly timeout?: number;
    };

export type BotStatus = 'running' | 'done' | 'stuck';

export interface RouteBot {
  /** The input for the next tick. */
  next(sim: Sim, dt: number): MappedInput;
  readonly status: BotStatus;
  /** The step being worked on (or the one it got stuck on). */
  readonly step: string;
}

const NOTHING: ReadonlySet<ButtonAction> = new Set();
const CROUCH: ReadonlySet<ButtonAction> = new Set(['crouch']);
const RUN: ReadonlySet<ButtonAction> = new Set(['run']);
/** Seconds without getting closer to a waypoint before the bot reports itself stuck. */
const STUCK_AFTER = 4;

export function createRouteBot(route: readonly RouteStep[]): RouteBot {
  let index = 0;
  let status: BotStatus = 'running';
  let holding = false;
  let waited = 0;
  let best = Infinity;
  let sinceProgress = 0;

  const idle = (held = NOTHING): MappedInput => ({ move: { x: 0, z: 0 }, look: null, held });
  const advance = () => {
    index++;
    waited = 0;
    best = Infinity;
    sinceProgress = 0;
    if (index >= route.length) status = 'done';
  };

  /** Crouch button handling toward `want`: hold to drop to a crawl, tap otherwise. */
  function settle(current: Stance, want: Stance): MappedInput | null {
    if (holding) {
      // keep holding only while dropping to a crawl; any other change is a tap
      if (want === 'crawl' && current !== 'crawl') return idle(CROUCH);
      holding = false;
      return idle();
    }
    if (current === want) return null;
    holding = true;
    return idle(CROUCH);
  }

  return {
    get status() {
      return status;
    },
    get step() {
      return route[Math.min(index, route.length - 1)]?.label ?? '';
    },
    next(sim, dt) {
      const step = route[index];
      const player = sim.world.with('player', 'transform', 'stance').first;
      if (status !== 'running' || !step || !player) return idle();

      if ('until' in step) {
        if (step.until(sim)) {
          advance();
          return idle();
        }
        waited += dt;
        if (waited > (step.timeout ?? 60)) status = 'stuck';
        return idle();
      }

      const stance = settle(player.stance, step.stance ?? 'stand');
      if (stance) {
        // a stance that never lands (no headroom) is as stuck as a wall
        if ((sinceProgress += dt) > STUCK_AFTER) status = 'stuck';
        return stance;
      }
      const dx = step.to.x - player.transform.x;
      const dz = step.to.z - player.transform.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= (step.within ?? 0.15)) {
        advance();
        return idle();
      }
      if (dist < best - 0.01) {
        best = dist;
        sinceProgress = 0;
      } else if ((sinceProgress += dt) > STUCK_AFTER) {
        status = 'stuck';
        return idle();
      }
      // full deflection, but ease off for the last few centimetres so it doesn't overshoot
      const scale = Math.min(1, dist / 0.25) / dist;
      return { move: { x: dx * scale, z: dz * scale }, look: null, held: step.run ? RUN : NOTHING };
    },
  };
}
