import { describe, expect, it } from 'vitest';
import { ARCH_WALL, ARCH_WIDTH, HILL_CAMERA_MARGIN, HILL_END_FACTOR, MIN_HILL_HEIGHT } from './constants';
import { footprintAxis, hillBounds, hillClearance, hillHeightAt, orderedTunnelSpan, tunnelAxis } from './hill';
import { circle, WEST_RUN, westHill, westLoop } from './testLayouts';
import type { Hill, TrackPiece } from './types';

const pieces = westLoop();
const west = WEST_RUN;
const hill = westHill();
const ids = (span: TrackPiece[] | null): string[] | null => span?.map((p) => p.id) ?? null;

describe('orderedTunnelSpan', () => {
  it('returns the west span in travel order from shuffled ids', () => {
    expect(ids(orderedTunnelSpan(pieces, ['w-7', 'w-5', 'w-8', 'w-6']))).toEqual(west);
    expect(ids(orderedTunnelSpan(pieces, ['w-8', 'w-7', 'w-6', 'w-5']))).toEqual(west);
  });

  it('is null for an unknown id, an empty list or a repeated id', () => {
    expect(orderedTunnelSpan(pieces, ['w-5', 'nowhere'])).toBeNull();
    expect(orderedTunnelSpan(pieces, [])).toBeNull();
    expect(orderedTunnelSpan(pieces, ['w-5', 'w-5'])).toBeNull();
  });

  it('is null for two separate runs and for a set with a gap', () => {
    expect(orderedTunnelSpan(pieces, ['w-5', 'w-6', 'e-5', 'e-6'])).toBeNull();
    expect(orderedTunnelSpan(pieces, ['w-5', 'w-6', 'w-8'])).toBeNull();
  });

  it('is null for a closed ring and for a span containing a curve', () => {
    const ring = circle(0, 0);
    expect(orderedTunnelSpan(ring, ring.map((p) => p.id))).toBeNull();
    expect(orderedTunnelSpan(pieces, ['sw', 'w-7', 'w-8'])).toBeNull();
  });

  it('returns a single straight on its own', () => {
    expect(ids(orderedTunnelSpan(pieces, ['w-6']))).toEqual(['w-6']);
  });
});

describe('tunnelAxis', () => {
  it('is north–south for the west span and east–west for a rotation-0 straight', () => {
    expect(tunnelAxis(orderedTunnelSpan(pieces, west) ?? [])).toBe('ns');
    expect(tunnelAxis([{ id: 'x', kind: 'straight', col: 0, row: 0, rotation: 0 }])).toBe('ew');
  });
});

describe('hillHeightAt', () => {
  const b = hillBounds(hill);

  it('has the footprint as its bounds', () => {
    expect(b).toEqual({ minX: 0, maxX: 3, minZ: 5, maxZ: 9 });
  });

  it('is 0 outside the bounds', () => {
    for (const [x, z] of [
      [-0.1, 7],
      [3.1, 7],
      [1.5, 4.9],
      [1.5, 9.1],
      [10, 10],
    ] as const) {
      expect(hillHeightAt(hill, 'ns', x, z)).toBe(0);
    }
  });

  it('is the full height at the centre of the footprint', () => {
    expect(hillHeightAt(hill, 'ns', 1.5, 7)).toBeCloseTo(hill.height, 12);
  });

  it('is HILL_END_FACTOR · height over the track on each portal plane', () => {
    expect(hillHeightAt(hill, 'ns', 1.5, 5)).toBeCloseTo(HILL_END_FACTOR * hill.height, 12);
    expect(hillHeightAt(hill, 'ns', 1.5, 9)).toBeCloseTo(HILL_END_FACTOR * hill.height, 12);
  });

  it('is 0 along the long edges and symmetric across the track', () => {
    for (let z = 5; z <= 9; z += 0.25) {
      expect(hillHeightAt(hill, 'ns', 0, z)).toBeCloseTo(0, 12);
      expect(hillHeightAt(hill, 'ns', 3, z)).toBeCloseTo(0, 12);
      for (const d of [0.1, 0.5, 1, 1.4]) {
        expect(hillHeightAt(hill, 'ns', 1.5 - d, z)).toBeCloseTo(hillHeightAt(hill, 'ns', 1.5 + d, z), 12);
      }
    }
  });

  it('never exceeds the height on a 0.05 grid', () => {
    for (let x = -0.5; x <= 3.5; x += 0.05) {
      for (let z = 4.5; z <= 9.5; z += 0.05) {
        const h = hillHeightAt(hill, 'ns', x, z);
        expect(h).toBeGreaterThanOrEqual(0);
        expect(h).toBeLessThanOrEqual(hill.height + 1e-12);
      }
    }
  });

  it('swaps across and along for an east–west tunnel', () => {
    const flat: Hill = { id: 'h', footprint: { col: 0, row: 0, cols: 4, rows: 3 }, height: 1, tunnel: { pieceIds: [] } };
    expect(hillHeightAt(flat, 'ew', 2, 1.5)).toBeCloseTo(1, 12);
    expect(hillHeightAt(flat, 'ew', 0, 1.5)).toBeCloseTo(HILL_END_FACTOR, 12);
    expect(hillHeightAt(flat, 'ew', 2, 0)).toBeCloseTo(0, 12);
  });

  /** Offsets across the mouth from the track's centreline, −ARCH_WIDTH/2 … ARCH_WIDTH/2 in steps of 0.01. */
  const mouth = Array.from({ length: Math.round(ARCH_WIDTH / 0.01) + 1 }, (_, i) => -ARCH_WIDTH / 2 + i * 0.01);
  const archAt = (s: number): number => ARCH_WALL + Math.sqrt(Math.max(0, (ARCH_WIDTH / 2) ** 2 - s * s));

  it('clears the arch all the way across the mouth for a three-wide hill at the lowest height', () => {
    const low = westHill({ height: MIN_HILL_HEIGHT });
    for (const s of mouth) {
      expect(hillHeightAt(low, 'ns', 1.5 + s, 5)).toBeGreaterThan(archAt(s));
    }
  });

  it('does not clear the arch for a one-wide hill at the lowest height', () => {
    const narrow = westHill({ height: MIN_HILL_HEIGHT, footprint: { col: 1, row: 5, cols: 1, rows: 4 } });
    const dips = mouth.filter((s) => hillHeightAt(narrow, 'ns', 1.5 + s, 5) <= archAt(s));
    expect(dips.length).toBeGreaterThan(0);
    expect(dips.some((s) => Math.abs(Math.abs(s) - 0.2) < 1e-9)).toBe(true);
  });
});

describe('hillClearance', () => {
  it('is 0 without a hill and height + HILL_CAMERA_MARGIN with one', () => {
    expect(hillClearance({})).toBe(0);
    expect(hillClearance({ hill })).toBeCloseTo(hill.height + HILL_CAMERA_MARGIN, 12);
    expect(hillClearance({ hill: westHill({ height: 1.6 }) })).toBeCloseTo(1.6 + HILL_CAMERA_MARGIN, 12);
  });
});

describe('footprintAxis', () => {
  it('runs north to south for a taller or square footprint', () => {
    expect(footprintAxis({ cols: 3, rows: 4 })).toBe('ns');
    expect(footprintAxis({ cols: 3, rows: 3 })).toBe('ns');
  });

  it('runs east to west for a wider footprint', () => {
    expect(footprintAxis({ cols: 4, rows: 3 })).toBe('ew');
  });
});
