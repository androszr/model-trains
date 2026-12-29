import { MAX_HILL_HEIGHT, MIN_HILL_HEIGHT, MIN_HILL_WIDTH_CELLS } from './constants';
import { roadConnected, trackNetworks } from './connectivity';
import { bridgeIssues } from './bridges';
import { gradeIssues, roadGradeIssues } from './grade';
import { orderedTunnelSpan, tunnelAxis } from './hill';
import { allPortsOf, cellKey, crossAtRightAngles, headingStep, isPieceKind, isRoadKind, isRotation, oppositeHeading, portsOf, roadPortsOf } from './pieces';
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
  // Optional and additive: absent means no street furniture.
  const furniture = asArray(root.furniture).map(asRecord);
  // Optional: absent means no hill. Anything else present is read, never trusted.
  const hill = root.hill === undefined ? undefined : asRecord(root.hill);

  // Ids share one namespace: scenery and structures are named by id in the scene.
  const seenIds = new Set<string>();
  const reported = new Set<string>();
  for (const item of [...pieces, ...road, ...scenery, ...furniture, ...structures, ...(hill ? [hill] : [])]) {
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
  /** Squares reported as an overlap, so a stray piece there is not reported twice. */
  const overlapped = new Set<string>();
  const soundSet = new Set<TrackPiece>();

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
    const first = inCell[0];
    // Two plain straights at right angles are a bridge pair, not an overlap; the bridge checker judges the heights.
    const crossing =
      kindOk &&
      rotationOk &&
      inCell.length === 1 &&
      first !== undefined &&
      soundSet.has(first) &&
      crossAtRightAngles(first, { kind, rotation });
    if (inCell.length > 0 && !crossing) {
      overlapped.add(key);
      issues.push({
        code: 'overlap',
        id,
        message: `Track pieces "${first ? first.id : '?'}" and "${id}" are both on column ${col}, row ${row}.`,
      });
    }
    if (kindOk && rotationOk) {
      const sound: TrackPiece = { id, kind, col, row, rotation };
      inCell.push(sound);
      soundSet.add(sound);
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
        // A loose end on an empty square or the board edge is a dead end and allowed;
        // only a piece that does not connect back is a fault.
        if (!joined && neighbours.length > 0) {
          issues.push({
            code: 'dangling-port',
            id: piece.id,
            message: `Track piece "${piece.id}" has a loose end on its ${port} side: it meets a piece that does not connect back.`,
          });
        }
      }
    }
  }

  // The track must be one joined-up network: branches, dead ends and several
  // loops are fine, a stretch not joined to the largest group is not.
  if (boardOk && placed.length > 0) {
    const networks = trackNetworks({ ...layout, pieces: placed });
    const main = new Set(networks[0] ?? []);
    for (const piece of placed) {
      // A piece sharing its square is already reported as an overlap; once is enough.
      const shared = overlapped.has(cellKey(piece.col, piece.row));
      if (!main.has(piece.id) && !shared) {
        issues.push({
          code: 'stray-piece',
          id: piece.id,
          message: `Track piece "${piece.id}" at column ${piece.col}, row ${piece.row} is not joined to the rest of the track.`,
        });
      }
    }
  }

  // Road pieces: on the board, one per square, and on the track only where a
  // straight road crosses a straight track at right angles (a level crossing).
  const roadCells = new Map<string, string>();
  const soundRoad: { id: string; col: number; row: number }[] = [];
  const soundPieces: RoadPiece[] = [];
  // The sound road pieces on each square, so two straights crossing at right angles (a road bridge) are not an overlap.
  const soundOn = new Map<string, RoadPiece[]>();
  // A piece that is misplaced (not on a whole square, or off the board), one
  // whose kind or turn cannot be read, or two pieces on one square that are not
  // a road bridge, leave the road's shape unknown there: a gap check would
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
      roadShapeUnknown = true;
      issues.push({
        code: 'road-out-of-bounds',
        id,
        message: `Road piece "${id}" is not on a whole square (column ${describe(col)}, row ${describe(row)}).`,
      });
      continue;
    }
    if (boardOk && !inBoard(col, row)) {
      roadShapeUnknown = true;
      issues.push({
        code: 'road-out-of-bounds',
        id,
        message: `Road piece "${id}" at column ${col}, row ${row} is off the board.`,
      });
      continue;
    }
    const key = cellKey(col, row);
    const first = roadCells.get(key);
    const here = soundOn.get(key) ?? [];
    const crossesFirst =
      kindOk &&
      rotationOk &&
      here.length === 1 &&
      crossAtRightAngles(here[0] as RoadPiece, { kind, rotation });
    if (first !== undefined && !crossesFirst) {
      roadShapeUnknown = true;
      issues.push({
        code: 'road-overlap',
        id,
        message: `Road pieces "${first}" and "${id}" are both on column ${col}, row ${row}.`,
      });
    } else {
      if (first === undefined) roadCells.set(key, id);
      if (kindOk && rotationOk) {
        const sound: RoadPiece = { id, kind, col, row, rotation, sidewalks: piece.sidewalks === true };
        soundRoad.push({ id, col, row });
        soundPieces.push(sound);
        soundOn.set(key, [...here, sound]);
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
  /** Piece id → the first station that names it; a second station naming it is `station-overlap`. */
  const claimedPieces = new Map<string, string>();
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
      if (typeof pieceId === 'string') {
        const owner = claimedPieces.get(pieceId);
        if (owner === undefined) {
          claimedPieces.set(pieceId, id);
        } else if (owner !== id) {
          issues.push({
            code: 'station-overlap',
            id,
            message: `Station "${id}" shares track piece "${pieceId}" with station "${owner}".`,
          });
        }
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
      const holder = platformCells.get(key);
      if (holder !== undefined && holder !== id) {
        issues.push({
          code: 'station-overlap',
          id,
          message: `Station "${id}" has its platform on the platform of station "${holder}" at column ${col}, row ${row}.`,
        });
      } else {
        platformCells.set(key, id);
      }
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

  // Street furniture: a fence stands on a house's square, a lamp on a pavement.
  const furnitureSpots = new Map<string, string>();
  for (const item of furniture) {
    const id = String(item.id);
    const kind = item.kind;
    if (kind !== 'fence' && kind !== 'lamp') {
      issues.push({ code: 'unknown-kind', id, message: `Street furniture "${id}" is of an unknown kind ${describe(kind)}; it must be a fence or a lamp.` });
    }
    const { col, row, side } = item;
    if (!isWholeNumber(col) || !isWholeNumber(row)) {
      issues.push({
        code: 'furniture-out-of-bounds',
        id,
        message: `Street furniture "${id}" is not on a whole square (column ${describe(col)}, row ${describe(row)}).`,
      });
      continue;
    }
    if (boardOk && !inBoard(col, row)) {
      issues.push({
        code: 'furniture-out-of-bounds',
        id,
        message: `Street furniture "${id}" at column ${col}, row ${row} is off the board.`,
      });
      continue;
    }
    if (!isHeading(side)) {
      issues.push({
        code: 'furniture-out-of-bounds',
        id,
        message: `Street furniture "${id}" has side ${describe(side)}; it must be N, E, S or W.`,
      });
      continue;
    }
    if (kind !== 'fence' && kind !== 'lamp') continue;
    const key = cellKey(col, row);
    if (kind === 'fence') {
      if (sceneryCells.get(key)?.kind !== 'building') {
        issues.push({
          code: 'fence-off-plot',
          id,
          message: `Fence "${id}" at column ${col}, row ${row} is not on a house's square; a garden fence stands on the square of a building.`,
        });
      }
    } else {
      const piece = soundPieces.find((p) => p.col === col && p.row === row);
      let problem: string | undefined;
      if (!piece) problem = 'there is no road there';
      else if (piece.kind === 'curve') problem = 'a curve has no straight pavement for a lamp';
      else if (piece.kind === 'car-park' || piece.kind === 'car-park-annex') problem = 'a car park has no pavement';
      else if (piece.sidewalks !== true) problem = 'the road there has no pavement';
      else if (roadPortsOf(piece).includes(side)) problem = `the ${side} side is where the road leaves the square, with no pavement across it`;
      if (problem !== undefined) {
        issues.push({
          code: 'lamp-off-pavement',
          id,
          message: `Lamp "${id}" at column ${col}, row ${row} does not stand on a pavement: ${problem}.`,
        });
      }
    }
    const spot = `${key}:${side}`;
    const other = furnitureSpots.get(spot);
    if (other !== undefined) {
      issues.push({
        code: 'furniture-overlap',
        id,
        message: `Street furniture "${other}" and "${id}" both stand on the ${side} side of column ${col}, row ${row}.`,
      });
    } else {
      furnitureSpots.set(spot, id);
    }
  }

  if (hill) {
    issues.push(...validateHill(hill, { placed, cells, scenery, roadCells, platformCells, boardOk, inBoard }));
  }

  issues.push(...gradeIssues(layout));
  issues.push(...roadGradeIssues(layout));
  issues.push(...bridgeIssues(layout));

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
