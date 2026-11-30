import { describe, expect, it } from 'vitest';
import { ARCH_TOP, ARCH_WALL } from './constants';
import { portalPlacements, tunnelLiningLines } from './geometry';
import { orderedTunnelSpan } from './hill';
import { sampleLayout } from '../layouts/sample';
import { makeLayout, WEST_RUN, westHill, westLoop } from './testLayouts';
import { boreCeiling, boreCoordinates, insideBore, nearestMouth, tunnelBore } from './tunnelBore';

const west = () => {
  const layout = makeLayout(westLoop(), 6, 11);
  layout.hill = westHill();
  return layout;
};
const bore = () => {
  const b = tunnelBore(west());
  if (!b) throw new Error('west bore expected');
  return b;
};

describe('tunnelBore', () => {
  it('is null without a hill', () => {
    expect(tunnelBore(makeLayout(westLoop(), 6, 11))).toBeNull();
  });

  it('is null when the tunnel is a curve', () => {
    const layout = makeLayout(westLoop(), 6, 11);
    layout.hill = westHill({ tunnel: { pieceIds: ['nw'] } });
    expect(tunnelBore(layout)).toBeNull();
  });

  it('reads the west bore', () => {
    const b = bore();
    expect(b.axis).toBe('ns');
    expect(b.length).toBeCloseTo(4, 9);
  });

  it('puts the west mouths at the ends of the run', () => {
    const b = bore();
    expect(b.mouths[0]).toMatchObject({ x: 1.5, z: 5, heading: 'N' });
    expect(b.mouths[1]).toMatchObject({ x: 1.5, z: 9, heading: 'S' });
  });

  it('gives the west bore its direction and arch dimensions', () => {
    const b = bore();
    expect(b.dir.x).toBeCloseTo(0, 9);
    expect(b.dir.z).toBeCloseTo(1, 9);
    expect(b.halfWidth).toBeCloseTo(0.25, 9);
    expect(b.top).toBe(ARCH_TOP);
  });

  it('gives along and across, across positive on the lining left', () => {
    const b = bore();
    const mid = boreCoordinates(b, 1.5, 7);
    expect(mid.along).toBeCloseTo(2, 9);
    expect(mid.across).toBeCloseTo(0, 9);
    const side = boreCoordinates(b, 1.6, 6);
    expect(Math.abs(side.across)).toBeCloseTo(0.1, 9);
    const span = orderedTunnelSpan(west().pieces, WEST_RUN);
    if (!span) throw new Error('span');
    const left = tunnelLiningLines(span, 0.25, 0)[0];
    const leftPoint = left[0];
    if (!leftPoint) throw new Error('lining');
    expect(Math.sign(boreCoordinates(b, leftPoint.x, leftPoint.z).across)).toBe(1);
  });

  it('knows inside from outside', () => {
    const b = bore();
    expect(insideBore(b, 1.5, 0.4, 7)).toBe(true);
    expect(insideBore(b, 1.5, 0.4, 4)).toBe(false);
  });

  it('is outside past a wall and above the arch', () => {
    const b = bore();
    expect(insideBore(b, 1.9, 0.4, 7)).toBe(false);
    expect(insideBore(b, 1.5, 0.6, 7)).toBe(false);
  });

  it('has the ceiling highest over the centre and lowest at the walls', () => {
    const b = bore();
    expect(boreCeiling(b, 0)).toBeCloseTo(ARCH_TOP, 9);
    expect(boreCeiling(b, 0.25)).toBeCloseTo(ARCH_WALL, 9);
    expect(boreCeiling(b, -0.25)).toBeCloseTo(ARCH_WALL, 9);
    expect(boreCeiling(b, 0.15)).toBeCloseTo(0.28 + 0.2, 9);
  });

  it('never raises the ceiling as the offset grows', () => {
    const b = bore();
    let last = Infinity;
    for (let i = 0; i <= 10; i += 1) {
      const h = boreCeiling(b, (0.3 * i) / 10);
      expect(h).toBeLessThanOrEqual(last);
      last = h;
    }
  });

  it('finds the nearer mouth and the signed distance past it', () => {
    const b = bore();
    const inside = nearestMouth(b, 1.5, 5.5);
    expect(inside.mouth.heading).toBe('N');
    expect(inside.beyond).toBeCloseTo(-0.5, 9);
    const outside = nearestMouth(b, 1.5, 9.3);
    expect(outside.mouth.heading).toBe('S');
    expect(outside.beyond).toBeCloseTo(0.3, 9);
  });

  it('agrees with the lining at both ends of the sample layout', () => {
    const b = tunnelBore(sampleLayout);
    expect(b).not.toBeNull();
    if (!b || !sampleLayout.hill) return;
    expect(b.axis).toBe('ns');
    expect(b.length).toBeCloseTo(4, 9);
    const span = orderedTunnelSpan(sampleLayout.pieces, sampleLayout.hill.tunnel.pieceIds);
    if (!span) throw new Error('span');
    const [l, r] = tunnelLiningLines(span, 0.25, 0);
    const first = [l[0], r[0]];
    const last = [l[l.length - 1], r[r.length - 1]];
    const mid = (pts: typeof first) => ({ x: ((pts[0]?.x ?? NaN) + (pts[1]?.x ?? NaN)) / 2, z: ((pts[0]?.z ?? NaN) + (pts[1]?.z ?? NaN)) / 2 });
    expect(b.mouths[0].x).toBeCloseTo(mid(first).x, 9);
    expect(b.mouths[0].z).toBeCloseTo(mid(first).z, 9);
    expect(b.mouths[1].x).toBeCloseTo(mid(last).x, 9);
    expect(b.mouths[1].z).toBeCloseTo(mid(last).z, 9);
    expect(portalPlacements(span)[0].x).toBe(b.mouths[0].x);
  });
});
