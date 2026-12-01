import type { Cell } from './geometry';
import { cellKey } from './pieces';
import { stationCells } from './stations';
import type { Layout, LayoutIssue, Station } from './types';

/** The plain text shown on the page when a layout cannot be drawn. */
export function formatIssues(issues: readonly LayoutIssue[]): string {
  if (issues.length === 0) return '';
  const summary =
    issues.length === 1
      ? 'The track layout has 1 problem and cannot be shown:'
      : `The track layout has ${issues.length} problems and cannot be shown:`;
  return [summary, ...issues.map((issue) => `- ${issue.message}`)].join('\n');
}

function isCell(item: unknown): item is Cell {
  if (typeof item !== 'object' || item === null) return false;
  const { col, row } = item as Partial<Cell>;
  return Number.isInteger(col) && Number.isInteger(row);
}

function listOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/**
 * The squares an issue is about, found by its `id`: a piece, road piece or
 * scenery item is its own square; a station is its pieces' squares and its
 * platform; the hill is its whole footprint. `[]` for an issue with no id or
 * an id nothing carries. Every field is read defensively — the list came from
 * a layout the checker had just distrusted — and it never throws.
 */
export function issueCells(layout: Layout, issue: LayoutIssue): Cell[] {
  const id = issue.id;
  if (id === undefined) return [];
  const found = new Map<string, Cell>();
  const add = (cell: unknown): void => {
    if (isCell(cell)) found.set(cellKey(cell.col, cell.row), { col: cell.col, row: cell.row });
  };
  const idOf = (item: unknown): unknown => (typeof item === 'object' && item !== null ? (item as { id?: unknown }).id : undefined);
  const pieces = listOf(layout.pieces);
  for (const item of [...pieces, ...listOf(layout.road), ...listOf(layout.scenery)]) if (idOf(item) === id) add(item);
  for (const station of listOf(layout.structures)) {
    if (idOf(station) !== id) continue;
    const named = listOf((station as Station).pieceIds);
    for (const piece of pieces) if (named.includes(idOf(piece))) add(piece);
    // `stationCells` is `[]` for a run it cannot read, so a broken station lights its pieces only.
    for (const cell of stationCells(layout, station as Station)) add(cell);
  }
  const hill = layout.hill;
  if (hill && typeof hill === 'object' && hill.id === id) {
    const { col, row, cols, rows } = hill.footprint ?? ({} as Partial<typeof hill.footprint>);
    if (Number.isInteger(col) && Number.isInteger(row) && Number.isInteger(cols) && Number.isInteger(rows)) {
      // Kept to the board, so a wild footprint cannot make this loop long.
      const lastRow = Math.min((row as number) + (rows as number), layout.board.rows);
      const lastCol = Math.min((col as number) + (cols as number), layout.board.cols);
      for (let r = Math.max(row as number, 0); r < lastRow; r++) {
        for (let c = Math.max(col as number, 0); c < lastCol; c++) add({ col: c, row: r });
      }
    }
  }
  return [...found.values()];
}
