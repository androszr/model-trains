/**
 * The track-bridges manual check, made in code, step by step in its own order: the table cleared to 23 by 23 as
 * Clear board makes it, one Paint stroke drawing a figure-of-eight that crosses itself, then a Slope drag on Raise
 * along the north–south line through the real `attachDrag` and the canvas's `pickCell` / `pickBoardPoint` raycasts
 * (a camera straight above the square the finger is on, `pointerType: 'touch'`, one pointer), the see-through
 * ghost while it is held, the bridge drawn in the world after letting go, Done editing allowed, and the train run
 * two laps at the top notch through `frameConfig` / `stepTrain` as the frame loop drives it, over the deck and
 * under it with the engine's chimney below the deck's underside. What it cannot make — how the bridge reads on a
 * real screen and how the drags feel under a real mouse and finger — is left for a person.
 */
import { Box3, type BufferGeometry, type Group, type InstancedMesh, type Material, type Mesh, type Object3D, PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { frameConfig, stepTrain } from './drive/driveStep';
import { applyAction, createThrottle, DEFAULT_THROTTLE_CONFIG } from './drive/throttle';
import { clampedCellAt } from './edit/bulldoze';
import { attachDrag, type DragEnd, type DragTarget } from './edit/dragListener';
import { canLeaveEditing, checkLayout } from './edit/edit';
import { emptyLayout } from './edit/empty';
import { createHistory, type EditHistory, pushEdit } from './edit/history';
import { previewSlope } from './edit/slope';
import type { StrokePreview } from './edit/strokePreview';
import { previewPaintStroke } from './edit/strokePreview';
import { sampleLayout } from './layouts/sample';
import { GHOST_NAME } from './render/ghost';
import { buildLocomotive, LOCOMOTIVE_LENGTH } from './render/locomotive';
import { pickBoardPoint, pickCell } from './render/pick';
import { createStrokeGhost } from './render/strokeGhost';
import { RAIL_TOP } from './render/track';
import { buildWorld, rebuildEditable } from './render/world';
import { BRIDGE_DECK_DEPTH, CLEARANCE_OVER_TRACK, LEVEL_HEIGHT } from './track/constants';
import { boardSize, type Cell } from './track/geometry';
import { createRoute, placeTrain, ROUTE_LOOKAHEAD, type TrainRoute } from './track/route';
import { must } from './track/testLayouts';
import { defaultSettings } from './track/turnouts';
import type { Layout, TrackPiece } from './track/types';
import { consistKinds, trainSpan, WAGON_COUNT } from './track/wagons';

const CROSS = { col: 11, row: 11 };

const run = (fromCol: number, fromRow: number, toCol: number, toRow: number): Cell[] => {
  const cells: Cell[] = [];
  const dc = Math.sign(toCol - fromCol);
  const dr = Math.sign(toRow - fromRow);
  for (let c = fromCol, r = fromRow; ; c += dc, r += dr) {
    cells.push({ col: c, row: r });
    if (c === toCol && r === toRow) return cells;
  }
};

/** One figure-of-eight drag: east along row 11, round the south-east, up column 11 across row 11, round the north-west and home. */
const eight: Cell[] = [...run(1, 11, 22, 11), ...run(22, 12, 22, 22), ...run(21, 22, 11, 22), ...run(11, 21, 11, 0), ...run(10, 0, 0, 0), ...run(0, 1, 0, 11), { col: 1, row: 11 }];

/** A camera straight above board square (col, row), looking down: the pointer at NDC (0, 0) is on that square. */
function above(layout: Layout, cell: Cell): PerspectiveCamera {
  const { width, depth } = boardSize(layout);
  const camera = new PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(cell.col + 0.5 - width / 2, 12, cell.row + 0.5 - depth / 2);
  camera.up.set(0, 0, -1);
  camera.lookAt(cell.col + 0.5 - width / 2, 0, cell.row + 0.5 - depth / 2);
  camera.updateMatrixWorld();
  return camera;
}

/** Every vertex and instance under the root: a size that follows the drawn pieces. */
function weight(root: Object3D | undefined): number {
  let total = 0;
  root?.traverse((node) => {
    const mesh = node as Partial<Mesh>;
    if (mesh.geometry) total += ((mesh.geometry as BufferGeometry).getAttribute('position')?.count ?? 0) + ((node as InstancedMesh).isInstancedMesh ? (node as InstancedMesh).count : 0);
  });
  return total;
}

/** The highest solid (not see-through) part of a model, in its own frame. */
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

/** The editor as the page holds it after Clear board, 23 by 23, with Paint then Slope on Raise. */
function editor() {
  const cleared = emptyLayout(sampleLayout, { cols: 23, rows: 23 });
  const world = buildWorld(cleared);
  const ghost = createStrokeGhost(world);
  const s = {
    history: createHistory(cleared) as EditHistory,
    draft: cleared,
    slope: null as { start: Layout; from: Cell; to: Cell; preview: StrokePreview } | null,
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
      s.slope = { start: s.draft, from: press, to: press, preview: previewSlope(s.draft, press, press, 'raise', 'track') };
      ghost.show(s.slope.preview, 'track');
      return true;
    },
    move() {
      if (!s.slope) return;
      const point = pickBoardPoint(camera, ndc, world.position);
      const to = point ? clampedCellAt(point, s.draft.board) : null;
      if (!to || (to.col === s.slope.to.col && to.row === s.slope.to.row)) return;
      s.slope = { ...s.slope, to, preview: previewSlope(s.slope.start, s.slope.from, to, 'raise', 'track') };
      ghost.show(s.slope.preview, 'track');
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
    const preview = previewPaintStroke(s.draft, cells, 'track', s.draft);
    if (preview.result.layout !== s.draft) commit(preview.result.layout);
    return preview;
  };
  return { world, s, pointer, paint };
}

/** The highest earth-bank triangle whose middle lies inside square (col, row), in board units; 0 for none. */
function bankOver(track: Object3D, cell: Cell): number {
  const bank = track.getObjectByName('embankment') as Mesh | undefined;
  const position = bank?.geometry.getAttribute('position');
  if (!position) return 0;
  let top = 0;
  for (let i = 0; i + 2 < position.count; i += 3) {
    const x = (position.getX(i) + position.getX(i + 1) + position.getX(i + 2)) / 3;
    const z = (position.getZ(i) + position.getZ(i + 1) + position.getZ(i + 2)) / 3;
    if (x > cell.col && x < cell.col + 1 && z > cell.row && z < cell.row + 1) top = Math.max(top, position.getY(i), position.getY(i + 1), position.getY(i + 2));
  }
  return top;
}

describe('the track-bridges manual check, made in code', () => {
  it('steps 2-5: clear to 23 by 23, paint the eight, raise one line into a bridge and run two laps at full speed over and under it', () => {
    const e = editor();
    // Step 2: Clear board at 23 by 23 leaves a bare table of that size.
    expect(e.s.draft.board).toEqual({ cols: 23, rows: 23 });
    expect(e.s.draft.pieces).toEqual([]);

    // Step 3: one Paint drag; the crossing square holds two lines and the problem list says they cross at one height.
    const painted = e.paint(eight);
    expect(painted.result.refused).toEqual([]);
    const stack = e.s.draft.pieces.filter((p) => p.col === CROSS.col && p.row === CROSS.row);
    expect(stack).toHaveLength(2);
    const drawn = weight(e.world.getObjectByName('track'));
    rebuildEditable(e.world, { ...e.s.draft, pieces: e.s.draft.pieces.filter((p) => p !== stack[1]) }, ['track']);
    expect(drawn).toBeGreaterThan(weight(e.world.getObjectByName('track')));
    rebuildEditable(e.world, e.s.draft, ['track']);
    const before = checkLayout(e.s.draft);
    expect(before.issues.map((i) => i.code)).toEqual(['bridge']);
    expect(before.issues[0]?.message).toContain('same height');
    expect(canLeaveEditing(before)).toBe(false);

    // Step 4: Slope on Raise, one finger from one corner of the eight to the other along the north-south line.
    e.pointer('pointerdown', { col: 11, row: 1 });
    e.pointer('pointermove', { col: 11, row: 21 });
    const held = e.world.getObjectByName(GHOST_NAME);
    expect(held).toBeDefined();
    const ghostBridges = held?.getObjectByName('bridges') as Group | undefined;
    expect(ghostBridges?.children).toHaveLength(1);
    expect(e.s.slope?.preview.result.refused).toEqual([]);
    // Nothing is built while the finger is down.
    expect(e.s.history.past).toHaveLength(1);
    e.pointer('pointerup');
    expect(e.world.getObjectByName(GHOST_NAME)).toBeUndefined();
    expect(e.s.history.past).toHaveLength(2);

    const track = must(e.world.getObjectByName('track'));
    const bridges = must(track.getObjectByName('bridges')) as Group;
    expect(bridges.children).toHaveLength(1);
    const bridge = must(bridges.children[0]);
    expect(bridge.children.map((c) => c.name)).toEqual(['deck', 'parapet-left', 'parapet-right', 'abutment-near', 'abutment-far']);
    const deckId = bridge.name.slice('bridge:'.length);
    const deck = must(e.s.draft.pieces.find((p) => p.id === deckId));
    const under = must(e.s.draft.pieces.find((p) => p.col === CROSS.col && p.row === CROSS.row && p !== deck)) as TrackPiece;
    expect(deck.level).toBe(CLEARANCE_OVER_TRACK);
    expect(bankOver(track, CROSS)).toBe(0);
    // The ramps either side do stand on banks: the ramp square next to the deck reaches 10 steps.
    expect(bankOver(track, { col: 11, row: 10 })).toBeGreaterThan(9 * LEVEL_HEIGHT);
    expect(bankOver(track, { col: 11, row: 12 })).toBeGreaterThan(9 * LEVEL_HEIGHT);
    const after = checkLayout(e.s.draft);
    expect(after.issues).toEqual([]);

    // Step 5: Done editing is allowed; two laps at the top notch go over the deck and under it.
    expect(canLeaveEditing(after)).toBe(true);
    const layout = e.s.draft;
    const settings = defaultSettings(layout);
    const route: TrainRoute = must(createRoute(layout, settings, { margin: ROUTE_LOOKAHEAD }));
    const engine = LOCOMOTIVE_LENGTH;
    const first = trainSpan(0, engine, WAGON_COUNT);
    let distance = placeTrain(route, settings, -first.rear, first.front);
    let throttle = createThrottle();
    for (let i = 0; i < DEFAULT_THROTTLE_CONFIG.notchCount; i += 1) throttle = applyAction(throttle, 'notch-up', DEFAULT_THROTTLE_CONFIG);
    const kinds = consistKinds(WAGON_COUNT);
    let overs = 0;
    let unders = 0;
    let previous = '';
    let topSpeed = 0;
    const overY: number[] = [];
    const underY: number[] = [];
    for (let i = 0; i < 60000 && (overs < 2 || unders < 2); i += 1) {
      const reach = trainSpan(distance, engine, WAGON_COUNT);
      const config = frameConfig(DEFAULT_THROTTLE_CONFIG, { wagonCount: WAGON_COUNT, kinds }, route, distance, throttle.direction);
      const ran = stepTrain({ throttle, route, distance, dt: 1 / 60, config: config.config, settings, behind: distance - reach.rear, ahead: reach.front - distance, approachBraking: config.approachBraking });
      throttle = ran.throttle;
      distance = ran.distance;
      topSpeed = Math.max(topSpeed, Math.abs(throttle.speed));
      const piece = route.pieceAt(distance);
      const y = route.poseAt(distance).y ?? 0;
      if (piece === deck.id) {
        if (previous !== deck.id) overs += 1;
        overY.push(y);
      } else if (piece === under.id) {
        if (previous !== under.id) unders += 1;
        underY.push(y);
      }
      previous = piece;
    }
    expect(overs).toBeGreaterThanOrEqual(2);
    expect(unders).toBeGreaterThanOrEqual(2);
    // Full speed: the top notch is reached (and a downhill ramp runs faster still).
    expect(topSpeed).toBeGreaterThanOrEqual(DEFAULT_THROTTLE_CONFIG.topSpeed - 1e-9);
    for (const y of overY) expect(y).toBeCloseTo(CLEARANCE_OVER_TRACK * LEVEL_HEIGHT, 9);
    for (const y of underY) expect(y).toBe(0);
    // The chimney of the engine passing under is clearly below the deck's underside.
    const deckUnderside = CLEARANCE_OVER_TRACK * LEVEL_HEIGHT - BRIDGE_DECK_DEPTH;
    const chimney = Math.max(...underY) + RAIL_TOP + solidTop(buildLocomotive());
    expect(chimney).toBeLessThan(deckUnderside);
  });
});
