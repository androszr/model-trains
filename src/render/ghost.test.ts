import { type Material, type Mesh, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { makeLayout } from '../track/testLayouts';
import type { Layout } from '../track/types';
import { buildGhost, GHOST_NAME, GHOST_OPACITY } from './ghost';
import { buildTrack } from './track';

const withRoad: Layout = makeLayout(
  [
    { id: 'a', kind: 'straight', col: 1, row: 1, rotation: 0 },
    { id: 'b', kind: 'straight', col: 2, row: 1, rotation: 0 },
  ],
  8,
  6,
  [],
  undefined,
  [{ id: 'r', kind: 'straight', col: 1, row: 3, rotation: 0 }],
);

function materialsOf(root: Object3D): Material[] {
  const out: Material[] = [];
  root.traverse((node) => {
    const m = (node as Partial<Mesh>).material;
    if (m) out.push(...(Array.isArray(m) ? m : [m]));
  });
  return out;
}

describe('buildGhost', () => {
  it('is named stroke-ghost and holds nothing a swap of the real parts could find', () => {
    const ghost = buildGhost(withRoad);
    expect(ghost.name).toBe(GHOST_NAME);
    for (const name of ['track', 'road', 'buffer-stops']) expect(ghost.getObjectByName(name)).toBeUndefined();
    let beams = 0;
    ghost.traverse((n) => {
      if (n.name.startsWith('buffer-stop')) beams += 1;
    });
    expect(beams).toBe(0);
    expect(ghost.getObjectByName('ghost-track')).toBeDefined();
    expect(ghost.getObjectByName('ghost-road')).toBeDefined();
  });

  it('draws only see-through surfaces that do not write depth', () => {
    const materials = materialsOf(buildGhost(withRoad));
    expect(materials.length).toBeGreaterThan(0);
    for (const m of materials) {
      expect(m.transparent).toBe(true);
      expect(m.opacity).toBe(GHOST_OPACITY);
      expect(m.depthWrite).toBe(false);
    }
  });

  it('casts and receives no shadow', () => {
    buildGhost(sampleLayout).traverse((n) => {
      expect(n.castShadow).toBe(false);
      expect(n.receiveShadow).toBe(false);
    });
  });

  it('builds from a layout with no pieces', () => {
    expect(() => buildGhost(makeLayout([], 6, 4))).not.toThrow();
  });

  it('shares no material with a separate real build', () => {
    const real = buildTrack(withRoad);
    buildGhost(withRoad);
    for (const m of materialsOf(real)) {
      expect(m.transparent).toBe(false);
      expect(m.opacity).toBe(1);
    }
  });
});
