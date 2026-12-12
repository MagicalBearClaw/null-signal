import type { Bindings } from './bindings';

/**
 * Locks the mouse pointer to the game view for first-person look, so moving the mouse
 * turns the view instead of leaving the window. Browsers only grant the lock during a
 * user gesture, so it is requested on the aim key or button itself; `sync` releases it
 * once the player is no longer aiming (button released, menus opened, death).
 */
export interface AimPointerLock {
  /** Call once per frame with whether the player is aiming. */
  sync(aiming: boolean): void;
  dispose(): void;
}

export function createAimPointerLock(
  view: HTMLElement,
  bindings: () => Bindings,
  /** Whether a level is being played (no menu or overlay up). */
  playing: () => boolean,
): AimPointerLock {
  const request = () => {
    if (!playing() || document.pointerLockElement === view || !view.requestPointerLock) return;
    // A promise in current browsers, undefined in older ones; a refusal only costs the lock.
    const r = view.requestPointerLock() as unknown as Promise<void> | undefined;
    r?.catch(() => undefined);
  };
  const onKey = (e: KeyboardEvent) => {
    if (!e.repeat && bindings().buttons.aim.some((b) => b.device === 'key' && b.code === e.code)) request();
  };
  const onMouse = (e: MouseEvent) => {
    if (bindings().buttons.aim.some((b) => b.device === 'mouse' && b.button === e.button)) request();
  };
  window.addEventListener('keydown', onKey);
  view.addEventListener('mousedown', onMouse);
  return {
    sync(aiming) {
      if (!aiming && document.pointerLockElement === view) document.exitPointerLock();
    },
    dispose() {
      window.removeEventListener('keydown', onKey);
      view.removeEventListener('mousedown', onMouse);
    },
  };
}
