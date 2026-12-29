import { BoxGeometry, CylinderGeometry, type Group, MeshStandardMaterial } from 'three';
import { FENCE_HEIGHT } from '../track/constants';
import { cellCenter, fenceLine, fencePosts, lampSpot } from '../track/geometry';
import { heightAlong } from '../track/grade';
import type { FurnitureItem, Layout } from '../track/types';
import { type CrowdParts, crowdOf, namedCrowd, type Piece, standAlone, type Thing, type Wanted } from './crowd';
import { PALETTE } from './palette';

/** A lamp post's own sizes, in model units; where it stands comes from `lampSpot`. */
const STREET_LAMP = { radius: 0.01, height: 0.3, head: 0.05, headHeight: 0.035 };
/** A fence's own sizes: the post's footprint and the rails' section. */
const FENCE = { post: 0.012, railHeight: 0.008, railThickness: 0.006, lowerAt: 0.45, upperAt: 0.85 };

/** The shapes fences and lamp posts are made of; every lamp head is lit by one material. */
export const FURNITURE_PARTS: CrowdParts = {
  timber: { geometry: () => new BoxGeometry(1, 1, 1), material: () => new MeshStandardMaterial({ color: PALETTE.fenceTimber, roughness: 0.95 }) },
  stem: {
    geometry: () => new CylinderGeometry(STREET_LAMP.radius, STREET_LAMP.radius, STREET_LAMP.height, 8),
    material: () => new MeshStandardMaterial({ color: PALETTE.lampPost, roughness: 0.6, metalness: 0.3 }),
  },
  head: {
    geometry: () => new BoxGeometry(STREET_LAMP.head, STREET_LAMP.headHeight, STREET_LAMP.head),
    material: () => new MeshStandardMaterial({ color: PALETTE.lampGlass, emissive: PALETTE.stationLampGlow, emissiveIntensity: 0, roughness: 0.4 }),
    glow: { day: 0, dusk: 1 },
  },
};

/** A fence, placed at its square's middle: a row of short posts with two rails. */
export function fenceThing(item: FurnitureItem): Thing {
  const centre = cellCenter(item.col, item.row);
  const posts = fencePosts(item).map(
    ({ x, z }, n): Piece => ({ name: `post-${n + 1}`, part: 'timber', at: [x - centre.x, FENCE_HEIGHT / 2, z - centre.z], size: [FENCE.post, FENCE_HEIGHT, FENCE.post] }),
  );
  const { from, to } = fenceLine(item);
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  const yaw = -Math.atan2(to.z - from.z, to.x - from.x);
  const rails = ([['rail-lower', FENCE.lowerAt], ['rail-upper', FENCE.upperAt]] as const).map(
    ([name, at]): Piece => ({
      name,
      part: 'timber',
      at: [(from.x + to.x) / 2 - centre.x, FENCE_HEIGHT * at, (from.z + to.z) / 2 - centre.z],
      yaw,
      size: [length, FENCE.railHeight, FENCE.railThickness],
    }),
  );
  return { place: { x: centre.x, y: 0, z: centre.z, yaw: 0 }, pieces: [...posts, ...rails] };
}

/** One lamp post at `x`, `z` with its foot at `base`; its head glows at dusk and night. */
export function lampThing(x: number, z: number, base: number, yaw = 0): Thing {
  return {
    place: { x, y: base, z, yaw },
    pieces: [
      { name: 'post', part: 'stem', at: [0, STREET_LAMP.height / 2, 0] },
      { name: 'head', part: 'head', at: [0, STREET_LAMP.height + STREET_LAMP.headHeight / 2, 0] },
    ],
  };
}

/** A lamp post drawn on its own, as a group named by its id. */
export function buildStreetLamp(item: FurnitureItem, x: number, z: number, base: number): Group {
  return standAlone(FURNITURE_PARTS, item.id, lampThing(x, z, base));
}

function wanted(layout: Layout): Wanted[] {
  const items: unknown = layout.furniture;
  if (!Array.isArray(items)) return [];
  return (items as FurnitureItem[]).flatMap((item): Wanted[] => {
    if (item.kind === 'fence') return [{ id: item.id, key: `fence|${item.col}|${item.row}|${item.side}`, make: () => fenceThing(item) }];
    if (item.kind !== 'lamp') return [];
    const piece = (layout.road ?? []).find((p) => p.col === item.col && p.row === item.row);
    if (!piece) return [];
    const spot = lampSpot(piece, item.side);
    // A lamp stands at the middle of its square's side, so on a sloped road it rises with the pavement there.
    const base = heightAlong(piece, 0.5);
    return [{ id: item.id, key: `lamp|${spot.x}|${spot.z}|${base}`, make: () => lampThing(spot.x, spot.z, base) }];
  });
}

/**
 * The street furniture, all of one shape drawn together (`crowdOf` finds a
 * fence or a lamp post by id), in board space. A fence is a row of short posts
 * with two rails along the inside of its square's edge; a lamp post is a slim
 * post with a small head that glows at dusk and night as the station's lamp
 * heads do, standing at the road's height mid-square when the road is raised or
 * sloped. A layout without the list, or with a list that is not a list, gets an
 * empty group.
 */
export function buildFurniture(layout: Layout): Group {
  const crowd = namedCrowd('furniture', FURNITURE_PARTS);
  crowd.sync(wanted(layout));
  return crowd.group;
}

/** Brings a group `buildFurniture` made into line with `layout`, touching only what changed; `false` for any other group. */
export function syncFurniture(group: Group | undefined, layout: Layout): boolean {
  const crowd = crowdOf(group);
  crowd?.sync(wanted(layout));
  return crowd !== null;
}
