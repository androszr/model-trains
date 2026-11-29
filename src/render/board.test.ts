import { Box3, type Group, type Mesh, type MeshStandardMaterial, NearestFilter, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { boardSize } from '../track/geometry';
import { forecourtCells, stationCells } from '../track/stations';
import {
  BOARD_TEXEL,
  BOARD_TRIM,
  buildBoard,
  CORNER_PROUD,
  FRAME_MARGIN,
  LIP_HEIGHT,
  POST_LIFT,
  SLAB_BOTTOM,
  VERGE_THICKNESS,
  VERGE_WIDTH,
} from './board';
import { TEXTURE_SIZE, repeatFor } from './pixelTexture';

const { width, depth } = boardSize(sampleLayout);

function built(): Group {
  const board = buildBoard(sampleLayout);
  board.updateMatrixWorld(true);
  return board;
}

function find(root: Object3D, name: string): Object3D {
  const found = root.getObjectByName(name);
  if (!found) throw new Error(`no object named ${name}`);
  return found;
}

function boxOf(root: Object3D): Box3 {
  return new Box3().setFromObject(root, true);
}

function meshes(root: Object3D): Mesh[] {
  const list: Mesh[] = [];
  root.traverse((o) => {
    if ((o as Mesh).isMesh) list.push(o as Mesh);
  });
  return list;
}

const names = (root: Object3D): string[] => root.children.map((c) => c.name);

describe('buildBoard edge', () => {
  it('holds the slab, the grass, the verge and the fascia, each with its named parts', () => {
    const board = built();
    expect(names(board)).toEqual(['timber', 'grass', 'verge', 'fascia']);
    expect(names(find(board, 'fascia'))).toEqual([
      'fascia-N', 'fascia-E', 'fascia-S', 'fascia-W', 'corner-NW', 'corner-NE', 'corner-SE', 'corner-SW',
    ]);
    expect(names(find(board, 'verge'))).toEqual(['verge-N', 'verge-E', 'verge-S', 'verge-W']);
  });

  it('keeps the grass exactly on the board with its top at 0', () => {
    const box = boxOf(find(built(), 'grass'));
    expect(box.max.y).toBeCloseTo(0, 5);
    expect(box.min.x).toBeCloseTo(0, 5);
    expect(box.max.x).toBeCloseTo(width, 5);
    expect(box.min.z).toBeCloseTo(0, 5);
    expect(box.max.z).toBeCloseTo(depth, 5);
  });

  it('shrinks the slab to the grass footprint, from the leg seat up to just under the grass top', () => {
    const box = boxOf(find(built(), 'timber'));
    expect(box.min.x).toBeCloseTo(0, 5);
    expect(box.max.x).toBeCloseTo(width, 5);
    expect(box.min.z).toBeCloseTo(0, 5);
    expect(box.max.z).toBeCloseTo(depth, 5);
    expect(box.min.y).toBeCloseTo(SLAB_BOTTOM, 5);
    expect(box.max.y).toBeCloseTo(-0.01, 5);
  });

  it('stands each fascia board on the grass edge, FRAME_MARGIN deep, from the slab underside to the lip', () => {
    const board = built();
    const edges: Array<[string, (b: Box3) => [number, number]]> = [
      ['fascia-N', (b) => [b.max.z, b.min.z]],
      ['fascia-S', (b) => [b.min.z - depth, b.max.z - depth]],
      ['fascia-W', (b) => [b.max.x, b.min.x]],
      ['fascia-E', (b) => [b.min.x - width, b.max.x - width]],
    ];
    for (const [name, pick] of edges) {
      const box = boxOf(find(board, name));
      const [inner, outer] = pick(box);
      expect(inner).toBeCloseTo(0, 5);
      expect(Math.abs(outer)).toBeCloseTo(FRAME_MARGIN, 5);
      expect(box.max.y).toBeCloseTo(LIP_HEIGHT, 5);
      expect(box.min.y).toBeCloseTo(SLAB_BOTTOM, 5);
    }
  });

  it('keeps the lip low but above the road and the dirt strip', () => {
    expect(LIP_HEIGHT).toBeGreaterThan(0.02);
    expect(LIP_HEIGHT).toBeLessThanOrEqual(0.1);
    expect(LIP_HEIGHT).toBeGreaterThan(VERGE_THICKNESS);
  });

  it('encloses the grass with boards and posts together and stays inside the outer footprint', () => {
    const board = built();
    const eps = 1e-6;
    for (const name of ['fascia-N', 'fascia-S']) {
      const box = boxOf(find(board, name));
      expect(box.min.x).toBeLessThanOrEqual(BOARD_TRIM + eps);
      expect(box.max.x).toBeGreaterThanOrEqual(width - BOARD_TRIM - eps);
    }
    for (const name of ['fascia-W', 'fascia-E']) {
      const box = boxOf(find(board, name));
      expect(box.min.z).toBeLessThanOrEqual(BOARD_TRIM + eps);
      expect(box.max.z).toBeGreaterThanOrEqual(depth - BOARD_TRIM - eps);
    }
    const nw = boxOf(find(board, 'corner-NW'));
    expect(nw.max.x).toBeGreaterThanOrEqual(BOARD_TRIM - eps);
    const all = boxOf(find(board, 'fascia'));
    expect(all.min.x).toBeGreaterThanOrEqual(-FRAME_MARGIN - eps);
    expect(all.max.x).toBeLessThanOrEqual(width + FRAME_MARGIN + eps);
    expect(all.min.z).toBeGreaterThanOrEqual(-FRAME_MARGIN - eps);
    expect(all.max.z).toBeLessThanOrEqual(depth + FRAME_MARGIN + eps);
  });

  it('runs each board\'s long axis along the texture\'s u', () => {
    const board = built();
    const lengths: Record<string, number> = {
      'fascia-N': width - 2 * BOARD_TRIM,
      'fascia-S': width - 2 * BOARD_TRIM,
      'fascia-E': depth - 2 * BOARD_TRIM,
      'fascia-W': depth - 2 * BOARD_TRIM,
    };
    for (const [name, length] of Object.entries(lengths)) {
      const mesh = find(board, name) as Mesh;
      const params = (mesh.geometry as unknown as { parameters: { width: number; depth: number } }).parameters;
      expect(params.width).toBeCloseTo(length, 5);
      expect(params.depth).toBeCloseTo(FRAME_MARGIN, 5);
      const map = (mesh.material as MeshStandardMaterial).map;
      expect(map?.repeat.x).toBeCloseTo(repeatFor(length, BOARD_TEXEL), 5);
    }
  });

  it('stands four corner posts a touch above the lip, inside the footprint and touching it on two sides', () => {
    const board = built();
    const posts = ['corner-NW', 'corner-NE', 'corner-SE', 'corner-SW'].map((n) => boxOf(find(board, n)));
    expect(posts).toHaveLength(4);
    const eps = 1e-6;
    for (const box of posts) {
      expect(box.max.y).toBeCloseTo(LIP_HEIGHT + CORNER_PROUD, 5);
      expect(box.min.y).toBeCloseTo(SLAB_BOTTOM + POST_LIFT, 5);
      expect(box.min.x).toBeGreaterThanOrEqual(-FRAME_MARGIN - eps);
      expect(box.max.x).toBeLessThanOrEqual(width + FRAME_MARGIN + eps);
      expect(box.min.z).toBeGreaterThanOrEqual(-FRAME_MARGIN - eps);
      expect(box.max.z).toBeLessThanOrEqual(depth + FRAME_MARGIN + eps);
      const touchesX = Math.abs(box.min.x + FRAME_MARGIN) < eps || Math.abs(box.max.x - width - FRAME_MARGIN) < eps;
      const touchesZ = Math.abs(box.min.z + FRAME_MARGIN) < eps || Math.abs(box.max.z - depth - FRAME_MARGIN) < eps;
      expect(touchesX && touchesZ).toBe(true);
    }
  });

  it('rings the grass with a verge that stays inside it, complete and overlap-free', () => {
    const board = built();
    for (const mesh of meshes(find(board, 'verge'))) {
      const box = boxOf(mesh);
      expect(box.min.x).toBeGreaterThanOrEqual(-1e-6);
      expect(box.max.x).toBeLessThanOrEqual(width + 1e-6);
      expect(box.min.z).toBeGreaterThanOrEqual(-1e-6);
      expect(box.max.z).toBeLessThanOrEqual(depth + 1e-6);
      expect(box.min.y).toBeGreaterThanOrEqual(-1e-6);
      expect(box.max.y).toBeCloseTo(VERGE_THICKNESS, 5);
      expect(box.max.y).toBeLessThanOrEqual(0.01);
    }
    const n = boxOf(find(board, 'verge-N'));
    expect([n.min.x, n.max.x, n.min.z, n.max.z]).toEqual([0, width, 0, VERGE_WIDTH].map((v) => expect.closeTo(v, 5)));
    const s = boxOf(find(board, 'verge-S'));
    expect([s.min.z, s.max.z]).toEqual([depth - VERGE_WIDTH, depth].map((v) => expect.closeTo(v, 5)));
    const w = boxOf(find(board, 'verge-W'));
    expect([w.min.x, w.max.x, w.min.z, w.max.z]).toEqual(
      [0, VERGE_WIDTH, VERGE_WIDTH, depth - VERGE_WIDTH].map((v) => expect.closeTo(v, 5)),
    );
    const e = boxOf(find(board, 'verge-E'));
    expect([e.min.x, e.max.x, e.min.z, e.max.z]).toEqual(
      [width - VERGE_WIDTH, width, VERGE_WIDTH, depth - VERGE_WIDTH].map((v) => expect.closeTo(v, 5)),
    );
  });

  it('casts and receives shadows on the fascia, and only receives on the verge and grass', () => {
    const board = built();
    for (const mesh of meshes(find(board, 'fascia'))) {
      expect(mesh.castShadow).toBe(true);
      expect(mesh.receiveShadow).toBe(true);
    }
    for (const mesh of meshes(find(board, 'verge'))) {
      expect(mesh.castShadow).toBe(false);
      expect(mesh.receiveShadow).toBe(true);
    }
    expect((find(board, 'grass') as Mesh).receiveShadow).toBe(true);
  });

  it('tiles crisp textures at board scale on the boards and the verge, and leaves the posts plain', () => {
    const board = built();
    for (const name of ['fascia-N', 'fascia-S', 'verge-N', 'verge-S']) {
      const map = ((find(board, name) as Mesh).material as MeshStandardMaterial).map;
      expect(map).toBeTruthy();
      expect(map?.magFilter).toBe(NearestFilter);
      expect(map?.minFilter).toBe(NearestFilter);
      expect(map?.repeat.x).toBeGreaterThanOrEqual((width - 2 * BOARD_TRIM) / (TEXTURE_SIZE * BOARD_TEXEL) - 1e-6);
    }
    for (const name of ['corner-NW', 'corner-NE', 'corner-SE', 'corner-SW']) {
      expect(((find(board, name) as Mesh).material as MeshStandardMaterial).map).toBeNull();
    }
  });

  it('keeps every track piece off the edge cells and every scenery item out of the corners', () => {
    const cols = sampleLayout.board.cols;
    const rows = sampleLayout.board.rows;
    for (const piece of sampleLayout.pieces) {
      expect(piece.col).toBeGreaterThan(0);
      expect(piece.col).toBeLessThan(cols - 1);
      expect(piece.row).toBeGreaterThan(0);
      expect(piece.row).toBeLessThan(rows - 1);
    }
    const corners = new Set([0, cols - 1].flatMap((c) => [0, rows - 1].map((r) => `${c},${r}`)));
    const structures = sampleLayout.structures ?? [];
    expect(structures.length).toBeGreaterThan(0);
    for (const structure of structures) {
      // A station has no rectangle of its own: its footprint is its track run, its platform and its forecourt.
      const run = sampleLayout.pieces.filter((p) => structure.pieceIds.includes(p.id));
      expect(run.length).toBe(structure.pieceIds.length);
      const footprint = [
        ...run.map((p) => ({ col: p.col, row: p.row })),
        ...stationCells(sampleLayout, structure),
        ...forecourtCells(sampleLayout, structure),
      ];
      expect(footprint.length).toBeGreaterThan(0);
      for (const cell of footprint) {
        expect(corners.has(`${cell.col},${cell.row}`)).toBe(false);
        expect(cell.col).toBeGreaterThan(0);
        expect(cell.col).toBeLessThan(cols - 1);
        expect(cell.row).toBeGreaterThan(0);
        expect(cell.row).toBeLessThan(rows - 1);
      }
    }
    for (const item of sampleLayout.scenery) {
      const corner = (item.col === 0 || item.col === cols - 1) && (item.row === 0 || item.row === rows - 1);
      expect(corner).toBe(false);
    }
  });

  it('builds the same board twice', () => {
    const a = built();
    const b = built();
    const ma = meshes(a);
    const mb = meshes(b);
    expect(ma.length).toBe(mb.length);
    ma.forEach((mesh, i) => {
      expect(Array.from(mesh.matrix.elements)).toEqual(Array.from((mb[i] as Mesh).matrix.elements));
    });
    const bytes = (g: Group): number[] => {
      const map = ((find(g, 'fascia-N') as Mesh).material as MeshStandardMaterial).map;
      return Array.from((map?.image as { data: ArrayLike<number> }).data);
    };
    expect(bytes(a)).toEqual(bytes(b));
  });
});
