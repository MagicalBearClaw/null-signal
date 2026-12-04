import { GUARD_ACTIONS } from '../sim/ai/actions';
import { createAiSystem } from '../sim/ai/aiSystem';
import { alertSystem } from '../sim/ai/alert';
import { createGuardBrain } from '../sim/ai/guardBrain';
import { createHearingSensor } from '../sim/ai/hearing';
import { createVisionSensor } from '../sim/ai/visionSensor';
import { healthSystem } from '../sim/combat/health';
import { playerWeaponSystem } from '../sim/combat/playerWeapon';
import { cameraSystem } from '../sim/hazards/camera';
import { doorSystem } from '../sim/hazards/doors';
import { pickupSystem } from '../sim/items/pickups';
import { objectiveSystem } from '../sim/objectives/objectiveSystem';
import { Sim } from '../sim/sim';
import { footstepSystem } from '../sim/systems/footsteps';
import { knockSystem } from '../sim/systems/knock';
import { movementSystem } from '../sim/systems/movement';
import { playerInputSystem } from '../sim/systems/playerInput';

/**
 * The game's sim with every system in play order. The browser game and the headless
 * playtests both build it here, so a playtest runs exactly what players run.
 */
export function createGameSim(): Sim {
  const guardAi = createAiSystem({
    sensors: [createVisionSensor(), createHearingSensor()],
    decision: createGuardBrain(),
    actions: GUARD_ACTIONS,
  });
  return new Sim([
    healthSystem,
    playerInputSystem,
    playerWeaponSystem,
    knockSystem,
    guardAi,
    cameraSystem,
    alertSystem,
    movementSystem,
    doorSystem,
    pickupSystem,
    objectiveSystem,
    footstepSystem,
  ]);
}
