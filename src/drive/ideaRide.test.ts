/**
 * Railways built with the editor's own functions on a new table, then driven on the game's own route with
 * the watcher looking on.
 */
import { describe, expect, it } from 'vitest';
import { newRailwayLayout } from '../edit/buildStation';
import { paintStroke } from '../edit/paint';
import { previewSlope } from '../edit/slope';
import type { Cell } from '../track/geometry';
import { walkMainRoute } from '../track/mainRoute';
import { createRoute, placeTrain, routeStart, trainClearOfBranches } from '../track/route';
import { defaultSettings, toggleTurnout, turnoutIds, type TurnoutSettings } from '../track/turnouts';
import { bridgeEight } from '../track/testLayouts';
import { tidyCopy } from '../track/tidyCopy';
import type { Layout } from '../track/types';
import { validateLayout } from '../track/validate';
import type { IdeaCode } from './ideas';
import { NEW_IDEA_WATCH, stepIdeaWatch, trackFacts } from './ideaWatch';

/** Every square through the corners, one step at a time. */
function through(...corners: [number, number][]): Cell[] {
  const cells: Cell[] = [];
  for (const [col, row] of corners) {
    let at = cells.at(-1);
    if (!at) cells.push({ col, row });
    while ((at = cells.at(-1)) && (at.col !== col || at.row !== row)) {
      cells.push({ col: at.col + Math.sign(col - at.col), row: at.row + Math.sign(row - at.row) });
    }
  }
  return cells;
}

const loop = (): Layout => paintStroke(newRailwayLayout(), through([2, 2], [14, 2], [14, 8], [1, 8], [1, 2], [2, 2]), 'track').layout;
const roadAcross = (layout: Layout): Layout => paintStroke(layout, through([7, 0], [7, 4]), 'road').layout;

/** `squares` of running from the start with the turnouts as set, on the drawing's tidy copy as the game does. */
function ride(drawing: Layout, settings: TurnoutSettings = defaultSettings(drawing), squares = 80): IdeaCode[] {
  const layout = tidyCopy(drawing)?.layout ?? drawing;
  const start = routeStart(layout);
  const route = start && createRoute(layout, settings, { start, margin: 16 });
  if (!start || !route) throw new Error('nowhere for the train');
  const main = walkMainRoute(layout, start);
  let distance = placeTrain(route, settings, 2, 0.3);
  let state = NEW_IDEA_WATCH;
  const done: IdeaCode[] = [];
  const facts = trackFacts(drawing);
  for (let run = 0; run < squares; run += 0.1) {
    const step = route.advance(distance, 0.1, settings, 2, 0.3);
    distance = step.distance;
    const seen = stepIdeaWatch(state, {
      ...facts,
      own: true,
      editing: false,
      moved: step.moved,
      loopLength: main.closed ? main.length : null,
      rideRound: false,
      haltedAt: [],
      onDivergingLeg: !trainClearOfBranches(route, distance - 2, distance + 0.3),
      enginePieceId: route.pieceAt(distance),
      night: false,
      windmillStationIds: [],
    });
    state = seen.state;
    done.push(...seen.done);
  }
  return done;
}

describe('driving what was built', () => {
  it('earns the loop on a drawn loop, and nothing else', () => {
    const layout = loop();
    expect(validateLayout(layout)).toEqual([]);
    expect(turnoutIds(layout)).toEqual([]);
    expect(ride(layout)).toEqual(['loop']);
  });

  it('earns nothing before the way round is run', () => {
    expect(ride(loop(), undefined, 20)).toEqual([]);
  });

  it('earns the crossing on a road drawn across the track', () => {
    const layout = roadAcross(loop());
    expect(trackFacts(layout).crossingPieceIds.size).toBe(1);
    expect(ride(layout)).toContain('level_crossing');
    expect(ride(layout)).not.toContain('bridge');
  });

  it('earns the bridge when one Slope drag raises the track over the road', () => {
    const layout = previewSlope(roadAcross(loop()), { col: 2, row: 2 }, { col: 12, row: 2 }, 'raise').result.layout;
    expect(validateLayout(layout).filter((issue) => issue.code !== 'road-disconnected')).toEqual([]);
    expect(trackFacts(layout).trackDeckIds.size).toBe(1);
    expect(ride(layout)).toContain('bridge');
    expect(ride(layout)).not.toContain('level_crossing');
  });

  it('counts a bridge over track the train is not joined to', () => {
    // Only the climbing line of the figure-of-eight, and the one piece it goes over.
    const eight = bridgeEight();
    const drawing: Layout = { ...eight, pieces: eight.pieces.filter(({ id }) => id.startsWith('b8-up-') || id === 'b8-low-11') };
    expect(tidyCopy(drawing)?.layout.pieces.some(({ id }) => id === 'b8-low-11')).toBe(false);
    expect([...trackFacts(drawing).trackDeckIds]).toEqual(['b8-up-11']);
    expect(ride(drawing, undefined, 30)).toContain('bridge');
  });

  it('earns the side line when the points send the train down a drawn branch', () => {
    const layout = paintStroke(loop(), through([5, 2], [5, 4], [10, 4]), 'track').layout;
    const ids = turnoutIds(layout);
    expect(ids.length).toBeGreaterThan(0);
    // Each set of points clicked on its own: one of them turns the train down the branch.
    const earned = ids.some((id) => ride(layout, toggleTurnout(defaultSettings(layout), id)).includes('side_line'));
    expect(earned).toBe(true);
  });
});
