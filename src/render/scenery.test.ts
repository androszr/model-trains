import { type BoxGeometry, Mesh, MeshStandardMaterial, Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { ease } from './cameraInput';
import { applyDaylight } from './daylight';
import { buildScenery } from './scenery';

const WINDOWS = ['window-1', 'window-2', 'window-3', 'window-4'];

function houses() {
  const scenery = buildScenery(sampleLayout);
  scenery.updateMatrixWorld(true);
  return sampleLayout.scenery.flatMap((item) => {
    const holder = scenery.getObjectByName(item.id);
    return holder ? [{ item, holder }] : [];
  });
}

describe('house windows', () => {
  const buildings = houses().filter((h) => h.item.kind === 'building');

  it('gives every house four windows and no tree any', () => {
    expect(buildings.length).toBeGreaterThan(0);
    for (const { holder } of buildings) expect(holder.children.map((c) => c.name)).toEqual(['walls', 'roof', ...WINDOWS]);
    for (const { item, holder } of houses()) {
      if (item.kind === 'tree') expect(holder.children.some((c) => c.name.startsWith('window'))).toBe(false);
    }
  });

  it('puts each window outside the walls on a long face', () => {
    for (const { holder } of buildings) {
      const walls = holder.getObjectByName('walls') as Mesh;
      const { depth, width } = (walls.geometry as BoxGeometry).parameters;
      const sides = WINDOWS.map((name) => {
        const position = (holder.getObjectByName(name) as Mesh).position;
        expect(Math.abs(position.z)).toBeGreaterThan(depth / 2);
        expect(Math.abs(position.x)).toBeCloseTo(width / 4, 9);
        return Math.sign(position.z);
      });
      expect(sides).toEqual([1, 1, -1, -1]);
    }
  });

  it('is identical on every build', () => {
    const a = houses().filter((h) => h.item.kind === 'building');
    const b = houses().filter((h) => h.item.kind === 'building');
    a.forEach(({ holder }, i) => {
      for (const name of WINDOWS) {
        expect(holder.getObjectByName(name)?.position.toArray()).toEqual(b[i]?.holder.getObjectByName(name)?.position.toArray());
      }
    });
  });

  it('glows by half the fade at the midpoint (glow)', () => {
    const scene = new Scene();
    const scenery = buildScenery(sampleLayout);
    scene.add(scenery);
    applyDaylight(scene, scenery, 0.5);
    let seen = 0;
    scenery.traverse((node) => {
      if (node instanceof Mesh && node.name.startsWith('window')) {
        expect((node.material as MeshStandardMaterial).emissiveIntensity).toBeCloseTo(ease(0.5), 12);
        seen += 1;
      }
    });
    expect(seen).toBeGreaterThan(0);
  });
});
