/**
 * The Paint ghost's success criterion, made in code: what `applyStroke` and `finishStroke` in
 * `src/app.ts` compose — the pure preview, the see-through drawing, the red pads and the count
 * sentence — on a board built here and on the shipped map. A live pointer stream and a WebGL frame
 * are what it cannot make; the look of the ghost under a real finger is left for a person.
 */
import { type BufferGeometry, InstancedMesh, type Mesh, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { extendStroke, paintStroke } from './edit/paint';
import { describeStrokePreview, previewPaintStroke } from './edit/strokePreview';
import { sampleLayout } from './layouts/sample';
import { buildGhost, GHOST_NAME } from './render/ghost';
import { buildHighlights, REFUSED_PREFIX } from './render/highlight';
import { buildTrack } from './render/track';
import { buildWorld, rebuildEditable } from './render/world';
import type { Cell } from './track/geometry';
import { cellKey } from './track/pieces';
import { makeLayout } from './track/testLayouts';

const stroke = (cells: Cell[]): readonly Cell[] => cells.reduce<readonly Cell[]>((so, c) => extendStroke(so, c), []);
const row = (r: number, from: number, to: number): Cell[] => Array.from({ length: to - from + 1 }, (_, i) => ({ col: from + i, row: r }));
const keys = (layout: { pieces: { id: string; kind: string; col: number; row: number; rotation: number }[] }): string[] =>
  layout.pieces.map((p) => `${p.id}/${p.kind}/${p.col}/${p.row}/${p.rotation}`).sort();

/** A size that follows the drawn pieces: every vertex and every instance under the root. */
function weight(root: Object3D): number {
  let total = 0;
  root.traverse((node) => {
    const mesh = node as Partial<Mesh>;
    if (mesh.geometry) total += ((mesh.geometry as BufferGeometry).getAttribute('position')?.count ?? 0) + ((node as InstancedMesh).isInstancedMesh ? (node as InstancedMesh).count : 0);
  });
  return total;
}

describe('a held Paint stroke on a bare board with a building', () => {
  const start = makeLayout([], 14, 10, [{ id: 'building-1', kind: 'building', col: 4, row: 3 }]);
  const cells = stroke(row(3, 1, 7));

  it('shows see-through pieces, a red square and the count, and letting go builds exactly those pieces', () => {
    const world = buildWorld(start);
    const preview = previewPaintStroke(start, cells, 'track');
    rebuildEditable(world, preview.under, ['track']);
    const ghost = buildGhost(preview.ghost);
    world.add(ghost);
    const lit = buildHighlights([], () => 0, preview.refused);
    expect(weight(ghost)).toBeGreaterThan(0);
    expect(lit.getObjectByName(`${REFUSED_PREFIX}${cellKey(4, 3)}`)).toBeDefined();
    const line = describeStrokePreview(preview);
    expect(line).toContain('Laying 6 pieces');
    expect(line).toContain("1 square can't be built");
    const committed = paintStroke(start, cells, 'track');
    expect(committed).toEqual(preview.result);
    expect(keys({ pieces: [...preview.under.pieces, ...preview.ghost.pieces] })).toEqual(keys(committed.layout));
  });

  it('a cancel drops the ghost and the table is as it was', () => {
    const world = buildWorld(start);
    const before = weight(world.getObjectByName('track') as Object3D);
    const preview = previewPaintStroke(start, cells, 'track');
    rebuildEditable(world, preview.under, ['track']);
    const ghost = buildGhost(preview.ghost);
    world.add(ghost);
    expect(world.getObjectByName(GHOST_NAME)).toBe(ghost);
    world.remove(ghost);
    rebuildEditable(world, start, ['track']);
    expect(world.getObjectByName(GHOST_NAME)).toBeUndefined();
    expect(weight(world.getObjectByName('track') as Object3D)).toBe(before);
    expect(weight(world.getObjectByName('track') as Object3D)).toBe(weight(buildTrack(start)));
  });
});

describe('a held road stroke on the shipped map', () => {
  it('previews pieces over a straight track at right angles and agrees with the commit', () => {
    const piece = sampleLayout.pieces.find((p) => p.kind === 'straight' && p.rotation === 0 && !(sampleLayout.road ?? []).some((r) => r.col === p.col && r.row === p.row));
    if (!piece) throw new Error('the sample has a straight track piece');
    const cells = stroke([{ col: piece.col, row: piece.row - 1 }, { col: piece.col, row: piece.row }, { col: piece.col, row: piece.row + 1 }]);
    const preview = previewPaintStroke(sampleLayout, cells, 'road');
    expect(preview.laid).toBeGreaterThan(0);
    const committed = paintStroke(sampleLayout, cells, 'road');
    expect(preview.result).toEqual(committed);
    const ids = (r: { id: string; kind: string; col: number; row: number; rotation: number }[]) => r.map((x) => `${x.id}/${x.kind}/${x.col}/${x.row}/${x.rotation}`).sort();
    expect(ids([...(preview.under.road ?? []), ...(preview.ghost.road ?? [])])).toEqual(ids(committed.layout.road ?? []));
  });
});
