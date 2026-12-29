/**
 * The record that keeps the player's railways (plan `goals/2026-12-24-little-towns/plans/04-railway-record.md`):
 * up to six railways of their own, each with its drawing (kept even when it cannot be driven), the copy
 * from the last time Drive was pressed and a station-id counter that only goes up, beside the player's
 * own things. Pure: no storage, no DOM. The decoder defaults what is missing, keeps unknown keys and
 * keeps an entry it cannot read, so a write never drops what another build stored. Imports `src/track/` and
 * the day reader in `visitor.ts` only.
 */
import { routeStart } from '../track/route';
import { decodeSavedLayout, encodeSavedLayout } from '../track/savedLayout';
import { stationsOf } from '../track/stations';
import { tidyCopy } from '../track/tidyCopy';
import { MAX_TOWN_COUNT, townCount } from '../track/town';
import type { Layout } from '../track/types';
import { validateLayout } from '../track/validate';
import { readDay } from './visitor';

export const RAILWAY_RECORD_VERSION = 1;
export const MAX_OWN_RAILWAYS = 6;
/** A stored record longer than this is not parsed. */
export const MAX_RECORD_CHARS = 4_000_000;
/** The largest board that is opened at all: a guard against a drawing that would hang the page. */
export const MAX_OPEN_COLS = 160;
export const MAX_OPEN_ROWS = 96;
const MAX_STATION_FLOOR = 100_000;

export const SAVE_FAILED_NOTE = 'Could not save. Your earlier railway is safe.';
export const SIX_RAILWAYS_NOTE = 'Six railways already. This one is not saved.';
export const SAVING_OFF_NOTE = 'Saving is off. Your old railways are safe.';
export const CANNOT_OPEN_NOTE = 'Your railway cannot be opened. It is still saved.';
export const WOULD_NOT_START_NOTE = 'Your railway would not start. It is still saved.';

export interface Player {
  stars: number;
  prizesOpened: unknown[];
  prizesChosen: Record<string, unknown>;
  stickers: unknown[];
  /** The railway open last; `null` is the ready-made one. */
  openId: string | null;
  lastOwnId: string | null;
  lastVisitorDate: string | null;
  /** The first and the latest day the game was opened on, `YYYY-MM-DD`. */
  firstDay: string | null;
  lastDay: string | null;
  visitorsDelivered: number;
  [key: string]: unknown;
}

export interface Railway {
  id: string;
  /** A string from `encodeSavedLayout`. */
  drawing: string;
  /** The checker has no complaint about the drawing. */
  sound: boolean;
  /** The drawing as it was the last time Drive was pressed. */
  lastRide: string | null;
  towns: Record<string, number>;
  /** The number the next new station takes at least; it only goes up. */
  nextStation: number;
  [key: string]: unknown;
}

/** An entry this build cannot read, written back as it was found. */
export interface KeptEntry {
  readonly kept: unknown;
}

export type RailwayEntry = Railway | KeptEntry;

export interface RailwayRecord {
  version: number;
  player: Player;
  railways: RailwayEntry[];
  [key: string]: unknown;
}

export type DecodedRecord = { kind: 'record'; record: RailwayRecord } | { kind: 'unreadable' } | { kind: 'newer' };

type Raw = Record<string, unknown>;

const isObject = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value);
const textOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const listOr = (value: unknown): unknown[] => (Array.isArray(value) ? (value as unknown[]) : []);

/** A copy without `__proto__`; every other key, known or not, is kept. */
function ownKeys(value: unknown): Raw {
  if (!isObject(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== '__proto__'));
}

export function isRailway(entry: RailwayEntry): entry is Railway {
  const candidate = entry as Partial<Railway>;
  return typeof candidate.id === 'string' && typeof candidate.drawing === 'string';
}

function readPlayer(value: unknown): Player {
  const raw = ownKeys(value);
  return {
    ...raw,
    stars: typeof raw.stars === 'number' && Number.isFinite(raw.stars) ? raw.stars : 0,
    prizesOpened: listOr(raw.prizesOpened),
    prizesChosen: ownKeys(raw.prizesChosen),
    stickers: listOr(raw.stickers),
    openId: textOrNull(raw.openId),
    lastOwnId: textOrNull(raw.lastOwnId),
    lastVisitorDate: readDay(raw.lastVisitorDate),
    firstDay: readDay(raw.firstDay),
    lastDay: readDay(raw.lastDay),
    visitorsDelivered: typeof raw.visitorsDelivered === 'number' && Number.isSafeInteger(raw.visitorsDelivered) && raw.visitorsDelivered > 0 ? raw.visitorsDelivered : 0,
  };
}

function readEntry(value: unknown): RailwayEntry {
  if (!isObject(value) || typeof value.id !== 'string' || typeof value.drawing !== 'string') return { kept: value };
  const raw = ownKeys(value);
  const towns = Object.entries(ownKeys(raw.towns)).filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isFinite(e[1]));
  const next = raw.nextStation;
  return {
    ...raw,
    id: value.id,
    drawing: value.drawing,
    sound: raw.sound === true,
    lastRide: textOrNull(raw.lastRide),
    towns: Object.fromEntries(towns),
    nextStation: typeof next === 'number' && Number.isInteger(next) && next >= 1 ? Math.min(next, MAX_STATION_FLOOR) : 1,
  };
}

export function emptyRecord(): RailwayRecord {
  return { version: RAILWAY_RECORD_VERSION, player: readPlayer({}), railways: [] };
}

export function decodeRecord(text: string): DecodedRecord {
  if (text.length > MAX_RECORD_CHARS) return { kind: 'unreadable' };
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    return { kind: 'unreadable' };
  }
  if (!isObject(root)) return { kind: 'unreadable' };
  if (typeof root.version === 'number' && root.version > RAILWAY_RECORD_VERSION) return { kind: 'newer' };
  // A list of railways of the wrong shape is not replaced by an empty one: the whole text is set aside.
  if (root.railways !== undefined && !Array.isArray(root.railways)) return { kind: 'unreadable' };
  return {
    kind: 'record',
    record: { ...ownKeys(root), version: RAILWAY_RECORD_VERSION, player: readPlayer(root.player), railways: listOr(root.railways).map(readEntry) },
  };
}

export function encodeRecord(record: RailwayRecord): string {
  return JSON.stringify({ ...record, railways: record.railways.map((entry) => (isRailway(entry) ? entry : entry.kept)) });
}

export function findRailway(record: RailwayRecord, id: string | null): Railway | undefined {
  return record.railways.filter(isRailway).find((entry) => entry.id === id);
}

/** True when an entry, readable or not, carries `id`. */
export function holdsId(record: RailwayRecord, id: string): boolean {
  return record.railways.some((entry) => idOf(entry) === id);
}

function idOf(entry: RailwayEntry): unknown {
  if (isRailway(entry)) return entry.id;
  return isObject(entry.kept) ? entry.kept.id : undefined;
}

/** The larger of `floor` and one past the highest `station-<n>` in the layout. */
export function nextStationAfter(layout: Layout, floor: number): number {
  let next = floor;
  for (const station of stationsOf(layout)) {
    const digits = /^station-(\d+)$/.exec(String(station.id))?.[1];
    if (digits !== undefined) next = Math.max(next, Number(digits) + 1);
  }
  return Math.min(next, MAX_STATION_FLOOR);
}

/** The station ids below the floor, which a new station never takes. */
export function retiredStationIds(floor: number): string[] {
  return Array.from({ length: Math.max(0, floor - 1) }, (_, i) => `station-${i + 1}`);
}

function isSound(layout: Layout): boolean {
  return validateLayout(layout).length === 0;
}

/** The record a player of the earlier game starts with: their one save, byte for byte, as their first railway. */
export function copyOldSave(text: string | null): RailwayRecord {
  const record = emptyRecord();
  if (text === null || text === '') return record;
  const decoded = decodeSavedLayout(text);
  const sound = decoded.kind === 'layout' && openable(decoded.layout) && isSound(decoded.layout);
  record.railways.push({
    id: 'railway-1',
    drawing: text,
    sound,
    lastRide: sound ? text : null,
    towns: {},
    nextStation: decoded.kind === 'layout' ? nextStationAfter(decoded.layout, 1) : 1,
  });
  record.player.openId = 'railway-1';
  record.player.lastOwnId = 'railway-1';
  return record;
}

/** A new railway holding `layout`, or `null` when there are six: none is ever replaced. */
export function addRailway(record: RailwayRecord, layout: Layout, floor = 1): { record: RailwayRecord; id: string } | null {
  if (record.railways.length >= MAX_OWN_RAILWAYS) return null;
  let n = 1;
  while (holdsId(record, `railway-${n}`)) n += 1;
  const id = `railway-${n}`;
  const entry: Railway = {
    id,
    drawing: encodeSavedLayout(layout),
    sound: isSound(layout),
    lastRide: null,
    towns: {},
    nextStation: nextStationAfter(layout, floor),
  };
  return { record: { ...record, railways: [...record.railways, entry] }, id };
}

function changeRailway(record: RailwayRecord, id: string, change: (entry: Railway) => Railway): RailwayRecord {
  return { ...record, railways: record.railways.map((entry) => (isRailway(entry) && entry.id === id ? change(entry) : entry)) };
}

/** One more delivery to `stationId`'s town on the railway `id`. An unknown railway changes nothing. */
export function bumpTown(record: RailwayRecord, id: string, stationId: string): RailwayRecord {
  if (!findRailway(record, id)) return record;
  return changeRailway(record, id, (entry) => ({
    ...entry,
    towns: { ...entry.towns, [stationId]: Math.min(MAX_TOWN_COUNT, townCount(entry.towns, stationId) + 1) },
  }));
}

/** True when there is nothing to lose: a readable bare table that was never driven and earned no towns. */
function isUntouched(entry: Railway): boolean {
  if (entry.lastRide !== null || Object.keys(entry.towns ?? {}).length > 0) return false;
  const decoded = decodeSavedLayout(entry.drawing);
  if (decoded.kind !== 'layout') return false;
  const { layout } = decoded;
  return layout.pieces.length === 0 && layout.scenery.length === 0 && (layout.road ?? []).length === 0 && (layout.structures ?? []).length === 0 && !layout.hill;
}

/** The first own railway that is completely bare, which "New railway" takes again instead of adding another. */
export function bareRailway(record: RailwayRecord): Railway | undefined {
  return record.railways.filter(isRailway).find(isUntouched);
}

/**
 * Puts a new railway holding `layout` where the railway `id` stood, with a fresh id, and opens it. `shown`
 * is the drawing the player saw when saying Yes. `null`, so nothing is written, when there is no such
 * railway, its drawing has changed since, or this build cannot read it: what cannot be read is never replaced.
 */
export function replaceRailway(record: RailwayRecord, id: string, layout: Layout, shown: string): { record: RailwayRecord; id: string } | null {
  const index = record.railways.findIndex((entry) => isRailway(entry) && entry.id === id);
  const old = record.railways[index];
  if (!old || !isRailway(old) || old.drawing !== shown || openRailway(old).kind === 'unreadable') return null;
  // One past the highest, never a freed number: another tab may still hold the replaced id and write to it.
  const highest = record.railways.reduce((most, other) => {
    const n = Number(/^railway-(\d+)$/.exec(String(idOf(other)))?.[1] ?? 0);
    return Number.isSafeInteger(n) && n > most ? n : most;
  }, 0);
  const fresh = `railway-${highest + 1}`;
  const entry: Railway = { id: fresh, drawing: encodeSavedLayout(layout), sound: isSound(layout), lastRide: null, towns: {}, nextStation: nextStationAfter(layout, 1) };
  const railways = record.railways.map((other, i) => (i === index ? entry : other));
  return { record: setOpen({ ...record, railways }, fresh), id: fresh };
}

export function saveDrawing(record: RailwayRecord, id: string, layout: Layout, floor = 1): RailwayRecord {
  return changeRailway(record, id, (entry) => ({
    ...entry,
    drawing: encodeSavedLayout(layout),
    sound: isSound(layout),
    nextStation: nextStationAfter(layout, Math.max(entry.nextStation, floor)),
  }));
}

/** Drive was pressed: the drawing is kept as the last ride whenever there is track to drive, sound or not. */
export function markRide(record: RailwayRecord, id: string): RailwayRecord {
  return changeRailway(record, id, (entry) => (rideLayout(entry.drawing) ? { ...entry, lastRide: entry.drawing } : entry));
}

export function setOpen(record: RailwayRecord, id: string | null): RailwayRecord {
  return { ...record, player: { ...record.player, openId: id, lastOwnId: id ?? record.player.lastOwnId } };
}

/**
 * Keeps a changed drawing: into the railway `id`, or into a new one that becomes the open one when
 * there is none (the first change to the ready-made railway). `null` when there are already six.
 */
export function keepDrawing(record: RailwayRecord, id: string | null, layout: Layout, floor = 1): { record: RailwayRecord; id: string } | null {
  if (id !== null && findRailway(record, id)) return { record: saveDrawing(record, id, layout, floor), id };
  const added = addRailway(record, layout, floor);
  return added && { record: setOpen(added.record, added.id), id: added.id };
}

export type OpenedRailway =
  | { kind: 'drive' | 'build'; layout: Layout; lastRide: Layout | null }
  | { kind: 'unreadable'; reason: 'unreadable' | 'newer' };

/** Complaints the game cannot even draw around; anything else opens in building mode. */
const UNDRAWABLE = new Set(['unknown-kind', 'bad-rotation', 'duplicate-id', 'board-size']);

function openable(layout: Layout): boolean {
  return layout.board.cols <= MAX_OPEN_COLS && layout.board.rows <= MAX_OPEN_ROWS;
}

/** The drawing in `text` when the game can draw it and the train has track to drive; else `null`. */
function rideLayout(text: string | null): Layout | null {
  const decoded = decodeSavedLayout(text);
  if (decoded.kind !== 'layout' || !openable(decoded.layout)) return null;
  if (validateLayout(decoded.layout).some((issue) => UNDRAWABLE.has(issue.code))) return null;
  return tidyCopy(decoded.layout) ? decoded.layout : null;
}

/** How a kept railway opens: driving, building (it cannot be driven yet), or not at all. */
export function openRailway(entry: Railway): OpenedRailway {
  const decoded = decodeSavedLayout(entry.drawing);
  if (decoded.kind === 'newer') return { kind: 'unreadable', reason: 'newer' };
  if (decoded.kind !== 'layout' || !openable(decoded.layout)) return { kind: 'unreadable', reason: 'unreadable' };
  const { layout } = decoded;
  const issues = validateLayout(layout);
  if (issues.some((issue) => UNDRAWABLE.has(issue.code))) return { kind: 'unreadable', reason: 'unreadable' };
  const drive = issues.length === 0 && routeStart(layout) !== null;
  return { kind: drive ? 'drive' : 'build', layout, lastRide: rideLayout(entry.lastRide) };
}
