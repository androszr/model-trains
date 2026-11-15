import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import type { Point2 } from '../track/types';

/** Accumulates quads into one non-indexed triangle soup. */
export class Soup {
  readonly positions: number[] = [];

  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3): void {
    // Two triangles a-b-c and a-c-d, wound counter-clockwise seen from the front.
    for (const v of [a, b, c, a, c, d]) this.positions.push(v.x, v.y, v.z);
  }

  toGeometry(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }
}

export const at = (p: Point2, y: number): Vector3 => new Vector3(p.x, y, p.z);

/**
 * Sweeps a rectangular profile between two side lines (`left` and `right`
 * of the direction of travel, same point count): a top face from `bottom` to
 * `top` with both sides, open at the ends and underneath.
 */
export function sweepBox(soup: Soup, left: Point2[], right: Point2[], bottom: number, top: number): void {
  for (let i = 0; i + 1 < left.length; i += 1) {
    const l0 = left[i];
    const l1 = left[i + 1];
    const r0 = right[i];
    const r1 = right[i + 1];
    if (!l0 || !l1 || !r0 || !r1) continue;
    soup.quad(at(l0, top), at(r0, top), at(r1, top), at(l1, top));
    soup.quad(at(r0, bottom), at(r1, bottom), at(r1, top), at(r0, top));
    soup.quad(at(l1, bottom), at(l0, bottom), at(l0, top), at(l1, top));
  }
}
