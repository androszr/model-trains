import { cellKey, headingStep, isPieceKind, isRotation, oppositeHeading, portsOf } from './pieces';
import { orderRun } from './stations';
import type { Heading, Layout, LayoutIssue, TrackPiece } from './types';

function isHeading(value: unknown): value is Heading {
  return value === 'N' || value === 'E' || value === 'S' || value === 'W';
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function isWholeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

function describe(value: unknown): string {
  return typeof value === 'string' ? `"${value}"` : String(value);
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? (value as unknown[]) : [];
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

/**
 * Checks a layout before it is drawn and reports every problem it finds, in
 * words. Returns `[]` for a sound layout. Never throws: the same function will
 * later read layouts that came from storage, so nothing about the input is
 * trusted — not even what the types promise.
 */
export function validateLayout(layout: Layout): LayoutIssue[] {
  const issues: LayoutIssue[] = [];
  const root = asRecord(layout);
  const board = asRecord(root.board);
  const cols = board.cols;
  const rows = board.rows;
  const boardOk = isPositiveInteger(cols) && isPositiveInteger(rows);
  if (!boardOk) {
    issues.push({
      code: 'board-size',
      message: `The board must be a whole number of squares wide and deep, at least 1 each (it is ${describe(cols)} × ${describe(rows)}).`,
    });
  }
  const inBoard = (col: number, row: number): boolean =>
    boardOk && col >= 0 && row >= 0 && col < cols && row < rows;

  const pieces = asArray(root.pieces).map(asRecord);
  const scenery = asArray(root.scenery).map(asRecord);
  const structures = asArray(root.structures).map(asRecord);
  // Optional: a layout stored before roads existed has no `road` key.
  const road = asArray(root.road).map(asRecord);

  // Ids share one namespace: scenery and structures are named by id in the scene.
  const seenIds = new Set<string>();
  const reported = new Set<string>();
  for (const item of [...pieces, ...road, ...scenery, ...structures]) {
    const id = String(item.id);
    if (seenIds.has(id) && !reported.has(id)) {
      reported.add(id);
      issues.push({ code: 'duplicate-id', id, message: `More than one item is called "${id}".` });
    }
    seenIds.add(id);
  }

  // Pieces whose shape is known and that sit on a whole square of the board.
  const placed: TrackPiece[] = [];
  const cells = new Map<string, TrackPiece[]>();
  const occupied = new Set<string>();

  for (const piece of pieces) {
    const id = String(piece.id);
    const kind = piece.kind;
    const rotation = piece.rotation;
    const kindOk = isPieceKind(kind);
    const rotationOk = isRotation(rotation);
    if (!kindOk) {
      issues.push({ code: 'unknown-kind', id, message: `Track piece "${id}" is of an unknown kind ${describe(kind)}.` });
    }
    if (!rotationOk) {
      issues.push({
        code: 'bad-rotation',
        id,
        message: `Track piece "${id}" has rotation ${describe(rotation)}; it must be 0, 1, 2 or 3 quarter-turns.`,
      });
    }
    const { col, row } = piece;
    if (!isWholeNumber(col) || !isWholeNumber(row)) {
      issues.push({
        code: 'out-of-bounds',
        id,
        message: `Track piece "${id}" is not on a whole square (column ${describe(col)}, row ${describe(row)}).`,
      });
      continue;
    }
    occupied.add(cellKey(col, row));
    if (boardOk && !inBoard(col, row)) {
      issues.push({
        code: 'out-of-bounds',
        id,
        message: `Track piece "${id}" at column ${col}, row ${row} is off the board.`,
      });
      continue;
    }
    const key = cellKey(col, row);
    const inCell = cells.get(key) ?? [];
    if (inCell.length > 0) {
      const first = inCell[0];
      issues.push({
        code: 'overlap',
        id,
        message: `Track pieces "${first ? first.id : '?'}" and "${id}" are both on column ${col}, row ${row}.`,
      });
    }
    if (kindOk && rotationOk) {
      const sound: TrackPiece = { id, kind, col, row, rotation };
      inCell.push(sound);
      placed.push(sound);
    } else {
      // An unreadable piece still fills its square for the overlap check.
      inCell.push({ id, kind: 'straight', col, row, rotation: 0 });
    }
    cells.set(key, inCell);
  }

  if (boardOk) {
    const readable = new Set(placed);
    for (const piece of placed) {
      for (const port of portsOf(piece)) {
        const step = headingStep(port);
        const col = piece.col + step.dcol;
        const row = piece.row + step.drow;
        const back = oppositeHeading(port);
        const neighbours = inBoard(col, row) ? (cells.get(cellKey(col, row)) ?? []) : [];
        const joined = neighbours.some((other) => readable.has(other) && portsOf(other).includes(back));
        if (!joined) {
          const why = !inBoard(col, row)
            ? 'runs off the edge of the board'
            : neighbours.length === 0
              ? 'leads to an empty square'
              : 'meets a piece that does not connect back';
          issues.push({
            code: 'dangling-port',
            id: piece.id,
            message: `Track piece "${piece.id}" has a loose end on its ${port} side: it ${why}.`,
          });
        }
      }
    }
  }

  // Road pieces: on the board, one per square, and on the track only where a
  // straight road crosses a straight track at right angles (a level crossing).
  const roadCells = new Map<string, string>();
  for (const piece of road) {
    const id = String(piece.id);
    const kind = piece.kind;
    const rotation = piece.rotation;
    const kindOk = isPieceKind(kind);
    const rotationOk = isRotation(rotation);
    if (!kindOk) {
      issues.push({ code: 'unknown-kind', id, message: `Road piece "${id}" is of an unknown kind ${describe(kind)}.` });
    }
    if (!rotationOk) {
      issues.push({
        code: 'bad-rotation',
        id,
        message: `Road piece "${id}" has rotation ${describe(rotation)}; it must be 0, 1, 2 or 3 quarter-turns.`,
      });
    }
    const { col, row } = piece;
    if (!isWholeNumber(col) || !isWholeNumber(row)) {
      issues.push({
        code: 'road-out-of-bounds',
        id,
        message: `Road piece "${id}" is not on a whole square (column ${describe(col)}, row ${describe(row)}).`,
      });
      continue;
    }
    if (boardOk && !inBoard(col, row)) {
      issues.push({
        code: 'road-out-of-bounds',
        id,
        message: `Road piece "${id}" at column ${col}, row ${row} is off the board.`,
      });
      continue;
    }
    const key = cellKey(col, row);
    const first = roadCells.get(key);
    if (first !== undefined) {
      issues.push({
        code: 'road-overlap',
        id,
        message: `Road pieces "${first}" and "${id}" are both on column ${col}, row ${row}.`,
      });
    } else {
      roadCells.set(key, id);
    }
    if (occupied.has(key) && kindOk && rotationOk) {
      const track = cells.get(key) ?? [];
      // Straight rotations 0/2 run W–E and 1/3 run N–S, so perpendicular is an
      // odd difference; a negative remainder is still non-zero.
      const crossing =
        kind === 'straight' &&
        track.length > 0 &&
        track.every((other) => other.kind === 'straight' && (rotation - other.rotation) % 2 !== 0);
      if (!crossing) {
        issues.push({
          code: 'road-on-track',
          id,
          message: `Road piece "${id}" at column ${col}, row ${row} lies on the track; a road may only cross a straight piece of track at right angles.`,
        });
      }
    }
  }

  const sceneryCells = new Map<string, { id: string; kind: string }>();
  for (const item of scenery) {
    const id = String(item.id);
    if (item.kind !== 'tree' && item.kind !== 'building') {
      issues.push({ code: 'unknown-kind', id, message: `Scenery item "${id}" is of an unknown kind ${describe(item.kind)}.` });
    }
    const { col, row } = item;
    if (!isWholeNumber(col) || !isWholeNumber(row)) {
      issues.push({
        code: 'scenery-out-of-bounds',
        id,
        message: `Scenery item "${id}" is not on a whole square (column ${describe(col)}, row ${describe(row)}).`,
      });
      continue;
    }
    if (boardOk && !inBoard(col, row)) {
      issues.push({
        code: 'scenery-out-of-bounds',
        id,
        message: `Scenery item "${id}" at column ${col}, row ${row} is off the board.`,
      });
      continue;
    }
    sceneryCells.set(cellKey(col, row), { id, kind: String(item.kind) });
    if (occupied.has(cellKey(col, row))) {
      issues.push({
        code: 'scenery-on-track',
        id,
        message: `Scenery item "${id}" stands on the track at column ${col}, row ${row}.`,
      });
    }
    if (roadCells.has(cellKey(col, row))) {
      issues.push({
        code: 'scenery-on-road',
        id,
        message: `Scenery item "${id}" stands on the road at column ${col}, row ${row}.`,
      });
    }
  }

  for (const structure of structures) {
    const id = String(structure.id);
    if (structure.kind !== 'station') {
      issues.push({ code: 'unknown-kind', id, message: `Structure "${id}" is of an unknown kind ${describe(structure.kind)}.` });
      continue;
    }
    const pieceIds = asArray(structure.pieceIds);
    const run: TrackPiece[] = [];
    let piecesOk = true;
    for (const pieceId of pieceIds) {
      const piece = placed.find((p) => p.id === pieceId);
      if (!piece || piece.kind !== 'straight') {
        piecesOk = false;
        issues.push({
          code: 'station-piece',
          id,
          message: `Station "${id}" names track piece ${describe(pieceId)} which is missing or not a straight.`,
        });
      } else {
        run.push(piece);
      }
    }
    if (!piecesOk) continue;
    const ordered = orderRun(run);
    if (!ordered) {
      issues.push({ code: 'station-run', id, message: `Station "${id}" must stand beside one unbroken straight run.` });
      continue;
    }
    const side = structure.side;
    const first = ordered[0];
    if (!isHeading(side)) {
      issues.push({
        code: 'station-run',
        id,
        message: `Station "${id}" has no valid platform side (N, E, S or W); its side is ${describe(side)}.`,
      });
      continue;
    }
    if (first && portsOf(first).includes(side)) {
      issues.push({ code: 'station-run', id, message: `Station "${id}" has its platform along the track instead of beside it.` });
      continue;
    }
    const step = headingStep(side);
    for (const piece of ordered) {
      const col = piece.col + step.dcol;
      const row = piece.row + step.drow;
      const key = cellKey(col, row);
      const sceneryItem = sceneryCells.get(key);
      if (boardOk && !inBoard(col, row)) {
        issues.push({
          code: 'station-out-of-bounds',
          id,
          message: `Station "${id}" has its platform at column ${col}, row ${row}, which is off the board.`,
        });
      } else if (occupied.has(key)) {
        issues.push({
          code: 'station-on-track',
          id,
          message: `Station "${id}" has its platform on the track at column ${col}, row ${row}.`,
        });
      } else if (sceneryItem) {
        issues.push({
          code: 'station-on-scenery',
          id,
          message: `Station "${id}" has its platform on ${sceneryItem.kind} "${sceneryItem.id}" at column ${col}, row ${row}.`,
        });
      }
    }
  }

  return issues;
}
