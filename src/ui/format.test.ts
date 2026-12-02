import { describe, expect, it } from 'vitest';
import { esc, formatPoints, formatStatValue, formatTime, levelTitle, statLabel } from './format';

describe('format', () => {
  it.each([
    [0, '0:00.0'],
    [9.94, '0:09.9'],
    [61.25, '1:01.3'],
    [600, '10:00.0'],
  ])('formatTime(%d) = %s', (s, text) => {
    expect(formatTime(s)).toBe(text);
  });

  it('formats breakdown values: times for base and time, rounded counts otherwise', () => {
    expect(formatStatValue('base', 150)).toBe('2:30.0');
    expect(formatStatValue('time', 75.5)).toBe('1:15.5');
    expect(formatStatValue('damageTaken', 29.6)).toBe('30');
  });

  it('signs points', () => {
    expect(formatPoints(250)).toBe('+250');
    expect(formatPoints(-700.4)).toBe('-700');
    expect(formatPoints(0)).toBe('0');
    expect(formatPoints(-0.2)).toBe('0');
  });

  it('labels known keys and falls back to the key', () => {
    expect(statLabel('damageTaken')).toBe('Damage taken');
    expect(statLabel('mystery')).toBe('mystery');
  });

  it('escapes HTML and titles level ids', () => {
    expect(esc(`<a href="x">&'`)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
    expect(levelTitle('cold-storage')).toBe('Cold Storage');
  });
});
