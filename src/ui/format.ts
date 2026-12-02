/**
 * Text formatting shared by the overlays (menus, Records, results). Pure: no DOM, so it
 * is tested in Node.
 */

/** Escapes text for interpolation into innerHTML. */
export const esc = (s: string): string =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );

/** "fixture" → "Fixture", "cold-storage" → "Cold Storage". */
export const levelTitle = (id: string): string =>
  id.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

/** Seconds as m:ss.t. */
export function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

/** Labels for run stats and rating breakdown keys. */
export const STAT_LABELS: Readonly<Record<string, string>> = {
  base: 'Par',
  time: 'Time',
  kills: 'Kills',
  neutralized: 'Neutralized',
  alerts: 'Alerts',
  spotted: 'Spotted',
  damageTaken: 'Damage taken',
  continues: 'Continues',
  itemsUsed: 'Items used',
  ammoUsed: 'Ammo used',
};

export const statLabel = (key: string): string => STAT_LABELS[key] ?? key;

/** A breakdown line's raw value: times as m:ss.t (`base` holds the par time), counts as-is. */
export function formatStatValue(key: string, value: number): string {
  if (key === 'base' || key === 'time') return formatTime(value);
  return String(Math.round(value));
}

/** Signed points: "+250", "-700", "0". */
export function formatPoints(points: number): string {
  const p = Math.round(points);
  return p > 0 ? `+${p}` : String(p);
}
