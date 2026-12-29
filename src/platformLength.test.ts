/**
 * The platform-length real-screen check (manual-check/2026-12-12-platform-length), made in code on the
 * shipped map the app opens with. The station row is the real `attachEditControls` on stand-in elements
 * (the suite has no DOM); a press runs the same handler shape as `src/app.ts` (`stationFree` → `changePlatformLength`
 * → `pushEdit`), the result is drawn with `buildStations`. What it cannot see — the platform growing on a
 * real screen, a real finger on the wrapped buttons — is left for a person.
 */
import { Box3, Mesh, type BoxGeometry } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attachEditControls, type EditView } from './edit/controls';
import { canLeaveEditing, checkLayout } from './edit/edit';
import { createHistory, type EditHistory, pushEdit, redo, undo } from './edit/history';
import { changePlatformLength, describeSelection, platformLength, selectedStation, type StationEdit, type StationSelection, stationTap } from './edit/station';
import { goodsRun, sampleLayout } from './layouts/sample';
import { buildStations } from './render/station';
import { decodeSavedLayout, encodeSavedLayout } from './track/savedLayout';
import { stationCells, stationRun, stationsOf } from './track/stations';
import { must } from './track/testLayouts';
import type { Layout } from './track/types';

const NORTHFIELD = 'station-1';
const yardIds = [goodsRun.yardId];
const reserved = [...goodsRun.stopIds, goodsRun.yardId];

type Listener = (event: unknown) => void;
class Fake {
  readonly listeners = new Map<string, Listener>();
  readonly attributes: Record<string, string> = {};
  readonly dataset: Record<string, string> = {};
  textContent = '';
  hidden = false;
  disabled = false;
  value = '';
  maxLength = -1;
  constructor(readonly tagName: string) {}
  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }
  addEventListener(type: string, l: Listener): void {
    this.listeners.set(type, l);
  }
  removeEventListener(type: string): void {
    this.listeners.delete(type);
  }
  querySelector(): null {
    return null;
  }
  querySelectorAll(): Fake[] {
    return [];
  }
  contains(): boolean {
    return false;
  }
  closest(): null {
    return null;
  }
}

beforeEach(() => {
  vi.stubGlobal('Element', Fake);
  vi.stubGlobal('HTMLElement', Fake);
  vi.stubGlobal('window', { addEventListener: () => undefined, removeEventListener: () => undefined });
  vi.stubGlobal('document', { activeElement: null });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** The page's editor with the Station tool chosen: history, selection, and the real Shorter / Longer buttons. */
function editor() {
  const s = { history: createHistory(sampleLayout) as EditHistory, draft: sampleLayout as Layout, selected: null as StationSelection, note: null as string | null };
  const row = { station: new Fake('DIV'), stationName: new Fake('OUTPUT'), platformShorter: new Fake('BUTTON'), platformLonger: new Fake('BUTTON'), platformLength: new Fake('OUTPUT') };
  const render = (): void => {
    const view: EditView = {
      editing: true, tool: 'station', layer: 'track', problems: '', note: s.note, canUndo: s.history.past.length > 0, canRedo: s.history.future.length > 0,
      hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null,
      stationName: selectedStation(s.draft, s.selected)?.name ?? null, stationLabel: describeSelection(s.draft, s.selected), platform: platformLength(s.draft, s.selected),
    };
    ui.render(view);
  };
  const apply = (result: StationEdit): void => {
    s.selected = result.selected;
    s.note = result.note;
    if (result.layout !== s.draft) {
      s.history = pushEdit(s.history, result.layout);
      s.draft = s.history.present;
    }
    render();
  };
  const ui = attachEditControls(row as unknown as Parameters<typeof attachEditControls>[0], {
    onToggle: () => undefined, onTool: () => undefined, onLayer: () => undefined, onHistory: () => undefined, onHillHeight: () => undefined, onHillStep: () => undefined,
    onClear: () => undefined, onConfirmClear: () => undefined, onCancelClear: () => undefined, onCancelDrag: () => undefined, onSizeStep: () => undefined, onResize: () => undefined,
    onResizeStep: () => undefined, onConfirmResize: () => undefined, onCancelResize: () => undefined, onRemoveStation: () => undefined,
    onMoveStation: () => undefined, onFlipStation: () => undefined, onRenameStation: () => undefined,
    onPlatformLength: (delta) => apply(changePlatformLength(s.draft, s.selected, delta)),
  });
  const history = (action: 'undo' | 'redo'): void => {
    s.history = action === 'undo' ? undo(s.history) : redo(s.history);
    s.draft = s.history.present;
    render();
  };
  /** Picks Northfield by a tap on one of its platform squares, as the canvas does. */
  const pick = (): void => {
    const station = must(stationsOf(sampleLayout).find((st) => st.id === NORTHFIELD));
    const cell = must(stationCells(sampleLayout, station)[0]);
    apply(stationTap(s.draft, cell, s.selected, { reserved }));
  };
  const longer = (): void => void row.platformLonger.listeners.get('click')?.({});
  const shorter = (): void => void row.platformShorter.listeners.get('click')?.({});
  return { s, row, render, pick, longer, shorter, history };
}

const ids = (layout: Layout, id = NORTHFIELD): string[] => must(stationRun(layout, must(stationsOf(layout).find((st) => st.id === id)))).map((p) => p.id);
const cols = (layout: Layout): number[] => must(stationRun(layout, must(stationsOf(layout).find((st) => st.id === NORTHFIELD)))).map((p) => p.col);

describe('platform length on a real screen, made in code', () => {
  it('step 1: with Northfield picked the row says Platform: 8 squares', () => {
    const e = editor();
    e.render();
    expect(e.row.platformLength.textContent).toBe('');
    e.pick();
    expect(e.s.selected).toBe(NORTHFIELD);
    expect(e.row.platformLength.textContent).toBe('Platform: 8 squares');
    expect(e.row.platformShorter.disabled).toBe(false);
    expect(e.row.platformLonger.disabled).toBe(false);
  });

  it('steps 2 and 3: Longer grows one end, then the other, and the drawn platform is that long', () => {
    const e = editor();
    e.pick();
    const original = ids(e.s.draft);
    const firstCols = cols(e.s.draft);
    e.longer();
    expect(ids(e.s.draft)).toHaveLength(9);
    expect(original.every((id) => ids(e.s.draft).includes(id))).toBe(true);
    expect(Math.max(...cols(e.s.draft))).toBe(Math.max(...firstCols) + 1);
    expect(e.row.platformLength.textContent).toBe('Platform: 9 squares');
    e.longer();
    expect(ids(e.s.draft)).toHaveLength(10);
    expect(Math.min(...cols(e.s.draft))).toBe(Math.min(...firstCols) - 1);
    expect(e.row.platformLength.textContent).toBe('Platform: 10 squares');
    const stations = buildStations(e.s.draft, { yardIds });
    const platform = must(stations.getObjectByName(NORTHFIELD)?.getObjectByName('platform')) as Mesh<BoxGeometry>;
    expect(platform.geometry.parameters.width).toBe(10);
  });

  it('step 4: two Shorters put the platform back on the original eight squares', () => {
    const e = editor();
    e.pick();
    const original = ids(e.s.draft);
    e.longer();
    e.longer();
    e.shorter();
    e.shorter();
    expect(ids(e.s.draft).sort()).toEqual([...original].sort());
    expect(e.row.platformLength.textContent).toBe('Platform: 8 squares');
  });

  it('step 5: Shorter greys out at three squares and Longer at the whole stretch', () => {
    const e = editor();
    e.pick();
    for (let i = 0; i < 5; i++) e.shorter();
    expect(ids(e.s.draft)).toHaveLength(3);
    expect(e.row.platformShorter.disabled).toBe(true);
    expect(e.row.platformLonger.disabled).toBe(false);
    const before = e.s.history.past.length;
    e.shorter();
    expect(e.s.history.past.length).toBe(before);
    for (let i = 0; i < 100 && !e.row.platformLonger.disabled; i++) e.longer();
    expect(e.row.platformLonger.disabled).toBe(true);
    expect(e.row.platformShorter.disabled).toBe(false);
  });

  it('step 5: at three squares the shelter, benches, lamps and sign still stand on the drawn platform', () => {
    const e = editor();
    e.pick();
    for (let i = 0; i < 5; i++) e.shorter();
    expect(ids(e.s.draft)).toHaveLength(3);
    const stations = buildStations(e.s.draft, { yardIds });
    stations.updateMatrixWorld(true);
    const holder = must(stations.getObjectByName(NORTHFIELD));
    const platform = must(holder.getObjectByName('platform')) as Mesh<BoxGeometry>;
    expect(platform.geometry.parameters.width).toBe(3);
    const deck = new Box3().setFromObject(platform);
    const along = 'x'; // Northfield runs west-east, along the columns.
    for (const name of ['canopy', 'bench-1', 'bench-2', 'lamp-1', 'lamp-2', 'sign']) {
      const part = must(holder.getObjectByName(name));
      const box = new Box3().setFromObject(part);
      expect(box.min[along], name).toBeGreaterThanOrEqual(deck.min[along] - 1e-6);
      expect(box.max[along], name).toBeLessThanOrEqual(deck.max[along] + 1e-6);
    }
  });

  it('step 6: Undo steps each press back and Redo brings it again', () => {
    const e = editor();
    e.pick();
    e.longer();
    e.longer();
    expect(e.s.history.past).toHaveLength(2);
    e.history('undo');
    expect(ids(e.s.draft)).toHaveLength(9);
    e.history('undo');
    expect(ids(e.s.draft)).toHaveLength(8);
    expect(e.row.platformLength.textContent).toBe('Platform: 8 squares');
    e.history('redo');
    expect(ids(e.s.draft)).toHaveLength(9);
  });

  it('the saved layout loads again with the new length', () => {
    const e = editor();
    e.pick();
    e.longer();
    e.longer();
    const decoded = decodeSavedLayout(encodeSavedLayout(e.s.draft));
    expect(decoded.kind).toBe('layout');
    if (decoded.kind !== 'layout') return;
    expect(ids(decoded.layout)).toHaveLength(10);
    expect(ids(decoded.layout).sort()).toEqual([...ids(e.s.draft)].sort());
  });

  it('a platform grown onto a road square is kept and listed, and Done editing follows the checker', () => {
    const e = editor();
    e.pick();
    for (let i = 0; i < 100 && !e.row.platformLonger.disabled; i++) e.longer();
    const check = checkLayout(e.s.draft);
    expect(canLeaveEditing(check)).toBe(check.issues.length === 0 && check.startable);
    expect(ids(e.s.draft).length).toBeGreaterThan(8);
    expect(check.issues.some((i) => i.code === 'road-on-platform' || i.code.startsWith('station-'))).toBe(true);
  });

  it('with no station picked both buttons are greyed out and a press does nothing', () => {
    const e = editor();
    e.render();
    expect(e.row.platformShorter.disabled).toBe(true);
    expect(e.row.platformLonger.disabled).toBe(true);
    e.longer();
    expect(e.s.history.past).toHaveLength(0);
  });
});
