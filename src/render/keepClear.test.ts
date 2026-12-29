import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { keepClear, type KeepClearInput, type StationPoints, stationPoints } from './keepClear';
import { rideView, type SafeArea, type ViewPoint } from './rideView';
import { startOffset } from './cameraInput';

const SIZES = [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
] as const;
const BOARDS = [
  [16, 10],
  [20, 12],
  [28, 16],
  [40, 24],
] as const;

/** The panels as measured in the game: left, top, right, bottom in pixels. */
function panelsFor({ width, height }: { width: number; height: number }): SafeArea[] {
  const middle = width / 2;
  const boxes = [
    [12, 12, 450, 63], // the wish card
    [460, 12, 690, 83], // the prize bar
    [width - 370, 12, width - 12, 66], // the view buttons
    [middle - 234, 92, middle - 63, 132], // the build row, button by button
    [middle - 53, 92, middle + 87, 132],
    [middle + 96, 92, middle + 235, 132],
    [12, 140, 142, 180], // Ideas
    [middle - 368, height - 137, middle + 368, height - 12], // the driving bar
  ] as const;
  return boxes.map(([l, t, r, b]) => ({ left: (2 * l) / width - 1, right: (2 * r) / width - 1, bottom: 1 - (2 * b) / height, top: 1 - (2 * t) / height }));
}

function input(size: (typeof SIZES)[number], extra: Partial<KeepClearInput> = {}): KeepClearInput {
  const up = (y: number): number => 1 - (2 * y) / size.height;
  return {
    train: [],
    flag: [],
    stations: [],
    panels: panelsFor(size),
    held: new Set(),
    direction: startOffset(1),
    fov: 45,
    aspect: size.width / size.height,
    safe: { left: -0.88, right: 0.88, bottom: up(size.height - 137) + 0.12, top: up(132) - 0.12 },
    minDistance: 2,
    maxDistance: 120,
    ...extra,
  };
}

/** Whether the points' screen rectangle, seen with `view`, overlaps any panel. */
function underPanel(points: readonly ViewPoint[], view: { target: { x: number; z: number }; distance: number }, given: KeepClearInput): boolean {
  const camera = new PerspectiveCamera(given.fov, given.aspect, 0.05, 1000);
  const offset = startOffset(view.distance);
  camera.position.set(view.target.x + offset.x, offset.y, view.target.z + offset.z);
  camera.lookAt(view.target.x, 0, view.target.z);
  camera.updateMatrixWorld();
  const seen = points.map((p) => new Vector3(p.x, p.y, p.z).project(camera));
  const xs = seen.map((p) => p.x);
  const ys = seen.map((p) => p.y);
  return given.panels.some((p) => Math.min(...xs) < p.right && p.left < Math.max(...xs) && Math.min(...ys) < p.top && p.bottom < Math.max(...ys));
}

const station = (id: string, cols: number, rows: number, col: number, row: number): StationPoints =>
  stationPoints(id, { centre: { x: col, z: row }, length: 5, width: 1.1, angle: 0 }, { x: -cols / 2, z: -rows / 2 });

function table(cols: number, rows: number): { stations: StationPoints[]; train: ViewPoint[]; flag: ViewPoint[] } {
  const north = station('north', cols, rows, cols / 2, 2.2);
  const south = station('south', cols, rows, cols / 2, rows - 1.4);
  const z = 1.5 - rows / 2;
  const train = [-1, 0, 1].map((x) => ({ x: x - cols / 2 + 3, y: 0.3, z }));
  const flag = [0, 1].map((y) => ({ x: 2, y, z: rows / 2 - 2.5 }));
  return { stations: [north, south], train, flag };
}

describe('keepClear', () => {
  for (const size of SIZES) {
    for (const [cols, rows] of BOARDS) {
      it(`leaves no station, flag or train under a panel on ${cols}x${rows} at ${size.width}x${size.height}`, () => {
        const scene = table(cols, rows);
        const given = input(size, scene);
        const view = keepClear(given);
        for (const s of scene.stations) expect(underPanel(s.points, view, given), s.id).toBe(false);
        expect(underPanel(scene.train, view, given), 'train').toBe(false);
        expect(underPanel(scene.flag, view, given), 'flag').toBe(false);
      });
    }
  }

  it('is the ride view itself when nothing would be covered', () => {
    const scene = { train: [{ x: 0, y: 0.3, z: 0 }], flag: [{ x: 1, y: 0, z: 0 }] };
    const stations = [station('near', 0, 0, 0, 1)];
    const given = input(SIZES[0], { ...scene, stations });
    const { held, ...view } = keepClear(given);
    expect(view).toEqual(rideView(given));
    expect(held.size).toBe(0);
  });

  it('only adds to what it holds, and answers the same twice', () => {
    const scene = table(28, 16);
    const first = keepClear(input(SIZES[0], scene));
    expect(first.held.size).toBeGreaterThan(0);
    const again = keepClear(input(SIZES[0], { ...scene, held: first.held }));
    expect(again).toEqual(keepClear(input(SIZES[0], { ...scene, held: again.held })));
    expect([...again.held]).toEqual(expect.arrayContaining([...first.held]));
    const elsewhere = keepClear(input(SIZES[0], { ...scene, train: [{ x: 0, y: 0.3, z: 0 }], held: first.held }));
    expect([...elsewhere.held]).toEqual(expect.arrayContaining([...first.held]));
  });

  it('works with no flag, and with a train under the Ideas button', () => {
    const scene = table(16, 10);
    const given = input(SIZES[0], { stations: scene.stations, train: scene.train });
    const view = keepClear(given);
    for (const s of scene.stations) expect(underPanel(s.points, view, given), s.id).toBe(false);
    expect(underPanel(scene.train, view, given)).toBe(false);
  });
});
