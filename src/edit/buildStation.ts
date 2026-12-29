/**
 * Stations and new tables for the building screen, pure: one click builds a short station with a town
 * name, and a new railway is a small bare table. Picking behaves as `stationTap`. No three, no DOM.
 */
import type { Cell } from '../track/geometry';
import { isRaised } from '../track/grade';
import { cellKey, oppositeHeading } from '../track/pieces';
import { stationAt, stationCells, stationsOf } from '../track/stations';
import type { Heading, Layout, LayoutIssue, Station } from '../track/types';
import { validateLayout } from '../track/validate';
import {
  BRIDGE_STATION_NOTE,
  flatRunThrough,
  MIN_PLATFORM_LENGTH,
  nextStationId,
  nextStationName,
  NO_ROOM_NOTE,
  platformSide,
  platformWindow,
  sameStationName,
  selectedStation,
  SLOPED_STATION_NOTE,
  STATION_HINT,
  type StationEdit,
  type StationSelection,
} from './station';

/** The size of a new railway's table. */
export const NEW_TABLE = { cols: 16, rows: 10 };

/** The names new stations take, in order. */
export const TOWN_NAMES: readonly string[] = ['Mill Street', 'Oak Hill', 'River Bridge', 'Apple Green', 'Fox Field', 'Church Lane', 'Duck Pond', 'Castle Rise'];

/** A new railway: a bare small table. */
export function newRailwayLayout(): Layout {
  return { version: 1, name: 'My railway', board: { ...NEW_TABLE }, pieces: [], scenery: [] };
}

/** The first town name no station has, else `Station <n>`. */
export function nextTownName(layout: Layout): string {
  return TOWN_NAMES.find((name) => !stationsOf(layout).some((s) => sameStationName(String(s.name), name))) ?? nextStationName(layout);
}

const issueKey = (issue: LayoutIssue): string => `${issue.code}|${issue.id ?? ''}|${issue.message}`;

const complaintsOf = (layout: Layout): ReadonlySet<string> => new Set(validateLayout(layout).map(issueKey));

/** A new station on the piece at `cell`, or why not. `before`: the complaints the layout already has, when the caller has them. */
function build(layout: Layout, cell: Cell, reserved: readonly string[], before = complaintsOf(layout)): StationEdit {
  const pieces = layout.pieces.filter((p) => p.col === cell.col && p.row === cell.row);
  if (pieces.length > 1) return { layout, note: BRIDGE_STATION_NOTE, selected: null };
  const piece = pieces[0];
  if (!piece || piece.kind !== 'straight') return { layout, note: STATION_HINT, selected: null };
  if (isRaised(piece)) return { layout, note: SLOPED_STATION_NOTE, selected: null };
  const run = flatRunThrough(layout, piece);
  if (run.length === 0) return { layout, note: STATION_HINT, selected: null };
  if (run.length < MIN_PLATFORM_LENGTH) return { layout, note: NO_ROOM_NOTE, selected: null };
  const platform = platformWindow(run, run.indexOf(piece));
  const preferred: Heading = platformSide(layout, platform);
  const id = nextStationId(layout, reserved);
  const name = nextTownName(layout);
  for (const side of [preferred, oppositeHeading(preferred)]) {
    const station: Station = { id, kind: 'station', name, pieceIds: platform.map((p) => p.id), side };
    const placed: Layout = { ...layout, structures: [...(layout.structures ?? []), station] };
    const under = new Set(stationCells(placed, station).map((c) => cellKey(c.col, c.row)));
    const scenery = layout.scenery.filter((s) => s.kind !== 'tree' || !under.has(cellKey(s.col, s.row)));
    const candidate = scenery.length === layout.scenery.length ? placed : { ...placed, scenery };
    if (validateLayout(candidate).every((issue) => before.has(issueKey(issue)))) return { layout: candidate, note: null, selected: id };
  }
  return { layout, note: NO_ROOM_NOTE, selected: null };
}

/** What a click with the Station tool does on the building screen. */
export function buildStationTap(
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
  return build(layout, cell, options.reserved ?? []);
}

/**
 * The squares where a click would build a station, worked out a piece at a time: each straight is tried on the whole
 * layout, which takes a long moment on a big table, so the app stops between pieces to draw. The last step returns
 * them.
 */
export function* stationSpotSearch(layout: Layout): Generator<undefined, Cell[]> {
  const before = complaintsOf(layout);
  const found: Cell[] = [];
  for (const p of layout.pieces) {
    if (p.kind !== 'straight') continue;
    if (!stationAt(layout, p) && build(layout, p, [], before).layout !== layout) found.push({ col: p.col, row: p.row });
    yield;
  }
  return found;
}

/** The squares where a click would build a station, all at once. */
export function stationSpots(layout: Layout): Cell[] {
  const search = stationSpotSearch(layout);
  for (;;) {
    const step = search.next();
    if (step.done) return step.value;
  }
}
