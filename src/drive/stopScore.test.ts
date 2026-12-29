import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { stationAlong } from '../track/mainRoute';
import { stationsOf } from '../track/stations';
import { WAGON_COUNT, WAGON_PITCH } from '../track/wagons';
import { SELF_DRIVE_OFF, startSelfDrive } from './selfDrive';
import { cameToRest, describeStop, gradeFor, leadingEdge, playerCameToRest, pointsFor, scoreStop, stopMark } from './stopScore';

const span = { start: 10, end: 18, length: 8 };
const LOOP = 67.4;

describe('playerCameToRest', () => {
  it('does not count a halt while the train drives itself, and does once the player has taken over', () => {
    expect(playerCameToRest(0.5, 0, startSelfDrive().state.on)).toBe(false);
    expect(playerCameToRest(0.5, 0, SELF_DRIVE_OFF.on)).toBe(true);
    expect(playerCameToRest(0.5, 0.2, SELF_DRIVE_OFF.on)).toBe(false);
  });
});

describe('cameToRest', () => {
  it('is true only when moving then still', () => {
    expect(cameToRest(1, 0)).toBe(true);
    expect(cameToRest(-1, 0)).toBe(true);
    expect(cameToRest(0, 0)).toBe(false);
    expect(cameToRest(1, 1)).toBe(false);
    expect(cameToRest(0, 1)).toBe(false);
    expect(cameToRest(Number.NaN, 0)).toBe(false);
  });
});

describe('leadingEdge', () => {
  it('forward is the nose', () => {
    expect(leadingEdge(5, 'forward', 0.5, 3, 0.5, 0.08)).toBeCloseTo(5.25);
  });
  it('reverse is the last wagon rear', () => {
    expect(leadingEdge(5, 'reverse', 0.5, 3, 0.5, 0.08)).toBeCloseTo(5 - 0.25 - 3 * 0.58);
  });
  it('slack in a coupling pushes it further back', () => {
    const base = leadingEdge(5, 'reverse', 0.5, 3, 0.5, 0.08);
    expect(leadingEdge(5, 'reverse', 0.5, 3, 0.5, 0.08, [0.1, 0, 0])).toBeCloseTo(base - 0.1);
  });
  it('no wagons reversing is the engine rear', () => {
    expect(leadingEdge(5, 'reverse', 0.5, 0, 0.5, 0.08)).toBeCloseTo(4.75);
  });
});

describe('stopMark', () => {
  it('sits half a square inside the far end', () => {
    expect(stopMark(span, 'forward')).toBe(17.5);
    expect(stopMark(span, 'reverse')).toBe(10.5);
  });
});

describe('scoreStop', () => {
  it('on the mark is perfect', () => {
    const r = scoreStop(17.5, 'forward', [span], LOOP);
    expect(r?.offset).toBeCloseTo(0);
    expect(r?.grade).toBe('perfect');
    expect(r?.points).toBe(100);
  });
  it('short of the mark', () => {
    const r = scoreStop(17.2, 'forward', [span], LOOP);
    expect(r?.offset).toBeCloseTo(-0.3);
    expect(r?.grade).toBe('great');
    expect(r?.points).toBe(70);
  });
  it('0.4 short is good', () => {
    const r = scoreStop(17.1, 'forward', [span], LOOP);
    expect(r?.grade).toBe('good');
    expect(r?.points).toBe(60);
  });
  it('past the mark', () => {
    const r = scoreStop(17.8, 'forward', [span], LOOP);
    expect(r?.offset).toBeCloseTo(0.3);
    expect(r?.grade).toBe('great');
    expect(r?.points).toBe(70);
  });
  it('well past is missed with no points', () => {
    const r = scoreStop(18.6, 'forward', [span], LOOP);
    expect(r?.grade).toBe('missed');
    expect(r?.points).toBe(0);
  });
  it('more than a square past the end is not scored', () => {
    expect(scoreStop(19.6, 'forward', [span], LOOP)).toBeNull();
  });
  it('before the platform is not scored', () => {
    expect(scoreStop(9.9, 'forward', [span], LOOP)).toBeNull();
  });
  it('nowhere near is not scored', () => {
    expect(scoreStop(40, 'forward', [span], LOOP)).toBeNull();
  });
  it('reversing is judged against the start end (past the mark)', () => {
    const r = scoreStop(10.3, 'reverse', [span], LOOP);
    expect(r?.offset).toBeCloseTo(0.2);
    expect(r?.grade).toBe('great');
    expect(r?.points).toBe(80);
  });
  it('reversing short of the mark is negative', () => {
    const r = scoreStop(10.7, 'reverse', [span], LOOP);
    expect(r?.offset).toBeCloseTo(-0.2);
    expect(r?.points).toBe(80);
  });
  it('works across the loop seam', () => {
    const seam = { start: 59.4, end: 67.3 + 0.5, length: 8.4 };
    const r = scoreStop(0.1, 'forward', [seam], LOOP);
    expect(r?.offset).toBeCloseTo(0.2);
  });
  it('picks the nearer of two platforms', () => {
    const other = { start: 30, end: 38, length: 8 };
    expect(scoreStop(37.4, 'forward', [span, other], LOOP)?.offset).toBeCloseTo(-0.1);
  });
  it('a loop with no length scores nothing', () => {
    expect(scoreStop(17.5, 'forward', [span], 0)).toBeNull();
  });
});

describe('gradeFor and pointsFor', () => {
  it('grades by distance off', () => {
    expect(gradeFor(0.1)).toBe('perfect');
    expect(gradeFor(-0.6)).toBe('good');
    expect(gradeFor(0.9)).toBe('rough');
    expect(gradeFor(1.2)).toBe('missed');
    expect(pointsFor(-0.85)).toBe(15);
    expect(pointsFor(3)).toBe(0);
  });
});

describe('describeStop', () => {
  it('says how far short of the mark', () => {
    expect(describeStop({ offset: -0.3, grade: 'good', points: 70 }, 70)).toBe('Good stop — 0.3 short of the mark · 70 points · best 70');
  });
  it('says on the mark', () => {
    expect(describeStop({ offset: 0, grade: 'perfect', points: 100 }, 100)).toBe('Perfect stop — on the mark · 100 points · best 100');
    expect(describeStop({ offset: 0.04, grade: 'perfect', points: 96 }, 96)).toContain('on the mark');
  });
  it('rough and short', () => {
    expect(describeStop({ offset: -0.85, grade: 'rough', points: 15 }, 90)).toBe('Rough stop — 0.8 short of the mark · 15 points · best 90');
  });
  it('past wording', () => {
    expect(describeStop({ offset: 0.8, grade: 'rough', points: 20 }, 90)).toBe('Rough stop — 0.8 past the mark · 20 points · best 90');
  });
});

describe('the sample station', () => {
  it('fits the whole three-wagon train with the nose on the mark', () => {
    const station = stationsOf(sampleLayout).find((s) => s.id === 'station-1');
    const real = station ? stationAlong(sampleLayout, station) : undefined;
    if (!real) throw new Error('the sample station has no span');
    // The engine is 0.5 long (LOCOMOTIVE_LENGTH in src/render/locomotive.ts); drive code may not import render.
    expect(stopMark(real, 'forward') - (0.5 + WAGON_COUNT * WAGON_PITCH)).toBeGreaterThan(real.start);
  });
});

describe('scoreStop with no loop length', () => {
  const line = { start: 10, end: 18, length: 8 };
  it('scores a front on the mark perfect and 0.3 short as great', () => {
    expect(scoreStop(17.5, 'forward', [line])).toMatchObject({ offset: 0, grade: 'perfect', points: 100 });
    const short = scoreStop(17.2, 'forward', [line]);
    expect(short?.offset).toBeCloseTo(-0.3, 9);
    expect(short?.grade).toBe('great');
  });
  it('does not score a front more than a square past the end, and does not wrap', () => {
    expect(scoreStop(19.6, 'forward', [line])).toBeNull();
    expect(scoreStop(17.5 + 67.4, 'forward', [line])).toBeNull();
    expect(scoreStop(Number.NaN, 'forward', [line])).toBeNull();
  });
  it('mirrors in reverse', () => {
    expect(scoreStop(10.5, 'reverse', [line])).toMatchObject({ grade: 'perfect', points: 100 });
    expect(scoreStop(8.4, 'reverse', [line])).toBeNull();
    expect(scoreStop(10.8, 'reverse', [line])?.offset).toBeCloseTo(-0.3, 9);
  });
  it('agrees with the wrapped judge when the span sits clear of the lap\'s end', () => {
    for (const lead of [10.4, 14, 17.2, 17.5, 18.4]) {
      const plain = scoreStop(lead, 'forward', [line]);
      const wrapped = scoreStop(lead, 'forward', [line], LOOP);
      expect(plain?.grade).toBe(wrapped?.grade);
      expect(plain?.points).toBe(wrapped?.points);
      expect(plain?.offset).toBeCloseTo(wrapped?.offset ?? NaN, 9);
    }
  });
});
