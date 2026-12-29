/**
 * Track heights: the two optional numbers a piece may carry (`level`, `rise`),
 * the helpers that read and write them, and the checker rules for slopes.
 * Pure and renderer-free.
 *
 * Heights are whole steps (`LEVEL_HEIGHT` board units each) above the grass.
 * `level` is the height at the piece's first port, `portsOf(piece)[0]`, and
 * `rise` the steps gained from there to the second port (−1, 0 or 1), so a
 * piece's heights are in port order whichever way a train runs over it. A
 * missing key is 0: every layout stored before slopes existed is flat.
 */
import { deadEnds } from './connectivity';
import { LEVEL_HEIGHT, MAX_RISE, MAX_TRACK_LEVEL } from './constants';
import { allPortsOf, cellKey, headingStep, isPieceKind, isRoadKind, isRotation, isTurnout, oppositeHeading, portsOf, roadPortsOf } from './pieces';
import { forecourtCells, stationsOf } from './stations';
import { roadCellIndex, trackCells } from './trackCells';
import type { Heading, Layout, LayoutIssue, RoadPiece, TrackPiece } from './types';

type Graded = Pick<TrackPiece, 'level' | 'rise'>;

/** The piece's `level` when it is a finite number, else 0 (never -0). */
export function pieceLevel(piece: Graded): number {
  return typeof piece.level === 'number' && Number.isFinite(piece.level) ? piece.level || 0 : 0;
}

/** The piece's `rise` when it is a finite number, else 0 (never -0). */
export function pieceRise(piece: Graded): number {
  return typeof piece.rise === 'number' && Number.isFinite(piece.rise) ? piece.rise || 0 : 0;
}

/** The heights, in steps, at the piece's first and second port. */
export function endLevels(piece: Graded): [number, number] {
  const level = pieceLevel(piece);
  return [level, level + pieceRise(piece) || 0];
}

/** The height, in steps, where the piece meets `heading`; `null` when it has no port there. A turnout's branch port reads `level`. */
export function portLevel(piece: Pick<TrackPiece, 'kind' | 'rotation' | 'level' | 'rise'>, heading: Heading): number | null {
  const [first, second] = portsOf(piece);
  const [low, high] = endLevels(piece);
  if (heading === first) return low;
  if (heading === second) return high;
  return allPortsOf(piece).includes(heading) ? low : null;
}

/** A copy of `piece` standing `first` steps high at its first port and `second` at its second; a key that is 0 is left out. Never mutates. */
export function withEndLevels<T extends { level?: number; rise?: number }>(piece: T, first: number, second: number): T {
  const copy: T = { ...piece };
  delete copy.level;
  delete copy.rise;
  if (first !== 0) copy.level = first;
  if (second - first !== 0) copy.rise = second - first;
  return copy;
}

/** True when either end of the piece stands above the grass. */
export function isRaised(piece: Graded): boolean {
  const [a, b] = endLevels(piece);
  return a > 0 || b > 0;
}

/** The height in board units a fraction `t` (0…1, port order, clamped) of the way along the piece. */
export function heightAlong(piece: Graded, t: number): number {
  const [a, b] = endLevels(piece);
  const u = Number.isFinite(t) ? Math.min(1, Math.max(0, t)) : 0;
  return (LEVEL_HEIGHT * (a + (b - a) * u)) || 0;
}

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isReadable(piece: unknown): piece is TrackPiece {
  return (
    isRecord(piece) &&
    isPieceKind(piece.kind) &&
    isRotation(piece.rotation) &&
    Number.isInteger(piece.col) &&
    Number.isInteger(piece.row)
  );
}

export function stepProblem(piece: Raw): string | null {
  const { level, rise } = piece;
  if (level !== undefined) {
    if (typeof level !== 'number' || !Number.isInteger(level)) return 'is not a whole number of steps high';
    if (level < 0 || level > MAX_TRACK_LEVEL) return `must stand between 0 and ${MAX_TRACK_LEVEL} steps high`;
  }
  if (rise !== undefined) {
    if (typeof rise !== 'number' || !Number.isInteger(rise) || Math.abs(rise) > MAX_RISE) {
      return 'climbs too steeply: a slope rises at most one step per square';
    }
    const top = (typeof level === 'number' ? level : 0) + rise;
    if (top < 0 || top > MAX_TRACK_LEVEL) return `must stand between 0 and ${MAX_TRACK_LEVEL} steps high`;
  }
  return null;
}

function names(list: unknown, id: string): boolean {
  return Array.isArray(list) && list.includes(id);
}

/** Why a piece must lie flat: it is not a plain straight, or it carries a platform, runs under a bridge or is the tunnel. */
export type FlatReason = 'not-straight' | 'platform' | 'under-bridge' | 'tunnel';

/** The highest end of a piece, in steps. */
function topOf(piece: Graded): number {
  const [a, b] = endLevels(piece);
  return Math.max(a, b);
}

/** The readable track pieces of a raw layout, by square. */
function squaresOf(layout: Raw): ReadonlyMap<string, TrackPiece[]> {
  const map = new Map<string, TrackPiece[]>();
  const list: unknown[] = Array.isArray(layout.pieces) ? layout.pieces : [];
  for (const piece of list) {
    if (!isReadable(piece)) continue;
    const key = cellKey(piece.col, piece.row);
    const here = map.get(key);
    if (here) here.push(piece);
    else map.set(key, [piece]);
  }
  return map;
}

/** The readable road pieces of a raw layout on one square, with a readable height. */
function readableRoadOn(layout: Raw, col: number, row: number): RoadPiece[] {
  const list: unknown[] = Array.isArray(layout.road) ? layout.road : [];
  return list.filter((p): p is RoadPiece => isReadableRoad(p) && p.col === col && p.row === row && stepProblem(p as unknown as Raw) === null);
}

/** The one flat rule, over the raw layout and its squares: the checker and the Slope tool both read it. */
function flatCode(piece: TrackPiece, layout: Raw, squares: ReadonlyMap<string, TrackPiece[]>): FlatReason | null {
  if (piece.kind !== 'straight') return 'not-straight';
  const structures = Array.isArray(layout.structures) ? layout.structures : [];
  if (structures.some((s) => isRecord(s) && names(s.pieceIds, piece.id))) return 'platform';
  const mine = topOf(piece);
  const here = squares.get(cellKey(piece.col, piece.row)) ?? [];
  if (here.some((other) => other !== piece && stepProblem(other as unknown as Raw) === null && topOf(other) > mine)) return 'under-bridge';
  const roadHere = readableRoadOn(layout, piece.col, piece.row);
  if (roadHere.some((road) => topOf(road) > mine)) return 'under-bridge';
  const hill = isRecord(layout.hill) ? layout.hill : null;
  if (hill && isRecord(hill.tunnel) && names(hill.tunnel.pieceIds, piece.id)) return 'tunnel';
  return null;
}

/** Why `piece` may not be raised or sloped in `layout`; `null` when it is a free plain straight. */
export function flatReason(layout: Layout, piece: TrackPiece): FlatReason | null {
  const root = layout as unknown as Raw;
  return flatCode(piece, root, isRecord(root) ? squaresOf(root) : new Map());
}

/** The checker's sentence for a flat reason. */
function flatWords(piece: TrackPiece, code: FlatReason): string {
  if (code === 'not-straight') return isTurnout(piece.kind) ? 'is a set of points' : 'is a curve';
  if (code === 'platform') return 'carries a platform';
  if (code === 'under-bridge') return 'runs under a bridge';
  return 'runs through the tunnel';
}

/**
 * The slope rules: `grade-step` (a height that is not whole, out of range or
 * steeper than one step per square), `grade-piece` (a raise or slope on a
 * piece that must lie flat) and `grade-join` (two joined ports at different
 * heights, or a raised loose end). A piece reported by the first two is left
 * out of the third, so one mistake is reported once. Every issue carries the
 * piece's id.
 */
export function gradeIssues(layout: Layout): LayoutIssue[] {
  const root = layout as unknown as Raw;
  const list: unknown[] = isRecord(root) && Array.isArray(root.pieces) ? root.pieces : [];
  const issues: LayoutIssue[] = [];
  const reported = new Set<unknown>();

  const squares = isRecord(root) ? squaresOf(root) : new Map<string, TrackPiece[]>();

  for (const piece of list) {
    if (!isRecord(piece) || (piece.level === undefined && piece.rise === undefined)) continue;
    const id = String(piece.id);
    const problem = stepProblem(piece);
    if (problem) {
      reported.add(piece);
      issues.push({ code: 'grade-step', id, message: `Track piece "${id}" ${problem}.` });
      continue;
    }
    if (!isReadable(piece)) continue;
    if (pieceLevel(piece) === 0 && pieceRise(piece) === 0) continue;
    const code = flatCode(piece, root, squares);
    if (code) {
      const reason = flatWords(piece, code);
      reported.add(piece);
      issues.push({ code: 'grade-piece', id, message: `Track piece "${id}" ${reason}, so it must lie flat on the table.` });
    }
  }

  const sound = list.filter(isReadable);
  const cells = trackCells(sound);
  const order = new Map<TrackPiece, number>(sound.map((piece, i) => [piece, i]));
  for (const piece of sound) {
    if (!cells.owns(piece) || reported.has(piece)) continue;
    for (const port of allPortsOf(piece)) {
      const step = headingStep(port);
      const back = oppositeHeading(port);
      const other = cells.facing(piece.col + step.dcol, piece.row + step.drow, back);
      if (!other || other === piece || reported.has(other)) continue;
      if (!allPortsOf(other).includes(back)) continue;
      if ((order.get(piece) ?? 0) > (order.get(other) ?? 0)) continue;
      if (portLevel(piece, port) !== portLevel(other, back)) {
        issues.push({
          code: 'grade-join',
          id: piece.id,
          message: `Track pieces "${piece.id}" and "${other.id}" meet at different heights.`,
        });
      }
    }
  }

  for (const end of deadEnds(layout)) {
    const piece = sound.find((p) => p.id === end.pieceId);
    if (!piece || reported.has(piece) || !cells.owns(piece)) continue;
    if ((portLevel(piece, end.port) ?? 0) > 0) {
      issues.push({
        code: 'grade-join',
        id: piece.id,
        message: `Track piece "${piece.id}" ends in mid-air; a loose end must come down to the table.`,
      });
    }
  }
  return issues;
}

/** The height, in steps, where a road piece meets `heading`; `null` when it has no port there. A road straight or curve reads as a track piece does; anything else reads `level`. */
export function roadPortLevel(piece: Pick<RoadPiece, 'kind' | 'rotation' | 'level' | 'rise'>, heading: Heading): number | null {
  if (!roadPortsOf(piece).includes(heading)) return null;
  if (piece.kind === 'straight' || piece.kind === 'curve') return portLevel(piece as Pick<TrackPiece, 'kind' | 'rotation' | 'level' | 'rise'>, heading);
  return pieceLevel(piece);
}

/** Why a road piece must lie flat: it is not a plain straight, it runs under a higher bridge or it stands on a station's forecourt (the station street). */
export type RoadFlatReason = 'not-straight' | 'under-bridge' | 'forecourt';

/** Why `piece` may not be raised or sloped in `layout`; `null` when it is a free plain road straight. Read defensively: the checker runs it on untrusted layouts. */
export function roadFlatReason(layout: Layout, piece: RoadPiece): RoadFlatReason | null {
  if (piece.kind !== 'straight') return 'not-straight';
  const root = layout as unknown as Raw;
  if (isRecord(root)) {
    const mine = topOf(piece);
    const track: unknown[] = Array.isArray(root.pieces) ? root.pieces : [];
    const onTrack = track.some(
      (t) => isReadable(t) && t.col === piece.col && t.row === piece.row && stepProblem(t as unknown as Raw) === null && topOf(t) > mine,
    );
    if (onTrack || readableRoadOn(root, piece.col, piece.row).some((other) => other !== piece && topOf(other) > mine)) return 'under-bridge';
  }
  const stations = isRecord(root) && Array.isArray(root.structures) ? stationsOf(layout) : [];
  const key = cellKey(piece.col, piece.row);
  for (const station of stations) {
    if (forecourtCells(layout, station).some((c) => cellKey(c.col, c.row) === key)) return 'forecourt';
  }
  return null;
}

function roadWords(piece: RoadPiece, code: RoadFlatReason): string {
  if (code === 'under-bridge') return 'runs under a bridge';
  if (code === 'forecourt') return "is a station's street";
  if (piece.kind === 'curve') return 'is a bend';
  if (piece.kind === 'tee') return 'is a junction';
  return 'is a car park';
}

function isReadableRoad(piece: unknown): piece is RoadPiece {
  return (
    isRecord(piece) &&
    isRoadKind(piece.kind) &&
    isRotation(piece.rotation) &&
    Number.isInteger(piece.col) &&
    Number.isInteger(piece.row)
  );
}

/**
 * The slope rules for road, the twin of `gradeIssues` sharing its step rule: `grade-step`, `grade-piece` (a raise
 * on a bend, junction, car park, level crossing or station street) and `grade-join` (two joined road ports at
 * different heights, or a raised loose end). A piece reported by the first two is left out of the third.
 */
export function roadGradeIssues(layout: Layout): LayoutIssue[] {
  const root = layout as unknown as Raw;
  const list: unknown[] = isRecord(root) && Array.isArray(root.road) ? root.road : [];
  const issues: LayoutIssue[] = [];
  const reported = new Set<unknown>();

  for (const piece of list) {
    if (!isRecord(piece) || (piece.level === undefined && piece.rise === undefined)) continue;
    const id = String(piece.id);
    const problem = stepProblem(piece);
    if (problem) {
      reported.add(piece);
      issues.push({ code: 'grade-step', id, message: `Road piece "${id}" ${problem}.` });
      continue;
    }
    if (!isReadableRoad(piece)) continue;
    if (pieceLevel(piece) === 0 && pieceRise(piece) === 0) continue;
    const code = roadFlatReason(layout, piece);
    if (code) {
      reported.add(piece);
      issues.push({ code: 'grade-piece', id, message: `Road piece "${id}" ${roadWords(piece, code)}, so it must lie flat on the table.` });
    }
  }

  const sound = list.filter(isReadableRoad);
  const cells = roadCellIndex(sound);
  const order = new Map<RoadPiece, number>(sound.map((piece, i) => [piece, i]));
  for (const piece of sound) {
    if (!cells.owns(piece) || reported.has(piece)) continue;
    for (const port of roadPortsOf(piece)) {
      const step = headingStep(port);
      const back = oppositeHeading(port);
      const other = cells.facing(piece.col + step.dcol, piece.row + step.drow, back);
      const facing = other !== undefined && other !== piece && roadPortsOf(other).includes(back);
      if (!other || !facing) {
        if ((roadPortLevel(piece, port) ?? 0) > 0) {
          issues.push({
            code: 'grade-join',
            id: piece.id,
            message: `Road piece "${piece.id}" ends in mid-air; a road must come down to the table at its end.`,
          });
        }
        continue;
      }
      if (reported.has(other)) continue;
      if ((order.get(piece) ?? 0) > (order.get(other) ?? 0)) continue;
      if (roadPortLevel(piece, port) !== roadPortLevel(other, back)) {
        issues.push({
          code: 'grade-join',
          id: piece.id,
          message: `Road pieces "${piece.id}" and "${other.id}" meet at different heights.`,
        });
      }
    }
  }
  return issues;
}
