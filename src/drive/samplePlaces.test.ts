/**
 * Stations, crossings, the stop score, the timetable order and the goods
 * allowances placed by track piece must give the answers the loop measure gave.
 * The oracle is computed inline from `buildLoopPath`, which the train's start
 * still uses: the route starts at the loop's first piece, so the engine's loop
 * distance is the total distance moved, mod the lap.
 */
import { describe, expect, it } from 'vitest';
import { goodsRun, sampleLayout } from '../layouts/sample';
import { CROSSING_APPROACH, CROSSING_CLEARANCE } from '../track/constants';
import { barriersWanted, levelCrossings, trainExtent } from '../track/crossings';
import { pieceLength } from '../track/geometry';
import { runAlong, stationAlong, walkMainRoute } from '../track/mainRoute';
import { buildLoopPath } from '../track/path';
import { createRoute, ROUTE_LOOKAHEAD, routeStart, spansOnRoute, trainClearOfBranches, type RouteStart, type TrainRoute } from '../track/route';
import { spanContains, stationRun, stationsOf, trainAtPlatform } from '../track/stations';
import { makeLayout, must, openLine } from '../track/testLayouts';
import { defaultSettings } from '../track/turnouts';
import type { Layout, Station } from '../track/types';
import { COUPLING_GAP, trainSpan, WAGON_LENGTH } from '../track/wagons';
import { createDelivery, DWELL_SECONDS, makeJob, stepDelivery, type DeliveryState, type Stop } from './delivery';
import { routeOrder } from './nextStop';
import { cameToRest, leadingEdge, scoreStop, stopMark } from './stopScore';

const ENGINE = 0.5;
const WAGONS = 3;
/** The engine's length is `LOCOMOTIVE_LENGTH` in render; drive tests may not import render, so it is written out. */

/** The loop's own measure of a run of pieces: where the first begins and the run ends. */
function loopSpan(layout: Layout, ids: readonly string[]): { start: number; end: number; length: number } {
  const loop = must(buildLoopPath(layout));
  const size = loop.pieceIds.length;
  const first = loop.pieceIds.findIndex((id, i) => ids.includes(id) && !ids.includes(loop.pieceIds[(i - 1 + size) % size] ?? ''));
  const start = must(loop.starts[first]);
  const length = ids.reduce((sum, id) => sum + pieceLength(must(layout.pieces.find((p) => p.id === id))), 0);
  return { start, end: start + length, length };
}

/** How far `value` is from `edge` on a lap of `lap` (so a frame landing on an edge to float noise can be skipped). */
const nearEdge = (value: number, edges: readonly number[], lap: number): boolean =>
  edges.some((edge) => Math.abs((((value - edge) % lap) + lap + lap / 2) % lap - lap / 2) < 1e-9);

describe('the sample table, by piece and by loop distance', () => {
  const start = must(routeStart(sampleLayout));
  const loop = must(buildLoopPath(sampleLayout));
  const lap = loop.length;
  const settings = defaultSettings(sampleLayout);
  const stations = stationsOf(sampleLayout).flatMap((station) => {
    const ids = (stationRun(sampleLayout, station) ?? []).map((p) => p.id);
    return [{ station, ids, old: loopSpan(sampleLayout, ids) }];
  });
  const crossings = levelCrossings(sampleLayout).map((info) => ({
    info,
    old: loopSpan(sampleLayout, [info.trackPieceId]),
  }));

  it('finds the stations at the same places and in the same order, and allows the same seconds', () => {
    const main = walkMainRoute(sampleLayout, start);
    for (const s of stations) {
      const along = must(runAlong(main, sampleLayout, s.ids));
      expect(along.start).toBe(s.old.start);
      expect(along.end).toBe(s.old.end);
    }
    const passenger = stations.filter((s) => s.station.id !== goodsRun.yardId);
    const byPiece = routeOrder(passenger.map((s) => ({ id: s.station.id, start: must(runAlong(main, sampleLayout, s.ids)).start })));
    const byLoop = routeOrder(passenger.map((s) => ({ id: s.station.id, start: s.old.start })));
    expect(byPiece).toEqual(byLoop);
    expect(byPiece).toHaveLength(3);

    const stops = goodsRun.stopIds.map((id): Stop => {
      const s = must(stations.find((candidate) => candidate.station.id === id));
      const along = must(stationAlong(sampleLayout, s.station, start));
      return { id, name: s.station.name, start: along.start, end: along.end, length: along.length };
    });
    const delivery = must(createDelivery(stops, main.length)) as DeliveryState;
    // The six sample allowances: 44, 69, 35, 35, 69, 44 seconds.
    expect([0, 1, 2, 3, 4, 5].map((i) => makeJob(i, delivery.run).allowedSeconds)).toEqual([44, 69, 35, 35, 69, 44]);
  });

  it('gives the same barriers, platform checks and stop scores at every frame, two laps forward and one back', () => {
    const route = must(createRoute(sampleLayout, settings, { start, margin: ROUTE_LOOKAHEAD }));
    let distance = 0;
    let along = 0;
    const reach = () => trainSpan(distance, ENGINE, WAGONS, [], []);
    const advance = (step: number): number => {
      const r = reach();
      const out = route.advance(distance, step, settings, distance - r.rear, r.front - distance);
      distance = out.distance;
      return out.moved;
    };
    advance(0);

    const STEP = 0.037;
    const frames = Math.ceil((2 * lap) / STEP);
    const compared = { barriers: 0, wanted: 0, platform: 0, beside: 0, scores: 0 };
    const check = (direction: 1 | -1, frame: number): void => {
      const oldExtent = trainExtent(along, ENGINE, WAGONS, WAGON_LENGTH, COUPLING_GAP, []);
      const newExtent = trainExtent(distance, ENGINE, WAGONS, WAGON_LENGTH, COUPLING_GAP, []);
      const lo = direction > 0 ? oldExtent.rear - CROSSING_CLEARANCE : oldExtent.rear - CROSSING_APPROACH;
      const hi = direction > 0 ? oldExtent.front + CROSSING_APPROACH : oldExtent.front + CROSSING_CLEARANCE;
      expect(trainClearOfBranches(route, reach().rear, reach().front)).toBe(true);

      for (const c of crossings) {
        if (nearEdge(lo, [c.old.end], lap) || nearEdge(hi, [c.old.start], lap)) continue;
        const was = barriersWanted(c.old, oldExtent, direction, lap);
        const now = spansOnRoute(route, [c.info.trackPieceId]).some((sp) => barriersWanted(sp, newExtent, direction));
        expect(now, `crossing ${c.info.id} frame ${frame}`).toBe(was);
        compared.barriers += 1;
        if (was) compared.wanted += 1;
      }
      for (const s of stations) {
        const spans = spansOnRoute(route, s.ids);
        const edges = [s.old.start, s.old.end];
        if (!nearEdge(oldExtent.front, edges, lap) && !nearEdge(oldExtent.rear, edges, lap)) {
          const was = trainAtPlatform(s.old, oldExtent.front, oldExtent.rear, lap);
          const now = spans.some((sp) => trainAtPlatform(sp, newExtent.front, newExtent.rear));
          expect(now, `platform ${s.station.id} frame ${frame}`).toBe(was);
          compared.platform += 1;
        }
        if (!nearEdge(along, edges, lap)) {
          const was = spanContains(s.old, along, lap);
          const now = spans.some((sp) => spanContains(sp, distance));
          expect(now, `beside ${s.station.id} frame ${frame}`).toBe(was);
          compared.beside += 1;
        }
      }
    };

    const score = (direction: 'forward' | 'reverse', frame: number): void => {
      const leadOld = leadingEdge(along, direction, ENGINE, WAGONS, WAGON_LENGTH, COUPLING_GAP);
      const leadNew = leadingEdge(distance, direction, ENGINE, WAGONS, WAGON_LENGTH, COUPLING_GAP);
      const edges = stations.flatMap((s) => {
        const mark = stopMark(s.old, direction);
        return [mark - (s.old.length - 0.5), mark + (s.old.length - 0.5), mark - 1.5, mark + 1.5];
      });
      if (nearEdge(leadOld, edges, lap)) return;
      const was = scoreStop(leadOld, direction, stations.map((s) => s.old), lap);
      const now = scoreStop(leadNew, direction, stations.flatMap((s) => spansOnRoute(route, s.ids)));
      expect(now === null, `score frame ${frame}`).toBe(was === null);
      if (was && now) {
        expect(now.offset).toBeCloseTo(was.offset, 9);
        compared.scores += 1;
      }
    };

    for (let i = 0; i < frames; i += 1) {
      along += advance(STEP);
      check(1, i);
      if (i % 5 === 0) score('forward', i);
    }
    const back = Math.ceil(lap / STEP);
    for (let i = 0; i < back; i += 1) {
      along += advance(-STEP);
      check(-1, i);
      if (i % 5 === 0) score('reverse', i);
    }
    // The drive really did exercise the rules: crossings closed and opened, platforms met, stops graded.
    expect(compared.wanted).toBeGreaterThan(100);
    expect(compared.barriers - compared.wanted).toBeGreaterThan(1000);
    expect(compared.platform).toBeGreaterThan(1000);
    expect(compared.beside).toBeGreaterThan(1000);
    expect(compared.scores).toBeGreaterThan(50);
  }, 30_000); // heavy sums: past the 5 s default on a busy machine, though never a wrong answer
});

describe('on an open line', () => {
  const west: RouteStart = { pieceId: 'l-0', entry: 'W' };
  const WAGONS_OPEN = 2;

  /** The open line with a second station (`st-two`, on l-0..l-1, platform to the north) so there are two goods stops. */
  function twoStations(): { layout: Layout; first: Station; second: Station } {
    const base = openLine();
    const first = must(stationsOf(base)[0]);
    const second: Station = { id: 'st-two', kind: 'station', name: 'Two', pieceIds: ['l-0', 'l-1'], side: 'N' };
    const layout = makeLayout(base.pieces, 12, 4, [], [first, second], base.road);
    return { layout, first, second };
  }

  function driver(layout: Layout, count = WAGONS_OPEN) {
    const settings = defaultSettings(layout);
    const route: TrainRoute = must(createRoute(layout, settings, { start: west, margin: ROUTE_LOOKAHEAD }));
    let distance = 0;
    let line = 0;
    const reach = () => trainSpan(distance, ENGINE, count, [], []);
    const move = (step: number): number => {
      const r = reach();
      const out = route.advance(distance, step, settings, distance - r.rear, r.front - distance);
      distance = out.distance;
      line += out.moved;
      return out.moved;
    };
    move(0);
    return {
      route,
      move,
      reach,
      get distance() {
        return distance;
      },
      /** The engine's place on the line, `l-0`'s start being 0. */
      get line() {
        return line;
      },
      extent: () => trainExtent(distance, ENGINE, count, WAGON_LENGTH, COUPLING_GAP, []),
    };
  }

  it('parks with the front on the forward mark: at the platform, a perfect stop, and goods load', () => {
    const { layout, first, second } = twoStations();
    const train = driver(layout);
    const ids = must(stationRun(layout, first)).map((p) => p.id);
    for (let i = 0; i < 4000 && train.reach().front < 6.5; i += 1) train.move(0.05);
    // The span is read from the window and the front put on its forward mark exactly, a few times as the window re-bases.
    for (let i = 0; i < 3; i += 1) {
      const span = must(spansOnRoute(train.route, ids)[0]);
      train.move(stopMark(span, 'forward') - train.reach().front);
    }
    const span = must(spansOnRoute(train.route, ids)[0]);
    expect(span.length).toBeCloseTo(4, 9);
    expect(train.reach().front).toBeCloseTo(stopMark(span, 'forward'), 9);
    expect(train.line + ENGINE / 2).toBeCloseTo(6.5, 9);

    const extent = train.extent();
    expect(trainAtPlatform(span, extent.front, extent.rear)).toBe(true);
    expect(spanContains(span, train.distance)).toBe(true);
    const lead = leadingEdge(train.distance, 'forward', ENGINE, WAGONS_OPEN, WAGON_LENGTH, COUPLING_GAP);
    expect(cameToRest(1, 0)).toBe(true);
    expect(scoreStop(lead, 'forward', [span])).toMatchObject({ grade: 'perfect', points: 100 });
    expect(trainClearOfBranches(train.route, train.reach().rear, train.reach().front)).toBe(true);

    // Goods: a two-stop run on the line (an open route has no lap), loaded after the dwell.
    const stops = [first, second].map((s): Stop => {
      const along = must(stationAlong(layout, s, west));
      return { id: s.id, name: s.name, start: along.start, end: along.end, length: along.length };
    });
    let state = must(createDelivery(stops, Number.POSITIVE_INFINITY)) as DeliveryState;
    const beside = (): string[] =>
      [first, second].filter((s) => spansOnRoute(train.route, must(stationRun(layout, s)).map((p) => p.id)).some((sp) => spanContains(sp, train.distance))).map((s) => s.id);
    expect(beside()).toEqual([first.id]);
    for (let t = 0; t < DWELL_SECONDS + 0.5; t += 0.25) state = stepDelivery(state, { dt: 0.25, speed: 0, beside: beside(), clearOfBranches: true });
    expect(state.phase).toBe('carrying');
  });

  it('is not at the platform before the train gets there, nor scored', () => {
    const { layout, first } = twoStations();
    const train = driver(layout);
    const ids = must(stationRun(layout, first)).map((p) => p.id);
    const span = must(spansOnRoute(train.route, ids)[0]);
    const extent = train.extent();
    expect(trainAtPlatform(span, extent.front, extent.rear)).toBe(false);
    expect(scoreStop(train.reach().front, 'forward', [span])).toBeNull();
  });

  it('puts the barriers down as the train nears the crossing', () => {
    const layout = openLine();
    const crossing = must(levelCrossings(layout)[0]);
    expect(crossing.trackPieceId).toBe('l-8');
    const train = driver(layout, 0);
    let wantedFrames = 0;
    let idleFrames = 0;
    for (let i = 0; i < 300; i += 1) {
      train.move(0.05);
      const extent = train.extent();
      const front = train.line + ENGINE / 2;
      const rear = train.line - ENGINE / 2;
      if (Math.abs(front + CROSSING_APPROACH - 8) < 1e-6 || Math.abs(rear - CROSSING_CLEARANCE - 9) < 1e-6) continue;
      const wanted = spansOnRoute(train.route, [crossing.trackPieceId]).some((sp) => barriersWanted(sp, extent, 1));
      expect(wanted, `line ${train.line}`).toBe(front + CROSSING_APPROACH >= 8 && rear - CROSSING_CLEARANCE <= 9);
      if (wanted) wantedFrames += 1;
      else idleFrames += 1;
    }
    expect(wantedFrames).toBeGreaterThan(0);
    expect(idleFrames).toBeGreaterThan(0);
  });

  it('lifts the barriers once the last of the train has passed', () => {
    const layout = openLine();
    // Entered from the east, the train runs west with the crossing just ahead of its start.
    const settings = defaultSettings(layout);
    const east: RouteStart = { pieceId: 'l-9', entry: 'E' };
    const route = must(createRoute(layout, settings, { start: east, margin: ROUTE_LOOKAHEAD }));
    let distance = 0;
    let line = 0;
    const r0 = () => trainSpan(distance, ENGINE, 0, [], []);
    const move = (step: number) => {
      const r = r0();
      const out = route.advance(distance, step, settings, distance - r.rear, r.front - distance);
      distance = out.distance;
      line += out.moved;
    };
    move(0);
    let seenDown = false;
    let seenUp = false;
    for (let i = 0; i < 200; i += 1) {
      move(0.05);
      const extent = trainExtent(distance, ENGINE, 0, WAGON_LENGTH, COUPLING_GAP, []);
      // l-8 lies from 1 to 2 along this run.
      const rear = line - ENGINE / 2;
      if (Math.abs(rear - CROSSING_CLEARANCE - 2) < 1e-6) continue;
      const wanted = spansOnRoute(route, ['l-8']).some((sp) => barriersWanted(sp, extent, 1));
      expect(wanted, `line ${line}`).toBe(rear - CROSSING_CLEARANCE <= 2);
      if (wanted) seenDown = true;
      else seenUp = true;
    }
    expect(seenDown).toBe(true);
    expect(seenUp).toBe(true);
  });
});
