import { type InstancedMesh, Mesh, MeshStandardMaterial, Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { CELL_SIZE } from '../track/constants';
import { cellCenter, scatterInCell } from '../track/geometry';
import { makeLayout, must } from '../track/testLayouts';
import type { SceneryItem } from '../track/types';
import { ease } from './cameraInput';
import { crowdOf } from './crowd';
import { applyDaylight } from './daylight';
import { hashUnit } from './hash';
import { buildScenery, FOLIAGE_COLOURS, ROOF_COLOURS, WALL_COLOURS } from './scenery';

const WINDOWS = ['window-1', 'window-2', 'window-3', 'window-4'];

/** Every item as a group of its own, where the crowd draws it. */
function houses() {
  const crowd = must(crowdOf(buildScenery(sampleLayout)));
  return sampleLayout.scenery.map((item) => {
    const holder = must(crowd.objectOf(item.id));
    holder.updateMatrixWorld(true);
    return { item, holder };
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
      const { x: width, z: depth } = (holder.getObjectByName('walls') as Mesh).scale;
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
      if (node instanceof Mesh && node.name === 'window') {
        expect((node.material as MeshStandardMaterial).emissiveIntensity).toBeCloseTo(ease(0.5), 12);
        seen += 1;
      }
    });
    expect(seen).toBeGreaterThan(0);
  });
});

/** Fifty items, houses and trees in turn, with the ids a player's own table would give them. */
const FIFTY: SceneryItem[] = Array.from({ length: 50 }, (_, n) => ({
  id: `${n % 2 ? 'tree' : 'building'}-${Math.floor(n / 2) + 1}`,
  kind: n % 2 ? 'tree' : 'building',
  col: n % 10,
  row: Math.floor(n / 10),
}));

const colourAt = (mesh: InstancedMesh, n: number): number[] => [...(mesh.instanceColor?.array.slice(n * 3, n * 3 + 3) ?? [])];

describe('houses and trees drawn together', () => {
  const layout = makeLayout([], 20, 20, FIFTY);
  const crowd = () => must(crowdOf(buildScenery(layout)));

  it('keeps every place and size it had when each was drawn alone', () => {
    const built = crowd();
    expect(built.ids()).toEqual(FIFTY.map((item) => item.id));
    for (const item of FIFTY) {
      const holder = must(built.objectOf(item.id));
      const spot = item.kind === 'tree' ? scatterInCell(item.col, item.row, hashUnit(item.id, 7), hashUnit(item.id, 8)) : cellCenter(item.col, item.row);
      expect([holder.position.x, holder.position.y, holder.position.z, holder.rotation.y]).toEqual([spot.x, 0, spot.z, hashUnit(item.id, 5) * Math.PI * 2]);
      if (item.kind === 'building') {
        const height = 0.25 + 0.2 * hashUnit(item.id, 3);
        const walls = must(holder.getObjectByName('walls'));
        expect(walls.scale.toArray()).toEqual([(0.45 + 0.2 * hashUnit(item.id, 1)) * CELL_SIZE, height, (0.35 + 0.15 * hashUnit(item.id, 2)) * CELL_SIZE]);
        expect(walls.position.y).toBe(height / 2);
        const roof = must(holder.getObjectByName('roof'));
        expect(roof.position.y).toBe(height);
        expect(roof.scale.y).toBe(0.15 + 0.08 * hashUnit(item.id, 4));
      } else {
        const scale = 0.7 + 0.6 * hashUnit(item.id, 1);
        const variant = Math.floor(hashUnit(item.id, 6) * 3);
        holder.updateMatrixWorld(true);
        const size = new Vector3().setFromMatrixScale(must(holder.getObjectByName('trunk')).matrixWorld);
        expect(size.x).toBeCloseTo(scale, 9);
        expect(size.y).toBeCloseTo(([0.18, 0.24, 0.25][variant] ?? 0) * scale, 9);
        const crown = must(holder.getObjectByName(['crown-conifer', 'crown-broadleaf', 'crown-pine'][variant] ?? ''));
        expect(crown.scale.x).toBeCloseTo(([0.2, 0.22, 0.16][variant] ?? 0) * scale, 9);
      }
    }
  });

  it('paints by name, in several colours, the same on every build and on a bigger table', () => {
    const painted = (of: typeof layout) => {
      const built = must(crowdOf(buildScenery(of)));
      return FIFTY.map((item) => must(built.objectOf(item.id)).children.map((part) => ((part as Mesh).material as MeshStandardMaterial).color.getHex()));
    };
    const first = painted(layout);
    expect(painted(layout)).toEqual(first);
    expect(painted(makeLayout([], 40, 24, FIFTY.map((item) => ({ ...item, col: item.col + 4, row: item.row + 3 }))))).toEqual(first);
    const used = (kind: string, child: number) => new Set(FIFTY.flatMap((item, n) => (item.kind === kind ? [must(first[n]?.[child])] : [])));
    expect(used('building', 0)).toEqual(new Set(WALL_COLOURS));
    expect(used('building', 1)).toEqual(new Set(ROOF_COLOURS));
    expect(used('tree', 1)).toEqual(new Set(FOLIAGE_COLOURS));
  });

  it('draws one kind together, in blocks of eight squares, each with its own colours', () => {
    const blocks = buildScenery(layout).children as InstancedMesh[];
    // Ten columns and five rows of squares: two blocks of eight across and one down.
    expect(blocks.filter((b) => b.name === 'walls')).toHaveLength(2);
    expect(blocks.filter((b) => b.name === 'walls').reduce((sum, b) => sum + b.count, 0)).toBe(25);
    expect(blocks.filter((b) => b.name === 'window').reduce((sum, b) => sum + b.count, 0)).toBe(100);
    const walls = must(blocks.find((b) => b.name === 'walls'));
    expect(colourAt(walls, 0)).toHaveLength(3);
  });
});
