import { BoxGeometry, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial, Shape } from 'three';
import { CELL_SIZE } from '../track/constants';
import { cellCenter, scatterInCell } from '../track/geometry';
import type { Layout, SceneryItem } from '../track/types';
import { hashUnit } from './hash';
import { markGlow } from './daylight';
import { PALETTE } from './palette';

const WINDOW = { width: 0.1, height: 0.09, depth: 0.01 };

interface Materials {
  trunk: MeshStandardMaterial;
  foliage: MeshStandardMaterial;
  wall: MeshStandardMaterial;
  roof: MeshStandardMaterial;
  window: MeshStandardMaterial;
}

function shadowed(mesh: Mesh): Mesh {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function trunkMesh(scale: number, height: number, materials: Materials): Mesh {
  const trunk = shadowed(new Mesh(new CylinderGeometry(0.035 * scale, 0.045 * scale, height, 8), materials.trunk));
  trunk.name = 'trunk';
  trunk.position.y = height / 2;
  return trunk;
}

/**
 * One of three tree shapes, chosen by the id's hash: a conifer (one cone), a
 * round broadleaf (an icosahedron on a taller trunk) or a tall pine (two
 * stacked cones on a tall trunk), each scaled by its own hash.
 */
function buildTree(item: SceneryItem, materials: Materials): Mesh[] {
  const scale = 0.7 + 0.6 * hashUnit(item.id, 1);
  const variant = Math.floor(hashUnit(item.id, 6) * 3);

  if (variant === 1) {
    const trunkHeight = 0.24 * scale;
    const radius = 0.22 * scale;
    const crown = shadowed(new Mesh(new IcosahedronGeometry(radius, 1), materials.foliage));
    crown.name = 'crown-broadleaf';
    crown.position.y = trunkHeight + radius * 0.8;
    return [trunkMesh(scale, trunkHeight, materials), crown];
  }

  if (variant === 2) {
    const trunkHeight = 0.25 * scale;
    const lowerHeight = 0.35 * scale;
    const upperHeight = 0.3 * scale;
    const lower = shadowed(new Mesh(new ConeGeometry(0.16 * scale, lowerHeight, 10), materials.foliage));
    lower.name = 'crown-pine';
    lower.position.y = trunkHeight + lowerHeight / 2;
    const upper = shadowed(new Mesh(new ConeGeometry(0.16 * scale * 0.75, upperHeight, 10), materials.foliage));
    upper.name = 'crown-pine-top';
    upper.position.y = trunkHeight + lowerHeight * 0.6 + upperHeight / 2;
    return [trunkMesh(scale, trunkHeight, materials), lower, upper];
  }

  const trunkHeight = 0.18 * scale;
  const crownHeight = 0.55 * scale;
  const crown = shadowed(new Mesh(new ConeGeometry(0.2 * scale, crownHeight, 10), materials.foliage));
  crown.name = 'crown-conifer';
  crown.position.y = trunkHeight + crownHeight / 2;
  return [trunkMesh(scale, trunkHeight, materials), crown];
}

function buildBuilding(item: SceneryItem, materials: Materials): Mesh[] {
  const width = (0.45 + 0.2 * hashUnit(item.id, 1)) * CELL_SIZE;
  const depth = (0.35 + 0.15 * hashUnit(item.id, 2)) * CELL_SIZE;
  const height = 0.25 + 0.2 * hashUnit(item.id, 3);
  const roofHeight = 0.15 + 0.08 * hashUnit(item.id, 4);

  const walls = shadowed(new Mesh(new BoxGeometry(width, height, depth), materials.wall));
  walls.name = 'walls';
  walls.position.y = height / 2;

  // A triangular prism: the gable profile across the depth, run along the width.
  const gable = new Shape();
  gable.moveTo(-depth / 2 - 0.02, 0);
  gable.lineTo(depth / 2 + 0.02, 0);
  gable.lineTo(0, roofHeight);
  gable.closePath();
  const roofGeometry = new ExtrudeGeometry(gable, { depth: width + 0.04, bevelEnabled: false });
  roofGeometry.translate(0, 0, -(width + 0.04) / 2);
  roofGeometry.rotateY(Math.PI / 2);
  const roof = shadowed(new Mesh(roofGeometry, materials.roof));
  roof.name = 'roof';
  roof.position.y = height;

  // Two windows on each eave face (front and back, ±z), proud of the wall; dark by day, lit at dusk.
  const windows = [1, -1].flatMap((face, f) =>
    [-1, 1].map((side, i) => {
      const window = shadowed(new Mesh(new BoxGeometry(WINDOW.width, WINDOW.height, WINDOW.depth), materials.window));
      window.name = 'window-' + (f * 2 + i + 1);
      window.position.set((side * width) / 4, height * 0.45 + WINDOW.height / 2, face * (depth / 2 + WINDOW.depth / 2));
      markGlow(window, { day: 0, dusk: 1 });
      return window;
    }),
  );
  return [walls, roof, ...windows];
}

/** One group per scenery item, named by its id: a building on its cell centre, a tree scattered within its cell. */
export function buildScenery(layout: Layout): Group {
  const group = new Group();
  group.name = 'scenery';
  const materials: Materials = {
    trunk: new MeshStandardMaterial({ color: PALETTE.treeTrunk, roughness: 1 }),
    foliage: new MeshStandardMaterial({ color: PALETTE.foliage, roughness: 0.9 }),
    wall: new MeshStandardMaterial({ color: PALETTE.wall, roughness: 0.9 }),
    roof: new MeshStandardMaterial({ color: PALETTE.roof, roughness: 0.8 }),
    window: new MeshStandardMaterial({ color: PALETTE.windowGlass, emissive: PALETTE.windowGlow, emissiveIntensity: 0, roughness: 0.3 }),
  };

  for (const item of layout.scenery) {
    const holder = new Group();
    holder.name = item.id;
    // A tree stands a little off its cell centre so a group reads as a wood,
    // not a grid; a building stands square on its centre.
    const spot =
      item.kind === 'tree'
        ? scatterInCell(item.col, item.row, hashUnit(item.id, 7), hashUnit(item.id, 8))
        : cellCenter(item.col, item.row);
    holder.position.set(spot.x, 0, spot.z);
    holder.rotation.y = hashUnit(item.id, 5) * Math.PI * 2;
    holder.add(...(item.kind === 'tree' ? buildTree(item, materials) : buildBuilding(item, materials)));
    group.add(holder);
  }
  return group;
}
