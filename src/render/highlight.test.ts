import { MeshBasicMaterial, type Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { cellCenter } from '../track/geometry';
import { cellKey } from '../track/pieces';
import { sampleLayout } from '../layouts/sample';
import { buildHighlights, HIGHLIGHT_Y, hillLift, REFUSED_PREFIX } from './highlight';
import { PALETTE } from './palette';
import { RAIL_TOP } from './track';

describe('buildHighlights', () => {
  const cells = [
    { col: 2, row: 3 },
    { col: 0, row: 0 },
  ];

  it('is a group named highlights with one pad per cell, named by its key', () => {
    const group = buildHighlights(cells);
    expect(group.name).toBe('highlights');
    expect(group.children.map((c) => c.name)).toEqual([cellKey(2, 3), cellKey(0, 0)]);
  });

  it('puts each pad at the cell centre, flat, above the rails', () => {
    const group = buildHighlights(cells);
    const pad = group.children[0] as Mesh;
    const centre = cellCenter(2, 3);
    expect(pad.position.x).toBe(centre.x);
    expect(pad.position.z).toBe(centre.z);
    expect(pad.position.y).toBe(HIGHLIGHT_Y);
    expect(HIGHLIGHT_Y).toBeGreaterThan(RAIL_TOP);
    expect(pad.rotation.x).toBeCloseTo(-Math.PI / 2);
  });

  it('uses one translucent problem-coloured material that writes no depth and casts no shadow', () => {
    const group = buildHighlights(cells);
    const [a, b] = group.children as Mesh[];
    const material = a?.material as MeshBasicMaterial;
    expect(b?.material).toBe(material);
    expect(material.transparent).toBe(true);
    expect(material.depthWrite).toBe(false);
    expect(material.color.getHex()).toBe(PALETTE.problem);
    expect(a?.castShadow).toBe(false);
  });

  it('has no children for no cells', () => {
    expect(buildHighlights([]).children).toHaveLength(0);
  });

  it('lights the squares a paint stroke refused with the same glow, once per square, after the problem pads', () => {
    const group = buildHighlights(cells, () => 0, [{ col: 4, row: 4 }, { col: 2, row: 3 }, { col: 4, row: 4 }]);
    expect(group.children.map((c) => c.name)).toEqual([cellKey(2, 3), cellKey(0, 0), `${REFUSED_PREFIX}${cellKey(4, 4)}`]);
    const [first, , refused] = group.children as Mesh[];
    expect(refused?.material).toBe(first?.material);
    expect(refused?.position.x).toBe(cellCenter(4, 4).x);
  });
});

describe('hillLift', () => {
  it('lifts a pad on the hill clear of the mound and leaves other squares at 0', () => {
    const hill = sampleLayout.hill;
    if (!hill) throw new Error('the sample has a hill');
    const lift = hillLift(sampleLayout);
    const { col, row, cols, rows } = hill.footprint;
    expect(lift({ col: col + Math.floor(cols / 2), row: row + Math.floor(rows / 2) })).toBeGreaterThan(0.03);
    expect(lift({ col: col + cols + 3, row })).toBe(0);
    const pads = buildHighlights([{ col, row }], lift).children[0];
    expect(pads?.position.y).toBeGreaterThan(HIGHLIGHT_Y);
  });

  it('still lifts a pad over a hill whose tunnel list cannot be read', () => {
    const hill = sampleLayout.hill;
    if (!hill) throw new Error('the sample has a hill');
    const broken = { ...sampleLayout, hill: { ...hill, tunnel: { pieceIds: [] } } };
    const { col, row, cols, rows } = hill.footprint;
    expect(hillLift(broken)({ col: col + Math.floor(cols / 2), row: row + Math.floor(rows / 2) })).toBeGreaterThan(0.5 * hill.height);
  });

  it('is 0 everywhere for a layout without a hill', () => {
    expect(hillLift({ ...sampleLayout, hill: undefined })({ col: 1, row: 1 })).toBe(0);
  });
});
