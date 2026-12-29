import { describe, expect, it } from 'vitest';
import { buildGrid, GRID_NAME, GRID_Y } from './grid';

describe('buildGrid', () => {
  it('draws 17 lines down and 11 across on a 16 x 10 table, on the grass', () => {
    const grid = buildGrid({ cols: 16, rows: 10 });
    const points = grid.geometry.getAttribute('position');
    expect(grid.name).toBe(GRID_NAME);
    expect(points.count).toBe((17 + 11) * 2);
    for (let i = 0; i < points.count; i += 1) {
      expect(points.getY(i)).toBeCloseTo(GRID_Y);
      expect(points.getX(i)).toBeLessThanOrEqual(16);
      expect(points.getZ(i)).toBeLessThanOrEqual(10);
    }
  });
});
