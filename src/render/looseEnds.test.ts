import { Mesh, MeshBasicMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { LEVEL_HEIGHT } from '../track/constants';
import type { Cell } from '../track/geometry';
import { makeLayout } from '../track/testLayouts';
import { headingStep } from '../track/pieces';
import type { Heading } from '../track/types';
import { extendStroke, paintStroke } from '../edit/paint';
import { buildLooseEnds, glowOpacity, LOOSE_ENDS_NAME, setGlow } from './looseEnds';
import { hillLift } from './highlight';
import { PALETTE } from './palette';
import { RAIL_TOP } from './track';

const painted = (col: number, row: number, moves: string) => {
  let cells: readonly Cell[] = extendStroke([], { col, row });
  for (const move of moves) {
    const { dcol, drow } = headingStep(move as Heading);
    col += dcol;
    row += drow;
    cells = extendStroke(cells, { col, row });
  }
  return paintStroke(makeLayout([], 16, 12), cells, 'track').layout;
};

describe('buildLooseEnds', () => {
  it('puts one disc on each loose end of a line', () => {
    const group = buildLooseEnds(painted(2, 3, 'EEE'));
    expect(group.name).toBe(LOOSE_ENDS_NAME);
    expect(group.children.map((c) => c.name).sort()).toEqual(['2,3:W', '5,3:E']);
    expect(((group.children[0] as Mesh).material as MeshBasicMaterial).color.getHex()).toBe(PALETTE.looseEnd);
  });

  it('has none on a loop or an empty table', () => {
    expect(buildLooseEnds(painted(3, 2, 'EEEESSSSWWWWNNNN')).children).toHaveLength(0);
    expect(buildLooseEnds(makeLayout([], 16, 12)).children).toHaveLength(0);
  });

  it('stands above the rails of raised track', () => {
    const raised = makeLayout([{ id: 's', kind: 'straight', col: 3, row: 3, rotation: 0, level: 4 }], 16, 12);
    const discs = buildLooseEnds(raised, hillLift(raised)).children;
    expect(discs).toHaveLength(2);
    for (const disc of discs) expect(disc.position.y).toBeGreaterThan(RAIL_TOP + 4 * LEVEL_HEIGHT);
  });

  it('pulses between dim and bright', () => {
    expect(glowOpacity(0.3)).toBeCloseTo(0.9);
    expect(glowOpacity(0.9)).toBeCloseTo(0.35);
    const group = buildLooseEnds(painted(2, 3, 'EEE'));
    setGlow(group, 0.5);
    expect(((group.children[0] as Mesh).material as MeshBasicMaterial).opacity).toBe(0.5);
  });
});
