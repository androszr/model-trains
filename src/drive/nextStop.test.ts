import { describe, expect, it } from 'vitest';
import { goodsRun, sampleLayout } from '../layouts/sample';
import { stationSpan, stationsOf } from '../track/stations';
import { advanceTarget, arrivalHeading, firstTarget, nextStation, nextStopText, routeOrder } from './nextStop';

describe('routeOrder', () => {
  it('sorts by start along the loop, ties by id', () => {
    expect(routeOrder([{ id: 'c', start: 30 }, { id: 'a', start: 10 }, { id: 'b', start: 10 }])).toEqual(['a', 'b', 'c']);
  });
  it('is empty for no stations', () => {
    expect(routeOrder([])).toEqual([]);
  });
});

describe('nextStation', () => {
  const order = ['n', 'e', 's'];
  it('goes on in loop order forward and wraps', () => {
    expect(nextStation(order, 'n', 'forward')).toBe('e');
    expect(nextStation(order, 's', 'forward')).toBe('n');
  });
  it('goes the other way in reverse and wraps', () => {
    expect(nextStation(order, 'e', 'reverse')).toBe('n');
    expect(nextStation(order, 'n', 'reverse')).toBe('s');
  });
  it('returns the first for an unknown current, itself for a single station, current for none', () => {
    expect(nextStation(order, 'zzz', 'forward')).toBe('n');
    expect(nextStation(['only'], 'only', 'forward')).toBe('only');
    expect(nextStation(['only'], 'only', 'reverse')).toBe('only');
    expect(nextStation([], 'x', 'forward')).toBe('x');
  });
});

describe('nextStopText', () => {
  it('words the sign, and is empty with no name', () => {
    expect(nextStopText('Northfield')).toBe('Next stop: Northfield');
    expect(nextStopText(undefined)).toBe('');
    expect(nextStopText('')).toBe('');
  });
});

describe('first target and advancing', () => {
  it('starts at Northfield on the sample layout, though it is not first round the loop', () => {
    // The passenger timetable leaves the goods yard out, as `startApp` does.
    const stops = stationsOf(sampleLayout).filter((s) => s.id !== goodsRun.yardId).flatMap((station) => {
      const span = stationSpan(sampleLayout, station);
      return span ? [{ station, span }] : [];
    });
    const order = routeOrder(stops.map((s) => ({ id: s.station.id, start: s.span.start })));
    const first = firstTarget(stops.map((s) => s.station.id));
    expect(stops.find((s) => s.station.id === first)?.station.name).toBe('Northfield');
    expect(order).toHaveLength(3);
  });
  it('moves only on the edge into boarded', () => {
    const order = ['a', 'b'];
    expect(advanceTarget(order, 'a', 'dwelling', 'boarded', 'forward')).toBe('b');
    expect(advanceTarget(order, 'a', 'boarded', 'boarded', 'forward')).toBe('a');
    expect(advanceTarget(order, 'a', 'away', 'dwelling', 'forward')).toBe('a');
    expect(advanceTarget(order, undefined, 'away', 'boarded', 'forward')).toBeUndefined();
  });
});

describe('arrivalHeading', () => {
  it('takes the heading on arrival and keeps it through a reverse during the dwell', () => {
    let kept: 'forward' | 'reverse' = 'forward';
    kept = arrivalHeading(kept, 'away', 'dwelling', 'reverse');
    expect(kept).toBe('reverse');
    kept = arrivalHeading(kept, 'dwelling', 'dwelling', 'forward');
    expect(kept).toBe('reverse');
    expect(advanceTarget(['a', 'b', 'c'], 'b', 'dwelling', 'boarded', kept)).toBe('a');
  });
});
