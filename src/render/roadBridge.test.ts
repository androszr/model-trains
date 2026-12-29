import { Box3, type BufferGeometry, type Group, type Mesh, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import {
  BRIDGE_DECK_DEPTH,
  CLEARANCE_OVER_ROAD,
  LANE_OFFSET,
  LEVEL_HEIGHT,
  PARAPET_THICKNESS,
  ROAD_BRIDGE_DECK_WIDTH,
} from '../track/constants';
import { previewSlope } from '../edit/slope';
import { withEndLevels } from '../track/grade';
import { bridgeParts } from '../track/geometry';
import { CAR_WIDTH } from '../track/cars';
import { makeLayout, must, roadOverRoad, roadOverTrack } from '../track/testLayouts';
import { buildCars } from './cars';
import { buildGhost } from './ghost';
import { buildRoad, ROAD_TOP } from './road';
import { buildTrack } from './track';

const child = (group: Group | undefined, name: string): Group => must(group?.getObjectByName(name)) as Group;
const box = (object: Group | Mesh): Box3 => new Box3().setFromObject(object);

describe('buildRoad with a road bridge', () => {
  const road = buildRoad(roadOverTrack());
  const bridges = child(road, 'road-bridges');

  it('holds a road-bridges group with the five named parts for each deck', () => {
    expect(bridges.children.map((c) => c.name)).toEqual(['bridge:rot-10', 'bridge:rot-11']);
    for (const deck of bridges.children) {
      expect(deck.children.map((c) => c.name)).toEqual(['deck', 'parapet-left', 'parapet-right', 'abutment-near', 'abutment-far']);
    }
  });

  it('puts the deck top at the road height and its underside where a track deck at that level has it', () => {
    const slab = box(child(child(bridges, 'bridge:rot-10') as Group, 'deck'));
    expect(slab.max.y).toBeCloseTo(10 * LEVEL_HEIGHT, 6);
    expect(slab.min.y).toBeCloseTo(10 * LEVEL_HEIGHT - BRIDGE_DECK_DEPTH, 6);
    const track = must(bridgeParts({ kind: 'straight', col: 11, row: 10, rotation: 1, level: 10 }));
    const trackDeck = must(track.find((part) => part.part === 'deck'));
    expect(trackDeck.y - trackDeck.height / 2).toBeCloseTo(slab.min.y, 6);
  });

  it('draws no earth bank under either deck square', () => {
    const bank = must(road.getObjectByName('road-embankment')) as Mesh;
    const geometry: BufferGeometry = bank.geometry;
    const position = geometry.getAttribute('position');
    let inside = 0;
    for (let i = 0; i < position.count; i += 1) {
      const z = position.getZ(i);
      if (z > 10.001 && z < 11.999) inside += 1;
    }
    expect(inside).toBe(0);
    expect(position.count).toBeGreaterThan(0);
  });

  it('is wide enough for the pavements and keeps the parapets clear of a car in its lane', () => {
    const slab = box(child(child(bridges, 'bridge:rot-10') as Group, 'deck'));
    expect(slab.max.x - slab.min.x).toBeCloseTo(ROAD_BRIDGE_DECK_WIDTH, 6);
    expect(LANE_OFFSET + CAR_WIDTH / 2).toBeLessThan(ROAD_BRIDGE_DECK_WIDTH / 2 - PARAPET_THICKNESS);
  });

  it('draws one deck for a road over a road, and nothing for a flat layout', () => {
    expect(child(buildRoad(roadOverRoad()), 'road-bridges').children.map((c) => c.name)).toEqual(['bridge:rr-up-6']);
    const flat = makeLayout([], 4, 4, [], undefined, [{ id: 'a', kind: 'straight', col: 1, row: 1, rotation: 0 }]);
    expect(buildRoad(flat).getObjectByName('road-bridges')).toBeUndefined();
  });

  it('draws no track bridge for a road deck, and cars under a road-over-road deck clear it', () => {
    const track = buildTrack(roadOverTrack());
    expect(must(track.getObjectByName('bridges')).children).toEqual([]);
    const cars = buildCars();
    const top = ROAD_TOP + new Box3().setFromObject(cars).max.y;
    expect(top).toBeLessThan(CLEARANCE_OVER_ROAD * LEVEL_HEIGHT - BRIDGE_DECK_DEPTH);
  });
});

describe('the Slope ghost on the Road layer', () => {
  it('the Slope ghost on Road shows a see-through bridge and no earth bank under the deck', () => {
    const base = roadOverTrack();
    const flat = { ...base, road: (base.road ?? []).map((p) => withEndLevels(p, 0, 0)) };
    const preview = previewSlope(flat, { col: 11, row: 0 }, { col: 11, row: 21 }, 'raise', 'road');
    expect(preview.refused).toEqual([]);
    const ghost = buildGhost(preview.ghost, preview.result.layout);
    const road = must(ghost.getObjectByName('ghost-road'));
    const bridges = road.getObjectByName('road-bridges');
    expect(bridges?.getObjectByName('bridge:rot-10')).toBeDefined();
    const bank = road.getObjectByName('road-embankment') as Mesh | undefined;
    expect(bank).toBeDefined();
    const geometry: BufferGeometry = (bank as Mesh).geometry;
    const z = geometry.getAttribute('position');
    let inside = 0;
    for (let i = 0; i < z.count; i += 1) if (z.getZ(i) > 10.001 && z.getZ(i) < 11.999) inside += 1;
    expect(inside).toBe(0);
    const names: string[] = [];
    ghost.traverse((node: Object3D) => names.push(node.name));
    expect(names).toContain('bridge:rot-11');
  });
});
