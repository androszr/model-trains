import type { KeyValueStore } from './storage';

/** The one storage key for the whole session record. */
export const SESSION_KEY = 'model-trains:session';
/** Bumped only for a shape change that needs an additive `MIGRATIONS` entry — never for a new slot. */
export const SESSION_VERSION = 1;

/** The saved note: a version, and one entry per remembered setting (its slot's key). Unknown keys are kept. */
export interface SessionRecord {
  version: number;
  [key: string]: unknown;
}

export interface SessionMigration {
  from: number;
  apply(record: SessionRecord): SessionRecord;
}

/** Every entry must only add keys with defaults, never remove or rename one. */
export const MIGRATIONS: readonly SessionMigration[] = [];

const emptyRecord = (): SessionRecord => ({ version: SESSION_VERSION });

/**
 * Steps a record up through `migrations`, one version at a time. A record at a
 * higher version than this build knows is returned unchanged: it is read slot
 * by slot, so an older build after a downgrade still opens a newer note.
 */
export function migrateSession(record: SessionRecord, migrations: readonly SessionMigration[] = MIGRATIONS): SessionRecord {
  let current = record;
  for (const migration of migrations) {
    if (migration.from === current.version) current = migration.apply(current);
  }
  return current;
}

/** Reads a stored note safely: anything unreadable is "nothing saved". */
export function decodeSession(text: string | null | undefined): SessionRecord {
  if (typeof text !== 'string') return emptyRecord();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return emptyRecord();
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return emptyRecord();
  const record = parsed as Record<string, unknown>;
  const version = record.version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) return emptyRecord();
  return migrateSession(record as SessionRecord);
}

/**
 * Writes every key as it is, so a newer build's keys survive. The version is
 * never lowered: a note a newer build wrote keeps its number when an older
 * build saves into it, so the newer build does not migrate it a second time.
 */
export function encodeSession(record: SessionRecord): string {
  const version = Number.isInteger(record.version) && record.version > SESSION_VERSION ? record.version : SESSION_VERSION;
  return JSON.stringify({ ...record, version });
}

/** One remembered setting: where it lives in the record, its starting value, and its check. */
export interface SessionSlot<T> {
  key: string;
  fallback: T;
  /** Returns the value when `value` is valid, else `undefined` (the fallback is used). */
  parse(value: unknown): T | undefined;
}

/**
 * The extension point. To remember a setting, define a slot in your own module
 * with `defineSlot({ key, fallback, parse })`, then call `readSetting` and
 * `writeSetting`. Never bump `SESSION_VERSION` for a new key: a missing key
 * reads as the slot's fallback, and unknown keys survive every write.
 */
export function defineSlot<T>(slot: SessionSlot<T>): SessionSlot<T> {
  return slot;
}

export function readSetting<T>(store: KeyValueStore, slot: SessionSlot<T>): T {
  const record = decodeSession(store.getItem(SESSION_KEY));
  return slot.parse(record[slot.key]) ?? slot.fallback;
}

export function writeSetting<T>(store: KeyValueStore, slot: SessionSlot<T>, value: T): void {
  const record = decodeSession(store.getItem(SESSION_KEY));
  record[slot.key] = value;
  store.setItem(SESSION_KEY, encodeSession(record));
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** The view: where the orbit target is, and the camera's offset from it. */
export interface CameraPose {
  target: Vec3;
  offset: Vec3;
}

export function asVec3(value: unknown): Vec3 | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { x, y, z } = value as Record<string, unknown>;
  if (typeof x !== 'number' || typeof y !== 'number' || typeof z !== 'number') return undefined;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return undefined;
  return { x, y, z };
}

export function asCameraPose(value: unknown): CameraPose | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const target = asVec3((value as Record<string, unknown>).target);
  const offset = asVec3((value as Record<string, unknown>).offset);
  if (!target || !offset) return undefined;
  if (Math.hypot(offset.x, offset.y, offset.z) <= 0) return undefined;
  return { target, offset };
}

export const cameraPoseSlot = defineSlot<CameraPose | undefined>({ key: 'camera', fallback: undefined, parse: asCameraPose });

export function samePose(a: CameraPose | undefined, b: CameraPose | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  return (
    a.target.x === b.target.x && a.target.y === b.target.y && a.target.z === b.target.z &&
    a.offset.x === b.offset.x && a.offset.y === b.offset.y && a.offset.z === b.offset.z
  );
}

/** Drift below this, per component, is the damping's invisible tail and counts as holding still. */
export const POSE_EPSILON = 1e-4;

/** Whether two views differ by less than `POSE_EPSILON` in every component; `undefined` only matches `undefined`. */
export function nearPose(a: CameraPose | undefined, b: CameraPose | undefined, epsilon = POSE_EPSILON): boolean {
  if (a === undefined || b === undefined) return a === b;
  const close = (p: number, q: number): boolean => Math.abs(p - q) <= epsilon;
  return (
    close(a.target.x, b.target.x) && close(a.target.y, b.target.y) && close(a.target.z, b.target.z) &&
    close(a.offset.x, b.offset.x) && close(a.offset.y, b.offset.y) && close(a.offset.z, b.offset.z)
  );
}

/**
 * One frame of "has the view moved". `anchor` is the view last judged to have moved; the new view
 * counts as moved only when it is further than `epsilon` from the anchor, and then becomes the
 * anchor. Comparing with the anchor, not the previous frame, makes slow drift add up.
 */
export function trackPose(
  anchor: CameraPose | undefined,
  now: CameraPose,
  epsilon = POSE_EPSILON,
): { moved: boolean; anchor: CameraPose } {
  return nearPose(anchor, now, epsilon) ? { moved: false, anchor: anchor as CameraPose } : { moved: true, anchor: now };
}

/** How long the view must hold still before it is written. */
export const SAVE_AFTER_SECONDS = 0.5;

export interface SaveTimer {
  quiet: number;
  dirty: boolean;
}

export function createSaveTimer(): SaveTimer {
  return { quiet: 0, dirty: false };
}

/** One frame: movement resets the wait; a settled, unsaved view asks for exactly one save. */
export function stepSaveTimer(timer: SaveTimer, moved: boolean, dt: number): { timer: SaveTimer; save: boolean } {
  if (moved) return { timer: { quiet: 0, dirty: true }, save: false };
  const quiet = timer.quiet + dt;
  if (timer.dirty && quiet >= SAVE_AFTER_SECONDS) return { timer: { quiet, dirty: false }, save: true };
  return { timer: { quiet, dirty: timer.dirty }, save: false };
}
