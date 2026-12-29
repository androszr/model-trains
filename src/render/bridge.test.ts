import { Box3, type Group, type Material, type Mesh, type MeshStandardMaterial, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { previewSlope } from '../edit/slope';
import { withEndLevels } from '../track/grade';
import type { Layout } from '../track/types';
import { BRIDGE_DECK_DEPTH, BRIDGE_DECK_WIDTH, CLEARANCE_OVER_ROAD, CLEARANCE_OVER_TRACK, LEVEL_HEIGHT, MAX_TRACK_LEVEL } from '../track/constants';
import { bridgeParts } from '../track/geometry';
import { bridgeEight, gradeLine, must, trackOverRoad } from '../track/testLayouts';
import { MAX_WAGON_COUNT } from '../track/wagons';
import { buildBridges } from './bridge';
import { buildCars } from './cars';
import { buildCoaches } from './coaches';
import { buildGhost } from './ghost';
import { buildLocomotive } from './locomotive';
import { PALETTE } from './palette';
import { buildTrack, RAIL_TOP } from './track';
import { buildWagons } from './wagons';

const child = (group: Group | undefined, name: string): Group => must(group?.getObjectByName(name)) as Group;
const box = (object: Group | Mesh): Box3 => new Box3().setFromObject(object);

/**
 * The height of the highest solid part of a vehicle model: the lamps' translucent glow cones are light, not
 * metal, and are left out (a deck is no obstacle to a halo).
 */
function solidTop(model: Object3D): number {
  model.updateMatrixWorld(true);
  let top = 0;
  model.traverse((node) => {
    const mesh = node as Partial<Mesh>;
    if (!mesh.geometry || !mesh.material) return;
    const material: Material = Array.isArray(mesh.material) ? (mesh.material[0] as Material) : mesh.material;
    if (material.transparent) return;
    top = Math.max(top, new Box3().setFromObject(node).max.y);
  });
  return top;
}

describe('buildTrack with a bridge', () => {
  const track = buildTrack(bridgeEight());
  const bridges = child(track, 'bridges');
  const deck = child(bridges, 'bridge:b8-up-11');

  it('holds a bridge group with the five named parts for the deck and nothing for the ramps', () => {
    expect(bridges.children.map((c) => c.name)).toEqual(['bridge:b8-up-11']);
    expect(deck.children.map((c) => c.name)).toEqual(['deck', 'parapet-left', 'parapet-right', 'abutment-near', 'abutment-far']);
  });

  it('puts the deck top at the track height and its underside a slab below', () => {
    const slab = box(child(deck, 'deck'));
    expect(slab.max.y).toBeCloseTo(CLEARANCE_OVER_TRACK * LEVEL_HEIGHT, 6);
    expect(slab.min.y).toBeCloseTo(CLEARANCE_OVER_TRACK * LEVEL_HEIGHT - BRIDGE_DECK_DEPTH, 6);
    expect(slab.max.x - slab.min.x).toBeCloseTo(BRIDGE_DECK_WIDTH, 6);
    expect(slab.max.z - slab.min.z).toBeCloseTo(1, 6);
  });

  it('draws no earth bank under the deck, only on the ramps either side', () => {
    const bank = must(track.getObjectByName('embankment')) as Mesh;
    // The same railway with nothing under the deck square: its deck is an ordinary raised straight with a bank of its own.
    const eight = bridgeEight();
    const alone = buildTrack({ ...eight, pieces: eight.pieces.filter((p) => p.id !== 'b8-low-11') });
    const aloneBank = must(alone.getObjectByName('embankment')) as Mesh;
    expect(bank.geometry.getAttribute('position').count).toBeGreaterThan(0);
    expect(bank.geometry.getAttribute('position').count).toBeLessThan(aloneBank.geometry.getAttribute('position').count);
    expect(alone.getObjectByName('bridges')?.children).toEqual([]);
  });

  it('stands the stone end walls on the square edges, the full square wide, clear of the line below', () => {
    const near = box(child(deck, 'abutment-near'));
    const far = box(child(deck, 'abutment-far'));
    // The deck runs north to south down column 11: its end walls are on the square's north and south edges.
    expect(near.min.z).toBeCloseTo(11, 6);
    expect(far.max.z).toBeCloseTo(12, 6);
    for (const wall of [near, far]) {
      expect(wall.min.x).toBeCloseTo(11, 6);
      expect(wall.max.x).toBeCloseTo(12, 6);
      expect(wall.min.y).toBeCloseTo(0, 6);
      expect(wall.max.y).toBeCloseTo(CLEARANCE_OVER_TRACK * LEVEL_HEIGHT - BRIDGE_DECK_DEPTH, 6);
    }
    // The line under the bridge crosses the middle of the square, between the walls.
    expect(near.max.z).toBeLessThan(11.5);
    expect(far.min.z).toBeGreaterThan(11.5);
  });

  it('colours the deck and the stone from the palette', () => {
    const colour = (mesh: Group): number => ((mesh as unknown as Mesh).material as MeshStandardMaterial).color.getHex();
    expect(colour(child(deck, 'deck'))).toBe(PALETTE.bridgeDeck);
    expect(colour(child(deck, 'abutment-near'))).toBe(PALETTE.bridgeStone);
    expect(colour(child(deck, 'parapet-left'))).toBe(PALETTE.bridgeStone);
  });

  it('draws an empty bridges group for a layout with none, and draws a deck even while it is still too low', () => {
    expect(buildTrack(gradeLine()).getObjectByName('bridges')?.children).toEqual([]);
    const low = trackOverRoad();
    const lowered = { ...low, pieces: low.pieces.map((p) => (p.id === 'o-top-7' ? { ...p, level: 2 } : p)) };
    expect(buildBridges(lowered).children.map((c) => c.name)).toEqual(['bridge:o-top-7']);
  });

  it('draws a ghost layout\'s deck from the context that holds the line below it', () => {
    const eight = bridgeEight();
    const ghost = { ...eight, pieces: eight.pieces.filter((p) => p.id === 'b8-up-11') };
    expect(buildBridges(ghost).children).toEqual([]);
    expect(buildBridges(ghost, eight).children.map((c) => c.name)).toEqual(['bridge:b8-up-11']);
    expect(buildTrack(ghost, eight).getObjectByName('embankment')).toBeUndefined();
  });
});

describe('bridgeParts', () => {
  it('is null for anything but a raised straight and the same boxes the group is built from', () => {
    const eight = bridgeEight();
    expect(bridgeParts(must(eight.pieces.find((p) => p.id === 'b8-low-11')))).toBeNull();
    expect(bridgeParts(must(eight.pieces.find((p) => p.id === 'b8-c-w')))).toBeNull();
    expect(bridgeParts(must(eight.pieces.find((p) => p.id === 'b8-up-11')))).toHaveLength(5);
  });
});

describe('clearance: the numbers stand clear of what runs underneath', () => {
  const underside = (steps: number): number => steps * LEVEL_HEIGHT - BRIDGE_DECK_DEPTH;

  it('leaves the engine, the goods wagons and the coaches room under a deck over track', () => {
    expect(RAIL_TOP + solidTop(buildLocomotive())).toBeLessThan(underside(CLEARANCE_OVER_TRACK));
    expect(RAIL_TOP + solidTop(buildWagons(MAX_WAGON_COUNT))).toBeLessThan(underside(CLEARANCE_OVER_TRACK));
    expect(RAIL_TOP + solidTop(buildCoaches())).toBeLessThan(underside(CLEARANCE_OVER_TRACK));
    // One step less would not do for the engine.
    expect(RAIL_TOP + solidTop(buildLocomotive())).toBeGreaterThan(underside(CLEARANCE_OVER_TRACK - 1));
  });

  it('leaves the cars room under a deck over a road, and the clearance fits under the highest a line may stand', () => {
    expect(solidTop(buildCars())).toBeLessThan(underside(CLEARANCE_OVER_ROAD));
    expect(CLEARANCE_OVER_TRACK).toBeLessThan(MAX_TRACK_LEVEL);
  });
});

describe('the ghost of a Slope drag across a line', () => {
  it('previews a see-through bridge over the road rather than a bank over it', () => {
    const base = trackOverRoad();
    const flat: Layout = { ...base, pieces: base.pieces.map((p) => (p.id.startsWith('o-top-') ? withEndLevels(p, 0, 0) : p)) };
    const preview = previewSlope(flat, { col: 1, row: 0 }, { col: 13, row: 0 }, 'raise');
    const ghost = buildGhost(preview.ghost, preview.result.layout);
    expect(ghost.getObjectByName('bridges')?.children.map((c) => c.name)).toEqual(['bridge:o-top-7']);
    const without = buildGhost(preview.ghost);
    expect(without.getObjectByName('bridges')?.children).toEqual([]);
    const vertices = (g: Group): number => (g.getObjectByName('embankment') as unknown as Mesh).geometry.getAttribute('position').count;
    expect(vertices(ghost)).toBeLessThan(vertices(without));
  });
});
