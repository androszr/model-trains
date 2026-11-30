/** The fold adapter against hand-built stand-ins (the suite runs in plain Node with no DOM). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attachPanelControls, type PanelElements } from './panelControls';
import { PANEL_IDS, PEEK_GRACE_SECONDS, type PanelId } from './panels';
import { SESSION_KEY } from './session';
import type { KeyValueStore } from './storage';

type Listener = (event: unknown) => void;

class Fake {
  readonly listeners = new Map<string, Listener>();
  readonly dataset: Record<string, string> = {};
  readonly attributes: Record<string, string> = {};
  hidden = false;
  blurred = 0;
  parent: Fake | null = null;
  addEventListener(type: string, fn: Listener): void {
    this.listeners.set(type, fn);
  }
  removeEventListener(type: string, fn: Listener): void {
    if (this.listeners.get(type) === fn) this.listeners.delete(type);
  }
  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }
  blur(): void {
    this.blurred += 1;
  }
  contains(node: unknown): boolean {
    for (let n = node as Fake | null; n; n = n.parent) if (n === this) return true;
    return false;
  }
  fire(type: string, event: object = {}): void {
    this.listeners.get(type)?.({ target: this, ...event });
  }
}

interface Rig {
  els: Record<PanelId, { panel: Fake; head: Fake; toggle: Fake; body: Fake }>;
  elements: Record<PanelId, PanelElements>;
  store: KeyValueStore & { map: Map<string, string> };
  timers: Array<{ run: () => void; cancelled: boolean }>;
  doc: Fake;
  attach(canHover: boolean): { dispose: () => void };
}

function rig(initial?: string): Rig {
  const map = new Map<string, string>();
  if (initial !== undefined) map.set(SESSION_KEY, initial);
  const store = { map, getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
  const els = {} as Rig['els'];
  for (const id of PANEL_IDS) {
    const panel = new Fake();
    const head = new Fake();
    const toggle = new Fake();
    const body = new Fake();
    head.parent = panel;
    toggle.parent = head;
    body.parent = panel;
    els[id] = { panel, head, toggle, body };
  }
  const timers: Rig['timers'] = [];
  const doc = new Fake();
  vi.stubGlobal('document', doc);
  return {
    els,
    elements: els as unknown as Rig['elements'],
    store,
    timers,
    doc,
    attach: (canHover) =>
      attachPanelControls(els as unknown as Rig['elements'], store, {
        canHover,
        schedule: (run, ms) => {
          expect(ms).toBe(PEEK_GRACE_SECONDS * 1000);
          const timer = { run, cancelled: false };
          timers.push(timer);
          return () => {
            timer.cancelled = true;
          };
        },
      }),
  };
}

const saved = (store: Rig['store']): Record<string, unknown> => JSON.parse(store.map.get(SESSION_KEY) ?? '{}') as Record<string, unknown>;

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => vi.unstubAllGlobals());

describe('attachPanelControls', () => {
  it('leaves every body shown on an empty store', () => {
    const r = rig();
    r.attach(true);
    for (const id of PANEL_IDS) {
      expect(r.els[id].body.hidden).toBe(false);
      expect(r.els[id].toggle.attributes['aria-expanded']).toBe('true');
    }
  });

  it('hides only the folded panel from a saved note', () => {
    const r = rig(JSON.stringify({ version: 1, panels: { view: true } }));
    r.attach(true);
    expect(r.els.view.body.hidden).toBe(true);
    expect(r.els.driving.body.hidden).toBe(false);
  });

  it('a toggle click folds, paints, and writes the slot while keeping unknown keys', () => {
    const r = rig(JSON.stringify({ version: 1, later: { a: [1, 2] } }));
    r.attach(true);
    r.els.driving.toggle.fire('click', { detail: 0 });
    expect(r.els.driving.body.hidden).toBe(true);
    expect(r.els.driving.toggle.attributes['aria-expanded']).toBe('false');
    expect(r.els.driving.panel.dataset.collapsed).toBe('true');
    const note = saved(r.store);
    expect(note.panels).toEqual({ driving: true });
    expect(note.later).toEqual({ a: [1, 2] });
  });

  it('blurs the toggle after a mouse click only', () => {
    const r = rig();
    r.attach(true);
    r.els.driving.toggle.fire('click', { detail: 0 });
    expect(r.els.driving.toggle.blurred).toBe(0);
    r.els.driving.toggle.fire('click', { detail: 1 });
    expect(r.els.driving.toggle.blurred).toBe(1);
  });

  it('peeks on hover and folds after the grace', () => {
    const r = rig(JSON.stringify({ version: 1, panels: { driving: true } }));
    r.attach(true);
    const { panel, body } = r.els.driving;
    panel.fire('pointerenter', { pointerType: 'mouse' });
    expect(body.hidden).toBe(false);
    expect(panel.dataset.peek).toBe('true');
    panel.fire('pointerleave', { pointerType: 'mouse' });
    expect(body.hidden).toBe(false);
    r.timers[0]?.run();
    expect(body.hidden).toBe(true);
    expect(panel.dataset.peek).toBe('false');
  });

  it('a stale grace callback after a re-enter leaves it shown', () => {
    const r = rig(JSON.stringify({ version: 1, panels: { driving: true } }));
    r.attach(true);
    const { panel, body } = r.els.driving;
    panel.fire('pointerenter', {});
    panel.fire('pointerleave', {});
    panel.fire('pointerenter', {});
    expect(r.timers[0]?.cancelled).toBe(true);
    r.timers[0]?.run();
    expect(body.hidden).toBe(false);
  });

  it('ignores a touch pointer on hover events', () => {
    const r = rig(JSON.stringify({ version: 1, panels: { driving: true } }));
    r.attach(true);
    r.els.driving.panel.fire('pointerenter', { pointerType: 'touch' });
    expect(r.els.driving.body.hidden).toBe(true);
  });

  it('without hover: no pointerenter listener, a head tap opens, an outside tap folds', () => {
    const r = rig(JSON.stringify({ version: 1, panels: { driving: true } }));
    r.attach(false);
    const { panel, head, body } = r.els.driving;
    expect(panel.listeners.has('pointerenter')).toBe(false);
    head.fire('click', {});
    expect(body.hidden).toBe(false);
    r.doc.fire('pointerdown', { target: head });
    expect(body.hidden).toBe(false);
    r.doc.fire('pointerdown', { target: new Fake() });
    expect(body.hidden).toBe(true);
  });

  it('unfolds a peeking panel with a mouse click on its toggle and remembers it open', () => {
    const r = rig(JSON.stringify({ version: 1, panels: { driving: true } }));
    r.attach(true);
    const { panel, toggle, body } = r.els.driving;
    panel.fire('pointerenter', { pointerType: 'mouse' });
    toggle.fire('click', { detail: 1 });
    expect(body.hidden).toBe(false);
    expect(panel.dataset.collapsed).toBe('false');
    expect((saved(r.store).panels as Record<string, boolean>).driving).toBe(false);
  });

  it('a tap inside another panel folds a peeking one', () => {
    const r = rig(JSON.stringify({ version: 1, panels: { driving: true, view: true } }));
    r.attach(false);
    r.els.driving.head.fire('click', {});
    expect(r.els.driving.body.hidden).toBe(false);
    r.doc.fire('pointerdown', { target: r.els.view.head });
    expect(r.els.driving.body.hidden).toBe(true);
  });

  it('a tap on the toggle does not count as a tab tap', () => {
    const r = rig(JSON.stringify({ version: 1, panels: { driving: true } }));
    r.attach(false);
    r.els.driving.head.fire('click', { target: r.els.driving.toggle });
    expect(r.els.driving.body.hidden).toBe(true);
  });

  it('keyboard focus peeks a folded panel and leaving it folds at once', () => {
    const r = rig(JSON.stringify({ version: 1, panels: { driving: true } }));
    r.attach(true);
    r.els.driving.panel.fire('focusin', {});
    expect(r.els.driving.body.hidden).toBe(false);
    r.els.driving.panel.fire('focusout', { relatedTarget: new Fake() });
    expect(r.els.driving.body.hidden).toBe(true);
  });

  it('all four panels fold, are remembered, and start folded on a fresh attach', () => {
    const r = rig();
    r.attach(true);
    for (const id of PANEL_IDS) r.els[id].toggle.fire('click', { detail: 0 });
    for (const id of PANEL_IDS) {
      expect(r.els[id].body.hidden).toBe(true);
      expect(r.els[id].toggle.attributes['aria-expanded']).toBe('false');
    }
    const again = rig(r.store.map.get(SESSION_KEY));
    again.attach(true);
    for (const id of PANEL_IDS) expect(again.els[id].body.hidden).toBe(true);
  });

  it('dispose removes every listener and cancels the timer', () => {
    const r = rig(JSON.stringify({ version: 1, panels: { driving: true } }));
    const ui = r.attach(true);
    r.els.driving.panel.fire('pointerleave', {});
    ui.dispose();
    expect(r.timers[0]?.cancelled).toBe(true);
    for (const id of PANEL_IDS) {
      for (const f of Object.values(r.els[id])) expect(f.listeners.size).toBe(0);
    }
    expect(r.doc.listeners.size).toBe(0);
  });

  it('tolerates missing elements', () => {
    const store = { getItem: () => null, setItem: () => undefined };
    vi.stubGlobal('document', new Fake());
    const nothing: PanelElements = { panel: null, head: null, toggle: null, body: null };
    expect(() => attachPanelControls({ driving: nothing, view: nothing }, store, { canHover: true }).dispose()).not.toThrow();
    expect(() => attachPanelControls({}, store, { canHover: false }).dispose()).not.toThrow();
  });
});
