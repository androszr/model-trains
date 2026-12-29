import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { tableViewOffset } from './tableView';

const FOV = 45;
// The canvas while building at the two window sizes: the window less the 9.5rem row.
const SHAPES = [
  [1280, 720 - 152],
  [1440, 900 - 152],
] as const;

describe('tableViewOffset', () => {
  it.each(SHAPES)('keeps all four corners of the table in a %i x %i picture', (width, height) => {
    for (const board of [{ cols: 16, rows: 10 }, { cols: 40, rows: 24 }]) {
      const camera = new PerspectiveCamera(FOV, width / height, 0.05, 500);
      const offset = tableViewOffset(board, width / height, FOV);
      camera.position.set(offset.x, offset.y, offset.z);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      let widest = 0;
      for (const x of [-board.cols / 2, board.cols / 2]) {
        for (const z of [-board.rows / 2, board.rows / 2]) {
          const at = new Vector3(x, 0, z).project(camera);
          expect(Math.abs(at.x)).toBeLessThan(1);
          expect(Math.abs(at.y)).toBeLessThan(1);
          widest = Math.max(widest, Math.abs(at.x), Math.abs(at.y));
        }
      }
      // The table fills the picture rather than sitting small in the middle of it.
      expect(widest).toBeGreaterThan(0.85);
    }
  });
  it('looks nearly straight down', () => {
    const offset = tableViewOffset({ cols: 16, rows: 10 }, 2, FOV);
    expect(offset.x).toBe(0);
    expect(offset.y).toBeGreaterThan(4 * offset.z);
    expect(offset.z).toBeGreaterThan(0);
  });
});
