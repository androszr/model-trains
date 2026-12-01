import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import type { Layout } from '../track/types';
import { applyTool } from './edit';
import { canRedo, canUndo, createHistory, HISTORY_LIMIT, pushEdit, redo, resumeHistory, undo } from './history';

const named = (name: string): Layout => ({ ...sampleLayout, name });

describe('edit history', () => {
  it('starts with nothing to undo or redo and the given layout present', () => {
    const h = createHistory(sampleLayout);
    expect(canUndo(h)).toBe(false);
    expect(canRedo(h)).toBe(false);
    expect(h.present).toBe(sampleLayout);
  });

  it('pushing the same layout returns the very same history', () => {
    const h = createHistory(sampleLayout);
    expect(pushEdit(h, sampleLayout)).toBe(h);
  });

  it('pushing a new layout makes it present and keeps the old one as a step', () => {
    const next = named('a');
    const h = pushEdit(createHistory(sampleLayout), next);
    expect(canUndo(h)).toBe(true);
    expect(h.present).toBe(next);
    expect(h.past[0]).toBe(sampleLayout);
  });

  it('undo after one push restores the previous layout and enables redo', () => {
    const h = undo(pushEdit(createHistory(sampleLayout), named('a')));
    expect(h.present).toBe(sampleLayout);
    expect(canRedo(h)).toBe(true);
    expect(canUndo(h)).toBe(false);
  });

  it('redo returns to the pushed layout', () => {
    const next = named('a');
    const h = redo(undo(pushEdit(createHistory(sampleLayout), next)));
    expect(h.present).toBe(next);
    expect(canRedo(h)).toBe(false);
  });

  it('undo on an empty past returns the same object', () => {
    const h = createHistory(sampleLayout);
    expect(undo(h)).toBe(h);
  });

  it('redo on an empty future returns the same object', () => {
    const h = pushEdit(createHistory(sampleLayout), named('a'));
    expect(redo(h)).toBe(h);
  });

  it('a push after undo leaves canRedo false', () => {
    const h = pushEdit(undo(pushEdit(createHistory(sampleLayout), named('a'))), named('b'));
    expect(canRedo(h)).toBe(false);
    expect(h.future).toEqual([]);
  });

  it('101 pushes keep 100 steps and drop the oldest first', () => {
    const layouts = Array.from({ length: HISTORY_LIMIT + 1 }, (_, i) => named(`n${i}`));
    let h = createHistory(sampleLayout);
    for (const l of layouts) h = pushEdit(h, l);
    expect(h.past).toHaveLength(HISTORY_LIMIT);
    expect(h.past[0]).toBe(layouts[0]);
    expect(h.past[0]).not.toBe(sampleLayout);
  });

  it('101 pushes then 100 undos stop at the oldest step kept', () => {
    const layouts = Array.from({ length: HISTORY_LIMIT + 1 }, (_, i) => named(`n${i}`));
    let h = createHistory(sampleLayout);
    for (const l of layouts) h = pushEdit(h, l);
    for (let i = 0; i < HISTORY_LIMIT; i += 1) h = undo(h);
    expect(canUndo(h)).toBe(false);
    expect(h.present).toBe(layouts[0]);
  });

  it('a refused edit pushed records nothing', () => {
    const tree = sampleLayout.scenery.find((s) => s.kind === 'tree');
    expect(tree).toBeDefined();
    const result = applyTool(sampleLayout, 'straight', { col: tree?.col ?? 0, row: tree?.row ?? 0 });
    expect(result.layout).toBe(sampleLayout);
    const h = createHistory(sampleLayout);
    expect(pushEdit(h, result.layout)).toBe(h);
  });

  it('never writes into its input', () => {
    const h = pushEdit(createHistory(sampleLayout), named('a'));
    const before = structuredClone(h);
    undo(h);
    redo(h);
    pushEdit(h, named('b'));
    expect(h).toEqual(before);
    expect(sampleLayout.name).not.toBe('a');
  });

  it('a fresh app started on the edited layout keeps the history, so Undo stays lit', () => {
    const edited = named('a');
    const kept = pushEdit(createHistory(sampleLayout), edited);
    const resumed = resumeHistory(edited, kept);
    expect(resumed).toBe(kept);
    expect(canUndo(resumed)).toBe(true);
    expect(undo(resumed).present).toBe(sampleLayout);
  });

  it('a history that does not end on the layout, or none at all, starts empty', () => {
    const kept = pushEdit(createHistory(sampleLayout), named('a'));
    expect(canUndo(resumeHistory(named('other'), kept))).toBe(false);
    expect(canUndo(resumeHistory(sampleLayout))).toBe(false);
  });
});
