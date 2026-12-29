import { InstancedMesh, Mesh, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { buildHop, CHEER_NAME, HOP_SECONDS, HOP_STAGGER, MAX_HOPPERS } from './cheer';
import { must } from '../track/testLayouts';
import { disposeTree } from './world';

const from = [new Vector3(0, 0.2, 0)];
const to = [new Vector3(2, 0.1, 1)];

describe('buildHop', () => {
  it('arcs one crate per unit from the wagon to the platform', () => {
    const hop = buildHop({ kind: 'crates', units: 3, from, to });
    expect(hop.group.name).toBe(CHEER_NAME);
    expect(hop.group.children.map((c) => c.name)).toEqual(['hop-1', 'hop-2', 'hop-3']);
    const first = must(hop.group.children[0]);
    hop.place(HOP_SECONDS / 2);
    expect(first.position.y).toBeGreaterThan(0.5);
    hop.place(HOP_SECONDS + 3 * HOP_STAGGER);
    expect(first.position.x).toBeCloseTo(2);
    expect(first.position.z).toBeCloseTo(1);
  });

  it('draws small people instead, never more than six, and none with nowhere to go', () => {
    const hop = buildHop({ kind: 'people', units: 20, from, to });
    expect(hop.group.children.map((c) => (c as InstancedMesh).count)).toEqual([MAX_HOPPERS, MAX_HOPPERS, MAX_HOPPERS]);
    expect(buildHop({ kind: 'crates', units: 3, from: [], to }).group.children).toHaveLength(0);
  });

  it('is freed whole', () => {
    const hop = buildHop({ kind: 'crates', units: 2, from, to });
    const geometry = vi.spyOn((hop.group.children[0] as Mesh).geometry, 'dispose');
    disposeTree(hop.group);
    expect(geometry).toHaveBeenCalledTimes(1);
  });
});
