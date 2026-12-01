import { InstancedMesh } from 'three';
import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { DEFAULT_TIMETABLE_CONFIG } from '../drive/timetable';
import { buildWaiting } from './waiting';

const capacity = DEFAULT_TIMETABLE_CONFIG.platformCapacity;

function shown(rig: ReturnType<typeof buildWaiting>): number[] {
  const holder = rig.group.getObjectByName('waiting-station-1');
  if (!holder) throw new Error('no waiting-station-1');
  return (holder.children as InstancedMesh[]).map((m) => m.count);
}

describe('buildWaiting', () => {
  it('builds a pool the size of the platform capacity, none showing at first', () => {
    const rig = buildWaiting(sampleLayout, capacity);
    expect(rig.group.name).toBe('waiting');
    expect(shown(rig)).toEqual([0, 0, 0]);
    rig.setCount(capacity);
    expect(shown(rig)).toEqual([capacity, capacity, capacity]);
  });

  it('shows exactly the count asked for, never more than the pool', () => {
    const rig = buildWaiting(sampleLayout, capacity);
    rig.setCount(5);
    expect(shown(rig)).toEqual([5, 5, 5]);
    rig.setCount(0);
    expect(shown(rig)).toEqual([0, 0, 0]);
    rig.setCount(20);
    expect(shown(rig)).toEqual([12, 12, 12]);
    rig.setCount(Number.NaN);
    expect(shown(rig)).toEqual([0, 0, 0]);
  });

  it('shows the count at one station only when given its id', () => {
    const rig = buildWaiting(sampleLayout, capacity);
    const at = (id: string): number[] => ((rig.group.getObjectByName(`waiting-${id}`)?.children ?? []) as InstancedMesh[]).map((m) => m.count);
    rig.setCount(3, 'station-1');
    expect(at('station-1')).toEqual([3, 3, 3]);
    expect(at('station-2')).toEqual([0, 0, 0]);
    expect(at('station-3')).toEqual([0, 0, 0]);
    expect(at('station-4')).toEqual([0, 0, 0]);
    rig.setCount(3);
    for (const id of ['station-1', 'station-2', 'station-3', 'station-4']) expect(at(id), id).toEqual([3, 3, 3]);
  });

  it('is the same pool every time', () => {
    const a = buildWaiting(sampleLayout, capacity);
    const b = buildWaiting(sampleLayout, capacity);
    a.place(3);
    b.place(3);
    const ma = (a.group.getObjectByName('waiting-station-1')?.children[0] as InstancedMesh).instanceMatrix.array;
    const mb = (b.group.getObjectByName('waiting-station-1')?.children[0] as InstancedMesh).instanceMatrix.array;
    expect(Array.from(ma)).toEqual(Array.from(mb));
  });
});

describe('buildWaiting at a goods yard', () => {
  it('builds no pool for the named yard and leaves the others alone', () => {
    const rig = buildWaiting(sampleLayout, capacity, { yardIds: ['station-4'] });
    expect(rig.group.getObjectByName('waiting-station-4')).toBeUndefined();
    rig.setCount(3);
    expect(shown(rig)).toEqual([3, 3, 3]);
  });
});
