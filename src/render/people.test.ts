import { Box3, Group, InstancedMesh, Matrix4, type Object3D, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { LAYOUT_OFFSET as O, sampleLayout } from '../layouts/sample';
import { COAT_COUNT } from '../track/people';
import { makeLayout } from '../track/testLayouts';
import type { Layout } from '../track/types';
import { BENCH, PLATFORM_TOP } from './station';
import { boardSize } from '../track/geometry';
import { buildPeople, COATS, coatCount, FORECOURT_GROUND_Y } from './people';
import { SIDEWALK_TOP } from './road';
import { ROAD_WIDTH, SIDEWALK_WIDTH } from '../track/constants';

const { width, depth } = boardSize(sampleLayout);

function parts(root: Object3D): InstancedMesh[] {
  const station = root.getObjectByName('people-station-1');
  if (!station) throw new Error('no people-station-1');
  return station.children as InstancedMesh[];
}

function matrices(mesh: InstancedMesh): Matrix4[] {
  return Array.from({ length: mesh.count }, (_, i) => {
    const m = new Matrix4();
    mesh.getMatrixAt(i, m);
    return m;
  });
}

function decompose(m: Matrix4): { position: Vector3; scale: Vector3 } {
  const position = new Vector3();
  const scale = new Vector3();
  m.decompose(position, new Quaternion(), scale);
  return { position, scale };
}

describe('buildPeople', () => {
  const rig = buildPeople(sampleLayout);
  const [legs, torsos, heads] = parts(rig.group) as [InstancedMesh, InstancedMesh, InstancedMesh];

  it('holds one station group with legs, torsos and heads', () => {
    expect(rig.group.name).toBe('people');
    expect(rig.group.children.map((c) => c.name)).toEqual(['people-station-1', 'people-station-2', 'people-station-3', 'people-station-4']);
    expect(parts(rig.group).map((m) => m.name)).toEqual(['legs', 'torsos', 'heads']);
  });

  it('draws each part as one instanced mesh with count 15 and its own colours', () => {
    for (const mesh of [legs, torsos, heads]) {
      expect(mesh).toBeInstanceOf(InstancedMesh);
      expect(mesh.count).toBe(15);
      expect(mesh.instanceColor).not.toBeNull();
      expect(mesh.castShadow).toBe(true);
      expect(mesh.receiveShadow).toBe(true);
    }
  });

  it('has a coat colour for every coat index', () => {
    expect(COATS.length).toBe(COAT_COUNT);
    expect(coatCount()).toBe(COAT_COUNT);
  });

  it('puts feet on the platform and the grass, and sitters on the bench tops', () => {
    const placements = rig.people[0]?.placements ?? [];
    const legM = matrices(legs).map(decompose);
    const torsoM = matrices(torsos).map(decompose);
    placements.forEach((p, i) => {
      const leg = legM[i];
      const torso = torsoM[i];
      if (!leg || !torso) throw new Error('missing instance');
      if (p.role === 'standing') expect(leg.position.y - leg.scale.y / 2).toBeCloseTo(PLATFORM_TOP, 6);
      if (p.role === 'walking') expect(leg.position.y - leg.scale.y / 2).toBeCloseTo(SIDEWALK_TOP, 6);
      if (p.role === 'sitting') expect(torso.position.y - torso.scale.y / 2).toBeCloseTo(PLATFORM_TOP + BENCH.height, 6);
    });
    expect(placements.filter((p) => p.role === 'standing')).toHaveLength(6);
    expect(placements.filter((p) => p.role === 'sitting')).toHaveLength(4);
    expect(placements.filter((p) => p.role === 'walking')).toHaveLength(5);
  });

  it('keeps everyone within the platform squares and the forecourt row', () => {
    const world = new Group();
    world.position.set(-width / 2, 0, -depth / 2);
    world.add(rig.group);
    world.updateMatrixWorld(true);
    const box = new Box3();
    for (const mesh of [legs, torsos, heads]) {
      for (const m of matrices(mesh)) {
        const { position } = decompose(m.clone().premultiply(mesh.matrixWorld));
        box.expandByPoint(position);
      }
    }
    expect(box.min.x).toBeGreaterThanOrEqual(8 + O.col - width / 2 - 1e-6);
    expect(box.max.x).toBeLessThanOrEqual(16 + O.col - width / 2 + 1e-6);
    expect(box.min.z).toBeGreaterThanOrEqual(1.8 + O.row - depth / 2 - 1e-6);
    expect(box.max.z).toBeLessThanOrEqual(4.0 + O.row - depth / 2 + 1e-6);
  });

  it('keeps walkers on the station-side pavement, never over the road surface, at pavement height', () => {
    const fresh = buildPeople(sampleLayout);
    const world = new Group();
    world.add(fresh.group);
    const mesh = parts(fresh.group)[0] as InstancedMesh;
    const roles = fresh.people[0]?.placements.map((p) => p.role) ?? [];
    const streetCentre = 3 + O.row + 0.5;
    for (const seconds of [0, 1, 2.5, 4, 7, 11, 20]) {
      fresh.place(seconds);
      world.updateMatrixWorld(true);
      matrices(mesh).forEach((m, i) => {
        if (roles[i] !== 'walking') return;
        const { position, scale } = decompose(m.clone().premultiply(mesh.matrixWorld));
        const off = streetCentre - position.z;
        expect(off).toBeGreaterThanOrEqual(ROAD_WIDTH / 2);
        expect(off).toBeLessThanOrEqual(ROAD_WIDTH / 2 + SIDEWALK_WIDTH);
        expect(position.y - scale.y / 2).toBeCloseTo(SIDEWALK_TOP, 6);
      });
    }
  });

  it('keeps a station with no street walking on the bare ground', () => {
    const bare = { ...sampleLayout, road: [] };
    const fresh = buildPeople(bare);
    const mesh = parts(fresh.group)[0] as InstancedMesh;
    const placements = fresh.people[0]?.placements ?? [];
    expect(placements.filter((p) => p.role === 'walking')).toHaveLength(5);
    matrices(mesh).forEach((m, i) => {
      if (placements[i]?.role !== 'walking') return;
      const { position, scale } = decompose(m);
      expect(position.y - scale.y / 2).toBeCloseTo(FORECOURT_GROUND_Y, 6);
    });
  });

  it('moves walkers but not sitters between place(0) and place(3)', () => {
    const fresh = buildPeople(sampleLayout);
    const [l] = parts(fresh.group) as [InstancedMesh];
    const before = matrices(l);
    fresh.place(3);
    const after = matrices(l);
    const roles = fresh.people[0]?.placements.map((p) => p.role) ?? [];
    const moved = (i: number): boolean => !before[i]?.equals(after[i] as Matrix4);
    expect(roles.some((r, i) => r === 'walking' && moved(i))).toBe(true);
    expect(roles.some((r, i) => r === 'sitting' && moved(i))).toBe(false);
  });

  it('builds the same crowd every time (deterministic)', () => {
    const again = buildPeople(sampleLayout);
    const mine = parts(again.group).map((m) => matrices(m).map((x) => x.elements));
    expect(mine).toEqual(parts(rig.group).map((m) => matrices(m).map((x) => x.elements)));
    expect(again.people).toEqual(rig.people);
  });
});

describe('buildPeople edge layouts', () => {
  it('leaves out the walkers when a tree stands in the forecourt (count 10)', () => {
    const layout: Layout = { ...sampleLayout, scenery: [...sampleLayout.scenery, { id: 'tree-x', kind: 'tree', col: 10 + O.col, row: 3 + O.row }] };
    const [legs] = parts(buildPeople(layout).group) as [InstancedMesh];
    expect(legs.count).toBe(10);
  });

  it('builds an empty group for a broken station run without throwing', () => {
    const layout: Layout = {
      ...sampleLayout,
      structures: [{ id: 'st', kind: 'station', name: 'x', pieceIds: ['missing'], side: 'S' }],
    };
    const rig = buildPeople(layout);
    expect(rig.group.name).toBe('people');
    expect(rig.group.children).toHaveLength(0);
  });

  it('builds an empty group for a layout without structures', () => {
    const layout = makeLayout([], 4, 4);
    expect(buildPeople(layout).group.children).toHaveLength(0);
  });
});

describe('buildPeople at a goods yard', () => {
  it('builds nobody for the named yard', () => {
    const rig = buildPeople(sampleLayout, { yardIds: ['station-4'] });
    expect(rig.group.children.map((c) => c.name)).toEqual(['people-station-1', 'people-station-2', 'people-station-3']);
    expect(rig.people).toHaveLength(3);
  });
});
