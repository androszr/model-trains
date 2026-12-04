import { describe, expect, it } from 'vitest';
import { allPortsOf, carParkEntrance, carParkSides, cellKey, divergingPort, headingStep, isCarParkKind, isPieceKind, isRoadKind, oppositeHeading, portsOf, roadPortsOf, rotateHeading, teeStem } from './pieces';
import type { Heading, Rotation } from './types';

const HEADINGS: Heading[] = ['N', 'E', 'S', 'W'];
const ROTATIONS: Rotation[] = [0, 1, 2, 3];

describe('rotateHeading', () => {
  it('cycles N → E → S → W → N one quarter-turn at a time', () => {
    expect(rotateHeading('N', 1)).toBe('E');
    expect(rotateHeading('E', 1)).toBe('S');
    expect(rotateHeading('S', 1)).toBe('W');
    expect(rotateHeading('W', 1)).toBe('N');
  });

  it('leaves a heading alone for 0 and 4 turns', () => {
    for (const h of HEADINGS) {
      expect(rotateHeading(h, 0)).toBe(h);
      expect(rotateHeading(h, 4)).toBe(h);
    }
  });

  it('turns anticlockwise for negative turns', () => {
    expect(rotateHeading('N', -1)).toBe('W');
  });
});

describe('oppositeHeading', () => {
  it('is an involution that never returns its input', () => {
    for (const h of HEADINGS) {
      expect(oppositeHeading(h)).not.toBe(h);
      expect(oppositeHeading(oppositeHeading(h))).toBe(h);
    }
    expect(oppositeHeading('N')).toBe('S');
    expect(oppositeHeading('E')).toBe('W');
  });
});

describe('headingStep', () => {
  it('steps one cell in each direction, north being drow −1', () => {
    expect(headingStep('N')).toEqual({ dcol: 0, drow: -1 });
    expect(headingStep('E')).toEqual({ dcol: 1, drow: 0 });
    expect(headingStep('S')).toEqual({ dcol: 0, drow: 1 });
    expect(headingStep('W')).toEqual({ dcol: -1, drow: 0 });
  });
});

describe('portsOf', () => {
  it('gives a straight W/E at 0 and 2, N/S at 1 and 3', () => {
    const pair = (rotation: Rotation) => [...portsOf({ kind: 'straight', rotation })].sort();
    expect(pair(0)).toEqual(['E', 'W']);
    expect(pair(2)).toEqual(pair(0));
    expect(pair(1)).toEqual(['N', 'S']);
    expect(pair(3)).toEqual(pair(1));
  });

  it('gives a curve N/E, E/S, S/W, W/N at rotations 0–3', () => {
    expect(ROTATIONS.map((rotation) => portsOf({ kind: 'curve', rotation }))).toEqual([
      ['N', 'E'],
      ['E', 'S'],
      ['S', 'W'],
      ['W', 'N'],
    ]);
  });
});

describe('cellKey', () => {
  it('distinguishes (1,12) from (11,2)', () => {
    expect(cellKey(1, 12)).not.toBe(cellKey(11, 2));
    expect(cellKey(3, 4)).toBe(cellKey(3, 4));
  });
});

describe('turnouts', () => {
  const expected: Record<'turnout-left' | 'turnout-right', Heading[][]> = {
    // toe, through, branch at rotations 0..3
    'turnout-left': [['W', 'E', 'N'], ['N', 'S', 'E'], ['E', 'W', 'S'], ['S', 'N', 'W']],
    'turnout-right': [['W', 'E', 'S'], ['N', 'S', 'W'], ['E', 'W', 'N'], ['S', 'N', 'E']],
  };

  for (const kind of ['turnout-left', 'turnout-right'] as const) {
    it(`${kind} has toe, through and branch ports at every rotation`, () => {
      for (const rotation of ROTATIONS) {
        const [toe, through, branch] = expected[kind][rotation] as Heading[];
        expect(portsOf({ kind, rotation })).toEqual([toe, through]);
        expect(divergingPort({ kind, rotation })).toBe(branch);
        expect(allPortsOf({ kind, rotation })).toEqual([toe, through, branch]);
        expect(new Set(allPortsOf({ kind, rotation })).size).toBe(3);
      }
    });
  }

  it('gives a straight and a curve no branch and two ports', () => {
    expect(divergingPort({ kind: 'straight', rotation: 0 })).toBeUndefined();
    expect(allPortsOf({ kind: 'curve', rotation: 1 })).toHaveLength(2);
  });

  it('accepts the turnout kinds as pieces but not as road', () => {
    expect(isPieceKind('turnout-left')).toBe(true);
    expect(isPieceKind('turnout-right')).toBe(true);
    expect(isPieceKind('crossing')).toBe(false);
    expect(isRoadKind('turnout-left')).toBe(false);
    expect(isRoadKind('straight')).toBe(true);
    expect(isRoadKind('curve')).toBe(true);
  });
});

describe('road tee', () => {
  it('has three distinct ports, the through pair first and the stem last, at every rotation', () => {
    const expected: Heading[][] = [
      ['W', 'E', 'S'],
      ['N', 'S', 'W'],
      ['E', 'W', 'N'],
      ['S', 'N', 'E'],
    ];
    for (const rotation of [0, 1, 2, 3] as const) {
      const ports = roadPortsOf({ kind: 'tee', rotation });
      expect(ports).toEqual(expected[rotation]);
      expect(new Set(ports).size).toBe(3);
      expect(teeStem({ rotation })).toBe(ports[2]);
    }
  });

  it('gives a straight and a curve their two ports', () => {
    expect(roadPortsOf({ kind: 'straight', rotation: 1 })).toEqual(['N', 'S']);
    expect(roadPortsOf({ kind: 'curve', rotation: 2 })).toEqual(['S', 'W']);
  });

  it('accepts tee as a road kind but not roundabout', () => {
    expect(isRoadKind('tee')).toBe(true);
    expect(isRoadKind('roundabout')).toBe(false);
    expect(isPieceKind('tee')).toBe(false);
  });
});

describe('road car park', () => {
  it('has one port, its entrance, turning clockwise with the rotation', () => {
    const expected: Heading[] = ['W', 'N', 'E', 'S'];
    for (const rotation of [0, 1, 2, 3] as const) {
      const piece = { kind: 'car-park' as const, rotation };
      expect(roadPortsOf(piece)).toEqual([expected[rotation]]);
      expect(roadPortsOf(piece)).toEqual([carParkEntrance(piece)]);
    }
  });

  it('is a road kind but not a track kind', () => {
    expect(isRoadKind('car-park')).toBe(true);
    expect(isPieceKind('car-park')).toBe(false);
  });

  it('has an annex kind with no ports at any rotation', () => {
    expect(isRoadKind('car-park-annex')).toBe(true);
    expect(isPieceKind('car-park-annex')).toBe(false);
    expect(isCarParkKind('car-park')).toBe(true);
    expect(isCarParkKind('car-park-annex')).toBe(true);
    expect(isCarParkKind('tee')).toBe(false);
    for (const rotation of [0, 1, 2, 3] as const) {
      expect(roadPortsOf({ kind: 'car-park-annex', rotation })).toEqual([]);
    }
  });

  it('has sides across the entrance axis', () => {
    const expected: [Heading, Heading][] = [['N', 'S'], ['E', 'W'], ['S', 'N'], ['W', 'E']];
    for (const rotation of [0, 1, 2, 3] as const) {
      const sides = carParkSides({ rotation });
      expect(sides).toEqual(expected[rotation]);
      const entrance = carParkEntrance({ rotation });
      expect(sides).not.toContain(entrance);
      expect(sides).not.toContain(oppositeHeading(entrance));
    }
  });
});
