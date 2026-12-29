import type { FurnitureItem, Hill, Layout, RoadPiece, SceneryItem, Station, TrackPiece } from './types';

/**
 * The saved layout: a short written note holding one `Layout` inside an envelope with its own
 * format number. Pure: no storage, no DOM. The decoder trusts nothing in the text: it checks the
 * type of every field it reads and copies only the fields it knows into fresh objects, so a stray
 * key (`__proto__`, `constructor`) is never read and the parsed value itself is never returned.
 * `validateLayout` stays the judge of meaning (bounds, ports, overlaps); this file judges type.
 *
 * Additive changes keep both numbers: an older build ignores keys it does not know, a newer build
 * defaults the ones that are missing. A higher `format`, or a `Layout.version` above 1, means "do
 * not draw, do not delete".
 */
export const SAVED_LAYOUT_FORMAT = 1;

/** A note longer than this is refused before it is parsed (256 K characters). */
export const MAX_SAVED_LAYOUT_CHARS = 262144;

const MAX_NAME_CHARS = 256;
const MAX_BASE_CHARS = 64;

export interface SavedLayoutEnvelope {
  format: number;
  layout: Layout;
  base?: string;
}

export type DecodedLayout =
  | { kind: 'none' }
  | { kind: 'unreadable'; reason: string }
  | { kind: 'newer'; format: number }
  | { kind: 'layout'; layout: Layout; base: string | undefined };

/** Writes the layout as text. `base` (the shipped layout it grew from) is left out when not given. */
export function encodeSavedLayout(layout: Layout, base?: string): string {
  const envelope: SavedLayoutEnvelope = { format: SAVED_LAYOUT_FORMAT, layout };
  if (base !== undefined) envelope.base = base;
  return JSON.stringify(envelope);
}

/** Reads a stored note. Never throws; never returns the parsed object itself. */
export function decodeSavedLayout(text: string | null | undefined): DecodedLayout {
  if (text === null || text === undefined || text === '') return { kind: 'none' };
  if (typeof text !== 'string') return { kind: 'unreadable', reason: 'not text' };
  // The cap comes first: parsing a multi-megabyte string is the cheapest abuse a stored value allows.
  if (text.length > MAX_SAVED_LAYOUT_CHARS) return { kind: 'unreadable', reason: 'too large' };
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    return { kind: 'unreadable', reason: 'not JSON' };
  }
  const envelope = asObject(root);
  if (!envelope) return { kind: 'unreadable', reason: 'not an object' };
  const format = envelope.format;
  if (typeof format !== 'number' || !Number.isInteger(format) || format < 1) {
    return { kind: 'unreadable', reason: 'no format' };
  }
  if (format > SAVED_LAYOUT_FORMAT) return { kind: 'newer', format };
  const rawBase = envelope.base;
  const base = typeof rawBase === 'string' && rawBase.length <= MAX_BASE_CHARS ? rawBase : undefined;
  const inner = asObject(envelope.layout);
  const innerVersion = inner?.version;
  if (typeof innerVersion === 'number' && Number.isInteger(innerVersion) && innerVersion > 1) {
    // A shape change this build cannot read.
    return { kind: 'newer', format };
  }
  const layout = coerceLayout(envelope.layout);
  if (!layout) return { kind: 'unreadable', reason: 'bad layout' };
  return { kind: 'layout', layout, base };
}

type Raw = Record<string, unknown>;

function asObject(value: unknown): Raw | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Raw) : null;
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function str(value: unknown, max = Infinity): string | null {
  return typeof value === 'string' && value.length <= max ? value : null;
}

function list<T>(value: unknown, read: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(value)) return null;
  const out: T[] = [];
  for (const item of value) {
    const element = read(item);
    if (element === null) return null;
    out.push(element);
  }
  return out;
}

function readPiece(item: unknown): (TrackPiece & RoadPiece) | null {
  const raw = asObject(item);
  if (!raw) return null;
  const id = str(raw.id);
  const kind = str(raw.kind);
  const col = num(raw.col);
  const row = num(raw.row);
  const rotation = num(raw.rotation);
  if (id === null || kind === null || col === null || row === null || rotation === null) return null;
  // `kind` and `rotation` may be outside their unions here; `validateLayout` reports them.
  const piece = { id, kind, col, row, rotation } as unknown as TrackPiece & RoadPiece;
  if (raw.sidewalks === true || raw.sidewalks === false) piece.sidewalks = raw.sidewalks;
  const level = num(raw.level);
  if (level !== null) piece.level = level;
  const rise = num(raw.rise);
  if (rise !== null) piece.rise = rise;
  return piece;
}

function readScenery(item: unknown): SceneryItem | null {
  const raw = asObject(item);
  if (!raw) return null;
  const id = str(raw.id);
  const kind = str(raw.kind);
  const col = num(raw.col);
  const row = num(raw.row);
  if (id === null || kind === null || col === null || row === null) return null;
  return { id, kind, col, row } as SceneryItem;
}

function readFurniture(item: unknown): FurnitureItem | null {
  const raw = asObject(item);
  if (!raw) return null;
  const id = str(raw.id);
  const kind = str(raw.kind);
  const side = str(raw.side);
  const col = num(raw.col);
  const row = num(raw.row);
  if (id === null || kind === null || side === null || col === null || row === null) return null;
  return { id, kind, col, row, side } as FurnitureItem;
}

function readStation(item: unknown): Station | null {
  const raw = asObject(item);
  if (!raw) return null;
  const id = str(raw.id);
  const kind = str(raw.kind);
  const name = str(raw.name);
  const side = str(raw.side);
  const pieceIds = list(raw.pieceIds, (v) => str(v));
  if (id === null || kind === null || name === null || side === null || pieceIds === null) return null;
  return { id, kind, name, pieceIds, side } as Station;
}

function readHill(value: unknown): Hill | null {
  const raw = asObject(value);
  if (!raw) return null;
  const id = str(raw.id);
  const height = num(raw.height);
  const footprint = asObject(raw.footprint);
  const tunnel = asObject(raw.tunnel);
  if (id === null || height === null || !footprint || !tunnel) return null;
  const col = num(footprint.col);
  const row = num(footprint.row);
  const cols = num(footprint.cols);
  const rows = num(footprint.rows);
  const pieceIds = list(tunnel.pieceIds, (v) => str(v));
  if (col === null || row === null || cols === null || rows === null || pieceIds === null) return null;
  return { id, footprint: { col, row, cols, rows }, height, tunnel: { pieceIds } };
}

/**
 * Builds a fresh `Layout` from untrusted data, or `null` when any field has the wrong type.
 * Semantics (bounds, ports, unknown kinds) are left to `validateLayout`.
 */
export function coerceLayout(value: unknown): Layout | null {
  const raw = asObject(value);
  if (!raw) return null;
  if (raw.version !== 1) return null;
  const name = str(raw.name, MAX_NAME_CHARS);
  const board = asObject(raw.board);
  const cols = board ? num(board.cols) : null;
  const rows = board ? num(board.rows) : null;
  const pieces = list(raw.pieces, readPiece);
  const scenery = list(raw.scenery, readScenery);
  if (name === null || cols === null || rows === null || pieces === null || scenery === null) return null;
  const layout: Layout = { version: 1, name, board: { cols, rows }, pieces, scenery };
  if (raw.structures !== undefined) {
    const structures = list(raw.structures, readStation);
    if (structures === null) return null;
    layout.structures = structures;
  }
  if (raw.furniture !== undefined) {
    const furniture = list(raw.furniture, readFurniture);
    if (furniture === null) return null;
    layout.furniture = furniture;
  }
  if (raw.road !== undefined) {
    const road = list(raw.road, readPiece);
    if (road === null) return null;
    layout.road = road;
  }
  if (raw.hill !== undefined) {
    const hill = readHill(raw.hill);
    if (hill === null) return null;
    layout.hill = hill;
  }
  return layout;
}

/** True when two layouts would be stored as the same drawing, whatever order their keys were built in. */
export function sameDrawing(a: Layout, b: Layout): boolean {
  if (a === b) return true;
  const text = (layout: Layout): string => {
    const decoded = decodeSavedLayout(encodeSavedLayout(layout));
    return decoded.kind === 'layout' ? encodeSavedLayout(decoded.layout) : '';
  };
  return text(a) === text(b);
}
