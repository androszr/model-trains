// Block letters as data: each character is a 7-row, 5-column grid of dots, `X` lit and `.` dark.
// Pure maths and tables only — nothing here knows about drawing (no renderer import).
export const GLYPH_COLUMNS = 5;
export const GLYPH_ROWS = 7;
/** Dark columns between two neighbouring characters. */
export const GLYPH_GAP = 1;

export const BLANK_GLYPH: readonly string[] = ['.....', '.....', '.....', '.....', '.....', '.....', '.....'];

export const GLYPHS: Readonly<Record<string, readonly string[]>> = {
  A: ['.XXX.', 'X...X', 'X...X', 'XXXXX', 'X...X', 'X...X', 'X...X'],
  B: ['XXXX.', 'X...X', 'X...X', 'XXXX.', 'X...X', 'X...X', 'XXXX.'],
  C: ['.XXX.', 'X...X', 'X....', 'X....', 'X....', 'X...X', '.XXX.'],
  D: ['XXXX.', 'X...X', 'X...X', 'X...X', 'X...X', 'X...X', 'XXXX.'],
  E: ['XXXXX', 'X....', 'X....', 'XXXX.', 'X....', 'X....', 'XXXXX'],
  F: ['XXXXX', 'X....', 'X....', 'XXXX.', 'X....', 'X....', 'X....'],
  G: ['.XXX.', 'X...X', 'X....', 'X.XXX', 'X...X', 'X...X', '.XXXX'],
  H: ['X...X', 'X...X', 'X...X', 'XXXXX', 'X...X', 'X...X', 'X...X'],
  I: ['.XXX.', '..X..', '..X..', '..X..', '..X..', '..X..', '.XXX.'],
  J: ['..XXX', '...X.', '...X.', '...X.', '...X.', 'X..X.', '.XX..'],
  K: ['X...X', 'X..X.', 'X.X..', 'XX...', 'X.X..', 'X..X.', 'X...X'],
  L: ['X....', 'X....', 'X....', 'X....', 'X....', 'X....', 'XXXXX'],
  M: ['X...X', 'XX.XX', 'X.X.X', 'X.X.X', 'X...X', 'X...X', 'X...X'],
  N: ['X...X', 'XX..X', 'X.X.X', 'X..XX', 'X...X', 'X...X', 'X...X'],
  O: ['.XXX.', 'X...X', 'X...X', 'X...X', 'X...X', 'X...X', '.XXX.'],
  P: ['XXXX.', 'X...X', 'X...X', 'XXXX.', 'X....', 'X....', 'X....'],
  Q: ['.XXX.', 'X...X', 'X...X', 'X...X', 'X.X.X', 'X..X.', '.XX.X'],
  R: ['XXXX.', 'X...X', 'X...X', 'XXXX.', 'X.X..', 'X..X.', 'X...X'],
  S: ['.XXXX', 'X....', 'X....', '.XXX.', '....X', '....X', 'XXXX.'],
  T: ['XXXXX', '..X..', '..X..', '..X..', '..X..', '..X..', '..X..'],
  U: ['X...X', 'X...X', 'X...X', 'X...X', 'X...X', 'X...X', '.XXX.'],
  V: ['X...X', 'X...X', 'X...X', 'X...X', 'X...X', '.X.X.', '..X..'],
  W: ['X...X', 'X...X', 'X...X', 'X.X.X', 'X.X.X', 'XX.XX', 'X...X'],
  X: ['X...X', 'X...X', '.X.X.', '..X..', '.X.X.', 'X...X', 'X...X'],
  Y: ['X...X', 'X...X', '.X.X.', '..X..', '..X..', '..X..', '..X..'],
  Z: ['XXXXX', '....X', '...X.', '..X..', '.X...', 'X....', 'XXXXX'],
  '0': ['.XXX.', 'X...X', 'X..XX', 'X.X.X', 'XX..X', 'X...X', '.XXX.'],
  '1': ['..X..', '.XX..', '..X..', '..X..', '..X..', '..X..', '.XXX.'],
  '2': ['.XXX.', 'X...X', '....X', '...X.', '..X..', '.X...', 'XXXXX'],
  '3': ['XXXX.', '....X', '....X', '.XXX.', '....X', '....X', 'XXXX.'],
  '4': ['...X.', '..XX.', '.X.X.', 'X..X.', 'XXXXX', '...X.', '...X.'],
  '5': ['XXXXX', 'X....', 'XXXX.', '....X', '....X', 'X...X', '.XXX.'],
  '6': ['..XX.', '.X...', 'X....', 'XXXX.', 'X...X', 'X...X', '.XXX.'],
  '7': ['XXXXX', '....X', '...X.', '..X..', '.X...', '.X...', '.X...'],
  '8': ['.XXX.', 'X...X', 'X...X', '.XXX.', 'X...X', 'X...X', '.XXX.'],
  '9': ['.XXX.', 'X...X', 'X...X', '.XXXX', '....X', '...X.', '.XX..'],
  ' ': BLANK_GLYPH,
  '-': ['.....', '.....', '.....', 'XXXXX', '.....', '.....', '.....'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.XX..', '.XX..'],
  "'": ['..X..', '..X..', '.X...', '.....', '.....', '.....', '.....'],
  '&': ['.XX..', 'X..X.', 'X.X..', '.X...', 'X.X.X', 'X..X.', '.XX.X'],
};

/** The grid for one character, upper-cased; anything the table does not hold is blank. Never throws. */
export function glyphOf(ch: string): readonly string[] {
  const found = Object.hasOwn(GLYPHS, ch.toUpperCase()) ? GLYPHS[ch.toUpperCase()] : undefined;
  return found ?? BLANK_GLYPH;
}

export interface TextBox {
  width: number;
  height: number;
  margin: number;
}

/** A lit cell's centre, offset from the board's centre: x grows in the reading direction, y is up. */
export interface LitCell {
  x: number;
  y: number;
}

export interface TextLayout {
  /** The side of one cell. */
  cell: number;
  columns: number;
  cells: LitCell[];
}

/** Lay `text` out centred in `box`, shrunk so it sits inside the margin. */
export function layoutText(text: string, box: TextBox): TextLayout {
  const chars = Array.from(text);
  const n = chars.length;
  if (n === 0) return { cell: 0, columns: 0, cells: [] };
  const columns = n * GLYPH_COLUMNS + (n - 1) * GLYPH_GAP;
  const cell = Math.min((box.width - 2 * box.margin) / columns, (box.height - 2 * box.margin) / GLYPH_ROWS);
  const cells: LitCell[] = [];
  chars.forEach((ch, i) => {
    const glyph = glyphOf(ch);
    const left = i * (GLYPH_COLUMNS + GLYPH_GAP);
    glyph.forEach((row, r) => {
      for (let c = 0; c < GLYPH_COLUMNS; c++) {
        if (row[c] !== 'X') continue;
        cells.push({ x: (left + c + 0.5 - columns / 2) * cell, y: (GLYPH_ROWS / 2 - r - 0.5) * cell });
      }
    });
  });
  return { cell, columns, cells };
}
