/**
 * Gameplay camera as plain math: a controller with modes that produces a pose each
 * frame. No three.js here, so it is unit-testable; `applyPose` in `stage` copies the pose
 * onto the real camera. While the player peeks past a corner the overhead view shifts and
 * swings to look beyond it. First-person joins `overhead` in M2.
 *
 * Coordinates follow the sim: X/Z ground plane in tiles, Y up, yaw 0 looks north (-Z).
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface CameraPose {
  readonly position: Vec3;
  readonly target: Vec3;
  /** Vertical field of view in degrees. */
  readonly fov: number;
}

/** Framing for the overhead mode. Levels and zones may override pitch and distance. */
export interface OverheadSettings {
  /** Degrees above the horizon (90 = straight down). */
  readonly pitch: number;
  /** Distance from the focus point, in tiles. */
  readonly distance: number;
}

export const DEFAULT_OVERHEAD: OverheadSettings = { pitch: 60, distance: 10 };

export const CAMERA_TUNING = {
  /** Overhead field of view, degrees. */
  overheadFov: 50,
  /** First-person field of view, degrees; a scope divides it by its zoom. */
  firstPersonFov: 70,
  /** Camera yaw; the overhead view is north-up. */
  yaw: 0,
  /** Height of the focus point above the subject's feet. */
  focusHeight: 0.8,
  /** Look ahead along the subject's velocity by this many seconds of travel... */
  leadTime: 0.2,
  /** ...but never further than this. */
  maxLead: 1,
  /** Time for the camera to close half the gap to where it wants to be. */
  followHalfLife: 0.08,
  /** Same, for pitch/distance changes when entering a zone (slower, less jarring). */
  framingHalfLife: 0.25,
  peek: {
    /** How far past the corner the focus moves. */
    reach: 3,
    /** The most the view turns toward the peek direction (radians). Never turns to look south. */
    maxSwing: 0.6,
    /** Lower and closer, to see along the far wall. */
    pitch: 45,
    distance: 8,
    /** Easing in and out of the peek view. */
    halfLife: 0.15,
  },
} as const;

/** What the camera follows this frame. */
export interface CameraSubject {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly velocityX: number;
  readonly velocityZ: number;
  /** Set while the subject looks in first person: where its eyes are and where they look. */
  readonly eye?: FirstPersonView | null;
  /** Unit direction the subject is peeking past a corner, if it is. */
  readonly peek?: { readonly x: number; readonly z: number } | null;
}

export interface FirstPersonView {
  /** Eye height above the subject's feet. */
  readonly height: number;
  /** Sim yaw (0 looks north, positive turns left). */
  readonly yaw: number;
  /** 0 level, positive up. */
  readonly pitch: number;
  /** Scope magnification; 1 for the naked eye. */
  readonly zoom: number;
}

/** Pose looking out of the subject's eyes. */
export function firstPersonPose(x: number, y: number, z: number, eye: FirstPersonView): CameraPose {
  const position = { x, y: y + eye.height, z };
  const flat = Math.cos(eye.pitch);
  return {
    position,
    target: {
      x: x - Math.sin(eye.yaw) * flat,
      y: position.y + Math.sin(eye.pitch),
      z: z - Math.cos(eye.yaw) * flat,
    },
    fov: CAMERA_TUNING.firstPersonFov / Math.max(1, eye.zoom),
  };
}

/**
 * How far to turn the view toward a peek in direction (x, z). The overhead camera looks
 * north, so peeking east or west turns it by up to `maxSwing`; peeking north needs no turn
 * and peeking south would mean spinning the camera round, so it only shifts the focus.
 */
export function peekSwing(x: number, z: number, maxSwing: number = CAMERA_TUNING.peek.maxSwing): number {
  const yaw = Math.atan2(-x, -z); // yaw that faces (x, z)
  if (Math.abs(yaw) > Math.PI / 2 + 1e-6) return 0;
  return Math.max(-maxSwing, Math.min(maxSwing, yaw));
}

export type CameraMode = 'overhead' | 'firstPerson';

/**
 * Frame-rate independent exponential smoothing factor: the fraction of the remaining
 * gap to close this frame so that half of it is closed every `halfLife` seconds.
 */
export function smoothFactor(dt: number, halfLife: number): number {
  return halfLife <= 0 ? 1 : 1 - Math.pow(2, -dt / halfLife);
}

/** Pose for an overhead camera looking at `focus` with the given framing and yaw. */
export function overheadPose(focus: Vec3, settings: OverheadSettings, yaw: number): CameraPose {
  const pitch = (settings.pitch * Math.PI) / 180;
  const back = settings.distance * Math.cos(pitch);
  const up = settings.distance * Math.sin(pitch);
  // forward is (-sin yaw, -cos yaw); the camera sits behind the focus, opposite forward
  return {
    position: { x: focus.x + Math.sin(yaw) * back, y: focus.y + up, z: focus.z + Math.cos(yaw) * back },
    target: { ...focus },
    fov: CAMERA_TUNING.overheadFov,
  };
}

export class CameraController {
  mode: CameraMode = 'overhead';
  /** When false (dev free camera), `update` leaves the pose alone. */
  enabled = true;

  private focus: Vec3 = { x: 0, y: 0, z: 0 };
  private framing: OverheadSettings = { ...DEFAULT_OVERHEAD };
  private snapNext = true;
  private yaw: number = CAMERA_TUNING.yaw;
  /** Seconds left easing back from a peek at the slower peek pace. */
  private peekEase = 0;
  private current: CameraPose = overheadPose(this.focus, this.framing, CAMERA_TUNING.yaw);

  get pose(): CameraPose {
    return this.current;
  }

  /** Jump straight to the desired pose on the next update (level start, respawn). */
  snap(): void {
    this.snapNext = true;
  }

  /**
   * Advances the camera toward framing `subject` with `settings` (the level default or
   * the zone the subject stands in). Returns the new pose.
   */
  update(subject: CameraSubject, settings: OverheadSettings, dt: number): CameraPose {
    if (!this.enabled) return this.current;

    const t = CAMERA_TUNING;
    let leadX = subject.velocityX * t.leadTime;
    let leadZ = subject.velocityZ * t.leadTime;
    const lead = Math.hypot(leadX, leadZ);
    if (lead > t.maxLead) {
      leadX *= t.maxLead / lead;
      leadZ *= t.maxLead / lead;
    }
    const peek = subject.peek;
    const want: Vec3 = {
      x: subject.x + leadX + (peek ? peek.x * t.peek.reach : 0),
      y: subject.y + t.focusHeight,
      z: subject.z + leadZ + (peek ? peek.z * t.peek.reach : 0),
    };
    const framing = peek ? { pitch: t.peek.pitch, distance: t.peek.distance } : settings;
    const yaw = peek ? t.yaw + peekSwing(peek.x, peek.z) : t.yaw;

    if (this.snapNext) {
      this.focus = want;
      this.framing = { ...framing };
      this.yaw = yaw;
      this.snapNext = false;
    } else {
      // a peek eases in and back out more slowly than normal following, so the swing reads as a move
      this.peekEase = peek ? 4 * t.peek.halfLife : Math.max(0, this.peekEase - dt);
      const easing = this.peekEase > 0;
      const f = smoothFactor(dt, easing ? t.peek.halfLife : t.followHalfLife);
      this.focus = {
        x: this.focus.x + (want.x - this.focus.x) * f,
        y: this.focus.y + (want.y - this.focus.y) * f,
        z: this.focus.z + (want.z - this.focus.z) * f,
      };
      const g = smoothFactor(dt, easing ? t.peek.halfLife : t.framingHalfLife);
      this.framing = {
        pitch: this.framing.pitch + (framing.pitch - this.framing.pitch) * g,
        distance: this.framing.distance + (framing.distance - this.framing.distance) * g,
      };
      const y = this.yaw + (yaw - this.yaw) * smoothFactor(dt, t.peek.halfLife);
      this.yaw = Math.abs(y - yaw) < 1e-4 ? yaw : y;
    }

    // First person cuts straight to the eyes and back; the overhead view keeps tracking
    // underneath, so letting go returns to where it would have been.
    this.mode = subject.eye ? 'firstPerson' : 'overhead';
    this.current = subject.eye
      ? firstPersonPose(subject.x, subject.y, subject.z, subject.eye)
      : overheadPose(this.focus, this.framing, this.yaw);
    return this.current;
  }
}

/** A rectangle of the level with its own framing (Tiled `cameraZone` objects). */
export interface CameraZone {
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
  readonly settings: OverheadSettings;
}

/**
 * Framing for a point: the last zone (in authoring order) containing it wins, so a small
 * zone drawn after a big one can carve out an exception. Falls back to `fallback`.
 */
export function framingAt(
  x: number,
  z: number,
  zones: readonly CameraZone[],
  fallback: OverheadSettings,
): OverheadSettings {
  for (let i = zones.length - 1; i >= 0; i--) {
    const zone = zones[i];
    if (zone && x >= zone.x && x < zone.x + zone.width && z >= zone.z && z < zone.z + zone.depth) {
      return zone.settings;
    }
  }
  return fallback;
}
