import { describe, expect, it } from 'vitest';
import { divergingPort, portsOf } from './pieces';
import { junction, makeLayout, oval, passingLoop } from './testLayouts';
import { defaultSettings, exitFor, routeOf, settingOf, toggleTurnout, turnoutIds } from './turnouts';
import type { TrackPiece } from './types';

const turnoutRight: TrackPiece = { id: 't', kind: 'turnout-right', col: 1, row: 1, rotation: 0 };
const turnoutLeft: TrackPiece = { id: 'l', kind: 'turnout-left', col: 1, row: 1, rotation: 1 };

describe('settings', () => {
  it('sets every turnout straight ahead by default', () => {
    const layout = makeLayout(passingLoop(0, 0, 2), 4, 6);
    expect(defaultSettings(layout)).toEqual({ 'pl-t-n': 'through', 'pl-t-s': 'through' });
  });

  it('is empty for a layout without a turnout', () => {
    expect(defaultSettings(makeLayout(oval(0, 0, 3), 5, 2))).toEqual({});
    expect(turnoutIds(makeLayout(oval(0, 0, 3), 5, 2))).toEqual([]);
  });

  it('lists the turnout ids of the junction fixture', () => {
    expect(turnoutIds(makeLayout(junction(), 5, 4))).toEqual(['j-t']);
  });

  it('flips a setting and flips it back', () => {
    const start = defaultSettings(makeLayout(junction(), 5, 4));
    const once = toggleTurnout(start, 'j-t');
    expect(settingOf(once, 'j-t')).toBe('diverging');
    expect(settingOf(toggleTurnout(once, 'j-t'), 'j-t')).toBe('through');
  });

  it('does not change the table it was given', () => {
    const start = { t: 'through' } as const;
    toggleTurnout(start, 't');
    expect(start).toEqual({ t: 'through' });
  });

  it('hands back the same object for an unknown id', () => {
    const start = defaultSettings(makeLayout(junction(), 5, 4));
    expect(toggleTurnout(start, 'nope')).toBe(start);
  });

  it('reads a missing id as straight ahead', () => {
    expect(settingOf({}, 'x')).toBe('through');
  });
});

describe('exitFor', () => {
  it('leaves a straight or curve by its other port', () => {
    const curve: TrackPiece = { id: 'c', kind: 'curve', col: 0, row: 0, rotation: 1 };
    const [a, b] = portsOf(curve);
    expect(exitFor(curve, a, {})).toBe(b);
    expect(exitFor(curve, b, {})).toBe(a);
    const straight: TrackPiece = { id: 's', kind: 'straight', col: 0, row: 0, rotation: 0 };
    expect(exitFor(straight, 'W', {})).toBe('E');
  });

  it('refuses a heading that is not a port', () => {
    const straight: TrackPiece = { id: 's', kind: 'straight', col: 0, row: 0, rotation: 0 };
    expect(exitFor(straight, 'N', {})).toBeNull();
    expect(exitFor(turnoutRight, 'N', {})).toBeNull();
  });

  it('takes the through route from the toe when set straight ahead', () => {
    const [toe, through] = portsOf(turnoutRight);
    expect(exitFor(turnoutRight, toe, { t: 'through' })).toBe(through);
    expect(exitFor(turnoutRight, toe, {})).toBe(through);
  });

  it('takes the branch from the toe when set to diverging', () => {
    const [toe] = portsOf(turnoutRight);
    expect(exitFor(turnoutRight, toe, { t: 'diverging' })).toBe(divergingPort(turnoutRight));
    const [toeL] = portsOf(turnoutLeft);
    expect(exitFor(turnoutLeft, toeL, { l: 'diverging' })).toBe(divergingPort(turnoutLeft));
  });

  it('leaves by the toe from the through port under both settings', () => {
    const [toe, through] = portsOf(turnoutRight);
    for (const setting of ['through', 'diverging'] as const) {
      expect(exitFor(turnoutRight, through, { t: setting })).toBe(toe);
    }
  });

  it('leaves by the toe from the branch port under both settings', () => {
    const [toe] = portsOf(turnoutRight);
    const branch = divergingPort(turnoutRight) as NonNullable<ReturnType<typeof divergingPort>>;
    for (const setting of ['through', 'diverging'] as const) {
      expect(exitFor(turnoutRight, branch, { t: setting })).toBe(toe);
    }
  });

  it('names the route a move takes', () => {
    const [toe, through] = portsOf(turnoutRight);
    const branch = divergingPort(turnoutRight) as NonNullable<ReturnType<typeof divergingPort>>;
    expect(routeOf(turnoutRight, toe, through)).toBe('through');
    expect(routeOf(turnoutRight, toe, branch)).toBe('diverging');
    expect(routeOf(turnoutRight, branch, toe)).toBe('diverging');
    expect(routeOf(turnoutRight, through, toe)).toBe('through');
    expect(routeOf({ kind: 'straight', rotation: 0 }, 'W', 'E')).toBeNull();
  });
});
