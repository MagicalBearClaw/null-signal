import type { DevTools } from './game/devTools';
import { DEFAULT_BINDINGS } from './game/input/bindings';
import { BrowserInput } from './game/input/browserInput';
import { mapInput, SnapshotTracker } from './game/input/mapping';
import { GameLoop } from './game/gameLoop';
import { createGameSim } from './game/gameSim';
import { CAMPAIGN, LEVELS } from './game/levels';
import { cameraView, createBootStage, goalView, guardView, pickupView, playerView } from './render/bootScene';
import {
  CAMERA_TUNING,
  CameraController,
  framingAt,
  type CameraZone,
  type OverheadSettings,
} from './render/camera/cameraController';
import { EntityViewSync } from './render/entityViews';
import { Color } from 'three';
import { createLevelView, type LevelView } from './render/levelView';
import { Tracers } from './render/tracers';
import { StatsTracker } from './sim/rating/stats';
import { startLevel } from './sim/level/spawn';
import { createGameOverOverlay } from './ui/gameOver';
import { createHud } from './ui/hud/hud';
import { createMenus } from './ui/menu/menus';
import { createResultsScreen } from './ui/results/results';
import { createUiNavigator } from './ui/navigator';
import { clearLevel } from './game/results';
import { SaveGame } from './game/save';
import { browserStore } from './game/storage';
import { peekDirection } from './sim/player/wallPress';
import type { Entity } from './sim/components';
import { createAimPointerLock } from './game/input/pointerLock';
import type { Sight } from './ui/hud/model';

const root = document.getElementById('app');
if (!root) throw new Error('#app element missing from index.html');

const sim = createGameSim();
const stage = createBootStage(root);
const views = new EntityViewSync(sim.world, stage.scene, {
  player: playerView,
  guard: guardView,
  camera: cameraView,
  pickup: pickupView,
  goal: goalView,
});
const tracers = new Tracers(sim.events);
stage.scene.add(tracers.object);

const input = new BrowserInput({ keyTarget: window, view: root });
const snapshots = new SnapshotTracker();
const bindings = DEFAULT_BINDINGS; // Settings will load saved bindings here.

const camera = new CameraController();
let cameraDefault: OverheadSettings = { pitch: 60, distance: 10 };
let cameraZones: CameraZone[] = [];
let levelView: LevelView | null = null;
let dev: DevTools | null = null;
let currentLevelId = '';
/** Run stats for the rating; continues carry across restarts within one attempt. */
const stats = new StatsTracker();
stats.attach(sim.events);

/** Starts a level by id: fresh sim state, fresh themed geometry, camera snapped to the player. */
function selectLevel(id: string) {
  const entry = LEVELS.find((l) => l.id === id);
  if (!entry) throw new Error(`Unknown level "${id}"`);
  const level = entry.load();
  if (id !== currentLevelId) stats.beginAttempt();
  currentLevelId = id;
  startLevel(sim, level);
  levelView?.dispose();
  levelView = createLevelView(level);
  stage.scene.add(levelView.root);
  stage.scene.background = new Color(levelView.theme.background);
  cameraDefault = level.camera;
  cameraZones = level.cameraZones.map((zn) => ({ ...zn, settings: zn.framing }));
  camera.snap();
  tracers.clear();
  const grid = sim.grid;
  if (!grid) throw new Error('startLevel did not set a grid');
  return { level, grid };
}

let lastFrame = performance.now();

/** Seconds since the previous rendered frame (capped, so a stall doesn't jump effects). */
function frameDelta(): number {
  const now = performance.now();
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  return dt;
}

function* doorPoses() {
  for (const e of sim.world.with('door')) yield e.door;
}

/** Eye height as a share of the body's current height (which follows stance)... */
const EYE_RATIO = 0.9;
/**
 * ...kept under the top of a full wall (1.2 in the Sim Grid theme). Walls block all sight
 * in the sim, so the first-person view must never see over one.
 */
const EYE_MAX = 1.1;

/** Moves the camera toward the player's interpolated (on-screen) position. */
function followPlayer(dt: number): void {
  if (!camera.enabled) return; // dev free camera owns the view
  const player = sim.world.with('player', 'transform').first;
  const view = player && views.viewOf(player);
  if (!player || !view) return;
  const { x, y, z } = view.position;
  const settings = framingAt(x, z, cameraZones, cameraDefault);
  const v = player.velocity ?? { x: 0, z: 0 };
  const peek = peekDirection(player.wallPress);
  const aim = player.aim;
  const eye = aim
    ? {
        height: Math.min(EYE_MAX, (player.collider?.height ?? 1.6) * EYE_RATIO),
        yaw: aim.yaw,
        pitch: aim.pitch,
        zoom: player.scope?.zoom ?? 1,
      }
    : null;
  view.visible = !eye; // don't look out from inside your own body
  stage.applyPose(camera.update({ x, y, z, velocityX: v.x, velocityZ: v.z, peek, eye }, settings, dt));
}

const first = CAMPAIGN[0];
if (!first) throw new Error('levels/campaign.json lists no levels');
const levelIds = CAMPAIGN.map((l) => l.id);
const store = browserStore();
const save = new SaveGame(store, levelIds);

const loop = new GameLoop(
  (dt) => {
    const t0 = performance.now();
    const mapped = dev?.botInput(dt) ?? mapInput(input.sample(), bindings, undefined, CAMERA_TUNING.yaw);
    sim.step(dt, snapshots.next(mapped));
    stats.elapse(dt);
    dev?.recordStep(performance.now() - t0);
  },
  (alpha) => {
    views.sync(alpha);
    levelView?.update(performance.now() / 1000);
    levelView?.syncDoors(doorPoses());
    const dt = frameDelta();
    tracers.update(dt);
    hud.setVisible(!menus.visible && !results.visible);
    hud.update(
      {
        health: sim.world.with('player', 'health').first?.health ?? null,
        alert: sim.squad.machine,
        objective: sim.objective?.objective.hudText() ?? null,
        sight: sightOf(sim.world.with('player').first),
      },
      dt,
    );
    followPlayer(dt);
    const player = sim.world.with('player').first;
    pointerLock.sync(!!player?.aim && !loop.paused);
    dev?.beforeRender();
    stage.render();
  },
);

const pointerLock = createAimPointerLock(
  root,
  () => bindings,
  () => !loop.paused && !menus.visible && !results.visible,
);

/** First-person sight for the HUD. */
function sightOf(player: Entity | undefined): Sight {
  if (!player?.aim) return null;
  return player.scope ? 'scope' : 'crosshair';
}

// Death: freeze the level and offer Continue (restart, counted) or Exit.
const ui = createUiNavigator();
const hud = createHud(root);
sim.events.on('levelStarted', () => hud.levelStarted());
const gameOver = createGameOverOverlay(
  root,
  {
    onContinue() {
      stats.continued();
      restart(currentLevelId);
    },
    onExit() {
      menus.show('title');
    },
  },
  ui,
);
// Clear: rate and save the run, then Next / Retry / Menu. Each is a fresh attempt.
const results = createResultsScreen(
  root,
  {
    onNext(id) {
      play(id);
    },
    onRetry() {
      play(currentLevelId);
    },
    onMenu() {
      menus.show('title');
    },
  },
  ui,
);
const menus = createMenus(root, {
  save,
  levelIds,
  persistent: () => store.persistent,
  navigator: ui,
  play,
});
/** Starts a level as a fresh attempt (menus, Next, Retry): continues reset. */
function play(id: string): void {
  currentLevelId = '';
  restart(id);
}
/** Reloads a level after the overlay closes and lets the sim run again. */
function restart(id: string): void {
  const { level, grid } = selectLevel(id);
  dev?.levelLoaded(level, grid);
  input.clear();
  loop.resume();
}
sim.events.on('playerDied', () => {
  loop.pause();
  gameOver.show(stats.stats.continues);
});
sim.events.on('objectiveComplete', () => {
  loop.pause();
  const level = LEVELS.find((l) => l.id === currentLevelId)?.load();
  if (!level) return;
  results.show(clearLevel(save, levelIds, currentLevelId, level, stats.stats));
});

// Don't simulate time spent in a background tab, and drop keys held while it was hidden.
// Clearing the devices (not the tracker) lets the sim see proper `released` edges.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) input.clear();
  else loop.resetClock();
});

// Dev tools are stripped from production: Vite replaces import.meta.env.DEV with false
// and Rollup drops the dead branch, dynamic import included.
if (import.meta.env.DEV) {
  void import('./game/devTools').then(({ installDevTools }) => {
    dev = installDevTools({
      stats,
      sim,
      stage,
      camera,
      levelIds: LEVELS.map((l) => l.id),
      currentLevelId: first.id,
      selectLevel,
      restartLevel() {
        menus.hide();
        results.hide();
        gameOver.hide();
        restart(currentLevelId || first.id);
      },
    });
  });
}

// Boot into the title screen; the sim waits until a level is chosen.
loop.start();
loop.pause();
menus.show('title');
