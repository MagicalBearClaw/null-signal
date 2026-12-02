import { describe, expect, it } from 'vitest';
import { breakdownRows, recordNote } from './model';

describe('breakdownRows', () => {
  it('labels and formats each line in order, flagging the ones that count', () => {
    const rows = breakdownRows([
      { key: 'base', value: 150, points: 10000 },
      { key: 'time', value: 162.5, points: -312.5 },
      { key: 'kills', value: 0, points: 0 },
    ]);
    expect(rows).toEqual([
      { key: 'base', label: 'Par', value: '2:30.0', points: '+10000', counts: true },
      { key: 'time', label: 'Time', value: '2:42.5', points: '-312', counts: true },
      { key: 'kills', label: 'Kills', value: '0', points: '0', counts: false },
    ]);
  });
});

describe('recordNote', () => {
  it.each([
    [true, undefined, 'NEW RECORD'],
    [true, { rank: 'B', score: 5200 }, 'NEW RECORD  ·  PREVIOUS B 5200'],
    [false, { rank: 'S', score: 9800 }, 'BEST  S 9800'],
    [false, undefined, ''],
  ])('newRecord %s, previous %o → %s', (newRecord, previous, text) => {
    expect(recordNote(newRecord, previous)).toBe(text);
  });
});
