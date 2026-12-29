import { Group, Mesh, BoxGeometry, MeshBasicMaterial, PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { pickCell } from '../render/pick';
import { pointerToNdc } from '../render/viewport';
import type { TownPlan } from '../track/town';
import type { Layout } from '../track/types';
import { type PlaySource, playSnapshot, squareOnScreen } from './readout';

const RECT = { left: 40, top: 70, width: 1280, height: 720 };

function cameraAt(x: number, y: number, z: number): PerspectiveCamera {
  const camera = new PerspectiveCamera(45, RECT.width / RECT.height, 0.05, 200);
  camera.position.set(x, y, z);
  camera.lookAt(0, 0, 0);
  return camera;
}

describe('squareOnScreen', () => {
  const cameras = { above: cameraAt(0, 30, 0.001), tilted: cameraAt(6, 18, 22) };
  const boards = [
    { cols: 16, rows: 10 },
    { cols: 24, rows: 14 },
  ];
  for (const [view, camera] of Object.entries(cameras)) {
    for (const board of boards) {
      it(`round-trips through pickCell (${view}, ${board.cols}x${board.rows})`, () => {
        const offset = { x: -board.cols / 2, z: -board.rows / 2 };
        for (let row = 0; row < board.rows; row++) {
          for (let col = 0; col < board.cols; col++) {
            const at = squareOnScreen(camera, board, offset, RECT, col, row);
            expect(pickCell(camera, pointerToNdc(at.x, at.y, RECT), { board }, offset)).toEqual({ col, row });
          }
        }
      });
    }
  }
});

function source(layout: Layout, extra: Partial<PlaySource> = {}): PlaySource {
  return {
    editing: false,
    tool: 'paint',
    layer: 'track',
    layout,
    camera: cameraAt(6, 18, 22),
    worldOffset: { x: -layout.board.cols / 2, z: -layout.board.rows / 2 },
    rect: RECT,
    coveredAt: () => false,
    train: { placed: true, distance: 2, speed: 0, direction: 'forward', travelled: 3.5, atEnd: true, kind: 'freight', vehicles: 2 },
    bubbles: ['station-1'],
    ask: { kind: 'deliver', phase: 'open', line: 'Press STOP now!', stopNow: true },
    wish: null,
    flag: null,
    stationGroup: null,
    fadedStations: [],
    visitor: { due: null, to: null, riding: null, standing: null, card: '' },
    engine: null,
    consist: null,
    stars: 4,
    towns: [town()],
    cheer: 'hop',
    stop: null,
    ...extra,
  };
}

const town = (): TownPlan => {
  const item = { id: 'town-station-1-1-1', step: 1, kind: 'house' as const, col: 0, row: 0, x: 0.5, z: 0.5, yaw: 0 };
  return { stationId: 'station-1', count: 4, drawn: 4, waiting: false, items: [item, { ...item, id: 'town-station-1-4-1', step: 4, kind: 'lamp' }] };
};

const layout = (): Layout => ({
  version: 1,
  name: 'read-out',
  board: { cols: 4, rows: 3 },
  pieces: [{ id: 'straight-1', kind: 'straight', col: 1, row: 1, rotation: 0 }],
  scenery: [],
  structures: [{ id: 'station-1', kind: 'station', name: 'North', pieceIds: ['straight-1'], side: 'S' }],
});

describe('playSnapshot', () => {
  it('copies the stars, the towns and the cheer', () => {
    const snap = playSnapshot(source(layout()));
    expect(snap).toMatchObject({ stars: 4, cheer: 'hop', towns: [{ stationId: 'station-1', count: 4, drawn: 4, waiting: false }] });
    // One entry per square taken, with its place on screen; the lamp standing on the house's square adds none.
    expect(snap.towns[0]?.squares).toEqual([{ col: 0, row: 0, kind: 'house', ...squareOnScreen(cameraAt(6, 18, 22), layout().board, { x: -2, z: -1.5 }, RECT, 0, 0) }]);
  });

  it('boxes each station by its platform, building and canopy, seen through or not', () => {
    const station = new Group();
    station.name = 'station-1';
    const platform = new Mesh(new BoxGeometry(2, 0.2, 1), new MeshBasicMaterial());
    platform.name = 'platform';
    const canopy = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ transparent: true, opacity: 0.3 }));
    canopy.name = 'canopy';
    canopy.position.y = 2;
    const bench = new Mesh(new BoxGeometry(20, 1, 1), new MeshBasicMaterial());
    bench.name = 'bench-1';
    station.add(platform, canopy, bench);
    const stations = new Group();
    stations.add(station);
    const snap = playSnapshot(source(layout(), { stationGroup: stations, fadedStations: ['station-1'] }));
    expect(snap.fadedStations).toEqual(['station-1']);
    const alone = new Group();
    alone.add(platform.clone());
    const flat = playSnapshot(source(layout(), { flag: alone })).flag;
    expect(snap.stationBoxes).toEqual([{ id: 'station-1', box: expect.anything() }]);
    // Taller than the platform by the faded canopy, and no wider for the bench.
    expect(snap.stationBoxes[0]?.box.height).toBeGreaterThan(flat?.height ?? Infinity);
    expect(snap.stationBoxes[0]?.box.width).toBeLessThan((flat?.width ?? 0) * 1.5);
  });

  it('reads no colour from track the hill hides', () => {
    const hill = new Mesh(new BoxGeometry(2, 1, 2), new MeshBasicMaterial());
    const placesWith = (at: number): number => {
      hill.position.set(at, 0.5, 0);
      return playSnapshot(source(layout(), { hill })).look.track.length;
    };
    expect(playSnapshot(source(layout())).look.track).toHaveLength(1);
    expect(placesWith(-0.5)).toBe(0);
    expect(placesWith(30)).toBe(1);
  });

  it('lists pieces, stations and one entry per square', () => {
    const snap = playSnapshot(source(layout(), { coveredAt: () => true }));
    expect(snap.pieces).toEqual([{ id: 'straight-1', kind: 'straight', col: 1, row: 1 }]);
    expect(snap.stations).toEqual([{ id: 'station-1', name: 'North', pieceIds: ['straight-1'] }]);
    expect(snap.squares).toHaveLength(12);
    expect(snap.squares.every((square) => square.covered)).toBe(true);
    expect(snap.train.screenBox).toBeNull();
    expect(snap.train).toMatchObject({ travelled: 3.5, atEnd: true, kind: 'freight', vehicles: 2 });
    expect(snap.bubbles).toEqual(['station-1']);
    expect(snap.ask).toEqual({ kind: 'deliver', phase: 'open', line: 'Press STOP now!', stopNow: true });
    expect(snap.flag).toBeNull();
  });

  it('boxes the flag while driving and leaves it out while building', () => {
    const flag = new Mesh(new BoxGeometry(1, 2, 1), new MeshBasicMaterial());
    expect(playSnapshot(source(layout(), { flag })).flag).toMatchObject({ width: expect.any(Number) });
    expect(playSnapshot(source(layout(), { flag, editing: true })).flag).toBeNull();
    flag.visible = false;
    expect(playSnapshot(source(layout(), { flag })).flag).toBeNull();
  });

  it('is a copy: changing it changes nothing in the layout', () => {
    const original = layout();
    const snap = playSnapshot(source(original));
    snap.board.cols = 99;
    Object.assign(snap.pieces[0] ?? {}, { col: 99 });
    snap.stations[0]?.pieceIds.push('x');
    expect(original).toEqual(layout());
  });

  it('boxes the engine and only the visible wagons', () => {
    const block = (x: number) => {
      const mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
      mesh.position.x = x;
      return mesh;
    };
    const engine = block(0);
    const consist = new Group();
    const hidden = block(6);
    hidden.visible = false;
    consist.add(hidden);
    const widthOf = () => playSnapshot(source(layout(), { engine, consist })).train.screenBox?.width ?? 0;
    const alone = playSnapshot(source(layout(), { engine })).train.screenBox;
    expect(alone).not.toBeNull();
    expect(playSnapshot(source(layout(), { engine, consist })).train.screenBox).toEqual(alone);
    hidden.visible = true;
    expect(widthOf()).toBeGreaterThan(alone?.width ?? Infinity);
    expect(playSnapshot(source(layout(), { engine, editing: true })).train.screenBox).toBeNull();
  });

  it('leaves a see-through lamp beam out of the box', () => {
    const engine = new Group();
    engine.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial()));
    const alone = playSnapshot(source(layout(), { engine })).train.screenBox;
    const beam = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ transparent: true }));
    beam.position.x = 4;
    engine.add(beam);
    expect(playSnapshot(source(layout(), { engine })).train.screenBox).toEqual(alone);
  });
});
