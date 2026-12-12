import type { Entity, Transform } from '../components';
import type { Stance } from '../grid/tiles';
import type { InputSnapshot } from '../input';
import { wrapAngle } from '../math';
import { PLAYER } from './tuning';

/**
 * First-person look and aim (DESIGN.md §3.1). While `aim` is held the player stands
 * still and looks around from their eyes; the body turns with the view, so weapons fire
 * along it. Letting go returns to the overhead view, still facing where you looked.
 *
 * The sim is planar, so pitch only moves the view: shots travel along the view's yaw.
 */

export interface Aim {
  /** View heading (sim convention: 0 looks north, positive turns left). */
  yaw: number;
  /** View tilt: 0 level, positive up. */
  pitch: number;
}

/** A weapon's scope. Aiming through it narrows the view and slows turning by `zoom`. */
export interface Scope {
  readonly zoom: number;
}

function maxPitch(stance: Stance): number {
  return stance === 'crawl' ? PLAYER.aim.crawlMaxPitch : PLAYER.aim.maxPitch;
}

/**
 * Runs first-person look for one tick. Returns true while aiming, when the caller must
 * hold the body still.
 */
export function aimStep(e: Entity & { transform: Transform; stance: Stance }, input: InputSnapshot): boolean {
  if (!input.held.has('aim')) {
    e.aim = null;
    return false;
  }
  const aim = (e.aim ??= { yaw: e.transform.yaw, pitch: 0 });
  const zoom = Math.max(1, e.scope?.zoom ?? 1);
  const limit = maxPitch(e.stance);
  aim.yaw = wrapAngle(aim.yaw + input.turn.yaw / zoom);
  aim.pitch = Math.max(-limit, Math.min(limit, aim.pitch + input.turn.pitch / zoom));
  e.transform.yaw = aim.yaw;
  return true;
}
