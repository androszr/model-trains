import { type BoxGeometry, type CylinderGeometry, Group, type InstancedMesh, Matrix4, Mesh, type MeshStandardMaterial, Scene, type Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { CELL_SIZE, FENCE_HEIGHT, FENCE_INSET, LEVEL_HEIGHT, ROAD_WIDTH, SIDEWALK_WIDTH } from '../track/constants';
import { fenceLine, fencePosts, lampSpot, roadCenterline } from '../track/geometry';
import { heightAlong } from '../track/grade';
import { makeLayout, must, oval } from '../track/testLayouts';
import type { FurnitureItem, Layout, RoadPiece } from '../track/types';
import { ease } from './cameraInput';
import { crowdOf } from './crowd';
import { applyDaylight } from './daylight';
import { buildFurniture, buildStreetLamp } from './furniture';

/** Every item as a group of its own, where the crowd draws it, all under one group. */
const furnitureOf = (layout: Layout = sampleLayout) => {
  const crowd = must(crowdOf(buildFurniture(layout)));
  const group = new Group();
  group.name = 'furniture';
  group.add(...crowd.ids().map((id) => must(crowd.objectOf(id))));
  group.updateMatrixWorld(true);
  return group;
};
const item = (id: string) => must((sampleLayout.furniture ?? []).find((f) => f.id === id));
const child = (parent: Object3D, name: string) => must(parent.getObjectByName(name));

/** Distance from a point to the segment between the first and last points of a polyline. */
function distanceToLine(point: { x: number; z: number }, line: { x: number; z: number }[]): number {
  const a = must(line[0]);
  const b = must(line[line.length - 1]);
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(point.x - (a.x + t * dx), point.z - (a.z + t * dz));
}

describe('buildFurniture', () => {
  it('builds one group per item, named by id, in layout order', () => {
    const group = furnitureOf();
    expect(group.name).toBe('furniture');
    expect(group.children.map((c) => c.name)).toEqual((sampleLayout.furniture ?? []).map((i) => i.id));
  });

  it('draws a fence as nine posts between two rails along the inside of its edge', () => {
    const group = child(furnitureOf(), 'fence-12-s');
    expect(group.children.map((c) => c.name)).toEqual([...Array.from({ length: 9 }, (_, n) => `post-${n + 1}`), 'rail-lower', 'rail-upper']);
    const fence = item('fence-12-s');
    const southEdge = fence.row + CELL_SIZE;
    for (let n = 1; n <= 9; n += 1) {
      const at = child(group, `post-${n}`).getWorldPosition(new Vector3());
      expect(Math.abs(at.z - (southEdge - FENCE_INSET))).toBeLessThan(FENCE_INSET + 1e-9);
      expect(at.x).toBeGreaterThan(fence.col);
      expect(at.x).toBeLessThan(fence.col + CELL_SIZE);
    }
    const { from, to } = fenceLine(fence);
    for (const name of ['rail-lower', 'rail-upper']) {
      const rail = child(group, name);
      const at = rail.getWorldPosition(new Vector3());
      expect(at.x).toBeCloseTo((from.x + to.x) / 2, 9);
      expect(at.z).toBeCloseTo((from.z + to.z) / 2, 9);
    }
  });

  it('stands each lamp on the pavement band of its road square', () => {
    const group = furnitureOf();
    const lamps = (sampleLayout.furniture ?? []).filter((f) => f.kind === 'lamp');
    expect(lamps).toHaveLength(3);
    for (const lamp of lamps) {
      const holder = child(group, lamp.id);
      expect(holder.children.map((c) => c.name)).toEqual(['post', 'head']);
      const at = child(holder, 'post').getWorldPosition(new Vector3());
      expect(at.x).toBeGreaterThan(lamp.col);
      expect(at.x).toBeLessThan(lamp.col + CELL_SIZE);
      expect(at.z).toBeGreaterThan(lamp.row);
      expect(at.z).toBeLessThan(lamp.row + CELL_SIZE);
      const piece = must((sampleLayout.road ?? []).find((p) => p.col === lamp.col && p.row === lamp.row));
      const across = distanceToLine(at, roadCenterline(piece));
      expect(across).toBeGreaterThan(ROAD_WIDTH / 2);
      expect(across).toBeLessThan(ROAD_WIDTH / 2 + SIDEWALK_WIDTH);
    }
  });

  it('lifts a lamp with its road when the road is raised or sloped', () => {
    const lamp = item('lamp-block-w');
    const flat = child(child(furnitureOf(), lamp.id), 'post').getWorldPosition(new Vector3()).y;
    const road = (sampleLayout.road ?? []).map((p) => (p.col === lamp.col && p.row === lamp.row ? { ...p, level: 1, rise: 2 } : p));
    const raised = child(child(furnitureOf({ ...sampleLayout, road }), lamp.id), 'post').getWorldPosition(new Vector3()).y;
    expect(raised - flat).toBeCloseTo(LEVEL_HEIGHT * 2, 9);
  });

  it('glows the lamp heads at dusk and leaves posts and fences dark (glow)', () => {
    const scene = new Scene();
    const group = buildFurniture(sampleLayout);
    scene.add(group);
    applyDaylight(scene, group, 0.5);
    let heads = 0;
    group.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      const material = node.material as MeshStandardMaterial;
      if (node.name === 'head') {
        expect(material.emissiveIntensity).toBeCloseTo(ease(0.5), 12);
        heads += (node as InstancedMesh).count;
      } else {
        // A post or rail has no glow colour, so no intensity can light it.
        expect(material.emissive.getHex()).toBe(0);
      }
    });
    expect(heads).toBe(3);
  });

  it('builds an empty group for a layout without the key and for a list that is not a list', () => {
    expect(buildFurniture(makeLayout(oval(0, 0), 4, 3)).children).toEqual([]);
    expect(buildFurniture(sampleLayout).children.length).toBeGreaterThan(0);
    const notAList = { ...sampleLayout, furniture: 'nope' as unknown as Layout['furniture'] };
    expect(buildFurniture(notAList).children).toEqual([]);
  });

  it('is identical on every build', () => {
    const matrices = (group: Object3D) => {
      const found: number[][] = [];
      group.traverse((node) => found.push(node.matrixWorld.toArray()));
      return found;
    };
    expect(matrices(furnitureOf())).toEqual(matrices(furnitureOf()));
  });
});

describe('buildStreetLamp', () => {
  it('stands a lamp where it is told, off any road', () => {
    const lamp = buildStreetLamp({ id: 'town-lamp', kind: 'lamp', col: 1, row: 1, side: 'N' }, 2, 3, 0);
    lamp.updateMatrixWorld(true);
    expect(lamp.name).toBe('town-lamp');
    const head = child(lamp, 'head').getWorldPosition(new Vector3());
    expect([head.x, head.z]).toEqual([2, 3]);
  });
});

describe('fences and lamps drawn together', () => {
  /** Twenty-five fences round the four sides and twenty-five lamps on road straights, some raised. */
  const sides = ['N', 'E', 'S', 'W'] as const;
  const furniture: FurnitureItem[] = Array.from({ length: 50 }, (_, n) => ({
    id: `${n % 2 ? 'lamp' : 'fence'}-${n + 1}`,
    kind: n % 2 ? 'lamp' : 'fence',
    col: n % 10,
    row: Math.floor(n / 10),
    side: n % 2 ? (n % 4 === 1 ? 'N' : 'S') : sides[(n / 2) % 4] ?? 'N',
  }));
  const road: RoadPiece[] = furniture.filter((f) => f.kind === 'lamp').map((f) => ({ id: `road-${f.id}`, kind: 'straight', col: f.col, row: f.row, rotation: 0, level: f.col % 3, sidewalks: true }));
  const layout: Layout = { ...makeLayout([], 10, 5), furniture, road };

  it('keeps every place and size it had when each was drawn alone', () => {
    const line = (part: string, numbers: number[]): string => [part, ...numbers.map((v) => (v + 0).toFixed(4))].join(' ');
    const expected: string[] = [];
    for (const item of furniture) {
      if (item.kind === 'lamp') {
        const piece = must(road.find((p) => p.col === item.col && p.row === item.row));
        const spot = lampSpot(piece, item.side);
        const base = heightAlong(piece, 0.5);
        expected.push(line('stem', [spot.x, base + 0.15, spot.z, 1, 1, 1]), line('head', [spot.x, base + 0.3175, spot.z, 1, 1, 1]));
        continue;
      }
      for (const post of fencePosts(item)) expected.push(line('timber', [post.x, FENCE_HEIGHT / 2, post.z, 0.012, FENCE_HEIGHT, 0.012]));
      const { from, to } = fenceLine(item);
      for (const share of [0.45, 0.85]) {
        expected.push(line('timber', [(from.x + to.x) / 2, FENCE_HEIGHT * share, (from.z + to.z) / 2, Math.hypot(to.x - from.x, to.z - from.z), 0.008, 0.006]));
      }
    }

    const group = buildFurniture(layout);
    expect(must(crowdOf(group)).ids()).toEqual(furniture.map((f) => f.id));
    const drawn: string[] = [];
    const matrix = new Matrix4();
    for (const block of group.children as InstancedMesh[]) {
      for (let n = 0; n < block.count; n += 1) {
        block.getMatrixAt(n, matrix);
        const position = new Vector3().setFromMatrixPosition(matrix);
        const size = new Vector3().setFromMatrixScale(matrix);
        drawn.push(line(block.name, [position.x, position.y, position.z, size.x, size.y, size.z]));
      }
    }
    expect(drawn.sort()).toEqual(expected.sort());
    // The shapes that are not stretched have their own sizes.
    const shape = (name: string) => (must(group.getObjectByName(name)) as Mesh).geometry as BoxGeometry & CylinderGeometry;
    expect(shape('stem').parameters).toMatchObject({ radiusTop: 0.01, radiusBottom: 0.01, height: 0.3 });
    expect(shape('head').parameters).toMatchObject({ width: 0.05, height: 0.035, depth: 0.05 });
  });
});
