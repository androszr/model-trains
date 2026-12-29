/**
 * The road half of the Slope tool's success criterion, made in code on the shipped map the app opens with: with
 * Road chosen on the Track / Road switch, a press-and-drag along the long road west of the village shows the
 * stretch see-through at its new heights before letting go, letting go raises it as one Undo step on an earth
 * bank and the railway passes the check, the cars then drive up and over it tilting, and a level crossing or the
 * station's street can never be raised. The press and the stretch's end are the same `pickCell` / `pickBoardPoint`
 * raycasts the canvas runs, through a camera straight above a chosen square; the drag goes through the real
 * `attachDrag` with the page's grab / move / end rules (the layer read when the press lands). What it cannot make —
 * a real mouse or finger, how the bank and the tilting cars read on a drawn table — is left for a person.
 */
import { type BufferGeometry, InstancedMesh, type Mesh, type Object3D, PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { clampedCellAt } from './edit/bulldoze';
import { attachDrag, type DragEnd, type DragTarget } from './edit/dragListener';
import { editActionForKey } from './edit/keys';
import { canLeaveEditing, checkLayout, type Layer, type Tool } from './edit/edit';
import { createHistory, type EditHistory, pushEdit, undo } from './edit/history';
import { bridgeShortNote, describeSlopePreview, NO_ROAD_NOTE, previewSlope, type SlopeMode } from './edit/slope';
import type { StrokePreview } from './edit/strokePreview';
import { goodsRun, sampleLayout, southRise } from './layouts/sample';
import { GHOST_NAME } from './render/ghost';
import { buildHighlights, hillLift, REFUSED_PREFIX } from './render/highlight';
import { pickBoardPoint, pickCell } from './render/pick';
import { createStrokeGhost } from './render/strokeGhost';
import { buildWorld, rebuildEditable } from './render/world';
import { createTraffic, stepTraffic, trafficPoses } from './track/cars';
import { LEVEL_HEIGHT } from './track/constants';
import { levelCrossings } from './track/crossings';
import { boardSize, type Cell } from './track/geometry';
import { endLevels } from './track/grade';
import { cellKey, roadPortsOf } from './track/pieces';
import { buildRoadPath } from './track/roadPath';
import { decodeSavedLayout, encodeSavedLayout } from './track/savedLayout';
import { must } from './track/testLayouts';
import type { Layout } from './track/types';

const yardIds = [goodsRun.yardId];
const WEST_ROW = 19;
const hump = { from: { col: 15, row: WEST_ROW }, to: { col: 10, row: WEST_ROW } };
const humpIds = [10, 11, 12, 13, 14, 15].map((c) => `r-west-${c}`);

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

/** A size that follows the drawn pieces: every vertex and every instance under the root. */
function weight(root: Object3D | undefined): number {
  let total = 0;
  root?.traverse((node) => {
    const mesh = node as Partial<Mesh>;
    if (mesh.geometry) total += ((mesh.geometry as BufferGeometry).getAttribute('position')?.count ?? 0) + ((node as InstancedMesh).isInstancedMesh ? (node as InstancedMesh).count : 0);
  });
  return total;
}

/** The editor as the page holds it on the shipped map with a tool and a layer chosen. */
function editor(layer: Layer = 'road', mode: SlopeMode = 'raise', tool: Tool = 'slope') {
  const from = sampleLayout;
  const world = buildWorld(from, { yardIds });
  const ghost = createStrokeGhost(world);
  const s = {
    history: createHistory(from) as EditHistory,
    draft: from,
    tool,
    mode,
    layer,
    orbit: true,
    note: null as string | null,
    refused: [] as Cell[],
    slope: null as { start: Layout; from: Cell; to: Cell; layer: Layer; preview: StrokePreview } | null,
  };
  let camera = above(from, { col: 0, row: 0 });
  const ndc = { x: 0, y: 0 };
  const show = (): void => {
    if (!s.slope) return;
    s.refused = [...s.slope.preview.refused];
    ghost.show(s.slope.preview, s.slope.layer);
    s.note = describeSlopePreview(s.slope.preview, s.mode);
  };
  const finish = (how: DragEnd): void => {
    if (!s.slope) return;
    const { start, preview } = s.slope;
    s.slope = null;
    s.refused = [];
    s.orbit = true;
    const disturbed = ghost.drop();
    if (how === 'release' && preview.result.layout !== start) {
      s.history = pushEdit(s.history, preview.result.layout);
      s.draft = preview.result.layout;
      rebuildEditable(world, s.draft, ['road', 'track']);
      s.note = null;
      return;
    }
    s.note = how === 'release' ? preview.result.note : null;
    if (disturbed) rebuildEditable(world, start, [disturbed]);
  };
  const canvas = new Map<string, (event: PointerEvent) => void>();
  const target: DragTarget = { addEventListener: (type, l) => canvas.set(type, l as (event: PointerEvent) => void), removeEventListener: (type) => canvas.delete(type) };
  attachDrag(target, {
    grab() {
      if (s.slope || s.tool !== 'slope') return false;
      const press = pickCell(camera, ndc, s.draft, world.position);
      if (!press) return false;
      s.orbit = false;
      s.slope = { start: s.draft, from: press, to: press, layer: s.layer, preview: previewSlope(s.draft, press, press, s.mode, s.layer) };
      show();
      return true;
    },
    move() {
      if (!s.slope) return;
      const point = pickBoardPoint(camera, ndc, world.position);
      const to = point ? clampedCellAt(point, s.draft.board) : null;
      if (!to || (to.col === s.slope.to.col && to.row === s.slope.to.row)) return;
      s.slope = { ...s.slope, to, preview: previewSlope(s.slope.start, s.slope.from, to, s.mode, s.slope.layer) };
      show();
    },
    end: finish,
  });
  const pointer = (type: string, id = 1, cell?: Cell): void => {
    if (cell) camera = above(s.draft, cell);
    canvas.get(type)?.({ type, pointerId: id, button: 0, isPrimary: id === 1, clientX: 0, clientY: 0, pointerType: 'touch' } as unknown as PointerEvent);
  };
  const drag = (a: Cell, b: Cell): void => {
    pointer('pointerdown', 1, a);
    pointer('pointermove', 1, b);
    pointer('pointerup', 1);
  };
  const solidRoad = (): number => weight(world.getObjectByName('road'));
  const pads = (): string[] => buildHighlights([], hillLift(s.draft), s.refused).children.map((c) => c.name).filter((n) => n.startsWith(REFUSED_PREFIX)).map((n) => n.slice(REFUSED_PREFIX.length));
  const ghostGroup = (): Object3D | undefined => world.getObjectByName(GHOST_NAME);
  return { world, s, pointer, drag, solidRoad, pads, ghostGroup };
}

/** The heights along the west road's hump, west to east: both ends of every piece. */
function heights(layout: Layout): number[] {
  const pieces = humpIds.map((id) => must(layout.road?.find((p) => p.id === id)));
  const [low] = roadPortsOf(must(pieces[0]));
  expect(low).toBe('W');
  return [...pieces.map((p) => must(endLevels(p)[0])), must(endLevels(must(pieces.at(-1)))[1])];
}

/** `pose.y` and `pitch` of cars on each piece, found by running both streams along the drive with no stops. */
function ride(layout: Layout) {
  const path = must(buildRoadPath(layout));
  let traffic = createTraffic(path.length);
  const seen = new Map<string, { forward: { y: number; pitch: number }[]; reverse: { y: number; pitch: number }[] }>();
  const pieceOf = (d: number): string => {
    let at = 0;
    path.starts.forEach((start, i) => {
      if (start <= d) at = i;
    });
    return must(path.pieceIds[at]);
  };
  for (let frame = 0; frame < 30000; frame += 1) {
    traffic = stepTraffic(traffic, 1 / 60, { forward: [], reverse: [] }, path.length);
    const poses = trafficPoses(path, traffic);
    const half = poses.length / 2;
    poses.forEach((pose, i) => {
      const id = pieceOf(Math.min(path.length, Math.max(0, pose.distance)));
      const entry = seen.get(id) ?? { forward: [], reverse: [] };
      entry[i < half ? 'forward' : 'reverse'].push({ y: pose.y ?? 0, pitch: pose.pitch ?? 0 });
      seen.set(id, entry);
    });
  }
  return seen;
}

describe('the Slope tool on the road layer, made in code', () => {
  it('step 1: dragging along the west road shows it see-through at its new heights before letting go', () => {
    const e = editor();
    const before = e.solidRoad();
    e.pointer('pointerdown', 1, hump.from);
    e.pointer('pointermove', 1, hump.to);
    expect(e.ghostGroup()).toBeDefined();
    expect(e.ghostGroup()?.getObjectByName('ghost-road')).toBeDefined();
    expect(weight(e.ghostGroup()?.getObjectByName('ghost-road'))).toBeGreaterThan(0);
    // The six old pieces are out of the solid road under their ghost.
    expect(e.solidRoad()).toBeLessThan(before);
    expect(e.s.slope?.preview.replaced).toEqual([...humpIds].sort());
    expect(e.s.note).toBe('Raising 6 pieces — the top will be 1 step up.');
    expect(e.s.draft).toBe(sampleLayout);
    expect(e.s.history.past).toHaveLength(0);
    e.pointer('pointerup', 1);
  });

  it('step 2: letting go is one Undo step on a bank, the railway passes the check, more raises build the hump, Undo gives back the same objects, saving keeps the heights', () => {
    const e = editor();
    e.pointer('pointerdown', 1, hump.from);
    e.pointer('pointermove', 1, hump.to);
    const shown = must(e.s.slope).preview.result.layout;
    e.pointer('pointerup', 1);
    expect(e.s.draft).toBe(shown);
    expect(e.s.history.past).toHaveLength(1);
    expect(e.s.history.past[0]).toBe(sampleLayout);
    expect(e.ghostGroup()).toBeUndefined();
    expect(heights(e.s.draft)).toEqual([0, 1, 1, 1, 1, 1, 0]);
    const check = checkLayout(e.s.draft);
    expect(check.issues).toEqual([]);
    expect(canLeaveEditing(check)).toBe(true);
    expect(e.world.getObjectByName('road')?.getObjectByName('road-embankment')).toBeDefined();

    e.drag(hump.from, hump.to);
    e.drag(hump.from, hump.to);
    expect(heights(e.s.draft)).toEqual([0, 1, 2, 3, 2, 1, 0]);
    expect(checkLayout(e.s.draft).issues).toEqual([]);

    const decoded = decodeSavedLayout(encodeSavedLayout(e.s.draft));
    expect(decoded.kind).toBe('layout');
    if (decoded.kind === 'layout') expect(heights(decoded.layout)).toEqual([0, 1, 2, 3, 2, 1, 0]);

    let history = e.s.history;
    while (history.past.length > 0) history = undo(history);
    expect(history.present).toBe(sampleLayout);
  });

  it('step 3: after Done editing the cars climb and descend the hump tilting nose-up then nose-down, and stay flat on a crossing and off the hump', () => {
    const e = editor();
    e.drag(hump.from, hump.to);
    e.drag(hump.from, hump.to);
    e.drag(hump.from, hump.to);
    const seen = ride(e.s.draft);
    const forward = (id: string) => must(seen.get(id)).forward;
    const reverse = (id: string) => must(seen.get(id)).reverse;
    // The forward stream drives east to west: up the east half of the hump, down the west half.
    expect(forward('r-west-14').length).toBeGreaterThan(0);
    expect(forward('r-west-14').every((p) => p.y > 0 && p.pitch > 0)).toBe(true);
    expect(forward('r-west-11').every((p) => p.pitch < 0)).toBe(true);
    expect(reverse('r-west-11').length).toBeGreaterThan(0);
    expect(reverse('r-west-11').every((p) => p.pitch > 0)).toBe(true);
    expect(reverse('r-west-14').every((p) => p.pitch < 0)).toBe(true);
    for (const id of ['r-west-20', 'r-west-5']) {
      for (const p of [...forward(id), ...reverse(id)]) {
        expect(p.y).toBe(0);
        expect(p.pitch).toBe(0);
      }
    }
  });

  it('step 4: a drag too short to bridge a level crossing, or over the station street, lights those squares red, says why, and letting go changes nothing', () => {
    const e = editor();
    const before = e.solidRoad();
    e.pointer('pointerdown', 1, { col: 22, row: WEST_ROW });
    e.pointer('pointermove', 1, { col: 18, row: WEST_ROW });
    expect(e.s.slope?.preview.refused).toEqual([{ col: 20, row: WEST_ROW }]);
    expect(e.pads()).toEqual([cellKey(20, WEST_ROW)]);
    expect(e.s.note).toBe(`1 square can't slope: ${bridgeShortNote(10, 'track')}`);
    e.pointer('pointerup', 1);
    expect(e.s.draft).toBe(sampleLayout);
    expect(e.s.history.past).toHaveLength(0);
    expect(e.ghostGroup()).toBeUndefined();
    expect(e.solidRoad()).toBe(before);
    expect(e.s.note).toBe(bridgeShortNote(10, 'track'));

    const street = editor();
    street.pointer('pointerdown', 1, { col: 17, row: 8 });
    street.pointer('pointermove', 1, { col: 20, row: 8 });
    expect(street.s.slope?.preview.refused.length).toBeGreaterThan(0);
    expect(street.s.note).toContain("A station's street must stay flat.");
    street.pointer('pointerup', 1);
    expect(street.s.draft).toBe(sampleLayout);
  });

  it('step 5: a second finger mid-drag throws the stretch away: layout and history unchanged, the ghost gone, the solid road as it was', () => {
    const e = editor();
    const before = e.solidRoad();
    e.pointer('pointerdown', 1, hump.from);
    e.pointer('pointermove', 1, hump.to);
    expect(e.solidRoad()).toBeLessThan(before);
    e.pointer('pointerdown', 2, hump.to);
    expect(e.s.slope).toBeNull();
    expect(e.s.orbit).toBe(true);
    expect(e.ghostGroup()).toBeUndefined();
    expect(e.solidRoad()).toBe(before);
    e.pointer('pointerup', 1);
    e.pointer('pointerup', 2);
    expect(e.s.draft).toBe(sampleLayout);
    expect(e.s.history.past).toHaveLength(0);
  });

  it('step 6: with the switch on Track the Slope tool still lowers the track hump and leaves the road; a road press on bare grass is refused', () => {
    const e = editor('track', 'lower');
    e.drag({ col: 14, row: 22 }, { col: 19, row: 22 });
    expect(e.s.history.past).toHaveLength(1);
    expect(e.s.draft.road).toBe(sampleLayout.road);
    expect(e.s.draft.pieces).not.toBe(sampleLayout.pieces);
    expect(southRise.pieceIds.map((id) => must(e.s.draft.pieces.find((p) => p.id === id))).some((p) => endLevels(p)[0] !== 0 || endLevels(p)[1] !== 0)).toBe(true);

    const grass = editor();
    grass.pointer('pointerdown', 1, { col: 30, row: 3 });
    expect(grass.s.slope?.preview.refused).toEqual([{ col: 30, row: 3 }]);
    expect(grass.s.note).toContain(NO_ROAD_NOTE);
    grass.pointer('pointerup', 1);
    expect(grass.s.draft).toBe(sampleLayout);
  });
});

/** The highest and lowest vertex heights of the named road mesh over board square (col, row), in board space. */
function roadHeightsOn(world: Object3D, name: string, cell: Cell): { low: number; high: number; west: number; east: number } {
  const mesh = must(world.getObjectByName('road')?.getObjectByName(name)) as Mesh;
  const position = (mesh.geometry as BufferGeometry).getAttribute('position');
  let low = Infinity;
  let high = -Infinity;
  let west = -Infinity;
  let east = -Infinity;
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    if (z < cell.row || z > cell.row + 1 || x < cell.col - 1e-6 || x > cell.col + 1 + 1e-6) continue;
    low = Math.min(low, y);
    high = Math.max(high, y);
    if (Math.abs(x - cell.col) < 1e-6) west = Math.max(west, y);
    if (Math.abs(x - cell.col - 1) < 1e-6) east = Math.max(east, y);
  }
  return { low, high, west, east };
}

/**
 * The autopilot's manual check (manual-check/2026-12-13-road-grades/check.md), walked in its own order on one
 * editor so each step starts from what the step before it left. What only a real screen and a real finger show —
 * how the bank and the tilting cars read, whether a phone stays smooth — stays with a person.
 */
describe('the road-grades manual check, step by step in its own order', () => {
  it('steps 1–6: the shipped map, Road + Slope on Raise, a held drag shows a see-through hump, letting go banks it with edges and line on the slope, two more drags grow it a step each, and after Done the cars tilt both ways', () => {
    // 1. The app opens on the shipped map, whose west road runs between two level crossings.
    const crossings = levelCrossings(sampleLayout).filter((c) => c.row === WEST_ROW).map((c) => c.col);
    expect(crossings.some((col) => col < hump.to.col)).toBe(true);
    expect(crossings.some((col) => col > hump.from.col)).toBe(true);

    // 2. Edit layout, Road on the Track / Road switch, then Slope (or G) — the page opens it on Raise.
    expect(editActionForKey({ key: 'g' } as KeyboardEvent)).toEqual({ type: 'tool', tool: 'slope' });
    const e = editor('road', 'raise', 'slope');

    // 3. Press on the west road and drag six squares without letting go: a see-through small hump, and a count line.
    e.pointer('pointerdown', 1, hump.from);
    e.pointer('pointermove', 1, hump.to);
    expect(weight(e.ghostGroup()?.getObjectByName('ghost-road'))).toBeGreaterThan(0);
    expect(heights(must(e.s.slope).preview.result.layout)).toEqual([0, 1, 1, 1, 1, 1, 0]);
    expect(e.s.note).toBe('Raising 6 pieces — the top will be 1 step up.');
    expect(e.s.draft).toBe(sampleLayout);

    // 4. Let go: an earth bank under it; the asphalt and the white line climb the ramp and sit level on the top.
    e.pointer('pointerup', 1);
    expect(e.ghostGroup()).toBeUndefined();
    expect(e.world.getObjectByName('road')?.getObjectByName('road-embankment')).toBeDefined();
    for (const name of ['asphalt', 'road-line']) {
      const ramp = roadHeightsOn(e.world, name, { col: 10, row: WEST_ROW });
      expect(ramp.east - ramp.west).toBeCloseTo(LEVEL_HEIGHT, 6);
      const top = roadHeightsOn(e.world, name, { col: 12, row: WEST_ROW });
      expect(top.west).toBeCloseTo(top.east, 6);
      expect(top.high).toBeGreaterThan(LEVEL_HEIGHT);
      const flat = roadHeightsOn(e.world, name, { col: 7, row: WEST_ROW });
      expect(flat.high).toBeLessThan(LEVEL_HEIGHT);
    }

    // 5. The same drag twice more: the hump grows one step each time.
    e.drag(hump.from, hump.to);
    expect(heights(e.s.draft)).toEqual([0, 1, 2, 2, 2, 1, 0]);
    e.drag(hump.from, hump.to);
    expect(heights(e.s.draft)).toEqual([0, 1, 2, 3, 2, 1, 0]);
    expect(e.s.history.past).toHaveLength(3);

    // 6. Done editing is allowed, and the cars drive up nose-up and down nose-down, in both directions.
    expect(canLeaveEditing(checkLayout(e.s.draft))).toBe(true);
    const seen = ride(e.s.draft);
    const up = (id: string, way: 'forward' | 'reverse') => must(seen.get(id))[way];
    expect(up('r-west-14', 'forward').length).toBeGreaterThan(0);
    expect(up('r-west-14', 'forward').every((p) => p.pitch > 0)).toBe(true);
    expect(up('r-west-11', 'forward').every((p) => p.pitch < 0)).toBe(true);
    expect(up('r-west-11', 'reverse').length).toBeGreaterThan(0);
    expect(up('r-west-11', 'reverse').every((p) => p.pitch > 0)).toBe(true);
    expect(up('r-west-14', 'reverse').every((p) => p.pitch < 0)).toBe(true);
  });

  it('step 7 (one finger): a touch drag freezes the view while held, gives the same hump, and frees the view on lift', () => {
    const e = editor('road', 'raise', 'slope');
    e.pointer('pointerdown', 1, hump.from);
    expect(e.s.orbit).toBe(false);
    e.pointer('pointermove', 1, hump.to);
    expect(e.s.orbit).toBe(false);
    e.pointer('pointerup', 1);
    expect(e.s.orbit).toBe(true);
    expect(heights(e.s.draft)).toEqual([0, 1, 1, 1, 1, 1, 0]);
  });
});
