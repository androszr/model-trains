/**
 * The open-line manual check, step by step, through the same pure functions the page calls:
 * Clear board (`emptyLayout`), a Paint drag (`extendStroke` + `paintStroke`), the problem list
 * (`checkLayout`), Done editing (`canLeaveEditing`, then the fresh app's `routeStart` /
 * `createRoute` / `placeTrain` with the real train span), and driving both ways (`route.advance`
 * with the reach the frame loop passes).
 */
import { describe, expect, it } from 'vitest';
import { sampleLayout } from './layouts/sample';
import { LOCOMOTIVE_LENGTH } from './render/locomotive';
import type { Cell } from './track/geometry';
import { createRoute, placeTrain, ROUTE_LOOKAHEAD, routeStart, type TrainRoute } from './track/route';
import { must } from './track/testLayouts';
import { defaultSettings } from './track/turnouts';
import type { Layout } from './track/types';
import { COACH_SIZE, MAX_WAGON_COUNT, trainSpan, WAGON_COUNT, type VehicleSize } from './track/wagons';
import { canLeaveEditing, checkLayout, describeProblems } from './edit/edit';
import { emptyLayout } from './edit/empty';
import { extendStroke, paintStroke } from './edit/paint';

/** Steps 1–3: the editor on the sample table, Clear board, then a ten-square Paint drag across row 4. */
function paintedLine(): Layout {
  const cleared = emptyLayout(sampleLayout);
  expect(cleared.pieces).toEqual([]);
  let stroke: readonly Cell[] = [];
  for (let col = 2; col < 12; col += 1) stroke = extendStroke(stroke, { col, row: 4 });
  const painted = paintStroke(cleared, stroke, 'track');
  expect(painted.refused).toEqual([]);
  expect(painted.note).toBeNull();
  return painted.layout;
}

interface Train {
  route: TrainRoute;
  distance: number;
  count: number;
  sizes: readonly VehicleSize[];
}

const reach = (t: Train): { behind: number; ahead: number } => {
  const span = trainSpan(t.distance, LOCOMOTIVE_LENGTH, t.count, [], t.sizes);
  return { behind: t.distance - span.rear, ahead: span.front - t.distance };
};

/** Every vehicle between the route window's two ends. */
function onRails(t: Train): boolean {
  const span = trainSpan(t.distance, LOCOMOTIVE_LENGTH, t.count, [], t.sizes);
  const first = t.route.segments[0];
  return first !== undefined && span.rear >= first.start - 1e-9 && span.front <= first.start + t.route.length + 1e-9;
}

/** Step 5: what a fresh app does on the layout Done editing hands it. */
function standTrain(layout: Layout, count = WAGON_COUNT, sizes: readonly VehicleSize[] = []): Train {
  const settings = defaultSettings(layout);
  const route = must(createRoute(layout, settings, { start: must(routeStart(layout)), margin: ROUTE_LOOKAHEAD }));
  const t: Train = { route, distance: 0, count, sizes };
  const r = reach(t);
  t.distance = placeTrain(route, settings, r.behind, r.ahead);
  return t;
}

/** Steps 6–7: drive by `step` per frame until the train stops moving; returns the distance travelled. */
function drive(t: Train, layout: Layout, step: number): number {
  const settings = defaultSettings(layout);
  let travelled = 0;
  for (let i = 0; i < 5000; i += 1) {
    const r = reach(t);
    const ran = t.route.advance(t.distance, step, settings, r.behind, r.ahead);
    t.distance = ran.distance;
    travelled += ran.moved;
    expect(onRails(t)).toBe(true);
    if (ran.moved === 0) break;
  }
  expect(Math.sign(travelled)).toBe(Math.sign(step));
  return travelled;
}

describe('a straight line painted on a cleared table (the open-line manual check)', () => {
  it('step 3: the drag lays ten straight pieces in a row', () => {
    const layout = paintedLine();
    expect(layout.pieces).toHaveLength(10);
    expect(new Set(layout.pieces.map((p) => p.kind))).toEqual(new Set(['straight']));
  });

  it('step 4: the problem list stays empty and no square is marked', () => {
    const check = checkLayout(paintedLine());
    expect(check.issues).toEqual([]);
    expect(describeProblems(check)).toBe('');
  });

  it('step 5: Done editing is allowed and the train stands wholly on the line', () => {
    const layout = paintedLine();
    expect(canLeaveEditing(checkLayout(layout))).toBe(true);
    const t = standTrain(layout);
    expect(onRails(t)).toBe(true);
  });

  it('step 6: driven forward it runs along the line and stops at its end on the rails', () => {
    const layout = paintedLine();
    const t = standTrain(layout);
    const ran = drive(t, layout, 0.05);
    const r = reach(t);
    expect(ran).toBeGreaterThan(5);
    expect(t.distance + r.ahead).toBeCloseTo(t.route.length, 9);
  });

  it('step 7: in reverse it runs back along the line to the other end', () => {
    const layout = paintedLine();
    const t = standTrain(layout);
    const forward = drive(t, layout, 0.05);
    const back = drive(t, layout, -0.05);
    expect(back).toBeCloseTo(-forward, 9);
    expect(t.distance - reach(t).behind).toBeCloseTo(t.route.segments[0]?.start ?? 0, 9);
  });
});

describe('a train made longer at the end of an open line', () => {
  it('rolls forward so the added wagons stand on the rails', () => {
    const layout = paintedLine();
    const settings = defaultSettings(layout);
    // Fresh on the line the train stands with its last wagon at the end of the rails.
    const t = standTrain(layout);
    t.count = MAX_WAGON_COUNT;
    expect(onRails(t)).toBe(false);
    const r = reach(t);
    t.distance = placeTrain(t.route, settings, r.behind, r.ahead, t.distance);
    expect(onRails(t)).toBe(true);
  });

  it('rolls forward when coaches replace the wagons', () => {
    const layout = paintedLine();
    const settings = defaultSettings(layout);
    const t = standTrain(layout);
    t.sizes = new Array<VehicleSize>(t.count).fill(COACH_SIZE);
    expect(onRails(t)).toBe(false);
    const r = reach(t);
    t.distance = placeTrain(t.route, settings, r.behind, r.ahead, t.distance);
    expect(onRails(t)).toBe(true);
  });

  it('leaves a train already on the rails where it is', () => {
    const layout = paintedLine();
    const settings = defaultSettings(layout);
    const t = standTrain(layout);
    drive(t, layout, 0.05);
    const before = t.route.poseAt(t.distance).point;
    const r = reach(t);
    t.distance = placeTrain(t.route, settings, r.behind, r.ahead, t.distance);
    const after = t.route.poseAt(t.distance).point;
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(after.z).toBeCloseTo(before.z, 9);
  });
});
