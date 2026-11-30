import { describe, expect, it } from 'vitest';
import { readSetting } from './session';
import { SESSION_KEY } from './session';
import type { KeyValueStore } from './storage';
import {
  asCollapsedMap,
  collapsedFor,
  createPanel,
  isOpen,
  PANEL_IDS,
  panelEvent,
  panelsSlot,
  withCollapsed,
  type PanelEvent,
  type PanelState,
} from './panels';

function mapStore(initial?: string): KeyValueStore {
  const map = new Map<string, string>();
  if (initial !== undefined) map.set(SESSION_KEY, initial);
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
}

const run = (state: PanelState, ...events: PanelEvent[]): PanelState => events.reduce(panelEvent, state);

describe('panel rule book', () => {
  it('starts open', () => {
    expect(isOpen(createPanel())).toBe(true);
    expect(isOpen(createPanel(true))).toBe(false);
  });
  it('toggle folds an open panel and pins a folded one open', () => {
    const folded = run(createPanel(), 'toggle');
    expect(folded.collapsed).toBe(true);
    expect(isOpen(folded)).toBe(false);
    const pinned = run(folded, 'toggle');
    expect(pinned.collapsed).toBe(false);
    expect(isOpen(pinned)).toBe(true);
  });
  it('toggle on a peeking panel pins it open', () => {
    const state = run(createPanel(true), 'enter', 'toggle');
    expect(state.collapsed).toBe(false);
    expect(state.peeking).toBe(false);
    expect(isOpen(state)).toBe(true);
  });
  it('toggle after keyboard focus on a folded panel unfolds it', () => {
    expect(run(createPanel(true), 'focus-in', 'toggle').collapsed).toBe(false);
  });
  it('toggle after enter on a folded panel unfolds it', () => {
    expect(run(createPanel(true), 'enter', 'toggle').collapsed).toBe(false);
  });
  it('enter peeks a folded panel and changes nothing visible on an open one', () => {
    expect(run(createPanel(true), 'enter').peeking).toBe(true);
    const open = run(createPanel(), 'enter');
    expect(open.peeking).toBe(false);
    expect(isOpen(open)).toBe(true);
  });
  it('leave then leave-elapsed folds the peek', () => {
    const state = run(createPanel(true), 'enter', 'leave', 'leave-elapsed');
    expect(state.peeking).toBe(false);
    expect(isOpen(state)).toBe(false);
  });
  it('leave, enter, then a stale leave-elapsed keeps it peeking', () => {
    expect(run(createPanel(true), 'enter', 'leave', 'enter', 'leave-elapsed').peeking).toBe(true);
  });
  it('leave-elapsed with focus inside keeps it peeking', () => {
    expect(run(createPanel(true), 'enter', 'focus-in', 'leave', 'leave-elapsed').peeking).toBe(true);
  });
  it('toggle while hovered does not peek until a fresh enter', () => {
    const state = run(createPanel(), 'enter', 'toggle');
    expect(state.collapsed).toBe(true);
    expect(state.peeking).toBe(false);
    expect(run(state, 'leave', 'enter').peeking).toBe(true);
  });
  it('focus-in peeks a folded panel', () => {
    expect(run(createPanel(true), 'focus-in').peeking).toBe(true);
  });
  it('focus-out with the pointer outside folds at once', () => {
    expect(run(createPanel(true), 'focus-in', 'focus-out').peeking).toBe(false);
  });
  it('focus-out with the pointer inside keeps the peek', () => {
    expect(run(createPanel(true), 'enter', 'focus-in', 'focus-out').peeking).toBe(true);
  });
  it('a click on the toggle then its blur leaves a just-folded panel folded', () => {
    expect(run(createPanel(), 'focus-in', 'toggle', 'focus-out').peeking).toBe(false);
  });
  it('tap-tab peeks a folded panel and leaves an open one alone', () => {
    expect(run(createPanel(true), 'tap-tab').peeking).toBe(true);
    expect(run(createPanel(), 'tap-tab')).toEqual(createPanel());
  });
  it('outside-tap clears a peek', () => {
    expect(run(createPanel(true), 'tap-tab', 'outside-tap').peeking).toBe(false);
  });
  it('never mutates the state it is given', () => {
    const before = createPanel(true);
    const copy = { ...before };
    panelEvent(before, 'enter');
    expect(before).toEqual(copy);
  });
});

describe('remembered panels', () => {
  it('has four ids and defaults to open', () => {
    expect(PANEL_IDS).toHaveLength(4);
    expect(collapsedFor({}, 'driving')).toBe(false);
  });
  it('accepts booleans, drops other entries, keeps unknown ids', () => {
    expect(asCollapsedMap({ driving: true, view: false })).toEqual({ driving: true, view: false });
    expect(asCollapsedMap({ driving: 'yes', later: true })).toEqual({ later: true });
  });
  it.each([null, [], 3, 'text', undefined])('rejects %j', (value) => {
    expect(asCollapsedMap(value)).toBeUndefined();
  });
  it('withCollapsed keeps the other keys', () => {
    expect(withCollapsed({ view: true, later: false }, 'driving', true)).toEqual({ view: true, later: false, driving: true });
  });
  it('reads {} from a damaged note', () => {
    expect(readSetting(mapStore('{not json'), panelsSlot)).toEqual({});
  });
  it('still reads a record from a newer version', () => {
    expect(readSetting(mapStore(JSON.stringify({ version: 99, panels: { view: true } })), panelsSlot)).toEqual({ view: true });
  });
});
