import { Box3, type Mesh, type MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { passingLoop, junction, makeLayout, must, oval } from '../track/testLayouts';
import { PALETTE } from './palette';
import { buildTurnouts, findTurnout, setTurnoutIndicator, TURNOUT_NAME_PREFIX, turnoutName } from './turnout';

const layout = makeLayout(junction(), 5, 4);
const piece = must(layout.pieces.find((p) => p.id === 'j-t'));

describe('buildTurnouts', () => {
  it('holds one named group per turnout', () => {
    const group = buildTurnouts(makeLayout(passingLoop(0, 0, 2), 4, 6));
    expect(group.name).toBe('turnouts');
    expect(group.children.map((c) => c.name)).toEqual([`${TURNOUT_NAME_PREFIX}pl-t-n`, `${TURNOUT_NAME_PREFIX}pl-t-s`]);
  });

  it('holds none for a layout without turnouts', () => {
    expect(buildTurnouts(makeLayout(oval(0, 0, 3), 5, 2)).children).toEqual([]);
  });

  it('gives each turnout a pad and a blade, found by name', () => {
    const group = must(findTurnout(buildTurnouts(layout), 'j-t'));
    expect(group.name).toBe(turnoutName('j-t'));
    expect(group.children.map((c) => c.name)).toEqual(['pad', 'blade']);
    expect(findTurnout(buildTurnouts(layout), 'nope')).toBeNull();
  });

  it('covers exactly the turnout cell with the pad', () => {
    const group = must(findTurnout(buildTurnouts(layout), 'j-t'));
    const box = new Box3().setFromObject(must(group.getObjectByName('pad')));
    expect(box.min.x).toBeCloseTo(piece.col, 9);
    expect(box.max.x).toBeCloseTo(piece.col + 1, 9);
    expect(box.min.z).toBeCloseTo(piece.row, 9);
    expect(box.max.z).toBeCloseTo(piece.row + 1, 9);
  });

  it('takes its colours from the palette', () => {
    const group = must(findTurnout(buildTurnouts(layout), 'j-t'));
    const colour = (name: string) => ((group.getObjectByName(name) as Mesh).material as MeshStandardMaterial).color.getHex();
    expect(colour('pad')).toBe(PALETTE.turnoutPad);
    expect(colour('blade')).toBe(PALETTE.turnoutBlade);
  });

  it('turns the blade by a quarter turn or more between the two routes', () => {
    const group = must(findTurnout(buildTurnouts(layout), 'j-t'));
    const blade = must(group.getObjectByName('blade'));
    setTurnoutIndicator(group, piece, 'through');
    const through = blade.rotation.y;
    const throughAt = blade.position.clone();
    setTurnoutIndicator(group, piece, 'diverging');
    expect(Math.abs(blade.rotation.y - through)).toBeGreaterThanOrEqual(Math.PI / 4 - 1e-9);
    expect(blade.position.distanceTo(throughAt)).toBeGreaterThan(0.01);
    setTurnoutIndicator(group, piece, 'through');
    expect(blade.rotation.y).toBeCloseTo(through, 9);
  });

  it('keeps the blade inside the cell near the toe', () => {
    const group = must(findTurnout(buildTurnouts(layout), 'j-t'));
    const blade = must(group.getObjectByName('blade'));
    for (const route of ['through', 'diverging'] as const) {
      setTurnoutIndicator(group, piece, route);
      expect(blade.position.x).toBeGreaterThan(piece.col);
      expect(blade.position.x).toBeLessThan(piece.col + 0.5);
    }
  });
});
