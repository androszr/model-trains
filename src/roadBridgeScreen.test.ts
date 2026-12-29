/**
 * The road-bridges manual check, made in code, step by step in its own order: Edit layout on the shipped map's
 * editor, Clear board to a bare 23 by 22 table, the railway painted as one closed loop, the Track / Road switch to
 * Road (the T key), one Paint drag laying a road across the line (two level crossings), then Slope on Raise, one
 * finger, through the real `attachDrag` and the canvas's `pickCell` / `pickBoardPoint` raycasts (a camera straight
 * above the square the finger is on, `pointerType: 'touch'`), the see-through ghost while it is held (ramp up, level
 * deck, ramp down), the bridge drawn in the world after letting go with no earth bank over the line and an empty
 * problem list, Done editing allowed, and two laps at the top notch: the train passes under the deck with its
 * chimney below the deck's underside while the cars drive over it without stopping, inside the side walls.
 *
 * Why the shipped map is cleared first: its south line runs along row 22 of a 24-row table, one square from the
 * edge, and a bridge needs ten squares of ramp on each side of the line; its other lines cross the road where a
 * road bridge would also have to join the existing road, so the check is made on a bare table as the track-bridges
 * one was. What it cannot make — how the bridge reads on a real screen and how the drags feel under a real mouse
 * and finger — is left for a person.
 */
import { Box3, type BufferGeometry, type Group, type Material, type Mesh, type Object3D, PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { frameConfig, stepTrain } from './drive/driveStep';
import { applyAction, createThrottle, DEFAULT_THROTTLE_CONFIG } from './drive/throttle';
import { clampedCellAt } from './edit/bulldoze';
import { attachDrag, type DragEnd, type DragTarget } from './edit/dragListener';
import { canLeaveEditing, checkLayout, type Layer } from './edit/edit';
import { emptyLayout } from './edit/empty';
import { createHistory, type EditHistory, pushEdit } from './edit/history';
import { editActionForKey } from './edit/keys';
import { previewSlope } from './edit/slope';
import { previewPaintStroke, type StrokePreview } from './edit/strokePreview';
import { sampleLayout } from './layouts/sample';
import { GHOST_NAME } from './render/ghost';
import { buildLocomotive, LOCOMOTIVE_LENGTH } from './render/locomotive';
import { pickBoardPoint, pickCell } from './render/pick';
import { createStrokeGhost } from './render/strokeGhost';
import { RAIL_TOP } from './render/track';
import { buildWorld, rebuildEditable } from './render/world';
import { CAR_WIDTH, createTraffic, stepTraffic, trafficPoses } from './track/cars';
import { BRIDGE_DECK_DEPTH, CLEARANCE_OVER_TRACK, LANE_OFFSET, LEVEL_HEIGHT, PARAPET_THICKNESS, ROAD_BRIDGE_DECK_WIDTH } from './track/constants';
import { levelCrossings } from './track/crossings';
import { boardSize, type Cell } from './track/geometry';
import { endLevels } from './track/grade';
import { buildRoadPath } from './track/roadPath';
import { createRoute, placeTrain, ROUTE_LOOKAHEAD, type TrainRoute } from './track/route';
import { must } from './track/testLayouts';
import { defaultSettings } from './track/turnouts';
import type { Layout } from './track/types';
import { consistKinds, trainSpan, WAGON_COUNT } from './track/wagons';

const COL = 11;
const run = (fromCol: number, fromRow: number, toCol: number, toRow: number): Cell[] => {
  const cells: Cell[] = [];
  const dc = Math.sign(toCol - fromCol);
  const dr = Math.sign(toRow - fromRow);
  for (let c = fromCol, r = fromRow; ; c += dc, r += dr) {
    cells.push({ col: c, row: r });
    if (c === toCol && r === toRow) return cells;
  }
};

/** The railway: one closed loop on rows 10 and 11 from column 1 to column 21. */
const loop: Cell[] = [...run(2, 10, 21, 10), ...run(21, 11, 1, 11), { col: 1, row: 10 }, { col: 2, row: 10 }];
/** The road: one straight drag down column 11 from the north edge to the south edge. */
const roadStroke: Cell[] = run(COL, 0, COL, 21);

function above(layout: Layout, cell: Cell): PerspectiveCamera {
  const { width, depth } = boardSize(layout);
  const camera = new PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(cell.col + 0.5 - width / 2, 12, cell.row + 0.5 - depth / 2);
  camera.up.set(0, 0, -1);
  camera.lookAt(cell.col + 0.5 - width / 2, 0, cell.row + 0.5 - depth / 2);
  camera.updateMatrixWorld();
  return camera;
}

function solidTop(model: Object3D): number {
  model.updateMatrixWorld(true);
  let top = 0;
  model.traverse((node) => {
    const mesh = node as Partial<Mesh>;
    if (!mesh.geometry || !mesh.material) return;
    const material: Material = Array.isArray(mesh.material) ? (mesh.material[0] as Material) : mesh.material;
    if (material.transparent) return;
    top = Math.max(top, new Box3().setFromObject(node).max.y);
  });
  return top;
}

/** How many earth-bank vertices of the `road-embankment` mesh lie between rows `from` and `to` (exclusive). */
function bankBetween(road: Object3D | undefined, from: number, to: number): number {
  const bank = road?.getObjectByName('road-embankment') as Mesh | undefined;
  const position = (bank?.geometry as BufferGeometry | undefined)?.getAttribute('position');
  if (!position) return 0;
  let n = 0;
  for (let i = 0; i < position.count; i += 1) if (position.getZ(i) > from + 0.001 && position.getZ(i) < to - 0.001) n += 1;
  return n;
}

/** The editor as the page holds it after Clear board (23 by 22), with the Track / Road switch and Slope on Raise. */
function editor() {
  const cleared = emptyLayout(sampleLayout, { cols: 23, rows: 22 });
  const world = buildWorld(cleared);
  const ghost = createStrokeGhost(world);
  const s = {
    history: createHistory(cleared) as EditHistory,
    draft: cleared,
    layer: 'track' as Layer,
    slope: null as { start: Layout; from: Cell; to: Cell; layer: Layer; preview: StrokePreview } | null,
  };
  const commit = (layout: Layout): void => {
    s.history = pushEdit(s.history, layout);
    s.draft = layout;
    rebuildEditable(world, layout, ['road', 'track']);
  };
  let camera = above(cleared, { col: 0, row: 0 });
  const ndc = { x: 0, y: 0 };
  const canvas = new Map<string, (event: PointerEvent) => void>();
  const target: DragTarget = { addEventListener: (type, l) => canvas.set(type, l as (event: PointerEvent) => void), removeEventListener: (type) => canvas.delete(type) };
  attachDrag(target, {
    grab() {
      if (s.slope) return false;
      const press = pickCell(camera, ndc, s.draft, world.position);
      if (!press) return false;
      s.slope = { start: s.draft, from: press, to: press, layer: s.layer, preview: previewSlope(s.draft, press, press, 'raise', s.layer) };
      ghost.show(s.slope.preview, s.layer);
      return true;
    },
    move() {
      if (!s.slope) return;
      const point = pickBoardPoint(camera, ndc, world.position);
      const to = point ? clampedCellAt(point, s.draft.board) : null;
      if (!to || (to.col === s.slope.to.col && to.row === s.slope.to.row)) return;
      s.slope = { ...s.slope, to, preview: previewSlope(s.slope.start, s.slope.from, to, 'raise', s.slope.layer) };
      ghost.show(s.slope.preview, s.slope.layer);
    },
    end(how: DragEnd) {
      if (!s.slope) return;
      const { start, preview } = s.slope;
      s.slope = null;
      const disturbed = ghost.drop();
      if (how === 'release' && preview.result.layout !== start) commit(preview.result.layout);
      else if (disturbed) rebuildEditable(world, start, [disturbed]);
    },
  });
  const pointer = (type: string, cell?: Cell): void => {
    if (cell) camera = above(s.draft, cell);
    canvas.get(type)?.({ type, pointerId: 1, button: 0, isPrimary: true, clientX: 0, clientY: 0, pointerType: 'touch' } as unknown as PointerEvent);
  };
  const paint = (cells: readonly Cell[]): StrokePreview => {
    const preview = previewPaintStroke(s.draft, cells, s.layer, s.draft);
    if (preview.result.layout !== s.draft) commit(preview.result.layout);
    return preview;
  };
  return { world, s, pointer, paint };
}

describe('the road-bridges manual check, made in code', () => {
  it('steps 1-5: paint the line and the road across it, raise the road into a bridge and run two laps of the train under it and the cars over it', () => {
    const e = editor();
    // Step 1: a bare table of 23 by 22 after Clear board; paint the railway as one loop.
    expect(e.s.draft.board).toEqual({ cols: 23, rows: 22 });
    expect(e.paint(loop).result.refused).toEqual([]);
    expect(e.s.draft.pieces).toHaveLength(42);

    // Step 2: the Track / Road switch (the T key), then one Paint drag laying the road straight across the line.
    expect(editActionForKey({ key: 't' } as KeyboardEvent)).toEqual({ type: 'layer' });
    e.s.layer = 'road';
    const painted = e.paint(roadStroke);
    expect(painted.result.refused).toEqual([]);
    expect(e.s.draft.road).toHaveLength(22);
    expect(levelCrossings(e.s.draft)).toHaveLength(2);
    expect(checkLayout(e.s.draft).issues).toEqual([]);

    // Step 3: Slope on Raise, one finger down the whole road; the ghost shows the stretch before anything is built.
    const pastBefore = e.s.history.past.length;
    e.pointer('pointerdown', { col: COL, row: 0 });
    e.pointer('pointermove', { col: COL, row: 21 });
    const preview = must(e.s.slope).preview;
    expect(preview.result.refused).toEqual([]);
    const heights = (preview.ghost.road ?? []).slice().sort((a, b) => a.row - b.row).map((p) => endLevels(p));
    expect(heights).toHaveLength(22);
    expect(heights.slice(0, 10)).toEqual(Array.from({ length: 10 }, (_, r) => [r, r + 1]));
    expect(heights.slice(10, 12)).toEqual([[10, 10], [10, 10]]);
    expect(heights.slice(12)).toEqual(Array.from({ length: 10 }, (_, i) => [10 - i, 9 - i]));
    const held = e.world.getObjectByName(GHOST_NAME);
    expect(held).toBeDefined();
    const ghostBridges = held?.getObjectByName('road-bridges') as Group | undefined;
    expect(ghostBridges?.children.map((c) => c.name)).toEqual(['bridge:road-straight-11', 'bridge:road-straight-12']);
    expect(e.s.history.past).toHaveLength(pastBefore);

    // Step 4: letting go builds the deck: side walls, a stone wall at each end, no earth bank over the line.
    e.pointer('pointerup');
    expect(e.world.getObjectByName(GHOST_NAME)).toBeUndefined();
    expect(e.s.history.past).toHaveLength(pastBefore + 1);
    const road = must(e.world.getObjectByName('road'));
    const bridges = must(road.getObjectByName('road-bridges')) as Group;
    expect(bridges.children).toHaveLength(2);
    for (const bridge of bridges.children) expect(bridge.children.map((c) => c.name)).toEqual(['deck', 'parapet-left', 'parapet-right', 'abutment-near', 'abutment-far']);
    expect(bankBetween(road, 10, 12)).toBe(0);
    expect(bankBetween(road, 0, 10)).toBeGreaterThan(0);
    const after = checkLayout(e.s.draft);
    expect(after.issues).toEqual([]);
    expect(levelCrossings(e.s.draft)).toEqual([]);

    // Step 5: Done editing is allowed; two laps at the top notch with the cars driving beside.
    expect(canLeaveEditing(after)).toBe(true);
    const layout = e.s.draft;
    const settings = defaultSettings(layout);
    const route: TrainRoute = must(createRoute(layout, settings, { margin: ROUTE_LOOKAHEAD }));
    const squares = new Set(layout.pieces.filter((p) => p.col === COL && (p.row === 10 || p.row === 11)).map((p) => p.id));
    const engine = LOCOMOTIVE_LENGTH;
    const first = trainSpan(0, engine, WAGON_COUNT);
    let distance = placeTrain(route, settings, -first.rear, first.front);
    let throttle = createThrottle();
    for (let i = 0; i < DEFAULT_THROTTLE_CONFIG.notchCount; i += 1) throttle = applyAction(throttle, 'notch-up', DEFAULT_THROTTLE_CONFIG);
    const kinds = consistKinds(WAGON_COUNT);
    const path = must(buildRoadPath(layout));
    let traffic = createTraffic(path.length);
    let before = [...traffic.forward, ...traffic.reverse].map((c) => c.distance);
    let entries = 0;
    let previous = '';
    let topSpeed = 0;
    const underY: number[] = [];
    const onDeck: { y: number; offset: number }[] = [];
    let frames = 0;
    for (let i = 0; i < 60000 && entries < 4; i += 1) {
      const reach = trainSpan(distance, engine, WAGON_COUNT);
      const config = frameConfig(DEFAULT_THROTTLE_CONFIG, { wagonCount: WAGON_COUNT, kinds }, route, distance, throttle.direction);
      const ran = stepTrain({ throttle, route, distance, dt: 1 / 60, config: config.config, settings, behind: distance - reach.rear, ahead: reach.front - distance, approachBraking: config.approachBraking });
      throttle = ran.throttle;
      distance = ran.distance;
      topSpeed = Math.max(topSpeed, Math.abs(throttle.speed));
      const piece = route.pieceAt(distance);
      if (squares.has(piece)) {
        if (previous !== piece) entries += 1;
        underY.push(route.poseAt(distance).y ?? 0);
      }
      previous = piece;
      // The cars: no crossing on the road, so nothing stops them; none stands still on the way.
      traffic = stepTraffic(traffic, 1 / 60, { forward: [], reverse: [] }, path.length);
      const now = [...traffic.forward, ...traffic.reverse].map((c) => c.distance);
      if (frames / 60 > 2) now.forEach((d, k) => expect(d).not.toBe(before[k]));
      before = now;
      frames += 1;
      for (const car of trafficPoses(path, traffic)) {
        if (Math.floor(car.position.z) === 10 || Math.floor(car.position.z) === 11) {
          if (Math.floor(car.position.x) === COL) onDeck.push({ y: car.y ?? 0, offset: Math.abs(car.position.x - (COL + 0.5)) });
        }
      }
    }
    expect(entries).toBeGreaterThanOrEqual(4);
    expect(topSpeed).toBeGreaterThanOrEqual(DEFAULT_THROTTLE_CONFIG.topSpeed - 1e-9);
    for (const y of underY) expect(y).toBe(0);
    // The chimney of the engine passing under is clearly below the deck's underside.
    const deckUnderside = CLEARANCE_OVER_TRACK * LEVEL_HEIGHT - BRIDGE_DECK_DEPTH;
    expect(RAIL_TOP + solidTop(buildLocomotive())).toBeLessThan(deckUnderside);
    // Cars cross the deck high up and stay inside its side walls.
    expect(onDeck.length).toBeGreaterThan(0);
    for (const car of onDeck) {
      expect(car.y).toBeCloseTo(CLEARANCE_OVER_TRACK * LEVEL_HEIGHT, 9);
      expect(car.offset + CAR_WIDTH / 2).toBeLessThan(ROAD_BRIDGE_DECK_WIDTH / 2 - PARAPET_THICKNESS);
      expect(car.offset).toBeCloseTo(LANE_OFFSET, 9);
    }
  });
});
