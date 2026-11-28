import { describe, expect, it } from 'vitest';
import {
  asCameraPose,
  cameraPoseSlot,
  createSaveTimer,
  decodeSession,
  defineSlot,
  encodeSession,
  migrateSession,
  nearPose,
  POSE_EPSILON,
  readSetting,
  SAVE_AFTER_SECONDS,
  SESSION_KEY,
  SESSION_VERSION,
  stepSaveTimer,
  trackPose,
  writeSetting,
  type CameraPose,
} from './session';
import type { KeyValueStore } from './storage';

function mapStore(initial?: string): KeyValueStore & { map: Map<string, string> } {
  const map = new Map<string, string>();
  if (initial !== undefined) map.set(SESSION_KEY, initial);
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
}

const pose: CameraPose = { target: { x: 1, y: 0, z: -2 }, offset: { x: 3, y: 4, z: 5 } };

describe('session record', () => {
  it('reads back the same pose from a fresh reader', () => {
    const store = mapStore();
    writeSetting(store, cameraPoseSlot, pose);
    const fresh = mapStore(store.map.get(SESSION_KEY));
    expect(readSetting(fresh, cameraPoseSlot)).toEqual(pose);
  });

  it('gives the fallback for an empty store', () => {
    expect(readSetting(mapStore(), cameraPoseSlot)).toBeUndefined();
  });

  it('gives the fallback for garbled text', () => {
    expect(readSetting(mapStore('{not json'), cameraPoseSlot)).toBeUndefined();
  });

  it('gives the fallback when the whole record is an array, a number or a string', () => {
    for (const text of ['[1,2]', '7', '"hello"', 'null']) {
      expect(readSetting(mapStore(text), cameraPoseSlot)).toBeUndefined();
    }
  });

  it('still reads a camera from a record with a higher version', () => {
    const store = mapStore(JSON.stringify({ version: 99, camera: pose }));
    expect(readSetting(store, cameraPoseSlot)).toEqual(pose);
  });

  it('keeps unknown keys byte-for-byte across a write', () => {
    const store = mapStore(JSON.stringify({ version: 1, laterCard: { any: 1 } }));
    writeSetting(store, cameraPoseSlot, pose);
    const saved = JSON.parse(store.map.get(SESSION_KEY) ?? '') as Record<string, unknown>;
    expect(JSON.stringify(saved.laterCard)).toBe('{"any":1}');
    expect(saved.camera).toEqual(pose);
  });

  it('tolerates a removed key beside a valid camera', () => {
    const store = mapStore(JSON.stringify({ version: 1, oldThing: true, camera: pose }));
    expect(readSetting(store, cameraPoseSlot)).toEqual(pose);
  });

  it('rejects a camera with a non-finite number, a missing z or a zero-length offset', () => {
    expect(asCameraPose({ target: { x: 0, y: 0, z: 0 }, offset: { x: Number.NaN, y: 1, z: 1 } })).toBeUndefined();
    expect(asCameraPose({ target: { x: 0, y: 0 }, offset: { x: 1, y: 1, z: 1 } })).toBeUndefined();
    expect(asCameraPose({ target: { x: 0, y: 0, z: 0 }, offset: { x: 0, y: 0, z: 0 } })).toBeUndefined();
    expect(asCameraPose({ target: { x: '0', y: 0, z: 0 }, offset: { x: 1, y: 1, z: 1 } })).toBeUndefined();
    const store = mapStore('{"version":1,"camera":{"target":{"x":0,"y":0,"z":0},"offset":{"x":0,"y":0,"z":0}}}');
    expect(readSetting(store, cameraPoseSlot)).toBeUndefined();
  });

  it('treats a record with no version as empty and replaces it on the next write', () => {
    const store = mapStore(JSON.stringify({ camera: pose, extra: 1 }));
    expect(readSetting(store, cameraPoseSlot)).toBeUndefined();
    writeSetting(store, cameraPoseSlot, pose);
    const saved = JSON.parse(store.map.get(SESSION_KEY) ?? '') as Record<string, unknown>;
    expect(saved.version).toBe(1);
    expect(saved.extra).toBeUndefined();
  });

  it('lets a later card define a slot with no version bump', () => {
    const follow = defineSlot({ key: 'follow', fallback: false, parse: (v) => (typeof v === 'boolean' ? v : undefined) });
    const store = mapStore(JSON.stringify({ version: 1, camera: pose }));
    expect(readSetting(store, follow)).toBe(false);
    writeSetting(store, follow, true);
    expect(readSetting(store, follow)).toBe(true);
    expect(readSetting(store, cameraPoseSlot)).toEqual(pose);
    expect((JSON.parse(store.map.get(SESSION_KEY) ?? '') as { version: number }).version).toBe(SESSION_VERSION);
  });

  it('migrates additively and leaves a newer record alone', () => {
    const migrations = [{ from: 1, apply: (r: { version: number }) => ({ ...r, version: 2, added: 'x' }) }];
    expect(migrateSession({ version: 1, keep: 5 }, migrations)).toEqual({ version: 2, keep: 5, added: 'x' });
    expect(migrateSession({ version: 2, keep: 5 }, migrations)).toEqual({ version: 2, keep: 5 });
    expect(decodeSession('{"version":1}').version).toBe(1);
  });

  it('never lowers a newer version on encode and keeps the newer keys', () => {
    const text = encodeSession({ version: 99, camera: pose, later: 1 });
    expect(JSON.parse(text)).toEqual({ version: 99, camera: pose, later: 1 });
    expect(JSON.parse(encodeSession({ version: 0 })).version).toBe(SESSION_VERSION);
  });
});

describe('stepSaveTimer', () => {
  it('resets and marks dirty on movement without saving', () => {
    const r = stepSaveTimer({ quiet: 0.3, dirty: false }, true, 0.016);
    expect(r).toEqual({ timer: { quiet: 0, dirty: true }, save: false });
  });

  it('accumulates still frames and saves exactly once at the threshold', () => {
    let timer = stepSaveTimer(createSaveTimer(), true, 0.016).timer;
    let saves = 0;
    for (let i = 0; i < 100; i += 1) {
      const r = stepSaveTimer(timer, false, 0.1);
      timer = r.timer;
      if (r.save) saves += 1;
    }
    expect(saves).toBe(1);
    expect(timer.dirty).toBe(false);
  });

  it('does not save before the wait is up', () => {
    const timer = stepSaveTimer(createSaveTimer(), true, 0.016).timer;
    expect(stepSaveTimer(timer, false, SAVE_AFTER_SECONDS - 0.01).save).toBe(false);
  });

  it('never saves from a fresh timer', () => {
    let timer = createSaveTimer();
    for (let i = 0; i < 100; i += 1) {
      const r = stepSaveTimer(timer, false, 0.1);
      expect(r.save).toBe(false);
      timer = r.timer;
    }
  });
});

describe('nearPose', () => {
  it('matches an equal pose', () => {
    expect(nearPose(pose, { target: { ...pose.target }, offset: { ...pose.offset } })).toBe(true);
  });

  it('matches a sub-epsilon drift', () => {
    const drifted = { target: { ...pose.target, x: pose.target.x + POSE_EPSILON / 10 }, offset: { ...pose.offset } };
    expect(nearPose(pose, drifted)).toBe(true);
  });

  it('does not match a real move', () => {
    const moved = { target: { ...pose.target }, offset: { ...pose.offset, y: pose.offset.y + 0.001 } };
    expect(nearPose(pose, moved)).toBe(false);
  });

  it('matches undefined only with undefined', () => {
    expect(nearPose(undefined, undefined)).toBe(true);
    expect(nearPose(pose, undefined)).toBe(false);
  });
});

describe('trackPose with the settle timer', () => {
  it('counts a first view as moved and an identical one as still', () => {
    const first = trackPose(undefined, pose);
    expect(first).toEqual({ moved: true, anchor: pose });
    expect(trackPose(first.anchor, { target: { ...pose.target }, offset: { ...pose.offset } }).moved).toBe(false);
  });

  it('adds slow drift up against the anchor', () => {
    const step = POSE_EPSILON / 4;
    let anchor = pose;
    let movedFrames = 0;
    for (let i = 1; i <= 8; i += 1) {
      const r = trackPose(anchor, { target: { ...pose.target, x: pose.target.x + step * i }, offset: { ...pose.offset } });
      anchor = r.anchor;
      if (r.moved) movedFrames += 1;
    }
    expect(movedFrames).toBeGreaterThan(0);
  });

  it('saves exactly once, soon after a 0.85-per-frame damped glide stops being visible', () => {
    const dt = 1 / 60;
    const pixel = 1e-3;
    let anchor: CameraPose | undefined;
    let timer = createSaveTimer();
    const saves: number[] = [];
    let invisibleFrame = -1;
    for (let n = 0; n < 600; n += 1) {
      const remaining = 0.85 ** n;
      const step = 0.15 * remaining;
      if (invisibleFrame < 0 && step < pixel) invisibleFrame = n;
      const view: CameraPose = { target: { x: 5 - remaining, y: 0, z: 0 }, offset: { ...pose.offset } };
      const tracked = trackPose(anchor, view);
      anchor = tracked.anchor;
      const stepped = stepSaveTimer(timer, tracked.moved, dt);
      timer = stepped.timer;
      if (stepped.save) saves.push(n);
    }
    expect(saves).toHaveLength(1);
    expect(invisibleFrame).toBeGreaterThan(0);
    expect(((saves[0] ?? Number.POSITIVE_INFINITY) - invisibleFrame) * dt).toBeLessThan(1.2);
  });
});
