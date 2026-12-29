import { describe, expect, it } from 'vitest';
import { createRoute, placeTrain, ROUTE_LOOKAHEAD, routeStart } from '../track/route';
import { circle, makeLayout, must, openLine, twoLoops, yJunctionLayout } from '../track/testLayouts';
import { defaultSettings } from '../track/turnouts';
import type { Layout } from '../track/types';
import { validateLayout } from '../track/validate';
import { canLeaveEditing, checkLayout, describeProblems, EMPTY_BOARD_LINE, leaveRefusal } from './edit';

const BEHIND = 3;
const AHEAD = 0.6;

/** The checks every accepted shape passes: clean, leavable, a start, a route, the train on the rails and moving. */
function acceptsShape(layout: Layout, runsToEnd: boolean): void {
  it('passes the layout check with nothing reported', () => {
    expect(validateLayout(layout)).toEqual([]);
  });

  it('lets you leave the editor', () => {
    const check = checkLayout(layout);
    expect(canLeaveEditing(check)).toBe(true);
    expect(describeProblems(check)).toBe('');
    expect(leaveRefusal(check)).toBe('');
  });

  it('gets a start, stands wholly on the rails, and moves when driven', () => {
    const settings = defaultSettings(layout);
    const start = must(routeStart(layout));
    const route = must(createRoute(layout, settings, { start, margin: ROUTE_LOOKAHEAD }));
    let d = placeTrain(route, settings, BEHIND, AHEAD);
    expect(d - BEHIND).toBeGreaterThanOrEqual(-1e-9);
    expect(d + AHEAD).toBeLessThanOrEqual(route.length + 1e-9);
    const from = d;
    for (let i = 0; i < 40; i += 1) d = route.advance(d, 0.1, settings, BEHIND, AHEAD).distance;
    expect(d).toBeGreaterThan(from);
  });

  if (runsToEnd) {
    it('stops with its front at the end of the rails', () => {
      const settings = defaultSettings(layout);
      const route = must(createRoute(layout, settings, { start: must(routeStart(layout)), margin: ROUTE_LOOKAHEAD }));
      let d = placeTrain(route, settings, BEHIND, AHEAD);
      let moved = 1;
      for (let i = 0; i < 2000 && moved !== 0; i += 1) {
        const next = route.advance(d, 0.1, settings, BEHIND, AHEAD);
        d = next.distance;
        moved = next.moved;
      }
      expect(moved).toBe(0);
      expect(d + AHEAD).toBeCloseTo(route.length, 9);
    });
  }
}

describe('an open line with a station', () => {
  acceptsShape(openLine(), true);
});

describe('a Y with a dead-end branch', () => {
  acceptsShape(yJunctionLayout(), true);
});

describe('two loops joined by points', () => {
  acceptsShape(makeLayout(twoLoops(), 10, 5), false);
});

describe('still refused', () => {
  it('refuses two separate circles as not joined', () => {
    const layout = makeLayout([...circle(0, 0, 'a'), ...circle(5, 0, 'b')], 8, 4);
    const check = checkLayout(layout);
    expect(check.issues.map((i) => i.code)).toEqual(['stray-piece', 'stray-piece', 'stray-piece', 'stray-piece']);
    expect(canLeaveEditing(check)).toBe(false);
  });

  it('refuses the empty table without mentioning a loop', () => {
    const check = checkLayout(makeLayout([], 6, 6));
    expect(canLeaveEditing(check)).toBe(false);
    expect(leaveRefusal(check)).toBe(EMPTY_BOARD_LINE);
    expect(leaveRefusal(check)).not.toMatch(/loop/i);
  });
});
