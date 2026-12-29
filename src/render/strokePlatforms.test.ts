import { describe, expect, it } from 'vitest';
import { paintStroke } from '../edit/paint';
import { makeLayout } from '../track/testLayouts';
import type { Layout, TrackPiece } from '../track/types';
import { collectGlow, type GlowPart } from './daylight';
import { createStrokePlatforms } from './strokePlatforms';
import { buildWorld } from './world';

/** A side line whose last five squares, a platform, reach right up to the main line. */
function besideTheLine(): Layout {
  const main: TrackPiece[] = Array.from({ length: 9 }, (_, i) => ({ id: `m-${i}`, kind: 'straight', col: 12, row: 1 + i, rotation: 1 }));
  const side: TrackPiece[] = Array.from({ length: 8 }, (_, i) => ({ id: `a-${i}`, kind: 'straight', col: 4 + i, row: 5, rotation: 0 }));
  return { ...makeLayout([...main, ...side], 16, 12), structures: [{ id: 'st', kind: 'station', name: 'Halt', pieceIds: side.slice(-5).map((p) => p.id), side: 'S' }] };
}

describe('the platforms while a stroke is held', () => {
  it('are redrawn and put back, and the lit windows are gathered again each time', () => {
    const start = besideTheLine();
    const world = buildWorld(start);
    let glow: GlowPart[] = collectGlow(world);
    let redrawn = 0;
    const platforms = createStrokePlatforms(world, [], () => {
      redrawn += 1;
      glow = collectGlow(world);
    });
    const drawn = () => world.getObjectByName('stations');
    /** Every lit part gathered still stands on the table: none belongs to a station that was swapped out. */
    const allStanding = () => {
      expect(glow.length).toBeGreaterThan(0);
      expect(glow).toEqual(collectGlow(world));
      expect(glow.every((part, i) => part === collectGlow(world)[i])).toBe(true);
    };

    const before = drawn();
    platforms.show(start, start);
    expect(drawn()).toBe(before);
    expect(redrawn).toBe(0);

    const joined = paintStroke(start, [{ col: 11, row: 5 }, { col: 12, row: 5 }], 'track').layout;
    expect(joined.structures?.[0]?.pieceIds).toHaveLength(4);
    platforms.show(start, joined);
    expect(drawn()).not.toBe(before);
    expect(redrawn).toBe(1);
    allStanding();

    // Broken off, the railway is as it was, and nothing else gathers the lights again.
    platforms.drop(start);
    expect(redrawn).toBe(2);
    allStanding();
    platforms.drop(start);
    expect(redrawn).toBe(2);
  });
});
