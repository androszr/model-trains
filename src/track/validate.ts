import { MAX_HILL_HEIGHT, MIN_HILL_HEIGHT, MIN_HILL_WIDTH_CELLS } from './constants';
import { roadConnected, traceLoops, traceSiding } from './connectivity';
import { orderedTunnelSpan, tunnelAxis } from './hill';
import { allPortsOf, cellKey, headingStep, isPieceKind, isRoadKind, isRotation, isTurnout, oppositeHeading, portsOf } from './pieces';
import { orderRun } from './stations';
import type { CellRect, Heading, Layout, LayoutIssue, RoadPiece, TrackPiece } from './types';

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
  // Optional: absent means no hill. Anything else present is read, never trusted.
  const hill = root.hill === undefined ? undefined : asRecord(root.hill);

  // Ids share one namespace: scenery and structures are named by id in the scene.
  const seenIds = new Set<string>();
  const reported = new Set<string>();
  for (const item of [...pieces, ...road, ...scenery, ...structures, ...(hill ? [hill] : [])]) {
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
      for (const port of allPortsOf(piece)) {
        const step = headingStep(port);
        const col = piece.col + step.dcol;
        const row = piece.row + step.drow;
        const back = oppositeHeading(port);
        const neighbours = inBoard(col, row) ? (cells.get(cellKey(col, row)) ?? []) : [];
        const joined = neighbours.some((other) => readable.has(other) && allPortsOf(other).includes(back));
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

  // Turnouts: the through route must form one closed main line, every branch
  // must leave it and rejoin it at another turnout, and nothing may be left over.
  const turnouts = placed.filter((piece) => isTurnout(piece.kind));
  if (boardOk && turnouts.length > 0) {
    // Traced over the pieces read above, so ids are the same strings everywhere
    // and a piece already refused (off the board, unreadable) plays no part.
    const soundTrack: Layout = { ...layout, pieces: placed };
    const loops = traceLoops(soundTrack);
    const onLoop = new Map<string, number>();
    loops.forEach((ids, index) => ids.forEach((id) => onLoop.set(id, index)));
    const mainIndexes = new Set(turnouts.map((t) => onLoop.get(t.id)).filter((i): i is number => i !== undefined));
    const firstTurnout = turnouts[0] as TrackPiece;
    const mainLoop = mainIndexes.size === 1 ? [...mainIndexes][0] : undefined;
    const square = (piece: TrackPiece): string => `column ${piece.col}, row ${piece.row}`;

    for (const turnout of turnouts) {
      if (!onLoop.has(turnout.id)) {
        issues.push({
          code: 'main-route',
          id: turnout.id,
          message: `Turnout "${turnout.id}" at ${square(turnout)} is not on the main line: its straight-through route does not join a closed loop.`,
        });
      }
    }
    if (mainIndexes.size > 1) {
      issues.push({
        code: 'main-route',
        id: firstTurnout.id,
        message: `The turnouts lie on ${mainIndexes.size} separate loops; the main line must be one closed loop.`,
      });
    }

    const covered = new Set<string>(mainLoop === undefined ? [] : (loops[mainLoop] ?? []));
    // Whether the main line's travel order meets each of its turnouts toe first.
    // A siding between two turnouts met the same way round would turn a train back the way it came.
    const toeFirst = new Map<string, boolean>();
    const mainIds = mainLoop === undefined ? [] : (loops[mainLoop] ?? []);
    mainIds.forEach((id, index) => {
      const here = placed.find((p) => p.id === id);
      const before = placed.find((p) => p.id === mainIds[(index - 1 + mainIds.length) % mainIds.length]);
      if (!here || !before || !isTurnout(here.kind)) return;
      const [toe] = portsOf(here);
      const step = headingStep(toe);
      toeFirst.set(id, here.col + step.dcol === before.col && here.row + step.drow === before.row);
    });
    const reversing = new Set<string>();
    for (const turnout of turnouts) {
      const siding = traceSiding(soundTrack, turnout.id);
      if (mainLoop !== undefined && onLoop.get(turnout.id) === mainLoop) siding.pieceIds.forEach((id) => covered.add(id));
      const other = siding.endId === undefined ? undefined : placed.find((p) => p.id === siding.endId);
      const where = `Turnout "${turnout.id}" at ${square(turnout)}`;
      if (siding.end === 'self') {
        issues.push({ code: 'siding', id: turnout.id, message: `${where} has a branch that comes back into the same turnout.` });
      } else if (siding.end === 'repeat') {
        issues.push({ code: 'siding', id: turnout.id, message: `${where} has a branch that runs into a piece it has already passed.` });
      } else if (siding.end === 'main-port') {
        issues.push({
          code: 'siding',
          id: turnout.id,
          message: `${where} has a branch that joins turnout "${siding.endId}" on its main line instead of its branch.`,
        });
      } else if (siding.end === 'rejoins' && other && mainLoop !== undefined && onLoop.get(other.id) !== mainLoop) {
        issues.push({
          code: 'siding',
          id: turnout.id,
          message: `${where} has a branch that ends at turnout "${other.id}", which is not on the main line.`,
        });
      } else if (
        siding.end === 'rejoins' &&
        other &&
        toeFirst.has(turnout.id) &&
        toeFirst.get(turnout.id) === toeFirst.get(other.id) &&
        !reversing.has(other.id)
      ) {
        reversing.add(turnout.id);
        issues.push({
          code: 'siding',
          id: turnout.id,
          message: `${where} and turnout "${other.id}" face the same way round the main line, so a train taking the branch between them would come back the way it came.`,
        });
      }
    }
    if (mainLoop !== undefined) {
      for (const piece of placed) {
        // A piece sharing its square is already reported as an overlap; once is enough.
        const shared = (cells.get(cellKey(piece.col, piece.row))?.length ?? 0) > 1;
        if (!covered.has(piece.id) && !shared) {
          issues.push({
            code: 'stray-piece',
            id: piece.id,
            message: `Track piece "${piece.id}" at ${square(piece)} is on neither the main line nor a branch.`,
          });
        }
      }
    }
  }

  // Road pieces: on the board, one per square, and on the track only where a
  // straight road crosses a straight track at right angles (a level crossing).
  const roadCells = new Map<string, string>();
  const soundRoad: { id: string; col: number; row: number }[] = [];
  const soundPieces: RoadPiece[] = [];
  // A piece on a board square whose kind or turn cannot be read, or two pieces
  // on one square, leave the road's shape unknown there: a gap check would
  // blame the sound pieces beyond it for that one mistake.
  let roadShapeUnknown = false;
  for (const piece of road) {
    const id = String(piece.id);
    const kind = piece.kind;
    const rotation = piece.rotation;
    const kindOk = isRoadKind(kind);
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
      roadShapeUnknown = true;
      issues.push({
        code: 'road-overlap',
        id,
        message: `Road pieces "${first}" and "${id}" are both on column ${col}, row ${row}.`,
      });
    } else {
      roadCells.set(key, id);
      if (kindOk && rotationOk) {
        soundRoad.push({ id, col, row });
        soundPieces.push({ id, kind, col, row, rotation, sidewalks: piece.sidewalks === true });
      } else {
        roadShapeUnknown = true;
      }
    }
    if (occupied.has(key) && kindOk && rotationOk) {
      const track = cells.get(key) ?? [];
      // Straight rotations 0/2 run W–E and 1/3 run N–S, so perpendicular is an
      // odd difference; a negative remainder is still non-zero.
      const crossing =
        kind === 'straight' &&
        piece.sidewalks !== true &&
        track.length > 0 &&
        track.every((other) => other.kind === 'straight' && (rotation - other.rotation) % 2 !== 0);
      if (!crossing) {
        issues.push({
          code: 'road-on-track',
          id,
          message: `Road piece "${id}" at column ${col}, row ${row} lies on the track; a road may only cross a straight piece of track at right angles, and carries no sidewalks there.`,
        });
      }
    }
  }

  // The road must hang together: a car drives it from its open end, and a
  // piece the drive never reaches is a gap in the road, not a road.
  if (boardOk && !roadShapeUnknown && soundRoad.length > 0) {
    const reached = new Set(roadConnected({ ...layout, road: soundPieces }));
    for (const piece of soundRoad) {
      if (!reached.has(piece.id)) {
        issues.push({
          code: 'road-disconnected',
          id: piece.id,
          message: `Road piece "${piece.id}" at column ${piece.col}, row ${piece.row} is cut off from the rest of the road: no walk along the road from its end reaches it.`,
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

  // Platform squares of every station that could be laid out: the road may not run across them, and the hill's check reads them too.
  const platformCells = new Map<string, string>();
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
      platformCells.set(key, id);
      const roadId = roadCells.get(key);
      if (roadId !== undefined) {
        issues.push({
          code: 'road-on-platform',
          id: roadId,
          message: `Road piece "${roadId}" at column ${col}, row ${row} runs across the platform of station "${id}".`,
        });
      }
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

  if (hill) {
    issues.push(...validateHill(hill, { placed, cells, scenery, roadCells, platformCells, boardOk, inBoard }));
  }

  return issues;
}

/** What the hill rules read from the rest of the layout, already checked. */
interface HillContext {
  placed: readonly TrackPiece[];
  cells: ReadonlyMap<string, readonly TrackPiece[]>;
  scenery: readonly Record<string, unknown>[];
  /** Road squares, each with the id of the road piece on it. */
  roadCells: ReadonlyMap<string, string>;
  /** Station platform squares, each with the id of its station. */
  platformCells: ReadonlyMap<string, string>;
  boardOk: boolean;
  inBoard: (col: number, row: number) => boolean;
}

/** The hill rules. Reads `hill` through `asRecord`/`asArray`; never throws. */
function validateHill(hill: Record<string, unknown>, context: HillContext): LayoutIssue[] {
  const { placed, cells, scenery, roadCells, platformCells, boardOk, inBoard } = context;
  const issues: LayoutIssue[] = [];
  const id = String(hill.id);
  const fp = asRecord(hill.footprint);

  // hill-footprint: whole squares, a positive size, and every square on the board.
  let footprint: CellRect | null = null;
  if (isWholeNumber(fp.col) && isWholeNumber(fp.row) && isPositiveInteger(fp.cols) && isPositiveInteger(fp.rows)) {
    const rect: CellRect = { col: fp.col, row: fp.row, cols: fp.cols, rows: fp.rows };
    const onBoard = inBoard(rect.col, rect.row) && inBoard(rect.col + rect.cols - 1, rect.row + rect.rows - 1);
    if (boardOk && !onBoard) {
      issues.push({ code: 'hill-footprint', id, message: `The hill "${id}" sticks out past the edge of the table.` });
    } else if (boardOk) {
      footprint = rect;
    }
  } else {
    issues.push({
      code: 'hill-footprint',
      id,
      message: `The hill "${id}" must cover a whole number of squares, at least 1 × 1, starting on a whole square.`,
    });
  }
  const inFootprint = (col: number, row: number): boolean =>
    footprint !== null &&
    col >= footprint.col &&
    row >= footprint.row &&
    col < footprint.col + footprint.cols &&
    row < footprint.row + footprint.rows;

  // hill-height: a finite number within the allowed range.
  const height = hill.height;
  if (typeof height !== 'number' || !Number.isFinite(height) || height < MIN_HILL_HEIGHT || height > MAX_HILL_HEIGHT) {
    issues.push({
      code: 'hill-height',
      id,
      message: `The hill "${id}" is ${describe(height)} tall; it must be between ${MIN_HILL_HEIGHT} and ${MAX_HILL_HEIGHT}.`,
    });
  }

  // tunnel-span: one unbroken straight run, down the hill's middle, exactly as long as the hill.
  const rawIds = asArray(asRecord(hill.tunnel).pieceIds);
  const ids = rawIds.filter((value): value is string => typeof value === 'string');
  const idsOk = rawIds.length > 0 && ids.length === rawIds.length;
  const span = idsOk ? orderedTunnelSpan(placed, ids) : null;
  if (!span) {
    issues.push({
      code: 'tunnel-span',
      id,
      message: `The tunnel through the hill "${id}" must be one unbroken run of straight track.`,
    });
  } else if (footprint) {
    const axis = tunnelAxis(span);
    const across = axis === 'ns' ? footprint.cols : footprint.rows;
    const along = axis === 'ns' ? footprint.rows : footprint.cols;
    const middle = axis === 'ns' ? footprint.col + (across - 1) / 2 : footprint.row + (across - 1) / 2;
    if (across < MIN_HILL_WIDTH_CELLS) {
      issues.push({
        code: 'hill-footprint',
        id,
        message: `The hill "${id}" must be at least ${MIN_HILL_WIDTH_CELLS} squares wide across its tunnel so the tunnel mouths fit; it is ${across}.`,
      });
    }
    const centred =
      across % 2 === 1 &&
      span.every((p) => inFootprint(p.col, p.row) && (axis === 'ns' ? p.col : p.row) === middle);
    if (!centred) {
      issues.push({
        code: 'tunnel-span',
        id,
        message: `The tunnel through the hill "${id}" must run down the middle of the hill, inside it.`,
      });
    }
    if (span.length !== along) {
      issues.push({ code: 'tunnel-span', id, message: `The hill "${id}" must start and end where its tunnel does.` });
    }
  }
  if (!footprint) return issues;

  // Buried track: only meaningful once the tunnel's own list could be read.
  const inSpan = new Set(ids);
  for (const inCell of idsOk ? cells.values() : []) {
    for (const piece of inCell) {
      if (!inFootprint(piece.col, piece.row) || inSpan.has(piece.id)) continue;
      issues.push({
        code: 'tunnel-span',
        id: piece.id,
        message: `Track piece "${piece.id}" is buried under the hill "${id}" but is not part of its tunnel.`,
      });
    }
  }

  // scenery-under-hill: nothing stands where the hill does.
  for (const item of scenery) {
    const { col, row } = item;
    if (isWholeNumber(col) && isWholeNumber(row) && inFootprint(col, row)) {
      const itemId = String(item.id);
      issues.push({
        code: 'scenery-under-hill',
        id: itemId,
        message: `Scenery item "${itemId}" stands under the hill "${id}" at column ${col}, row ${row}.`,
      });
    }
  }

  // Nor does a road or a station platform run under it.
  for (let col = footprint.col; col < footprint.col + footprint.cols; col += 1) {
    for (let row = footprint.row; row < footprint.row + footprint.rows; row += 1) {
      const key = cellKey(col, row);
      const roadId = roadCells.get(key);
      if (roadId !== undefined) {
        issues.push({
          code: 'road-under-hill',
          id: roadId,
          message: `Road piece "${roadId}" runs under the hill "${id}" at column ${col}, row ${row}.`,
        });
      }
      const stationId = platformCells.get(key);
      if (stationId !== undefined) {
        issues.push({
          code: 'station-under-hill',
          id: stationId,
          message: `Station "${stationId}" has its platform under the hill "${id}" at column ${col}, row ${row}.`,
        });
      }
    }
  }
  return issues;
}
