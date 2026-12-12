import type { AiState } from './ai/types';
import type { VisionCone } from './ai/vision';
import type { SurveillanceCamera } from './hazards/camera';
import type { Door } from './hazards/doors';
import type { Inventory, Pickup } from './items/pickups';
import type { GoalZone } from './objectives/objectiveSystem';
import type { Stance } from './grid/tiles';
import type { Aim, Scope } from './player/aim';
import type { WallPress, WallPush } from './player/wallPress';

/**
 * ECS component catalogue (miniplex). An entity is a plain object; every component
 * is an optional property. Systems query by property name, e.g. `world.with('transform', 'velocity')`.
 *
 * Coordinate convention (shared with render):
 * - The level is a grid on the X/Z plane. 1 unit = 1 tile. +X = east, +Z = south.
 * - Y is height (up). Most gameplay is planar and uses x/z only.
 * - `yaw` is a rotation about +Y in radians. 0 faces -Z (north). Positive yaw turns counter-clockwise
 *   when viewed from above, matching three.js `rotation.y`.
 *
 * Add new components here, with a one-line doc comment. Keep them as plain data with no methods,
 * so state stays serialisable for saves, replays and tests.
 */

export interface Transform {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface Velocity {
  /** Units per second on the X/Z plane. */
  x: number;
  z: number;
}

/** Axis-aligned box collider centred on the transform (used by grid collision, MIC-69). */
export interface Collider {
  halfWidth: number; // X extent / 2
  halfDepth: number; // Z extent / 2
  height: number; // Y extent from transform.y
}

/**
 * Locomotion state shared by the player and (later) guards. `running` is set by the
 * controller each tick; `travelled` accumulates distance toward the next footstep noise.
 */
export interface Locomotion {
  running: boolean;
  travelled: number;
}

/** Hit points. Damage goes through `applyDamage` (src/sim/combat/health.ts). */
export interface Health {
  current: number;
  max: number;
  /** Seconds of invulnerability left after the last hit. */
  invulnerable: number;
  /** Length of the invulnerability window each hit grants. */
  invulnerableFor: number;
}

/** Tells the render layer which view to build. The sim never reads it. */
export interface Renderable {
  kind: string;
}

/** Tracks one press of the crouch button: tap toggles, hold drops to a crawl. */
export interface CrouchPress {
  /** Stance when the button went down. */
  readonly from: Stance;
  /** Seconds held so far. */
  held: number;
  /** The hold already changed the stance (to a crawl), so the release does nothing. */
  done: boolean;
}

export interface Entity {
  /** Current simulated pose. */
  transform?: Transform;
  /**
   * Pose at the start of the current tick. Written by the Sim before systems run, so the
   * renderer can interpolate `prevTransform → transform` by alpha.
   */
  prevTransform?: Transform;
  velocity?: Velocity;
  /** Radians per second about +Y. */
  angularVelocity?: number;
  collider?: Collider;
  /** Body posture. Sensors read it (low targets are harder to see), movement uses it for tile blocking. */
  stance?: Stance;
  locomotion?: Locomotion;
  health?: Health;
  /** Seconds until the entity's weapon can fire again. */
  weaponCooldown?: number;
  /** An unresolved crouch-button press (tap vs hold), see `playerInput`. */
  crouchPress?: CrouchPress | null;
  /** First-person look while the aim button is held (src/sim/player/aim.ts), else null. */
  aim?: Aim | null;
  /** The equipped weapon's scope, if it has one: aiming then zooms. */
  scope?: Scope | null;
  /** Back against a wall (src/sim/player/wallPress.ts). */
  wallPress?: WallPress | null;
  /** Pushing into a wall, counting toward a press. */
  wallPush?: WallPush | null;
  /** Seconds until the player can knock on a wall again. */
  knockCooldown?: number;
  renderable?: Renderable;
  /** View cone (guards, cameras). See src/sim/ai/vision.ts. */
  vision?: VisionCone;
  /** Guard brain: blackboard, decision state and action memory (src/sim/ai). */
  ai?: AiState;
  /** A goal zone (src/sim/objectives/objectiveSystem.ts). */
  goal?: GoalZone;
  /** A door on one tile (src/sim/hazards/doors.ts). */
  door?: Door;
  /** An item lying in the level, collected by walking over it. */
  pickup?: Pickup;
  /** What the player carries: keycard level and items. */
  inventory?: Inventory;
  /** Surveillance camera head: sweep and detection state (src/sim/hazards/camera.ts). */
  camera?: SurveillanceCamera;

  // ── Tags (presence-only) ──────────────────────────────
  player?: true;
  guard?: true;
  /** Out of the fight: stops moving, sensing and being sensed. */
  dead?: true;
}

export function transform(x = 0, z = 0, yaw = 0, y = 0): Transform {
  return { x, y, z, yaw };
}
