import { BoxGeometry, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Group, Mesh, MeshStandardMaterial, Shape } from 'three';
import { CELL_SIZE } from '../track/constants';
import { cellCenter } from '../track/geometry';
import type { Layout, SceneryItem } from '../track/types';
import { hashUnit } from './hash';
import { PALETTE } from './palette';

interface Materials {
  trunk: MeshStandardMaterial;
  foliage: MeshStandardMaterial;
  wall: MeshStandardMaterial;
  roof: MeshStandardMaterial;
}

function shadowed(mesh: Mesh): Mesh {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function buildTree(item: SceneryItem, materials: Materials): Mesh[] {
  const scale = 0.8 + 0.4 * hashUnit(item.id, 1);
  const trunkHeight = 0.18 * scale;
  const crownHeight = 0.55 * scale;
  const trunk = shadowed(new Mesh(new CylinderGeometry(0.035 * scale, 0.045 * scale, trunkHeight, 8), materials.trunk));
  trunk.name = 'trunk';
  trunk.position.y = trunkHeight / 2;
  const crown = shadowed(new Mesh(new ConeGeometry(0.2 * scale, crownHeight, 10), materials.foliage));
  crown.name = 'crown';
  crown.position.y = trunkHeight + crownHeight / 2;
  return [trunk, crown];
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
  return [walls, roof];
}

/** One group per scenery item, named by its id, standing on its cell centre. */
export function buildScenery(layout: Layout): Group {
  const group = new Group();
  group.name = 'scenery';
  const materials: Materials = {
    trunk: new MeshStandardMaterial({ color: PALETTE.treeTrunk, roughness: 1 }),
    foliage: new MeshStandardMaterial({ color: PALETTE.foliage, roughness: 0.9 }),
    wall: new MeshStandardMaterial({ color: PALETTE.wall, roughness: 0.9 }),
    roof: new MeshStandardMaterial({ color: PALETTE.roof, roughness: 0.8 }),
  };

  for (const item of layout.scenery) {
    const holder = new Group();
    holder.name = item.id;
    const centre = cellCenter(item.col, item.row);
    holder.position.set(centre.x, 0, centre.z);
    holder.rotation.y = hashUnit(item.id, 5) * Math.PI * 2;
    holder.add(...(item.kind === 'tree' ? buildTree(item, materials) : buildBuilding(item, materials)));
    group.add(holder);
  }
  return group;
}
