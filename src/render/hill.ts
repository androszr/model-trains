import {
  BufferGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  Shape,
} from 'three';
import { ARCH_TOP, ARCH_WALL, ARCH_WIDTH } from '../track/constants';
import { portalPlacements, tunnelLiningLines } from '../track/geometry';
import { footprintAxis, hillBounds, hillHeightAt, orderedTunnelSpan, type TunnelAxis, tunnelAxis } from '../track/hill';
import type { Heading, Hill, Layout, PortalPlacement } from '../track/types';
import { PALETTE } from './palette';
import { Soup, sweepBox } from './sweep';

// Tessellation and model dimensions only: every position on the hill comes
// from `src/track/hill.ts` and `src/track/geometry.ts`.
/** Grid squares per board cell, both for the mound and along each facade's top edge. */
const HILL_SEGMENTS_PER_CELL = 8;
/** How far each stone facade reaches into the hill from its mouth. */
export const FACADE_THICKNESS = 0.08;
/** Straight segments in each arch's semicircle. */
const ARCH_SEGMENTS = 16;

/**
 * The rotation about +y that turns the extrude direction (+z) to point into
 * the hill, i.e. against the mouth's outward `heading`; the shape's front cap
 * then faces outward.
 */
const INWARD_YAW: Record<Heading, number> = { N: 0, S: Math.PI, E: -Math.PI / 2, W: Math.PI / 2 };

function shadowed(mesh: Mesh): Mesh {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** The mound: a grid over the footprint lifted by the height profile, faces up. */
function buildSurface(hill: Hill, axis: TunnelAxis): Mesh {
  const b = hillBounds(hill);
  const nx = hill.footprint.cols * HILL_SEGMENTS_PER_CELL;
  const nz = hill.footprint.rows * HILL_SEGMENTS_PER_CELL;
  const positions: number[] = [];
  for (let i = 0; i <= nx; i += 1) {
    const x = b.minX + ((b.maxX - b.minX) * i) / nx;
    for (let j = 0; j <= nz; j += 1) {
      const z = b.minZ + ((b.maxZ - b.minZ) * j) / nz;
      positions.push(x, hillHeightAt(hill, axis, x, z), z);
    }
  }
  const index: number[] = [];
  const v = (i: number, j: number): number => i * (nz + 1) + j;
  for (let i = 0; i < nx; i += 1) {
    for (let j = 0; j < nz; j += 1) {
      // Counter-clockwise seen from above (x east, z south), so the normal is +y.
      index.push(v(i, j), v(i, j + 1), v(i + 1, j + 1), v(i, j), v(i + 1, j + 1), v(i + 1, j));
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const mesh = shadowed(new Mesh(geometry, new MeshStandardMaterial({ color: PALETTE.hillGrass, roughness: 1 })));
  mesh.name = 'mound';
  return mesh;
}

/**
 * One stone facade: the ground line across the footprint and the mound's
 * profile at the mouth's plane, sampled at the mound's own grid points so the
 * two meet exactly, with the arch notched out of the bottom where the track
 * runs through. Shape `x` runs across the track from the mouth's centre.
 */
function buildPortal(hill: Hill, axis: TunnelAxis, placement: PortalPlacement): Mesh {
  const b = hillBounds(hill);
  const yaw = INWARD_YAW[placement.heading];
  const cos = Math.round(Math.cos(yaw));
  const sin = Math.round(Math.sin(yaw));
  // Local shape x maps to world (cos, −sin) on (x, z).
  const worldAt = (s: number): { x: number; z: number } => ({ x: placement.x + s * cos, z: placement.z - s * sin });
  const ends = axis === 'ns' ? [(b.minX - placement.x) * cos, (b.maxX - placement.x) * cos] : [-(b.minZ - placement.z) * sin, -(b.maxZ - placement.z) * sin];
  const sMin = Math.min(...ends);
  const sMax = Math.max(...ends);
  const cellsAcross = axis === 'ns' ? hill.footprint.cols : hill.footprint.rows;
  const samples = cellsAcross * HILL_SEGMENTS_PER_CELL;
  const half = ARCH_WIDTH / 2;

  const shape = new Shape();
  shape.moveTo(sMin, 0);
  shape.lineTo(-half, 0);
  shape.lineTo(-half, ARCH_WALL);
  for (let k = 1; k < ARCH_SEGMENTS; k += 1) {
    const angle = Math.PI - (Math.PI * k) / ARCH_SEGMENTS;
    shape.lineTo(half * Math.cos(angle), ARCH_WALL + half * Math.sin(angle));
  }
  shape.lineTo(half, ARCH_WALL);
  shape.lineTo(half, 0);
  shape.lineTo(sMax, 0);
  // The top edge, right to left; its two end samples sit on the ground line already.
  for (let i = samples - 1; i >= 1; i -= 1) {
    const s = sMin + ((sMax - sMin) * i) / samples;
    const p = worldAt(s);
    shape.lineTo(s, hillHeightAt(hill, axis, p.x, p.z));
  }
  shape.closePath();

  const geometry = new ExtrudeGeometry(shape, { depth: FACADE_THICKNESS, bevelEnabled: false });
  const mesh = shadowed(new Mesh(geometry, new MeshStandardMaterial({ color: PALETTE.stone, roughness: 0.95 })));
  mesh.name = `portal-${placement.heading}`;
  mesh.position.set(placement.x, 0, placement.z);
  mesh.rotation.y = yaw;
  return mesh;
}

/** How solid the hill stays while the train is inside it. */
export const SEE_THROUGH_OPACITY = 0.3;

/**
 * Makes the drawn hill see-through, or solid again, so the train is never hidden in its tunnel. Each
 * mesh wears a see-through copy of its own material meanwhile; the copy is freed on the way back.
 */
export function setHillSeeThrough(hillGroup: Object3D, seeThrough: boolean): void {
  hillGroup.traverse((node) => {
    if (!(node instanceof Mesh) || !(node.material instanceof Material)) return;
    const solid = node.userData.solidMaterial as Material | undefined;
    if (seeThrough && !solid) {
      const thin = node.material.clone();
      thin.transparent = true;
      thin.opacity = SEE_THROUGH_OPACITY;
      thin.depthWrite = false;
      node.userData.solidMaterial = node.material;
      node.material = thin;
    } else if (!seeThrough && solid) {
      // Day and night write the glow into whatever the mesh wears: keep what was written while faded.
      if (solid instanceof MeshStandardMaterial && node.material instanceof MeshStandardMaterial) solid.emissiveIntensity = node.material.emissiveIntensity;
      node.material.dispose();
      node.material = solid;
      delete node.userData.solidMaterial;
    }
  });
}

/**
 * The hill over the layout's tunnel: a grassy mound, a stone facade with an
 * arched mouth at each end and an unlit dark lining inside, all in one group
 * named `hill` in board space. Empty without a hill. When the tunnel list
 * cannot be read as one straight run (the editor can leave it so, and the
 * checker says why) the mound alone is drawn, along the footprint's longer
 * side, so the person still sees what they are shaping. Mobile and desktop
 * share this one tree.
 */
export function buildHill(layout: Layout): Group {
  const group = new Group();
  group.name = 'hill';
  const hill = layout.hill;
  if (!hill) return group;
  const span = orderedTunnelSpan(layout.pieces, hill.tunnel.pieceIds);
  const axis = span ? tunnelAxis(span) : footprintAxis(hill.footprint);
  // Validated before drawing; an unreadable span draws the mound alone rather than throw.
  if (!span) {
    group.add(buildSurface(hill, axis));
    return group;
  }

  const portals = portalPlacements(span).map((placement) => buildPortal(hill, axis, placement));

  // The lining starts behind each facade, so its walls never share the
  // stone's arch faces (which would flicker) and leave no gap between them.
  const lining = new Soup();
  const [left, right] = tunnelLiningLines(span, ARCH_WIDTH / 2, FACADE_THICKNESS);
  sweepBox(lining, left, right, 0, ARCH_TOP);
  // Unlit, so neither sun nor sky reaches the inside; double-sided because
  // `sweepBox` winds its faces outward and they are seen from within.
  const liningMesh = new Mesh(lining.toGeometry(), new MeshBasicMaterial({ color: PALETTE.tunnelDark, side: DoubleSide }));
  liningMesh.name = 'tunnel-lining';

  group.add(buildSurface(hill, axis), ...portals, liningMesh);
  return group;
}
