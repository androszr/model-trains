import { MeshBasicMaterial, type Mesh, type PlaneGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { cellCenter } from '../track/geometry';
import { cellKey } from '../track/pieces';
import { sampleLayout } from '../layouts/sample';
import { gradeLine, roadHumpLayout } from '../track/testLayouts';
import { BULLDOZE_AREA_NAME, BULLDOZE_NAME, BULLDOZE_PAD_PREFIX, BULLDOZE_Y, buildBulldozePreview, buildHighlights, buildSelection, HIGHLIGHT_Y, hillLift, REFUSED_PREFIX, SELECTION_NAME, SELECTION_Y } from './highlight';
import { PALETTE } from './palette';
import { PLATFORM_TOP } from './station';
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

describe('buildSelection', () => {
  const cells = [
    { col: 4, row: 2 },
    { col: 5, row: 2 },
  ];

  it('is a group named station-selection with one pad per cell, named by its key', () => {
    const group = buildSelection(cells);
    expect(group.name).toBe(SELECTION_NAME);
    expect(group.children.map((c) => c.name)).toEqual([cellKey(4, 2), cellKey(5, 2)]);
  });

  it('stands above the platform slab, plus the lift, in the turnout pad amber', () => {
    expect(SELECTION_Y).toBeGreaterThan(PLATFORM_TOP);
    const pad = buildSelection(cells, () => 0.5).children[0] as Mesh;
    const centre = cellCenter(4, 2);
    expect(pad.position.x).toBe(centre.x);
    expect(pad.position.z).toBe(centre.z);
    expect(pad.position.y).toBeCloseTo(SELECTION_Y + 0.5);
    expect((pad.material as MeshBasicMaterial).color.getHex()).toBe(PALETTE.turnoutPad);
  });

  it('is empty for no cells', () => {
    expect(buildSelection([]).children).toEqual([]);
  });
});

describe('buildBulldozePreview', () => {
  const rect = { col: 2, row: 3, cols: 4, rows: 2 };
  const marked = [{ col: 2, row: 3 }, { col: 5, row: 4 }];

  it('is a group with one faint plane over the box and one strong pad per marked square', () => {
    const group = buildBulldozePreview(rect, marked);
    expect(group.name).toBe(BULLDOZE_NAME);
    expect(group.children.map((c) => c.name)).toEqual([BULLDOZE_AREA_NAME, `${BULLDOZE_PAD_PREFIX}${cellKey(2, 3)}`, `${BULLDOZE_PAD_PREFIX}${cellKey(5, 4)}`]);
    const plane = group.children[0] as Mesh;
    expect(plane.position.x).toBe(4);
    expect(plane.position.z).toBe(4);
    const size = (plane.geometry as PlaneGeometry).parameters;
    expect([size.width, size.height]).toEqual([4, 2]);
    const pad = group.children[1] as Mesh;
    const centre = cellCenter(2, 3);
    expect([pad.position.x, pad.position.y, pad.position.z]).toEqual([centre.x, BULLDOZE_Y, centre.z]);
    expect(BULLDOZE_Y).toBeGreaterThan(PLATFORM_TOP);
  });

  it('draws in the bulldoze colour, see-through, with no shadows, the pads stronger than the box', () => {
    const group = buildBulldozePreview(rect, marked);
    const faint = (group.children[0] as Mesh).material as MeshBasicMaterial;
    const strong = (group.children[1] as Mesh).material as MeshBasicMaterial;
    expect(faint.color.getHex()).toBe(PALETTE.bulldoze);
    expect(strong.color.getHex()).toBe(PALETTE.bulldoze);
    expect(strong.opacity).toBeGreaterThan(faint.opacity);
    expect(faint.transparent && strong.transparent).toBe(true);
    for (const child of group.children) expect((child as Mesh).castShadow).toBe(false);
  });

  it('gives only the plane when nothing is marked, and lifts a pad over the hill', () => {
    expect(buildBulldozePreview(rect, []).children.map((c) => c.name)).toEqual([BULLDOZE_AREA_NAME]);
    expect((buildBulldozePreview(rect, marked, () => 1).children[1] as Mesh).position.y).toBe(BULLDOZE_Y + 1);
  });
});

describe('hillLift over raised track', () => {
  it('lifts a pad over the crest square to the top of the track, and not over a flat square', () => {
    const lift = hillLift(gradeLine());
    // `gl-17` and `gl-18` meet at the crest (8 steps, 0.4) in columns 18 and 19 of row 1.
    expect(lift({ col: 18, row: 1 })).toBeGreaterThanOrEqual(0.4);
    expect(lift({ col: 19, row: 1 })).toBeGreaterThanOrEqual(0.4);
    expect(lift({ col: 2, row: 1 })).toBe(0);
  });

  it('lifts the pads over the shipped hump and nowhere else on the south line', () => {
    const lift = hillLift(sampleLayout);
    expect(lift({ col: 16, row: 22 })).toBeGreaterThanOrEqual(0.15);
    expect(lift({ col: 12, row: 22 })).toBe(0);
  });
});

describe('hillLift over raised road', () => {
  it('lifts a pad over the level top of a road hump and not over flat road', () => {
    const layout = roadHumpLayout();
    const lift = hillLift(layout);
    expect(lift({ col: 5, row: 4 })).toBeGreaterThanOrEqual(0.05);
    expect(lift({ col: 1, row: 4 })).toBe(0);
    expect(hillLift(sampleLayout)({ col: 3, row: 19 })).toBe(0);
  });
});
