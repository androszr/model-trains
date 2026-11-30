import { describe, expect, it } from 'vitest';
import { BLANK_GLYPH, GLYPH_COLUMNS, GLYPH_ROWS, GLYPHS, glyphOf, layoutText } from './glyphs';

const BOX = { width: 0.5, height: 0.16, margin: 0.02 };
const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'];

describe('glyph table', () => {
  it('gives every entry seven rows of five X or . characters', () => {
    for (const [key, rows] of Object.entries(GLYPHS)) {
      expect(rows, key).toHaveLength(GLYPH_ROWS);
      for (const row of rows) expect(row, key).toMatch(new RegExp(`^[X.]{${GLYPH_COLUMNS}}$`));
    }
  });

  it('covers letters, digits, space and the four marks', () => {
    for (const ch of [...LETTERS, ' ', '-', '.', "'", '&']) expect(GLYPHS[ch], ch).toBeDefined();
    expect(Object.keys(GLYPHS).length).toBeGreaterThanOrEqual(41);
  });

  it('keeps every letter and digit distinct, and O apart from 0', () => {
    const shapes = LETTERS.map((ch) => (GLYPHS[ch] ?? []).join('/'));
    expect(new Set(shapes).size).toBe(LETTERS.length);
    expect(glyphOf('O')).not.toEqual(glyphOf('0'));
  });

  it('draws a space as the blank glyph', () => {
    expect(glyphOf(' ')).toEqual(BLANK_GLYPH);
  });

  it('reads a lower-case letter as its capital', () => {
    expect(glyphOf('n')).toEqual(glyphOf('N'));
  });

  it('gives unknown characters a blank without throwing', () => {
    for (const ch of ['ß', '€', '', 'constructor', '__proto__']) expect(glyphOf(ch)).toEqual(BLANK_GLYPH);
  });
});

describe('layoutText', () => {
  it('gives no cells for an empty name', () => {
    expect(layoutText('', BOX)).toEqual({ cell: 0, columns: 0, cells: [] });
  });

  it('keeps NORTHFIELD inside the margin', () => {
    const { cell, columns, cells } = layoutText('NORTHFIELD', BOX);
    const lit = [...'NORTHFIELD'].reduce((sum, ch) => sum + glyphOf(ch).join('').split('X').length - 1, 0);
    expect(columns).toBe(59);
    expect(cells).toHaveLength(lit);
    for (const c of cells) {
      expect(Math.abs(c.x) + cell / 2).toBeLessThanOrEqual(0.25 - 0.02 + 1e-9);
      expect(Math.abs(c.y) + cell / 2).toBeLessThanOrEqual(0.08 - 0.02 + 1e-9);
    }
  });

  it('shrinks a long name to fit', () => {
    const long = layoutText('A'.repeat(30), BOX);
    expect(long.cell).toBeLessThan(layoutText('AB', BOX).cell);
    for (const c of long.cells) expect(Math.abs(c.x) + long.cell / 2).toBeLessThanOrEqual(0.23 + 1e-9);
  });

  it('fills the height for a one-letter name', () => {
    expect(layoutText('A', BOX).cell).toBeCloseTo((0.16 - 0.04) / 7, 12);
  });

  it('centres the word on the board', () => {
    const { cell, cells } = layoutText('NN', BOX);
    const xs = cells.map((c) => c.x);
    const ys = cells.map((c) => c.y);
    expect(Math.min(...xs) - cell / 2).toBeCloseTo(-(Math.max(...xs) + cell / 2), 9);
    expect(Math.min(...ys) - cell / 2).toBeCloseTo(-(Math.max(...ys) + cell / 2), 9);
  });

  it('upper-cases, and draws an unknown character blank', () => {
    expect(layoutText('north field', BOX).cells).toEqual(layoutText('NORTH FIELD', BOX).cells);
    const blank = layoutText('ß', BOX);
    expect(blank.cells).toEqual([]);
    expect(blank.columns).toBe(5);
  });

  it('reads left to right: x grows with the column', () => {
    const { cells } = layoutText('II', BOX);
    expect(Math.max(...cells.map((c) => c.x))).toBeGreaterThan(0);
    expect(Math.min(...cells.map((c) => c.x))).toBeLessThan(0);
  });
});
