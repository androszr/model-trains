import { describe, expect, it } from 'vitest';

import { goodsRun, sampleLayout } from '../layouts/sample';
import { stationAlong, walkMainRoute } from '../track/mainRoute';
import { createRoute, routeStart, spansOnRoute } from '../track/route';
import { stationRun, stationsOf, spanContains } from '../track/stations';
import { defaultSettings, toggleTurnout, turnoutIds } from '../track/turnouts';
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
      const span = stationAlong(sampleLayout, station);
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

describe('the next stop matches the platform the train really reaches', () => {
  // `startApp` advances the target with `nextStation(order, …, 'forward')` after a stop, so driving
  // forward must reach the passenger platforms in `routeOrder`, whichever way the turnouts are set.
  // Otherwise "Next stop" would name one station while the people board at another.
  for (const thrown of [false, true]) {
    it(`visits the passenger platforms in route order driving forward (turnouts ${thrown ? 'thrown' : 'straight'})`, () => {
      const begin = routeStart(sampleLayout);
      expect(begin).not.toBeNull();
      if (!begin) return;
      const lap = walkMainRoute(sampleLayout, begin).length;
      let settings = defaultSettings(sampleLayout);
      if (thrown) for (const id of turnoutIds(sampleLayout)) settings = toggleTurnout(settings, id);
      const stops = stationsOf(sampleLayout).filter((s) => s.id !== goodsRun.yardId).flatMap((station) => {
        const span = stationAlong(sampleLayout, station);
        const ids = (stationRun(sampleLayout, station) ?? []).map((p) => p.id);
        return span ? [{ id: station.id, ids, span }] : [];
      });
      const order = routeOrder(stops.map((s) => ({ id: s.id, start: s.span.start })));
      const route = createRoute(sampleLayout, settings);
      expect(route).not.toBeNull();
      if (!route) return;
      let distance = route.advance(0, 0, settings, 0.5, 0.5).distance;
      const visited: string[] = [];
      // Two laps in small steps.
      for (let i = 0; i < Math.ceil((2 * lap) / 0.05); i += 1) {
        distance = route.advance(distance, 0.05, settings, 0.5, 0.5).distance;
        const here = stops.find((s) => spansOnRoute(route, s.ids).some((sp) => spanContains(sp, distance)));
        if (here && visited[visited.length - 1] !== here.id) visited.push(here.id);
      }
      expect(visited.length).toBeGreaterThanOrEqual(order.length + 1);
      for (let k = 1; k < visited.length; k += 1) {
        expect(nextStation(order, visited[k - 1] as string, 'forward')).toBe(visited[k]);
      }
    });
  }
});

describe('an open order turns back at its ends', () => {
  const order = ['a', 'b', 'c'];

  it('turns back at either end', () => {
    expect(nextStation(order, 'c', 'forward', false)).toBe('b');
    expect(nextStation(order, 'a', 'reverse', false)).toBe('b');
  });

  it('steps to the neighbour from the middle either way', () => {
    expect(nextStation(order, 'b', 'forward', false)).toBe('c');
    expect(nextStation(order, 'b', 'reverse', false)).toBe('a');
  });

  it('stays on a one-station order', () => {
    expect(nextStation(['a'], 'a', 'forward', false)).toBe('a');
  });

  it('still wraps a closed order, by default', () => {
    expect(nextStation(order, 'c', 'forward')).toBe('a');
    expect(nextStation(order, 'a', 'reverse')).toBe('c');
    expect(nextStation(order, 'c', 'forward', true)).toBe('a');
  });

  it('advanceTarget turns back at the ends when open', () => {
    expect(advanceTarget(order, 'c', 'dwelling', 'boarded', 'forward', false)).toBe('b');
    expect(advanceTarget(order, 'c', 'dwelling', 'boarded', 'forward')).toBe('a');
  });
});
