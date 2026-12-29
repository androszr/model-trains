import { AdditiveBlending, type Mesh, type MeshBasicMaterial, type Sprite } from 'three';
import { describe, expect, it } from 'vitest';
import { emptyLayout } from '../edit/empty';
import { sampleLayout } from '../layouts/sample';
import { boardSize } from '../track/geometry';
import { setLampRole } from './lamps';
import { buildLocomotive } from './locomotive';
import { PALETTE } from './palette';
import { HALO_RADIUS, type Glass, REFLECTION_DUSK, reflectionSpot, reflectionStrength } from './reflection';
import { WALL_THICKNESS } from './room';
import { CAMERA_MARGIN, DESK_Z, roomBox, windowOpening } from './roomCamera';
import {
  buildWindowGlass,
  collectStationLampHeads,
  engineLampOf,
  GLASS_OPACITY,
  placeReflections,
  SPOT_LIFT,
  SPOT_OPACITY,
  stationReflector,
  WINDOW_GLASS_NAME,
} from './windowGlass';
import { buildWorld } from './world';

function must<T>(value: T | undefined | null): T {
  if (value === undefined || value === null) throw new Error('missing');
  return value;
}

const room = roomBox(boardSize(sampleLayout));

function worldOf(layout = sampleLayout) {
  const world = buildWorld(layout);
  world.updateMatrixWorld(true);
  return world;
}

function reflectors() {
  const world = worldOf();
  const locomotive = buildLocomotive();
  setLampRole(must(locomotive.getObjectByName('lamp-nose')), 'head');
  locomotive.position.set(-5, 0, 3);
  locomotive.updateMatrixWorld(true);
  return [...collectStationLampHeads(world).map(stationReflector), ...engineLampOf(locomotive)];
}

const deskCamera = { x: room.maxX - 45, y: room.minY + 34, z: DESK_Z };

function sprites(group: ReturnType<typeof buildWindowGlass>): Sprite[] {
  return (group.getObjectByName('reflections')?.children ?? []) as Sprite[];
}

describe('buildWindowGlass', () => {
  it('is one pane and an empty pool, bounded by the opening', () => {
    const group = buildWindowGlass(room);
    expect(group.name).toBe(WINDOW_GLASS_NAME);
    expect(group.children.map((c) => c.name)).toEqual(['glass', 'reflections']);
    const glass = group.userData.glass as Glass;
    const opening = windowOpening(room);
    expect([glass.minY, glass.maxY, glass.minZ, glass.maxZ]).toEqual([opening.minY, opening.maxY, opening.minZ, opening.maxZ]);
    expect(glass.x).toBeGreaterThan(room.maxX);
    expect(glass.x).toBeLessThan(room.maxX + WALL_THICKNESS);
    expect(buildWindowGlass(room).userData.glass).toEqual(glass);
  });

  it('is an unlit, see-through pane outside the shadow pass', () => {
    const mesh = buildWindowGlass(room).getObjectByName('glass') as Mesh;
    const material = mesh.material as MeshBasicMaterial;
    expect(material.type).toBe('MeshBasicMaterial');
    expect(material.transparent).toBe(true);
    expect(material.opacity).toBe(GLASS_OPACITY);
    expect(material.depthWrite).toBe(false);
    expect(mesh.castShadow).toBe(false);
    expect(mesh.receiveShadow).toBe(false);
  });
});

describe('the lamp collectors', () => {
  it('finds the eight station lamp heads of the sample board', () => {
    const heads = collectStationLampHeads(worldOf());
    expect(heads).toHaveLength(8);
    for (const head of heads) expect(head.name).toBe('head');
  });

  it('finds none without stations', () => {
    expect(collectStationLampHeads(worldOf(emptyLayout(sampleLayout)))).toEqual([]);
  });

  it('gives a station reflector its palette colour, halo and a place above the grass', () => {
    const [head] = collectStationLampHeads(worldOf());
    const r = stationReflector(must(head));
    expect(r.color).toBe(PALETTE.stationLampGlow);
    expect(r.radius).toBe(HALO_RADIUS.station);
    expect(r.position.y).toBeGreaterThan(0);
  });

  it('gives the engine lamp by role, and nothing when off or missing', () => {
    const locomotive = buildLocomotive();
    const nose = must(locomotive.getObjectByName('lamp-nose'));
    setLampRole(nose, 'head');
    expect(engineLampOf(locomotive).map((r) => r.color)).toEqual([PALETTE.lampGlow]);
    setLampRole(nose, 'tail');
    expect(engineLampOf(locomotive).map((r) => r.color)).toEqual([PALETTE.lampRed]);
    setLampRole(nose, 'off');
    expect(engineLampOf(locomotive)).toEqual([]);
    expect(engineLampOf(worldOf())).toEqual([]);
  });
});

describe('placeReflections', () => {
  it('shows spots on the glass at night, sized by the maths', () => {
    const group = buildWindowGlass(room);
    const glass = group.userData.glass as Glass;
    const list = reflectors();
    expect(list).toHaveLength(9);
    placeReflections(group, deskCamera, list, 1);
    const all = sprites(group);
    expect(all).toHaveLength(9);
    let shown = 0;
    all.forEach((sprite, i) => {
      const spot = reflectionSpot(deskCamera, must(list[i]).position, glass);
      expect(sprite.visible).toBe(spot !== null);
      expect(sprite.material.blending).toBe(AdditiveBlending);
      if (!spot) return;
      shown += 1;
      expect(sprite.position.x).toBe(glass.x - SPOT_LIFT);
      expect(sprite.position.y).toBeGreaterThanOrEqual(glass.minY);
      expect(sprite.position.y).toBeLessThanOrEqual(glass.maxY);
      expect(sprite.position.z).toBeGreaterThanOrEqual(glass.minZ);
      expect(sprite.position.z).toBeLessThanOrEqual(glass.maxZ);
      expect(sprite.scale.x).toBeCloseTo(2 * must(list[i]).radius * spot.scale, 9);
      expect(sprite.material.opacity).toBe(SPOT_OPACITY);
    });
    expect(shown).toBeGreaterThan(0);
  });

  it('shows nothing by day and a faint spot at dusk', () => {
    const group = buildWindowGlass(room);
    const list = reflectors();
    placeReflections(group, deskCamera, list, reflectionStrength(0));
    expect(sprites(group).every((s) => !s.visible)).toBe(true);
    placeReflections(group, deskCamera, list, reflectionStrength(1));
    const lit = sprites(group).filter((s) => s.visible);
    expect(lit.length).toBeGreaterThan(0);
    for (const s of lit) expect(s.material.opacity).toBeCloseTo(SPOT_OPACITY * REFLECTION_DUSK, 9);
  });

  it('hides the surplus when there are fewer reflectors and adds none', () => {
    const group = buildWindowGlass(room);
    const list = reflectors();
    placeReflections(group, deskCamera, list, 1);
    placeReflections(group, deskCamera, list.slice(0, 2), 1);
    expect(sprites(group)).toHaveLength(9);
    expect(sprites(group).slice(2).every((s) => !s.visible)).toBe(true);
  });

  it('keeps every spot inside the bounds from the far west wall', () => {
    const group = buildWindowGlass(room);
    const glass = group.userData.glass as Glass;
    placeReflections(group, { x: room.minX + CAMERA_MARGIN, y: room.minY + 30, z: DESK_Z }, reflectors(), 1);
    for (const s of sprites(group).filter((c) => c.visible)) {
      expect(s.position.y).toBeGreaterThanOrEqual(glass.minY);
      expect(s.position.y).toBeLessThanOrEqual(glass.maxY);
      expect(s.position.z).toBeGreaterThanOrEqual(glass.minZ);
      expect(s.position.z).toBeLessThanOrEqual(glass.maxZ);
    }
  });
});
