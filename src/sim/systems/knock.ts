import { PLAYER } from '../player/tuning';
import { wallPoint } from '../player/wallPress';
import type { System } from '../sim';

/**
 * Knock on a wall (DESIGN.md §7): pressing the context action while pressed against a
 * wall makes a `knock` noise there that draws nearby guards over to investigate.
 */
export const knockSystem: System = {
  name: 'knock',
  update({ world, input, events }, dt) {
    for (const p of world.with('player', 'transform', 'collider').without('dead')) {
      p.knockCooldown = Math.max(0, (p.knockCooldown ?? 0) - dt);
      const press = p.wallPress;
      if (!press || p.knockCooldown > 0 || !input.pressed.has('action')) continue;
      p.knockCooldown = PLAYER.knock.cooldown;
      const id = world.id(p);
      events.emit({
        type: 'noise',
        kind: 'knock',
        at: wallPoint(p.transform, p.collider, press),
        radius: PLAYER.knock.radius,
        ...(id === undefined ? {} : { source: id }),
      });
    }
  },
};
