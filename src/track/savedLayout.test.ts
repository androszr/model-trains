import { describe, expect, it, vi } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import {
  MAX_SAVED_LAYOUT_CHARS,
  SAVED_LAYOUT_FORMAT,
  coerceLayout,
  decodeSavedLayout,
  encodeSavedLayout,
} from './savedLayout';
import { circle, makeLayout, westHill } from './testLayouts';
import type { Layout } from './types';
import { validateLayout } from './validate';

function envelope(layout: unknown, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ format: 1, ...extra, layout });
}

function asLayout(text: string): Layout {
  const decoded = decodeSavedLayout(text);
  if (decoded.kind !== 'layout') throw new Error(`expected a layout, got ${decoded.kind}`);
  return decoded.layout;
}

describe('encodeSavedLayout and decodeSavedLayout', () => {
  it('round-trips the shipped layout exactly', () => {
    const decoded = decodeSavedLayout(encodeSavedLayout(sampleLayout));
    expect(decoded.kind).toBe('layout');
    if (decoded.kind === 'layout') {
      expect(decoded.layout).toEqual(sampleLayout);
      expect(decoded.base).toBeUndefined();
    }
  });

  it('round-trips the base it grew from', () => {
    const decoded = decodeSavedLayout(encodeSavedLayout(sampleLayout, 'junction'));
    expect(decoded.kind === 'layout' && decoded.base).toBe('junction');
  });

  it('reads null, undefined and empty text as nothing saved', () => {
    expect(decodeSavedLayout(null)).toEqual({ kind: 'none' });
    expect(decodeSavedLayout(undefined)).toEqual({ kind: 'none' });
    expect(decodeSavedLayout('')).toEqual({ kind: 'none' });
  });

  it('reports text that is not JSON as unreadable', () => {
    expect(decodeSavedLayout('{not json')).toEqual({ kind: 'unreadable', reason: 'not JSON' });
  });

  it('reports a root that is not an object as unreadable', () => {
    for (const text of ['[]', '"x"', '1', 'null']) {
      expect(decodeSavedLayout(text).kind).toBe('unreadable');
    }
  });

  it('refuses a note that is too large without parsing it', () => {
    const spy = vi.spyOn(JSON, 'parse');
    try {
      const decoded = decodeSavedLayout('x'.repeat(MAX_SAVED_LAYOUT_CHARS + 1));
      expect(decoded).toEqual({ kind: 'unreadable', reason: 'too large' });
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it('reports a missing or bad format as unreadable', () => {
    expect(decodeSavedLayout(JSON.stringify({ layout: sampleLayout })).kind).toBe('unreadable');
    expect(decodeSavedLayout(JSON.stringify({ format: 1.5, layout: sampleLayout })).kind).toBe('unreadable');
    expect(decodeSavedLayout(JSON.stringify({ format: '1', layout: sampleLayout })).kind).toBe('unreadable');
  });

  it('reports a newer format as newer, not as a layout', () => {
    expect(decodeSavedLayout(envelope(sampleLayout, { format: SAVED_LAYOUT_FORMAT + 1 }))).toEqual({
      kind: 'newer',
      format: 2,
    });
  });

  it('reports a newer layout version as newer', () => {
    const decoded = decodeSavedLayout(envelope({ ...sampleLayout, version: 2 }));
    expect(decoded.kind).toBe('newer');
  });

  it('reads an older note without roads, stations or hills as a layout without them', () => {
    const older = makeLayout(circle(0, 0));
    const layout = asLayout(envelope({ version: 1, name: older.name, board: older.board, pieces: older.pieces, scenery: [] }));
    expect(layout.road).toBeUndefined();
    expect(layout.structures).toBeUndefined();
    expect(layout.hill).toBeUndefined();
    expect(validateLayout(layout)).toEqual([]);
  });

  it('ignores keys a newer build added at every level', () => {
    const hill = westHill();
    const base = { ...sampleLayout, hill };
    const decorated = {
      ...base,
      signals: [{ id: 's' }],
      pieces: base.pieces.map((piece) => ({ ...piece, weathering: 3 })),
      hill: { ...hill, trees: 9 },
    };
    const layout = asLayout(envelope(decorated, { savedAt: 'yesterday' }));
    expect(layout).toEqual(base);
    expect(layout).not.toHaveProperty('signals');
  });

  it('never reads a proto key from the text', () => {
    const text = `{"format":1,"__proto__":{"polluted":1},"layout":${JSON.stringify({ ...sampleLayout })}}`;
    const decoded = decodeSavedLayout(text);
    expect(decoded.kind).toBe('layout');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    if (decoded.kind === 'layout') {
      expect(Object.getPrototypeOf(decoded.layout)).toBe(Object.prototype);
      expect((decoded.layout as unknown as Record<string, unknown>).polluted).toBeUndefined();
    }
    const nested = JSON.stringify({ format: 1, layout: { ...sampleLayout } }).replace('"version"', '"__proto__":{"polluted":2},"version"');
    decodeSavedLayout(nested);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('reports a field of the wrong type as unreadable', () => {
    const piece = sampleLayout.pieces[0];
    const bad: unknown[] = [
      { ...sampleLayout, pieces: [{ ...piece, col: '3' }, ...sampleLayout.pieces.slice(1)] },
      { ...sampleLayout, board: { cols: '40', rows: 24 } },
      { ...sampleLayout, pieces: {} },
      { ...sampleLayout, hill: { footprint: null } },
      { ...sampleLayout, name: 7 },
      { ...sampleLayout, scenery: [null] },
      { ...sampleLayout, structures: [{ id: 'a' }] },
    ];
    for (const layout of bad) {
      expect(decodeSavedLayout(envelope(layout))).toEqual({ kind: 'unreadable', reason: 'bad layout' });
    }
  });

  it('leaves meaning to the checker', () => {
    const odd = makeLayout([{ id: 'x', kind: 'bridge' as never, col: 0, row: 0, rotation: 0 }], 4, 4);
    const kindIssues = validateLayout(asLayout(envelope(odd)));
    expect(kindIssues.some((issue) => issue.code === 'unknown-kind')).toBe(true);
    const empty = { ...odd, board: { cols: 0, rows: 0 }, pieces: [] };
    const boardIssues = validateLayout(asLayout(envelope(empty)));
    expect(boardIssues.some((issue) => issue.code === 'board-size')).toBe(true);
  });

  it('drops a base that is not a short string but still reads the layout', () => {
    for (const base of [5, 'x'.repeat(65), null, {}]) {
      const decoded = decodeSavedLayout(envelope(sampleLayout, { base }));
      expect(decoded.kind).toBe('layout');
      expect(decoded.kind === 'layout' && decoded.base).toBeUndefined();
    }
  });

  it('writes the format first and no base key when none was given', () => {
    const text = encodeSavedLayout(sampleLayout);
    expect(text.startsWith('{"format":1,')).toBe(true);
    expect(JSON.parse(text)).not.toHaveProperty('base');
    expect(JSON.parse(encodeSavedLayout(sampleLayout, 'a'))).toHaveProperty('base', 'a');
  });

  it('coerceLayout returns a fresh object, never the parsed one', () => {
    const parsed = JSON.parse(JSON.stringify(sampleLayout)) as Layout;
    const layout = coerceLayout(parsed);
    expect(layout).toEqual(sampleLayout);
    expect(layout).not.toBe(parsed);
    expect(layout?.pieces).not.toBe(parsed.pieces);
  });
});
