import { describe, expect, it } from 'vitest';
import { LAYOUT_OFFSET, reservedZones, sampleLayout } from '../layouts/sample';
import { DEFAULT_THROTTLE_CONFIG } from '../drive/throttle';
import { CROSSING_APPROACH, CROSSING_CLEARANCE } from './constants';
import {
  barriersWanted,
  BARRIER_LOWER_SECONDS,
  BARRIER_RAISE_SECONDS,
  createCrossingState,
  type CrossingState,
  lampLit,
  levelCrossings,
  stepCrossing,
  trainExtent,
} from './crossings';
import { runAlong, walkMainRoute } from './mainRoute';
import { buildLoopPath } from './path';
import { routeStart } from './route';
import { bridgeEight, makeLayout, trackOverRoad } from './testLayouts';
import type { RoadPiece, TrackPiece } from './types';

const straight = (id: string, col: number, row: number, rotation: 0 | 1 | 2 | 3): TrackPiece & RoadPiece => ({ id, kind: 'straight', col, row, rotation });
const roadOver = (piece: RoadPiece): RoadPiece[] => [piece];

describe('levelCrossings', () => {
  it('finds exactly the four crossings on the sample table', () => {
    expect(levelCrossings(sampleLayout)).toEqual([
      { id: 'crossing-r-north-6', col: 15, row: 6, trackPieceId: 's-north-7', roadPieceId: 'r-north-6' },
      { id: 'crossing-r-south-8', col: 17 + LAYOUT_OFFSET.col, row: 8 + LAYOUT_OFFSET.row, trackPieceId: 's-southeast-17', roadPieceId: 'r-south-8' },
      { id: 'crossing-r-west-20', col: 20, row: 19, trackPieceId: 's-jog-14', roadPieceId: 'r-west-20' },
      { id: 'crossing-r-west-2', col: 2, row: 19, trackPieceId: 's-far-west-19', roadPieceId: 'r-west-2' },
    ]);
    for (const found of levelCrossings(sampleLayout).slice(0, 2)) expect(reservedZones.crossing.pieceIds).toContain(found.trackPieceId);
  });

  it('finds none in a layout without a road', () => {
    expect(levelCrossings(makeLayout([straight('t', 1, 1, 0)]))).toEqual([]);
  });

  it('does not list a parallel road', () => {
    const track = straight('t', 1, 1, 0);
    expect(levelCrossings(makeLayout([track], 4, 4, [], undefined, roadOver(straight('r', 1, 1, 0))))).toEqual([]);
  });

  it('does not list a road curve over a straight', () => {
    const track = straight('t', 1, 1, 0);
    expect(levelCrossings(makeLayout([track], 4, 4, [], undefined, [{ id: 'r', kind: 'curve', col: 1, row: 1, rotation: 0 }]))).toEqual([]);
  });

  it('lists a road at an odd rotation difference, both ways round', () => {
    const track = straight('t', 1, 1, 2);
    expect(levelCrossings(makeLayout([track], 4, 4, [], undefined, roadOver(straight('r', 1, 1, 1))))).toHaveLength(1);
    expect(levelCrossings(makeLayout([straight('t', 1, 1, 1)], 4, 4, [], undefined, roadOver(straight('r', 1, 1, 2))))).toHaveLength(1);
    expect(levelCrossings(makeLayout([straight('t', 1, 1, 0)], 4, 4, [], undefined, roadOver(straight('r', 1, 1, 3))))).toHaveLength(1);
  });
});

describe('a crossing along the main route', () => {
  it('measures the crossing piece the way the loop path does', () => {
    const path = buildLoopPath(sampleLayout);
    const i = path?.pieceIds.indexOf('s-southeast-17') ?? -1;
    expect(i).toBeGreaterThanOrEqual(0);
    const start = path?.starts[i] ?? NaN;
    const crossing = levelCrossings(sampleLayout).find((c) => c.trackPieceId === 's-southeast-17');
    const begin = routeStart(sampleLayout);
    const along = crossing && begin ? runAlong(walkMainRoute(sampleLayout, begin), sampleLayout, [crossing.trackPieceId]) : undefined;
    expect(along).toMatchObject({ start, end: start + 1 });
  });

  it('is undefined for an unknown piece', () => {
    const begin = routeStart(sampleLayout);
    expect(begin && runAlong(walkMainRoute(sampleLayout, begin), sampleLayout, ['nope'])).toBeUndefined();
  });
});

describe('trainExtent', () => {
  it('spans the engine, every coupling and every wagon', () => {
    const { front, rear } = trainExtent(10, 0.5, 3, 0.5, 0.08, []);
    expect(front).toBeCloseTo(10.25, 9);
    expect(front - rear).toBeCloseTo(0.5 + 3 * 0.08 + 3 * 0.5, 9);
  });

  it('follows the chosen train length: none to eight wagons', () => {
    const none = trainExtent(10, 0.5, 0, 0.5, 0.08, []);
    expect(none.front - none.rear).toBeCloseTo(0.5, 9);
    const eight = trainExtent(10, 0.5, 8, 0.5, 0.08, []);
    expect(eight.front - eight.rear).toBeCloseTo(0.5 + 8 * 0.08 + 8 * 0.5, 9);
  });

  it('adds slack gaps and counts missing ones as 0', () => {
    const { front, rear } = trainExtent(10, 0.5, 3, 0.5, 0.08, [0.1, 0.2]);
    expect(front - rear).toBeCloseTo(0.5 + 3 * 0.08 + 3 * 0.5 + 0.3, 9);
  });
});

describe('barriersWanted', () => {
  const span = { start: 10, end: 11 };
  const lap = 20;
  const train = (front: number) => ({ front, rear: front - 2.24 });
  const trainByRear = (rear: number) => ({ front: rear + 2.24, rear });

  it('is not wanted while the train is far ahead of the crossing', () => {
    expect(barriersWanted(span, train(2.9), 1, lap)).toBe(false);
  });

  it('is wanted when the train is within the approach ahead', () => {
    expect(barriersWanted(span, train(3.1), 1, lap)).toBe(true);
    expect(7.1 + CROSSING_APPROACH).toBeGreaterThan(span.start);
  });

  it('is wanted with the train on the crossing', () => {
    expect(barriersWanted(span, { front: 11.5, rear: 9.26 }, 1, lap)).toBe(true);
  });

  it('is wanted just behind the last wagon and not wanted once the rear is past the clearance', () => {
    expect(barriersWanted(span, trainByRear(11.4), 1, lap)).toBe(true);
    expect(barriersWanted(span, trainByRear(11.6), 1, lap)).toBe(false);
    expect(11 + CROSSING_CLEARANCE).toBeCloseTo(11.5, 9);
  });

  it('mirrors every case when running in reverse', () => {
    expect(barriersWanted(span, trainByRear(18.1), -1, lap)).toBe(false);
    expect(barriersWanted(span, trainByRear(17.9), -1, lap)).toBe(true);
    expect(barriersWanted(span, { front: 11.5, rear: 9.26 }, -1, lap)).toBe(true);
    expect(barriersWanted(span, train(9.6), -1, lap)).toBe(true);
    expect(barriersWanted(span, train(9.4), -1, lap)).toBe(false);
  });

  it('wraps round the start of the lap', () => {
    expect(barriersWanted({ start: 0, end: 1 }, train(19.5), 1, lap)).toBe(true);
    expect(barriersWanted({ start: 19, end: 20 }, { front: 1.2, rear: -1.04 }, 1, lap)).toBe(true);
    expect(barriersWanted({ start: 0, end: 1 }, train(12), 1, lap)).toBe(false);
  });

  it('is wanted when the claim is longer than the lap', () => {
    expect(barriersWanted({ start: 0, end: 1 }, { front: 5, rear: -10 }, 1, 8)).toBe(true);
  });
});

describe('stepCrossing', () => {
  const run = (state: CrossingState, wanted: boolean, seconds: number, dt = 0.1): CrossingState => {
    let s = state;
    for (let t = 0; t < seconds - 1e-9; t += dt) s = stepCrossing(s, wanted, dt);
    return s;
  };

  it('starts up and dark', () => {
    expect(createCrossingState()).toEqual({ barrier: 1, warning: null });
  });

  it('flashes before it lowers', () => {
    const s = run(createCrossingState(), true, 0.9);
    expect(s.barrier).toBe(1);
    expect(s.warning).toBeCloseTo(0.9, 9);
  });

  it('lowers steadily over two seconds once the lamps have led', () => {
    const half = run(createCrossingState(), true, 1 + BARRIER_LOWER_SECONDS / 2);
    expect(half.barrier).toBeCloseTo(0.5, 6);
    const down = run(createCrossingState(), true, 3);
    expect(down.barrier).toBeCloseTo(0, 6);
    expect(run(down, true, 5).barrier).toBeGreaterThanOrEqual(0);
    expect(run(down, true, 5).barrier).toBeLessThan(1e-6);
  });

  it('rises over two and a half seconds and the lamps stop the step it is up', () => {
    const down: CrossingState = { barrier: 0, warning: 4 };
    let s = down;
    for (let i = 0; i < 9; i += 1) {
      s = stepCrossing(s, false, 0.25);
      expect(s.warning).not.toBeNull();
    }
    expect(s.barrier).toBeLessThan(1);
    s = stepCrossing(s, false, 0.25);
    expect(s.barrier).toBe(1);
    expect(s.warning).toBeNull();
    expect(BARRIER_RAISE_SECONDS).toBe(2.5);
  });

  it('goes dark at once when released before the arms moved', () => {
    expect(stepCrossing({ barrier: 1, warning: 0.4 }, false, 0.1)).toEqual({ barrier: 1, warning: null });
  });

  it('caps a long gap at the frame cap', () => {
    expect(stepCrossing(createCrossingState(), true, 5)).toEqual(stepCrossing(createCrossingState(), true, 0.25));
    const long = stepCrossing({ barrier: 0, warning: 3 }, false, 100);
    expect(long.barrier).toBeCloseTo(0.1, 9);
  });

  it('treats a negative gap as zero', () => {
    expect(stepCrossing({ barrier: 0.5, warning: 2 }, true, -1)).toEqual({ barrier: 0.5, warning: 2 });
  });
});

describe('approach distance', () => {
  it('has the arms fully down before the engine at top speed reaches the road', () => {
    const span = { start: 10, end: 11 };
    const lap = 40;
    const speed = DEFAULT_THROTTLE_CONFIG.topSpeed;
    const dt = 1 / 30;
    let state = createCrossingState();
    let front = span.start - 12;
    while (front < span.start + 0.25) {
      state = stepCrossing(state, barriersWanted(span, { front, rear: front - 2.24 }, 1, lap), dt);
      front += speed * dt;
    }
    expect(state.barrier).toBe(0);
  });
});

describe('lampLit', () => {
  it('is dark when there is no warning', () => {
    expect(lampLit(createCrossingState(), 0)).toBe(false);
    expect(lampLit(createCrossingState(), 1)).toBe(false);
  });

  it('alternates every half second', () => {
    expect([lampLit({ barrier: 1, warning: 0.1 }, 0), lampLit({ barrier: 1, warning: 0.1 }, 1)]).toEqual([true, false]);
    expect([lampLit({ barrier: 1, warning: 0.6 }, 0), lampLit({ barrier: 1, warning: 0.6 }, 1)]).toEqual([false, true]);
    expect(lampLit({ barrier: 1, warning: 1.1 }, 0)).toBe(true);
  });
});

describe('barriersWanted with no loop length', () => {
  const span = { start: 10, end: 11 };
  const train = (front: number) => ({ front, rear: front - 2.24 });

  it('is not wanted far ahead, wanted within the approach, and wanted on the crossing', () => {
    expect(barriersWanted(span, train(2.9), 1)).toBe(false);
    expect(barriersWanted(span, train(3.1), 1)).toBe(true);
    expect(barriersWanted(span, { front: 11.5, rear: 9.26 }, 1)).toBe(true);
  });

  it('is not wanted once the rear is past the clearance, and does not wrap round', () => {
    expect(barriersWanted(span, { front: 13.64, rear: 11.4 }, 1)).toBe(true);
    expect(barriersWanted(span, { front: 13.84, rear: 11.6 }, 1)).toBe(false);
    expect(barriersWanted({ start: 0, end: 1 }, train(19.5), 1)).toBe(false);
  });

  it('mirrors in reverse', () => {
    expect(barriersWanted(span, { front: 20.34, rear: 18.1 }, -1)).toBe(false);
    expect(barriersWanted(span, { front: 20.14, rear: 17.9 }, -1)).toBe(true);
    expect(barriersWanted(span, { front: 9.6, rear: 7.36 }, -1)).toBe(true);
    expect(barriersWanted(span, { front: 9.4, rear: 7.16 }, -1)).toBe(false);
  });
});

describe('levelCrossings and raised pieces', () => {
  const track = (extra: Partial<TrackPiece> = {}): TrackPiece => ({ id: 't', kind: 'straight', col: 2, row: 2, rotation: 1, ...extra });
  const road = (extra: Partial<RoadPiece> = {}): RoadPiece => ({ id: 'r', kind: 'straight', col: 2, row: 2, rotation: 0, ...extra });

  it('finds a crossing where both stand on the ground', () => {
    expect(levelCrossings(makeLayout([track()], 5, 5, [], undefined, [road()]))).toHaveLength(1);
  });

  it('skips a square whose road or track piece is raised', () => {
    expect(levelCrossings(makeLayout([track()], 5, 5, [], undefined, [road({ level: 1 })]))).toEqual([]);
    expect(levelCrossings(makeLayout([track({ level: 1 })], 5, 5, [], undefined, [road()]))).toEqual([]);
  });

  it('still finds the shipped four crossings', () => {
    expect(levelCrossings(sampleLayout)).toHaveLength(4);
  });
});

describe('levelCrossings and bridges', () => {
  it('names the level crossing under a railway bridge layout only, never the bridge square', () => {
    const layout = trackOverRoad();
    expect(levelCrossings(layout).map((c) => `${c.col},${c.row}`)).toEqual(['7,1']);
  });

  it('finds no level crossing on a square holding two track pieces', () => {
    const eight = bridgeEight();
    const road: RoadPiece = { id: 'r', kind: 'straight', col: 11, row: 11, rotation: 1 };
    expect(levelCrossings({ ...eight, road: [road] })).toEqual([]);
  });
});
