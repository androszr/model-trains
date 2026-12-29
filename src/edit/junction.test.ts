import { describe, expect, it } from 'vitest';
import { roadPortsOf } from '../track/pieces';
import { makeLayout } from '../track/testLayouts';
import type { Layout, RoadPiece, Rotation } from '../track/types';
import { refusalCode } from './noteCodes';
import { healJunctions } from './junction';
import { CURVE_JUNCTION_NOTE, RAIL_JUNCTION_NOTE, STREET_JUNCTION_NOTE } from './paint';

const straight = (id: string, col: number, row: number, rotation: Rotation): RoadPiece => ({ id, kind: 'straight', col, row, rotation });

/** A tee at (3, 3) through W-E with its stem south, a straight each side and two down the stem. */
function tee5(): RoadPiece[] {
  return [
    straight('r-w1', 1, 3, 0), straight('r-w2', 2, 3, 0),
    { id: 'r-t', kind: 'tee', col: 3, row: 3, rotation: 0, sidewalks: true },
    straight('r-e1', 4, 3, 0), straight('r-e2', 5, 3, 0),
    straight('r-s1', 3, 4, 1), straight('r-s2', 3, 5, 1),
  ];
}
const layoutOf = (road: RoadPiece[]): Layout => makeLayout([], 9, 7, [], undefined, road);
const without = (road: RoadPiece[], ...ids: string[]): RoadPiece[] => road.filter((r) => !ids.includes(r.id));
const at = (layout: Layout, col: number, row: number): RoadPiece => {
  const found = (layout.road ?? []).find((r) => r.col === col && r.row === row);
  if (!found) throw new Error(`no road at ${col},${row}`);
  return found;
};

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const inner of Object.values(value)) deepFreeze(inner);
    Object.freeze(value);
  }
  return value;
}

describe('healJunctions', () => {
  it('a tee that lost its stem becomes the straight on its through pair, keeping its pavements', () => {
    const before = layoutOf(tee5());
    const after = layoutOf(without(tee5(), 'r-s1').map((r) => before.road?.find((b) => b.id === r.id) ?? r));
    const healed = healJunctions(before, after);
    const piece = at(healed, 3, 3);
    expect(piece.kind).toBe('straight');
    expect(piece.rotation).toBe(0);
    expect(piece.sidewalks).toBe(true);
    expect(piece.id).toBe('road-straight-1');
    for (const r of healed.road ?? []) if (r.col !== 3 || r.row !== 3) expect(after.road).toContain(r);
  });

  it('a tee that lost a through arm becomes the curve on the two arms left', () => {
    const before = layoutOf(tee5());
    const after = { ...before, road: (before.road ?? []).filter((r) => r.id !== 'r-e1') };
    const piece = at(healJunctions(before, after), 3, 3);
    expect(piece.kind).toBe('curve');
    expect([...roadPortsOf(piece)].sort()).toEqual(['S', 'W']);
  });

  it('a tee that lost two arms at once is left alone', () => {
    const before = layoutOf(tee5());
    const after = { ...before, road: (before.road ?? []).filter((r) => r.id !== 'r-s1' && r.id !== 'r-e1') };
    expect(at(healJunctions(before, after), 3, 3)).toBe(at(before, 3, 3));
  });

  it('a tee whose arm was already open is left alone', () => {
    const open = layoutOf(without(tee5(), 'r-s1'));
    const after = { ...open, road: (open.road ?? []).filter((r) => r.id !== 'r-s2') };
    expect(at(healJunctions(open, after), 3, 3)).toBe(at(open, 3, 3));
  });

  it('the tee itself removed gives the after layout back', () => {
    const before = layoutOf(tee5());
    const after = { ...before, road: (before.road ?? []).filter((r) => r.id !== 'r-t') };
    expect(healJunctions(before, after)).toBe(after);
  });

  it('nothing changed, or no tee lost an arm, gives the after layout back', () => {
    const before = layoutOf(tee5());
    expect(healJunctions(before, before)).toBe(before);
    const after = { ...before, road: (before.road ?? []).filter((r) => r.id !== 'r-w1') };
    expect(healJunctions(before, after)).toBe(after);
  });

  it('two tees healed in one call get distinct ids', () => {
    const second: RoadPiece[] = [
      straight('q-w', 6, 0, 0), { id: 'q-t', kind: 'tee', col: 7, row: 0, rotation: 0 }, straight('q-e', 8, 0, 0), straight('q-s', 7, 1, 1),
    ];
    const before = layoutOf([...tee5(), ...second]);
    const after = { ...before, road: (before.road ?? []).filter((r) => r.id !== 'r-s1' && r.id !== 'q-s') };
    const healed = healJunctions(before, after);
    expect([at(healed, 3, 3).id, at(healed, 7, 0).id].sort()).toEqual(['road-straight-1', 'road-straight-2']);
  });

  it('is port-aware on a bridge square: only the road that faces the tee counts', () => {
    const base = tee5().filter((r) => r.id !== 'r-s2');
    const cross: RoadPiece[] = [straight('r-x', 3, 4, 0), straight('r-x2', 2, 4, 0), straight('r-x3', 4, 4, 0)];
    const before = layoutOf([...base, ...cross]);
    const noCross = { ...before, road: (before.road ?? []).filter((r) => r.id !== 'r-x') };
    expect(at(healJunctions(before, noCross), 3, 3)).toBe(at(before, 3, 3));
    const noStem = { ...before, road: (before.road ?? []).filter((r) => r.id !== 'r-s1') };
    expect(at(healJunctions(before, noStem), 3, 3).kind).toBe('straight');
  });

  it('is pure: frozen inputs do not throw and two calls agree', () => {
    const before = deepFreeze(layoutOf(tee5()));
    const after = deepFreeze({ ...before, road: (before.road ?? []).filter((r) => r.id !== 'r-s1') });
    expect(healJunctions(before, after)).toEqual(healJunctions(before, after));
  });
});

describe('junction refusal codes', () => {
  it('each note has its own stable code', () => {
    expect(refusalCode(CURVE_JUNCTION_NOTE)).toBe('junction_on_curve');
    expect(refusalCode(RAIL_JUNCTION_NOTE)).toBe('junction_on_rail');
    expect(refusalCode(STREET_JUNCTION_NOTE)).toBe('junction_on_street');
  });
});
