import { wrapAngle } from '../../sim/math';
import type { Sim } from '../../sim/sim';
import type { RouteStep } from './routeBot';

/** The n-th guard in level order. */
function guard(sim: Sim, n: number) {
  return [...sim.world.with('guard', 'transform')][n]?.transform;
}

function guardBody(sim: Sim, n: number) {
  return [...sim.world.with('guard', 'transform')][n];
}

function camera(sim: Sim) {
  return sim.world.with('camera', 'transform').first;
}

/**
 * A clean (S rank) route through `intake`: down the vent for the keycard while the camera
 * looks away, back up, across the hall behind the patrol, through the keycard door and
 * down the archive's west wall while its guard is up at the far end.
 */
export const INTAKE_ROUTE: readonly RouteStep[] = [
  { label: 'vent mouth', to: { x: 3, z: 6.4 } },
  { label: 'down the vent', to: { x: 3, z: 11.7 }, stance: 'crawl' },
  {
    label: 'wait for the camera to sweep east',
    until: (sim) => {
      // the keycard sits off the west end of the sweep; go once the head has swung east
      const c = camera(sim);
      return !!c?.camera && wrapAngle(c.transform.yaw - c.camera.baseYaw) > 0.35;
    },
  },
  { label: 'keycard', to: { x: 3.5, z: 13.3 }, stance: 'crouch', within: 0.3 },
  { label: 'back to the vent', to: { x: 3, z: 11.7 }, stance: 'crouch' },
  { label: 'up the vent', to: { x: 3, z: 6.4 }, stance: 'crawl' },
  { label: 'out of the vent', to: { x: 3, z: 5.6 }, stance: 'crawl' },
  { label: 'start room exit', to: { x: 5.5, z: 3.5 } },
  {
    label: 'wait for the patrol to head down the far side',
    until: (sim) => {
      const g = guard(sim, 0);
      return !!g && g.x > 14 && g.z > 5;
    },
  },
  { label: 'hall, top', to: { x: 8, z: 1.6 } },
  { label: 'hall, top east', to: { x: 15.4, z: 1.6 } },
  { label: 'door', to: { x: 15.4, z: 4.5 } },
  { label: 'archive', to: { x: 17.5, z: 4.5 }, stance: 'crouch' },
  // the archive is split by a wall with one passage (x 20-22) on the guard's beat
  // At the bottom corner it looks around to the south only, so just north of the passage
  // is out of sight; go once it is well on its way west, and be in the exit before it turns back.
  { label: 'under the low wall', to: { x: 18.3, z: 6.5 }, stance: 'crouch' },
  { label: 'north of the passage', to: { x: 21.5, z: 6.5 }, stance: 'crouch' },
  {
    label: 'wait for the archive guard to set off west along the bottom',
    until: (sim) => {
      const g = guardBody(sim, 1);
      return !!g && g.transform.z > 10 && g.transform.x < 19.8 && (g.velocity?.x ?? 0) < 0;
    },
  },
  // walking: stay over 2 tiles of sound from the guard, so it never hears a step
  { label: 'exit', to: { x: 21.5, z: 12.5 }, within: 0.3 },
];
