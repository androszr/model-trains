import { Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { bufferStopPlacement } from '../track/geometry';
import { must, ySiding } from '../track/testLayouts';
import { buildBufferStops } from './bufferStop';
import { PALETTE } from './palette';
import { buildTrack } from './track';

const colourOf = (object: Object3D): number[] => {
  const colours: number[] = [];
  object.traverse((child) => {
    if (child instanceof Mesh && child.material instanceof MeshStandardMaterial) colours.push(child.material.color.getHex());
  });
  return colours;
};

describe('buildBufferStops', () => {
  const layout = ySiding();
  const group = buildBufferStops(layout);

  it('is a group of one named child per loose end', () => {
    expect(group.name).toBe('buffer-stops');
    expect(group.children.map((c) => c.name)).toEqual(['buffer-stop:ys-0:W', 'buffer-stop:ys-11:E', 'buffer-stop:ys-s-3:S']);
  });

  it('places each at its placement point and turns it by its heading', () => {
    for (const child of group.children) {
      const [, id, port] = child.name.split(':');
      const piece = must(layout.pieces.find((p) => p.id === id));
      const placed = must(bufferStopPlacement(piece, port as 'N'));
      expect(child.position.x).toBeCloseTo(placed.point.x, 9);
      expect(child.position.z).toBeCloseTo(placed.point.z, 9);
      expect(child.rotation.y).toBeCloseTo(Math.atan2(-placed.tangent.z, placed.tangent.x), 9);
    }
  });

  it('gives each a beam and a frame in the palette colours', () => {
    for (const child of group.children) {
      const beam = must(child.getObjectByName('beam'));
      const frame = must(child.getObjectByName('frame'));
      expect(colourOf(beam)).toEqual([PALETTE.bufferBeam]);
      expect(colourOf(frame)).toEqual([PALETTE.bufferFrame, PALETTE.bufferFrame]);
    }
  });

  it('is empty on the shipped table and part of the drawn track', () => {
    expect(buildBufferStops(sampleLayout).children).toHaveLength(0);
    expect(buildTrack(layout).getObjectByName('buffer-stops')).toBeDefined();
  });
});
