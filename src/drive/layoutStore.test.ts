import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { encodeSavedLayout } from '../track/savedLayout';
import { circle, makeLayout } from '../track/testLayouts';
import { clearSavedLayout, loadSavedLayout, saveLayout, SAVED_LAYOUT_KEY } from './layoutStore';
import type { StorageLike } from './remembered';

function mapStorage(initial?: string): StorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>();
  if (initial !== undefined) map.set(SAVED_LAYOUT_KEY, initial);
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

const refuse = (): never => {
  throw new Error('blocked');
};

describe('the layout store', () => {
  it('saves a layout and loads the same one back', () => {
    const storage = mapStorage();
    expect(saveLayout(storage, sampleLayout)).toBe(true);
    const loaded = loadSavedLayout(storage);
    expect(loaded.kind).toBe('saved');
    if (loaded.kind === 'saved') expect(loaded.layout).toEqual(sampleLayout);
  });

  it('finds nothing in an empty store', () => {
    expect(loadSavedLayout(mapStorage())).toEqual({ kind: 'none' });
  });

  it('treats a storage whose getItem throws as empty', () => {
    expect(loadSavedLayout({ getItem: refuse, setItem: refuse, removeItem: refuse })).toEqual({ kind: 'none' });
  });

  it('reports false when setItem throws and stores nothing', () => {
    const storage = mapStorage();
    expect(saveLayout({ ...storage, setItem: refuse }, sampleLayout)).toBe(false);
    expect(storage.map.size).toBe(0);
  });

  it('writes nothing for a layout the checker rejects', () => {
    const storage = mapStorage();
    const dangling = makeLayout(circle(0, 0).slice(1));
    expect(saveLayout(storage, dangling)).toBe(false);
    expect(storage.map.has(SAVED_LAYOUT_KEY)).toBe(false);
  });

  it('ignores a stored layout the checker rejects and leaves it in storage', () => {
    const text = encodeSavedLayout(makeLayout(circle(0, 0).slice(1)));
    const storage = mapStorage(text);
    const loaded = loadSavedLayout(storage);
    expect(loaded.kind).toBe('ignored');
    if (loaded.kind === 'ignored') {
      expect(loaded.reason).toBe('invalid');
      expect(loaded.detail.length).toBeGreaterThan(0);
    }
    expect(storage.getItem(SAVED_LAYOUT_KEY)).toBe(text);
  });

  it('ignores a newer format and leaves the text untouched', () => {
    const text = JSON.stringify({ format: 2, layout: sampleLayout });
    const storage = mapStorage(text);
    expect(loadSavedLayout(storage)).toEqual({ kind: 'ignored', reason: 'newer', detail: 'format 2' });
    expect(storage.getItem(SAVED_LAYOUT_KEY)).toBe(text);
  });

  it('ignores garbage and leaves it in storage untouched', () => {
    const storage = mapStorage('garbage{');
    const loaded = loadSavedLayout(storage);
    expect(loaded).toMatchObject({ kind: 'ignored', reason: 'unreadable' });
    expect(storage.getItem(SAVED_LAYOUT_KEY)).toBe('garbage{');
  });

  it('clears the saved copy', () => {
    const storage = mapStorage();
    saveLayout(storage, sampleLayout);
    expect(clearSavedLayout(storage)).toBe(true);
    expect(loadSavedLayout(storage)).toEqual({ kind: 'none' });
  });

  it('reports false when removeItem throws', () => {
    expect(clearSavedLayout({ ...mapStorage(), removeItem: refuse })).toBe(false);
  });

  it('copes with no storage at all', () => {
    expect(loadSavedLayout(null)).toEqual({ kind: 'none' });
    expect(saveLayout(null, sampleLayout)).toBe(false);
    expect(clearSavedLayout(null)).toBe(false);
  });
});
