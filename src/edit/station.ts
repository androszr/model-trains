/**
 * Pure station editing: which station is picked, where a new one goes, taking one away, and what a tap
 * with the Station tool means. Imports `src/track/` only — no three, no DOM. This is the base the
 * later move, rename and flip cards extend: their actions return a `StationEdit` too, and they act on
 * the `StationSelection` the app holds. Nothing here mutates its input, and the input object comes
 * back when nothing changed. The checker, not these rules, judges a bad placement.
 */
import type { Cell } from '../track/geometry';
import { isRaised } from '../track/grade';
import { cellKey, headingStep, oppositeHeading } from '../track/pieces';
import { acrossSides, forecourtClear, orderRun, stationAt, stationCells, stationRun, stationsOf, straightRunThrough } from '../track/stations';
import type { Heading, Layout, Station, TrackPiece } from '../track/types';
import { nextId } from './edit';

/** The picked station's id, or `null` for none. Never "the first station". */
export type StationSelection = string | null;

/** What every station action returns: the layout (the same object when nothing changed), a one-line note and the selection after it. */
export interface StationEdit {
  layout: Layout;
  note: string | null;
  selected: StationSelection;
}

/** The platform's length, in squares, before it is clamped to the straight run. A station already saved keeps its own length. */
export const DEFAULT_PLATFORM_LENGTH = 5;

/** A stretch too short for a platform of `MIN_PLATFORM_LENGTH`. */
export const NO_ROOM_NOTE = 'Draw a longer straight here.';

export const BRIDGE_STATION_NOTE = "A station can't stand on or under a bridge.";

/** True when the square holds two track pieces: a bridge square, where no station may stand. */
const onBridgeSquare = (layout: Layout, cell: Cell): boolean => layout.pieces.filter((p) => p.col === cell.col && p.row === cell.row).length > 1;

export const SLOPED_STATION_NOTE = 'A station needs flat track — that straight is raised.';

/**
 * The straight run through `piece` that a platform may stand on: `straightRunThrough` cut at the first
 * raised piece each way, and `[]` when `piece` itself is raised.
 */
export function flatRunThrough(layout: Layout, piece: TrackPiece): TrackPiece[] {
  if (isRaised(piece)) return [];
  const run = straightRunThrough(layout, piece);
  const at = run.indexOf(piece);
  if (at < 0) return run;
  let from = at;
  while (from > 0 && !isRaised(run[from - 1] as TrackPiece)) from -= 1;
  let to = at;
  while (to < run.length - 1 && !isRaised(run[to + 1] as TrackPiece)) to += 1;
  return run.slice(from, to + 1);
}

export const STATION_HINT = 'Tap a straight piece to put a station beside it, or a station to pick it.';

const NONE_PICKED = 'No station picked — tap a platform to pick one, or a straight to build one.';

/** The picked station, or `undefined`; never a fallback to the first one. */
export function selectedStation(layout: Layout, selected: StationSelection): Station | undefined {
  return stationsOf(layout).find((s) => s.id === selected);
}

/** `selected` while that station still exists, `null` once it is gone. */
export function keepSelection(layout: Layout, selected: StationSelection): StationSelection {
  return selectedStation(layout, selected)?.id ?? null;
}

/**
 * `length` consecutive pieces of `run`, centred on index `around` and kept inside the run; an even
 * length sits one square further forward. A run shorter than `length` gives the whole run.
 */
export function platformWindow(run: readonly TrackPiece[], around: number, length: number = DEFAULT_PLATFORM_LENGTH): TrackPiece[] {
  const len = Math.max(0, Math.min(length, run.length));
  const start = Math.max(0, Math.min(around - Math.floor((len - 1) / 2), run.length - len));
  return run.slice(start, start + len);
}

/** The squares nothing may stand a platform on: track, scenery, road, the hill and other stations' platforms. */
function takenSquares(layout: Layout): Set<string> {
  const taken = new Set<string>();
  for (const item of [...layout.pieces, ...layout.scenery, ...(layout.road ?? [])]) taken.add(cellKey(item.col, item.row));
  const fp = layout.hill?.footprint;
  if (fp) {
    for (let col = fp.col; col < fp.col + fp.cols; col += 1) {
      for (let row = fp.row; row < fp.row + fp.rows; row += 1) taken.add(cellKey(col, row));
    }
  }
  for (const other of stationsOf(layout)) for (const c of stationCells(layout, other)) taken.add(cellKey(c.col, c.row));
  return taken;
}

/**
 * Which side of `pieces` the platform goes on: the side with fewer blocked squares (off the board,
 * track, scenery, road, hill, another platform); on a tie the side whose forecourt is clear; on a
 * further tie south (west–east run) or east (north–south run). Both sides blocked still gives a side.
 */
export function platformSide(layout: Layout, pieces: readonly TrackPiece[]): Heading {
  const first = pieces[0];
  if (!first) return 'S';
  const sides = acrossSides(first);
  const taken = takenSquares(layout);
  const blocked = (side: Heading): number => {
    const step = headingStep(side);
    return pieces.filter((p) => {
      const col = p.col + step.dcol;
      const row = p.row + step.drow;
      return col < 0 || row < 0 || col >= layout.board.cols || row >= layout.board.rows || taken.has(cellKey(col, row));
    }).length;
  };
  const counts = sides.map(blocked);
  const [a, b] = sides;
  if (counts[0] !== counts[1]) return (counts[0] ?? 0) < (counts[1] ?? 0) ? a : b;
  const clear = (side: Heading): boolean => {
    const candidate: Station = { id: '\u0000candidate', kind: 'station', name: '', pieceIds: pieces.map((p) => p.id), side };
    return forecourtClear({ ...layout, structures: [...(layout.structures ?? []), candidate] }, candidate);
  };
  const clearA = clear(a);
  const clearB = clear(b);
  if (clearA !== clearB) return clearA ? a : b;
  return a;
}

/** The smallest `station-<n>` that is no id anywhere in the layout (`nextId`'s rule) and not one of `reserved` (the goods run's ids). */
export function nextStationId(layout: Layout, reserved: readonly string[] = []): string {
  // Reserved ids stand in as placeholder stations, so `nextId` skips them like any id in use.
  const holders: Station[] = reserved.map((id) => ({ id, kind: 'station', name: '', pieceIds: [], side: 'S' }));
  return nextId({ ...layout, structures: [...(layout.structures ?? []), ...holders] }, 'station');
}

/** `Station <n>`, the smallest n from 1 that no station's name matches (trimmed, case-insensitive). */
export function nextStationName(layout: Layout): string {
  let n = 1;
  while (stationsOf(layout).some((s) => sameStationName(String(s.name), `Station ${n}`))) n += 1;
  return `Station ${n}`;
}

/**
 * Puts a station beside the straight run through the piece on `cell`, selected. A tap on anything but a
 * free straight gives the same layout, `STATION_HINT` and no selection. The checker is not consulted.
 */
export function placeStation(layout: Layout, cell: Cell, reserved: readonly string[] = []): StationEdit {
  if (onBridgeSquare(layout, cell)) return { layout, note: BRIDGE_STATION_NOTE, selected: null };
  const piece = layout.pieces.find((p) => p.col === cell.col && p.row === cell.row);
  if (piece && piece.kind === 'straight' && isRaised(piece)) return { layout, note: SLOPED_STATION_NOTE, selected: null };
  const run = piece ? flatRunThrough(layout, piece) : [];
  if (!piece || run.length === 0) return { layout, note: STATION_HINT, selected: null };
  const pieces = platformWindow(run, run.indexOf(piece));
  const station: Station = {
    id: nextStationId(layout, reserved),
    kind: 'station',
    name: nextStationName(layout),
    pieceIds: pieces.map((p) => p.id),
    side: platformSide(layout, pieces),
  };
  return { layout: { ...layout, structures: [...(layout.structures ?? []), station] }, note: null, selected: station.id };
}

/** Takes the selected station away and leaves the track alone; the same object when there is no such station. */
export function removeStation(layout: Layout, selected: StationSelection): StationEdit {
  if (!selectedStation(layout, selected)) return { layout, note: null, selected: null };
  return { layout: { ...layout, structures: (layout.structures ?? []).filter((s) => s.id !== selected) }, note: null, selected: null };
}

/**
 * What a tap with the Station tool does: `pickedId` (a station the raycast hit) or a tap on a station's
 * platform or track picks it, a free straight gets a new station, anything else clears the selection with the hint.
 */
export function stationTap(
  layout: Layout,
  cell: Cell | null,
  selected: StationSelection,
  options: { pickedId?: string | null; reserved?: readonly string[] } = {},
): StationEdit {
  void selected;
  const picked = options.pickedId ? selectedStation(layout, options.pickedId) : undefined;
  if (picked) return { layout, note: null, selected: picked.id };
  if (!cell) return { layout, note: STATION_HINT, selected: null };
  const here = stationAt(layout, cell);
  if (here) return { layout, note: null, selected: here.id };
  return placeStation(layout, cell, options.reserved ?? []);
}

/** The picked station's name, or how to pick one. */
export function describeSelection(layout: Layout, selected: StationSelection): string {
  return selectedStation(layout, selected)?.name ?? NONE_PICKED;
}

// ---- Move, flip and rename (plan 05-move-rename-flip-station) -------------------------------------

/** The one way every station edit (move, flip, rename, platform length) writes a station back: only the one with its id changes. */
export function replaceStation(layout: Layout, station: Station): Layout {
  return { ...layout, structures: (layout.structures ?? []).map((s) => (s.id === station.id ? station : s)) };
}

/**
 * The straight run through `piece` with station `id` taken out of the layout, so the station can slide
 * over its own pieces but never onto another station's. `changePlatformLength` clamps a new length
 * against `freeRunFor(layout, id, <a piece of the station>)`.
 */
export function freeRunFor(layout: Layout, id: string, piece: TrackPiece): TrackPiece[] {
  return flatRunThrough({ ...layout, structures: (layout.structures ?? []).filter((s) => s.id !== id) }, piece);
}

/**
 * `length` consecutive pieces of `run` (at least one, at most the whole run) whose piece at `anchor`
 * (default the middle, an even length one further forward) stands on index `index`, slid to stay inside
 * the run. `[]` for an empty run. `moveStation`'s window.
 */
export function platformWindowAt(run: readonly TrackPiece[], index: number, length: number, anchor?: number): TrackPiece[] {
  const len = Math.min(Math.max(1, length), run.length);
  const a = anchor === undefined ? Math.floor((len - 1) / 2) : Math.max(0, Math.min(anchor, len - 1));
  const start = Math.max(0, Math.min(index - a, run.length - len));
  return run.slice(start, start + len);
}

/**
 * Where within the station's platform `cell` lies: the index in its ordered run of the piece on `cell`
 * or of the piece whose platform square it is. `undefined` for no cell, a cell off the station or a broken run.
 */
export function stationAnchor(layout: Layout, selected: StationSelection, cell: Cell | null): number | undefined {
  const station = selectedStation(layout, selected);
  if (!station || !cell) return undefined;
  const run = stationRun(layout, station);
  if (!run) return undefined;
  const ordered = orderRun(run) ?? run;
  const onPiece = ordered.findIndex((p) => p.col === cell.col && p.row === cell.row);
  if (onPiece >= 0) return onPiece;
  const onPlatform = stationCells(layout, station).findIndex((c) => c.col === cell.col && c.row === cell.row);
  return onPlatform >= 0 ? onPlatform : undefined;
}

export const MOVE_HINT = 'Tap a straight piece to move the station there, or press Move again to stop.';

/**
 * Puts the selected station on the free straight run through the piece on `cell`: the same platform
 * length (clamped to the run), the grabbed piece (`anchor`, default the middle) on `cell`, the side kept
 * when it is still across the new run and chosen by `platformSide` otherwise. Not a straight: the same
 * layout and `MOVE_HINT`; nowhere new: the same object. Never changes the id or name; the checker judges the spot.
 */
export function moveStation(layout: Layout, selected: StationSelection, cell: Cell, anchor?: number): StationEdit {
  const station = selectedStation(layout, selected);
  if (!station) return { layout, note: null, selected: null };
  if (onBridgeSquare(layout, cell)) return { layout, note: BRIDGE_STATION_NOTE, selected };
  const piece = layout.pieces.find((p) => p.col === cell.col && p.row === cell.row);
  if (piece && piece.kind === 'straight' && isRaised(piece)) return { layout, note: SLOPED_STATION_NOTE, selected };
  const run = piece ? freeRunFor(layout, station.id, piece) : [];
  if (!piece || run.length === 0) return { layout, note: MOVE_HINT, selected };
  if (run.length < MIN_PLATFORM_LENGTH) return { layout, note: NO_ROOM_NOTE, selected };
  const index = run.findIndex((p) => p.id === piece.id);
  const pieces = platformWindowAt(run, index, Math.max(1, station.pieceIds.length), anchor);
  const first = pieces[0];
  if (!first) return { layout, note: MOVE_HINT, selected };
  const without: Layout = { ...layout, structures: (layout.structures ?? []).filter((s) => s.id !== station.id) };
  const side = acrossSides(first).includes(station.side) ? station.side : platformSide(without, pieces);
  const ids = pieces.map((p) => p.id);
  const same = side === station.side && ids.length === station.pieceIds.length && ids.every((id) => station.pieceIds.includes(id));
  if (same) return { layout, note: null, selected };
  return { layout: replaceStation(layout, { ...station, pieceIds: ids, side }), note: null, selected };
}

export interface StationMoveTap extends StationEdit {
  /** Move stays armed: the tap did not land anywhere. */
  moving: boolean;
}

/**
 * A tap while Move is armed: another station (by `pickedId` or the square) is picked instead; a free
 * straight moves the station there, centred; the station's own spot changes nothing; anything else
 * leaves it where it is and keeps Move armed with `MOVE_HINT`.
 */
export function moveTap(layout: Layout, cell: Cell | null, selected: StationSelection, options: { pickedId?: string | null } = {}): StationMoveTap {
  const station = selectedStation(layout, selected);
  if (!station) return { layout, note: null, selected: null, moving: false };
  const other = (options.pickedId ? selectedStation(layout, options.pickedId) : undefined) ?? (cell ? stationAt(layout, cell) : undefined);
  if (other && other.id !== station.id) return { layout, note: null, selected: other.id, moving: false };
  if (cell && onBridgeSquare(layout, cell)) return { layout, note: BRIDGE_STATION_NOTE, selected, moving: true };
  if (cell) {
    const result = moveStation(layout, selected, cell);
    if (result.layout !== layout) return { ...result, moving: false };
    if (result.note === null) return { ...result, moving: false };
  }
  return { layout, note: MOVE_HINT, selected, moving: true };
}

/** Puts the selected station's platform on the other side of its track. */
export function flipStation(layout: Layout, selected: StationSelection): StationEdit {
  const station = selectedStation(layout, selected);
  if (!station) return { layout, note: null, selected: null };
  return { layout: replaceStation(layout, { ...station, side: oppositeHeading(station.side) }), note: null, selected };
}

/** The longest name the editor allows: the sign's lettering shrinks to fit, and at 16 the dots are about 60 % of Northfield's and still read. */
export const MAX_STATION_NAME_LENGTH = 16;

/** Control characters out, the ends trimmed, runs of whitespace one space, at most `MAX_STATION_NAME_LENGTH` characters (by code point). */
export function normalizeStationName(raw: string): string {
  return Array.from(raw.replace(/\p{Cc}/gu, '').trim().replace(/\s+/g, ' ')).slice(0, MAX_STATION_NAME_LENGTH).join('').trimEnd();
}

/** Whether two names read the same on the sign, which shows capitals only: compared normalised and case-insensitively. */
export function sameStationName(a: string, b: string): boolean {
  return normalizeStationName(a).toUpperCase() === normalizeStationName(b).toUpperCase();
}

export const BLANK_NAME_NOTE = 'A station needs a name.';

/**
 * Renames the selected station: the name is normalised; blank or another station's name (ignoring case)
 * is refused with a note and the same layout; the identical name is no change. The id never changes.
 * The rule is the editor's alone: the checker and the codec accept any string.
 */
export function renameStation(layout: Layout, selected: StationSelection, raw: string): StationEdit {
  const station = selectedStation(layout, selected);
  if (!station) return { layout, note: null, selected: null };
  const name = normalizeStationName(raw);
  if (name === '') return { layout, note: BLANK_NAME_NOTE, selected };
  if (stationsOf(layout).some((other) => other.id !== station.id && sameStationName(other.name, name))) {
    return { layout, note: `A station called "${name}" is already on the table.`, selected };
  }
  if (name === station.name) return { layout, note: null, selected };
  return { layout: replaceStation(layout, { ...station, name }), note: null, selected };
}

// ---- Platform length (plan 06-platform-length) ---------------------------------------------------

/**
 * The shortest platform the Shorter button makes: the canopy is `CANOPY.length` 3.0 long, the benches
 * stand at +-0.9 and the sign 1.5 from an end. Placing or moving onto a shorter stretch can still give less.
 */
export const MIN_PLATFORM_LENGTH = 3;

export interface PlatformLength {
  length: number;
  /** The whole free straight stretch the platform may fill. */
  max: number;
  canLonger: boolean;
  canShorter: boolean;
}

export const PLATFORM_LONGEST_NOTE = 'The platform already fills its straight stretch.';
export const PLATFORM_SHORTEST_NOTE = 'A platform needs at least 3 squares.';
export const PLATFORM_BROKEN_NOTE = "This station's track is not one straight line, so its platform cannot change length.";

/** The station's ordered run, the free run it lies in and where in it the station starts; `undefined` for a broken or shared run. */
function platformSpan(layout: Layout, station: Station): { run: TrackPiece[]; free: TrackPiece[]; start: number } | undefined {
  const run = stationRun(layout, station);
  const first = run?.[0];
  if (!run || !first) return undefined;
  const free = freeRunFor(layout, station.id, first);
  const start = free.findIndex((p) => p.id === first.id);
  if (start < 0 || !run.every((p, i) => free[start + i]?.id === p.id)) return undefined;
  return { run, free, start };
}

/** The picked station's platform length and what the buttons may do; `null` with no station picked. */
export function platformLength(layout: Layout, selected: StationSelection): PlatformLength | null {
  const station = selectedStation(layout, selected);
  if (!station) return null;
  const span = platformSpan(layout, station);
  if (!span) return { length: station.pieceIds.length, max: 0, canLonger: false, canShorter: false };
  return { length: span.run.length, max: span.free.length, canLonger: span.run.length < span.free.length, canShorter: span.run.length > MIN_PLATFORM_LENGTH };
}

/**
 * One square longer or shorter, as indexes into the ordered free run. Even lengths grow at the far end,
 * odd at the near end (the other end when that one has no room); trimming mirrors it (odd: far end off,
 * even: near end off), so no state is kept and Longer then Shorter restores the pieces. Never below length 1.
 */
export function resizedWindow(free: readonly TrackPiece[], start: number, length: number, delta: -1 | 1): { start: number; length: number } {
  if (delta === -1) {
    if (length <= 1) return { start, length };
    return length % 2 === 1 ? { start, length: length - 1 } : { start: start + 1, length: length - 1 };
  }
  const farRoom = start + length < free.length;
  const nearRoom = start > 0;
  const far = length % 2 === 0;
  if (far ? farRoom : !nearRoom && farRoom) return { start, length: length + 1 };
  if (nearRoom) return { start: start - 1, length: length + 1 };
  return { start, length };
}

/** Makes the picked station's platform one square longer or shorter; the checker, not this, judges what it now covers. */
export function changePlatformLength(layout: Layout, selected: StationSelection, delta: -1 | 1): StationEdit {
  const station = selectedStation(layout, selected);
  if (!station) return { layout, note: null, selected: null };
  const span = platformSpan(layout, station);
  if (!span) return { layout, note: PLATFORM_BROKEN_NOTE, selected };
  const { run, free, start } = span;
  if (delta === 1 && run.length >= free.length) return { layout, note: PLATFORM_LONGEST_NOTE, selected };
  if (delta === -1 && run.length <= MIN_PLATFORM_LENGTH) return { layout, note: PLATFORM_SHORTEST_NOTE, selected };
  const next = resizedWindow(free, start, run.length, delta);
  const pieceIds = free.slice(next.start, next.start + next.length).map((p) => p.id);
  return { layout: replaceStation(layout, { ...station, pieceIds }), note: null, selected };
}
