import { describe, expect, it } from 'vitest';
import { cellKey, headingStep, oppositeHeading, portsOf, rotateHeading } from './pieces';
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
