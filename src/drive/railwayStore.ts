/**
 * Reading and writing the railway record. The earlier game's save key is only ever read, the record
 * is never taken away, and a record that cannot be read is copied aside before anything is written
 * over it. One `setItem` holds the whole record, so a refused write leaves the stored one whole.
 */
import { MAX_SAVED_LAYOUT_CHARS } from '../track/savedLayout';
import { SAVED_LAYOUT_KEY } from './layoutStore';
import { copyOldSave, decodeRecord, emptyRecord, encodeRecord, findRailway, isRailway, MAX_RECORD_CHARS, type RailwayRecord } from './railwayRecord';
import { writeRemembered, type StorageLike } from './remembered';

export const RAILWAYS_KEY = 'model-trains.railways';
export const UNREAD_KEY = 'model-trains.railways.unread';

/**
 * `copied`: no record yet, so this one is made from the earlier save. `setAside`: the record cannot be
 * read and will be copied aside before the next write. `newer` and `unavailable` are never written over.
 */
export type ReadRailways =
  | { state: 'record' | 'copied' | 'newer' | 'unavailable'; record: RailwayRecord }
  | { state: 'setAside'; record: RailwayRecord; bad: string };

export type SaveOutcome = 'saved' | 'failed' | 'full' | 'blocked';

/** `undefined` when the storage would not answer, which is not the same as nothing stored. */
function read(storage: StorageLike | null, key: string): string | null | undefined {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return undefined;
  }
}

export function readRailways(storage: StorageLike | null): ReadRailways {
  const text = read(storage, RAILWAYS_KEY);
  if (text === undefined) return { state: 'unavailable', record: emptyRecord() };
  const decoded = text === null ? null : decodeRecord(text);
  if (decoded?.kind === 'record') return { state: 'record', record: decoded.record };
  if (decoded?.kind === 'newer') return { state: 'newer', record: emptyRecord() };
  const old = read(storage, SAVED_LAYOUT_KEY);
  if (old === undefined) return { state: 'unavailable', record: emptyRecord() };
  const record = copyOldSave(old);
  return text === null ? { state: 'copied', record } : { state: 'setAside', record, bad: text };
}

/**
 * True when `next` holds a new or changed drawing too long to be opened again. A drawing already
 * stored that long (an unreadable copy of the earlier save) stays and blocks nothing.
 */
function holdsTooLong(before: RailwayRecord, next: RailwayRecord): boolean {
  const tooLong = (text: string | null, was: string | null | undefined): boolean => text !== null && text !== was && text.length > MAX_SAVED_LAYOUT_CHARS;
  return next.railways.filter(isRailway).some((entry) => {
    const was = findRailway(before, entry.id);
    return tooLong(entry.drawing, was?.drawing) || tooLong(entry.lastRide, was?.lastRide);
  });
}

/**
 * Reads the record again, applies `change` and writes the result, so a second tab's railways are not
 * wiped by a stale copy. `change` answers `null` when there is no room for another railway. What could
 * not be read back (a drawing or a record over its read limit) is `failed` and nothing is written.
 */
export function updateRailways(storage: StorageLike | null, change: (record: RailwayRecord) => RailwayRecord | null): SaveOutcome {
  const current = readRailways(storage);
  if (current.state === 'unavailable') return 'failed';
  if (current.state === 'newer') return 'blocked';
  const next = change(current.record);
  if (!next) return 'full';
  if (holdsTooLong(current.record, next)) return 'failed';
  const text = encodeRecord(next);
  if (text.length > MAX_RECORD_CHARS) return 'failed';
  if (current.state === 'setAside') {
    const aside = read(storage, UNREAD_KEY);
    if (aside !== current.bad && (aside !== null || !writeRemembered(storage, UNREAD_KEY, current.bad))) return 'blocked';
  }
  return writeRemembered(storage, RAILWAYS_KEY, text) ? 'saved' : 'failed';
}
