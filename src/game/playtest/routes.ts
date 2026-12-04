import { INTAKE_ROUTE } from './intakeRoute';
import type { RouteStep } from './routeBot';

/** Scripted clean routes by level id, for headless playtests and the dev-tools autoplay. */
export const PLAYTEST_ROUTES: Readonly<Record<string, readonly RouteStep[]>> = {
  intake: INTAKE_ROUTE,
};
