import { Box3, BoxGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { LAYOUT_OFFSET, sampleLayout } from '../layouts/sample';
import { ARCH_TOP, ARCH_WALL, ARCH_WIDTH } from '../track/constants';
import { portalPlacements } from '../track/geometry';
import { hillBounds, hillClearance, orderedTunnelSpan } from '../track/hill';
import { buildLoopPath } from '../track/path';
import { makeLayout } from '../track/testLayouts';
import type { Hill, Layout, TrackPiece } from '../track/types';
import { wagonPoses } from '../track/wagons';
import { buildHill, FACADE_THICKNESS, SEE_THROUGH_OPACITY, setHillSeeThrough } from './hill';
import { buildLocomotive, LOCOMOTIVE_LENGTH, placeLocomotive } from './locomotive';
import { RAIL_TOP } from './track';
import { buildWagons, placeWagons } from './wagons';

const hill = sampleLayout.hill as Hill;
// The tunnel's track runs north–south down this x, between these two z (board space).
const TUNNEL_X = 1.5 + LAYOUT_OFFSET.col;
const TUNNEL_NORTH = 5 + LAYOUT_OFFSET.row;
const TUNNEL_SOUTH = 9 + LAYOUT_OFFSET.row;
const span = orderedTunnelSpan(sampleLayout.pieces, hill.tunnel.pieceIds) as TrackPiece[];

function mesh(root: Object3D, name: string): Mesh {
  const found = root.getObjectByName(name);
  if (!(found instanceof Mesh)) throw new Error(`no mesh named ${name}`);
  return found;
}

function surfaceVertices(): Vector3[] {
  const position = mesh(buildHill(sampleLayout), 'mound').geometry.getAttribute('position');
  return Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i));
}

/** The model's solid bounds: a lamp's translucent light cone is not part of its body. */
function solidBounds(root: Object3D): Box3 {
  const box = new Box3();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (o instanceof Mesh && o.name !== 'glow') box.expandByObject(o);
  });
  return box;
}

describe('buildHill', () => {
  it('holds a surface, two portals and a lining', () => {
    const group = buildHill(sampleLayout);
    expect(group.name).toBe('hill');
    expect(group.children.map((c) => c.name)).toEqual(['mound', 'portal-N', 'portal-S', 'tunnel-lining']);
  });

  it('draws the mound alone when the tunnel list cannot be read', () => {
    const broken: Layout = { ...sampleLayout, hill: { ...hill, tunnel: { pieceIds: [] } } };
    const group = buildHill(broken);
    expect(group.children.map((c) => c.name)).toEqual(['mound']);
    const b = hillBounds(hill);
    const vertices = (group.children[0] as Mesh).geometry.getAttribute('position');
    let top = 0;
    for (let i = 0; i < vertices.count; i += 1) {
      expect(vertices.getX(i)).toBeGreaterThanOrEqual(b.minX - 1e-9);
      expect(vertices.getX(i)).toBeLessThanOrEqual(b.maxX + 1e-9);
      top = Math.max(top, vertices.getY(i));
    }
    expect(top).toBeGreaterThan(hill.height * 0.9);
    expect(top).toBeLessThanOrEqual(hill.height + 1e-9);
  });

  it('is an empty group without a hill', () => {
    const group = buildHill(makeLayout([]));
    expect(group.name).toBe('hill');
    expect(group.children).toHaveLength(0);
  });

  it('keeps the mound inside its footprint and under its height, peaking at the height', () => {
    const b = hillBounds(hill);
    const vertices = surfaceVertices();
    expect(vertices.length).toBe((3 * 8 + 1) * (4 * 8 + 1));
    let top = 0;
    for (const v of vertices) {
      expect(v.x).toBeGreaterThanOrEqual(b.minX - 1e-6);
      expect(v.x).toBeLessThanOrEqual(b.maxX + 1e-6);
      expect(v.z).toBeGreaterThanOrEqual(b.minZ - 1e-6);
      expect(v.z).toBeLessThanOrEqual(b.maxZ + 1e-6);
      expect(v.y).toBeGreaterThanOrEqual(0);
      expect(v.y).toBeLessThanOrEqual(hill.height + 1e-6);
      top = Math.max(top, v.y);
    }
    expect(Math.abs(top - hill.height)).toBeLessThan(0.02);
  });

  it('never dips into the tunnel over the track', () => {
    const over = surfaceVertices().filter((v) => Math.abs(v.x - TUNNEL_X) < 0.3);
    expect(over.length).toBeGreaterThan(0);
    for (const v of over) expect(v.y).toBeGreaterThanOrEqual(ARCH_TOP);
  });

  it('faces the mound upward', () => {
    const geometry = mesh(buildHill(sampleLayout), 'mound').geometry;
    const normal = geometry.getAttribute('normal');
    const centre = Array.from({ length: normal.count }, (_, i) => new Vector3().fromBufferAttribute(normal, i));
    expect(centre.every((n) => n.y > 0)).toBe(true);
  });

  it('stands each portal where the track enters and leaves the hill, facing out', () => {
    const group = buildHill(sampleLayout);
    const placements = portalPlacements(span);
    expect(placements.map((p) => p.heading)).toEqual(['N', 'S']);
    for (const placement of placements) {
      const portal = mesh(group, `portal-${placement.heading}`);
      expect(portal.position.x).toBeCloseTo(placement.x, 9);
      expect(portal.position.y).toBeCloseTo(0, 9);
      expect(portal.position.z).toBeCloseTo(placement.z, 9);
      // The stone runs from the mouth's plane into the hill, never out of it.
      const box = new Box3().setFromObject(portal);
      if (placement.heading === 'N') {
        expect(box.min.z).toBeCloseTo(placement.z, 6);
        expect(box.max.z).toBeGreaterThan(placement.z);
      } else {
        expect(box.max.z).toBeCloseTo(placement.z, 6);
        expect(box.min.z).toBeLessThan(placement.z);
      }
      expect(box.min.x).toBeCloseTo(LAYOUT_OFFSET.col, 6);
      expect(box.max.x).toBeCloseTo(3 + LAYOUT_OFFSET.col, 6);
      expect(box.max.y).toBeCloseTo(0.7 * hill.height, 2);
    }
  });

  it('casts and receives shadows on the surface and portals, and lines the tunnel unlit', () => {
    const group = buildHill(sampleLayout);
    for (const name of ['mound', 'portal-N', 'portal-S']) {
      expect(mesh(group, name).castShadow).toBe(true);
      expect(mesh(group, name).receiveShadow).toBe(true);
    }
    const lining = mesh(group, 'tunnel-lining');
    expect(lining.material).toBeInstanceOf(MeshBasicMaterial);
    const box = new Box3().setFromObject(lining);
    // Float32 vertex buffer: six decimal places is its precision.
    expect(box.min.z).toBeCloseTo(TUNNEL_NORTH + FACADE_THICKNESS, 6);
    expect(box.max.z).toBeCloseTo(TUNNEL_SOUTH - FACADE_THICKNESS, 6);
    expect(box.max.y).toBeCloseTo(ARCH_TOP, 6);
  });

  it('starts the lining behind each facade, so no lining face shares the stone', () => {
    const group = buildHill(sampleLayout);
    const lining = new Box3().setFromObject(mesh(group, 'tunnel-lining'));
    const north = new Box3().setFromObject(mesh(group, 'portal-N'));
    const south = new Box3().setFromObject(mesh(group, 'portal-S'));
    // The stone of each mouth ends where the lining begins: they meet, never overlap.
    expect(lining.min.z).toBeGreaterThanOrEqual(north.max.z - 1e-6);
    expect(lining.max.z).toBeLessThanOrEqual(south.min.z + 1e-6);
    expect(lining.min.z - TUNNEL_NORTH).toBeCloseTo(FACADE_THICKNESS, 6);
    expect(TUNNEL_SOUTH - lining.max.z).toBeCloseTo(FACADE_THICKNESS, 6);
  });

  it('builds identically every time (deterministic)', () => {
    const snapshot = () => {
      const group = buildHill(sampleLayout);
      group.updateMatrixWorld(true);
      return group.children.map((c) => [
        c.name,
        c.matrix.toArray(),
        Array.from((c as Mesh).geometry.getAttribute('position').array),
      ]);
    };
    expect(snapshot()).toEqual(snapshot());
  });

  it('keeps the camera clearance above every point of the mound', () => {
    const clearance = hillClearance(sampleLayout);
    for (const v of surfaceVertices()) expect(clearance).toBeGreaterThan(v.y);
  });

  // The engine and wagons now run the loop, so they pass through this tunnel:
  // every corner of their models must fit inside the arch's opening.
  it('lets the engine and its wagons through the arch', () => {
    const path = buildLoopPath(sampleLayout);
    if (!path) throw new Error('the sample layout is a loop');
    const half = ARCH_WIDTH / 2;
    // The arch's height at `offset` across the track from its centre.
    const archAt = (offset: number): number => ARCH_WALL + Math.sqrt(Math.max(0, half * half - offset * offset));
    const loco = buildLocomotive();
    const wagons = buildWagons();
    let inside = 0;
    for (let distance = 0; distance < path.length; distance += 0.1) {
      const pose = path.poseAt(distance);
      if (Math.abs(pose.point.x - TUNNEL_X) > 1e-6 || pose.point.z < TUNNEL_NORTH + 0.5 || pose.point.z > TUNNEL_SOUTH - 0.5) continue;
      placeLocomotive(loco, pose);
      placeWagons(wagons, wagonPoses(path, distance - LOCOMOTIVE_LENGTH / 2), RAIL_TOP);
      for (const model of [loco, ...wagons.children.filter((w) => w.visible && Math.abs(w.position.x - TUNNEL_X) < 1e-6 && w.position.z > TUNNEL_NORTH + 0.5 && w.position.z < TUNNEL_SOUTH - 0.5)]) {
        model.updateMatrixWorld(true);
        const box = solidBounds(model);
        const across = Math.max(Math.abs(box.min.x - TUNNEL_X), Math.abs(box.max.x - TUNNEL_X));
        expect(across, model.name).toBeLessThan(half);
        expect(box.max.y, model.name).toBeLessThan(archAt(across));
        inside += 1;
      }
    }
    expect(inside).toBeGreaterThan(20);
  });
});

describe('setHillSeeThrough', () => {
  const meshes = (root: Object3D): Mesh[] => {
    const found: Mesh[] = [];
    root.traverse((node) => {
      if (node instanceof Mesh) found.push(node);
    });
    return found;
  };

  it('wears see-through copies of the materials and takes them off again, freeing them', () => {
    const group = buildHill(sampleLayout);
    const solid = meshes(group).map((m) => m.material as MeshBasicMaterial);
    setHillSeeThrough(group, true);
    setHillSeeThrough(group, true);
    let freed = 0;
    for (const [i, m] of meshes(group).entries()) {
      const thin = m.material as MeshBasicMaterial;
      expect(thin).not.toBe(solid[i]);
      expect(thin).toMatchObject({ transparent: true, opacity: SEE_THROUGH_OPACITY, depthWrite: false });
      expect(solid[i]).toMatchObject({ transparent: false, opacity: 1, depthWrite: true });
      thin.addEventListener('dispose', () => (freed += 1));
    }
    setHillSeeThrough(group, false);
    setHillSeeThrough(group, false);
    expect(meshes(group).map((m) => m.material)).toEqual(solid);
    expect(freed).toBe(solid.length);
  });

  it('keeps a glow written while faded', () => {
    const material = new MeshStandardMaterial({ emissiveIntensity: 0 });
    const window = new Mesh(new BoxGeometry(), material);
    setHillSeeThrough(window, true);
    (window.material as MeshStandardMaterial).emissiveIntensity = 1;
    setHillSeeThrough(window, false);
    expect(window.material).toBe(material);
    expect(material.emissiveIntensity).toBe(1);
  });

  it('does nothing on a layout with no hill', () => {
    const group = buildHill(makeLayout([]));
    expect(() => setHillSeeThrough(group, true)).not.toThrow();
  });
});
