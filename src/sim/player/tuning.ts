/**
 * Player movement tuning. One place to tweak feel; tests read these instead of
 * hard-coding numbers. Distances in tiles, times in seconds, angles in radians.
 */
export const PLAYER = {
  speed: {
    walk: 2.5,
    run: 5,
    crouch: 1.2,
    crawl: 0.7,
  },
  /** Holding crouch this long drops to a crawl. */
  crawlHold: 0.35,
  /** How fast the body turns to face the move direction. */
  turnRate: 14,
  /** Below this stick deflection the player stands still (keeps facing). */
  moveThreshold: 0.05,
  collider: {
    halfWidth: 0.3,
    halfDepth: 0.3,
    standHeight: 1.6,
    crouchHeight: 0.9,
    crawlHeight: 0.4,
  },
  health: {
    max: 100,
    /** Seconds of invulnerability after taking a hit. */
    invulnerableFor: 1,
  },
  /** Debug sidearm until the arsenal lands (M3): accurate, quick, loud. */
  weapon: {
    damage: 34,
    interval: 0.25,
    range: 12,
    noiseRadius: 14,
  },
  footsteps: {
    /** Distance between footstep noises. */
    stride: 1.4,
    /** How far a footstep carries, in tiles of sound path. Crouching and crawling are silent. */
    walkRadius: 2,
    runRadius: 5,
  },
  /** First-person look and aim (src/sim/player/aim.ts). */
  aim: {
    /** How far up or down the view can tilt, in radians. */
    maxPitch: 1.2,
    /** Lying flat you can't look far up. */
    crawlMaxPitch: 0.5,
  },
  /** Back against a wall (src/sim/player/wallPress.ts). */
  wallPress: {
    /** Seconds of pushing straight into a wall before you press against it. */
    hold: 0.25,
    /** How straight the push must be: |cos| of the angle to the wall's normal. */
    pushCos: 0.8,
    /** Pushing away with more than this cosine to the normal leaves the wall. */
    releaseDot: 0.5,
    /** Sliding along the wall, standing and crouched. Sliding is silent. */
    slideSpeed: 1.2,
    crouchSlideSpeed: 0.8,
  },
  /** Knocking on the wall you are pressed against (context action): a lure. */
  knock: {
    radius: 6,
    /** Seconds between knocks. */
    cooldown: 0.5,
  },
} as const;
