import { BoxGeometry, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Group, IcosahedronGeometry, MeshStandardMaterial, Shape } from 'three';
import { CELL_SIZE } from '../track/constants';
import { cellCenter, scatterInCell } from '../track/geometry';
import type { Layout, SceneryItem } from '../track/types';
import { type CrowdParts, crowdOf, namedCrowd, newStock, type Piece, standAlone, type Thing, type Wanted } from './crowd';
import { hashUnit } from './hash';
import { stuff } from './look/stuff';
import { PALETTE } from './palette';

const WINDOW = { width: 0.1, height: 0.09, depth: 0.01 };

/** What a house or a tree may be painted, picked by its own name; the first of each is the old colour. */
export const WALL_COLOURS = [PALETTE.wall, PALETTE.wallBrick, PALETTE.wallOchre, PALETTE.wallStone] as const;
export const ROOF_COLOURS = [PALETTE.roof, PALETTE.roofBrown, PALETTE.roofSlate] as const;
export const FOLIAGE_COLOURS = [PALETTE.foliage, PALETTE.foliageLight, PALETTE.foliageDark] as const;
/** The name is hashed with what is painted after it, or `building-1`, `-2`, `-3` would mostly come out alike. */
const pick = (colours: readonly number[], id: string, what: 'wall' | 'roof' | 'leaf'): number => colours[Math.floor(hashUnit(`${id}:${what}`) * colours.length)] as number;

/** A triangular prism one unit long, deep and high: the gable profile across the depth, run along the width. */
function gable(): ExtrudeGeometry {
  const profile = new Shape();
  profile.moveTo(-0.5, 0);
  profile.lineTo(0.5, 0);
  profile.lineTo(0, 1);
  profile.closePath();
  const geometry = new ExtrudeGeometry(profile, { depth: 1, bevelEnabled: false });
  geometry.translate(0, 0, -0.5);
  geometry.rotateY(Math.PI / 2);
  return geometry;
}

const foliage = (color: number): MeshStandardMaterial => new MeshStandardMaterial({ color, roughness: 0.9 });

/** The shapes houses and trees are made of. */
export const SCENERY_PARTS: CrowdParts = {
  walls: { coloured: true, geometry: () => new BoxGeometry(1, 1, 1), material: (colour) => stuff('brick', colour, { roughness: 0.9 }) },
  roof: { coloured: true, geometry: gable, material: (color) => new MeshStandardMaterial({ color, roughness: 0.8 }) },
  window: {
    geometry: () => new BoxGeometry(WINDOW.width, WINDOW.height, WINDOW.depth),
    material: () => new MeshStandardMaterial({ color: PALETTE.windowGlass, emissive: PALETTE.windowGlow, emissiveIntensity: 0, roughness: 0.3 }),
    glow: { day: 0, dusk: 1 },
  },
  trunk: { geometry: () => new CylinderGeometry(0.035, 0.045, 1, 8), material: () => new MeshStandardMaterial({ color: PALETTE.treeTrunk, roughness: 1 }) },
  cone: { coloured: true, geometry: () => new ConeGeometry(1, 1, 10), material: foliage },
  ball: { coloured: true, geometry: () => new IcosahedronGeometry(1, 1), material: foliage },
};

/**
 * One of three tree shapes, chosen by the id's hash: a conifer (one cone), a
 * round broadleaf (an icosahedron on a taller trunk) or a tall pine (two
 * stacked cones on a tall trunk), each scaled by its own hash.
 */
function treePieces(item: SceneryItem): Piece[] {
  const scale = 0.7 + 0.6 * hashUnit(item.id, 1);
  const variant = Math.floor(hashUnit(item.id, 6) * 3);
  const colour = pick(FOLIAGE_COLOURS, item.id, 'leaf');
  const trunk = (height: number): Piece => ({ name: 'trunk', part: 'trunk', at: [0, height / 2, 0], size: [scale, height, scale] });
  const cone = (name: string, radius: number, height: number, foot: number): Piece => ({ name, part: 'cone', at: [0, foot + height / 2, 0], size: [radius, height, radius], colour });

  if (variant === 1) {
    const trunkHeight = 0.24 * scale;
    const radius = 0.22 * scale;
    return [trunk(trunkHeight), { name: 'crown-broadleaf', part: 'ball', at: [0, trunkHeight + radius * 0.8, 0], size: [radius, radius, radius], colour }];
  }

  if (variant === 2) {
    const trunkHeight = 0.25 * scale;
    const lowerHeight = 0.35 * scale;
    return [
      trunk(trunkHeight),
      cone('crown-pine', 0.16 * scale, lowerHeight, trunkHeight),
      cone('crown-pine-top', 0.16 * scale * 0.75, 0.3 * scale, trunkHeight + lowerHeight * 0.6),
    ];
  }

  const trunkHeight = 0.18 * scale;
  return [trunk(trunkHeight), cone('crown-conifer', 0.2 * scale, 0.55 * scale, trunkHeight)];
}

function buildingPieces(item: SceneryItem): Piece[] {
  const width = (0.45 + 0.2 * hashUnit(item.id, 1)) * CELL_SIZE;
  const depth = (0.35 + 0.15 * hashUnit(item.id, 2)) * CELL_SIZE;
  const height = 0.25 + 0.2 * hashUnit(item.id, 3);
  const roofHeight = 0.15 + 0.08 * hashUnit(item.id, 4);

  // Two windows on each eave face (front and back, ±z), proud of the wall; dark by day, lit at dusk.
  const windows = [1, -1].flatMap((face, f) =>
    [-1, 1].map(
      (side, i): Piece => ({ name: 'window-' + (f * 2 + i + 1), part: 'window', at: [(side * width) / 4, height * 0.45 + WINDOW.height / 2, face * (depth / 2 + WINDOW.depth / 2)] }),
    ),
  );
  return [
    { name: 'walls', part: 'walls', at: [0, height / 2, 0], size: [width, height, depth], colour: pick(WALL_COLOURS, item.id, 'wall') },
    { name: 'roof', part: 'roof', at: [0, height, 0], size: [width + 0.04, roofHeight, depth + 0.04], colour: pick(ROOF_COLOURS, item.id, 'roof') },
    ...windows,
  ];
}

/** One item where it stands: a building on its cell centre, a tree scattered within its cell. */
export function sceneryThing(item: SceneryItem): Thing {
  // A tree stands a little off its cell centre so a group reads as a wood,
  // not a grid; a building stands square on its centre.
  const spot =
    item.kind === 'tree'
      ? scatterInCell(item.col, item.row, hashUnit(item.id, 7), hashUnit(item.id, 8))
      : cellCenter(item.col, item.row);
  return {
    place: { x: spot.x, y: 0, z: spot.z, yaw: hashUnit(item.id, 5) * Math.PI * 2 },
    pieces: item.kind === 'tree' ? treePieces(item) : buildingPieces(item),
  };
}

const wanted = (items: readonly SceneryItem[]): Wanted[] =>
  items.map((item) => ({ id: item.id, key: `${item.kind}|${item.col}|${item.row}`, make: () => sceneryThing(item) }));

/** The layout's houses and trees, all of one shape drawn together (`crowdOf` finds them by id). */
export function buildScenery(layout: Layout): Group {
  const crowd = namedCrowd('scenery', SCENERY_PARTS);
  crowd.sync(wanted(layout.scenery));
  return crowd.group;
}

/** Brings a group `buildScenery` made into line with `layout`, touching only what changed; `false` for any other group. */
export function syncScenery(group: Group | undefined, layout: Layout): boolean {
  const crowd = crowdOf(group);
  crowd?.sync(wanted(layout.scenery));
  return crowd !== null;
}

/** One group per item, named by its id and drawn on its own: what a see-through preview is made of. */
export function buildSceneryHolders(items: readonly SceneryItem[]): Group {
  const group = new Group();
  group.name = 'scenery';
  const stock = newStock();
  group.add(...items.map((item) => standAlone(SCENERY_PARTS, item.id, sceneryThing(item), stock)));
  return group;
}
