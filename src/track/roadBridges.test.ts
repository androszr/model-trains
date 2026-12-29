import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { bridgeDeckIds, bridgeIssues, bridgesOf, roadBridgeDeckIds } from './bridges';
import { roadConnected, roadRoute } from './connectivity';
import { levelCrossings } from './crossings';
import { roadFlatReason, roadGradeIssues, withEndLevels } from './grade';
import { bridgeEight, makeLayout, must, roadHumpLayout, roadOverRoad, roadOverTrack, trackOverRoad } from './testLayouts';
import type { Layout, LayoutIssue, RoadPiece, Rotation, TrackPiece } from './types';
import { validateLayout } from './validate';

const roadStraight = (id: string, col: number, row: number, rotation: Rotation, level?: number, rise = 0): RoadPiece => {
  const piece: RoadPiece = { id, kind: 'straight', col, row, rotation };
  return level === undefined ? piece : withEndLevels(piece, level, level + rise);
};

/** `roadOverTrack()` with the road piece `id` changed. */
const editedOverTrack = (id: string, change: (piece: RoadPiece) => RoadPiece): Layout => {
  const base = roadOverTrack();
  return { ...base, road: (base.road ?? []).map((p) => (p.id === id ? change(p) : p)) };
};

/** `roadOverRoad()` with the road piece `id` changed. */
const editedOverRoad = (id: string, change: (piece: RoadPiece) => RoadPiece): Layout => {
  const base = roadOverRoad();
  return { ...base, road: (base.road ?? []).map((p) => (p.id === id ? change(p) : p)) };
};

/** A cross at (3, 3) on a 7 × 7 board: a flat track line west to east and a road down column 3 whose crossing piece has the given heights. */
function overTrack(deck: RoadPiece | undefined, track?: TrackPiece): Layout {
  const line: TrackPiece[] = [0, 1, 2, 3, 4, 5, 6].map((col) => ({ id: `t${col}`, kind: 'straight', col, row: 3, rotation: 0 }));
  const pieces = track ? line.map((p) => (p.col === 3 ? track : p)) : line;
  const arms: RoadPiece[] = [0, 1, 2, 4, 5, 6].map((row) => roadStraight(`a${row}`, 3, row, 1));
  return makeLayout(pieces, 7, 7, [], undefined, deck ? [...arms, deck] : arms);
}

/** Two road straights crossing at (3, 3) with arms to the edges, `lower` west to east and `deck` north to south. */
function overRoad(deckLevel: number, rise = 0, lowerLevel = 0): Layout {
  const lower: RoadPiece[] = [0, 1, 2, 4, 5, 6].map((col) => roadStraight(`l${col}`, col, 3, 0));
  const arms: RoadPiece[] = [0, 1, 2, 4, 5, 6].map((row) => roadStraight(`d${row}`, 3, row, 1));
  const low = roadStraight('low', 3, 3, 0, lowerLevel > 0 ? lowerLevel : undefined);
  const deck = roadStraight('deck', 3, 3, 1, deckLevel, rise);
  return makeLayout([{ id: 'oval', kind: 'curve', col: 0, row: 0, rotation: 0 }], 7, 7, [], undefined, [...lower, low, ...arms, deck]);
}

const codesOf = (issues: LayoutIssue[]): string[] => issues.map((i) => i.code);

describe('road bridges: the checker, the deck sets, the walkers and level crossings', () => {
  it('a road bridge over the railway passes the checker and is found as two road decks', () => {
    const layout = roadOverTrack();
    expect(validateLayout(layout)).toEqual([]);
    expect(bridgesOf(layout)).toEqual([
      { col: 11, row: 10, deckLayer: 'road', deckId: 'rot-10', underLayer: 'track', underId: 'rt-top-11' },
      { col: 11, row: 11, deckLayer: 'road', deckId: 'rot-11', underLayer: 'track', underId: 'rt-bottom-11' },
    ]);
  });

  it('a road figure-of-eight crossing itself passes the checker and is one road bridge', () => {
    const layout = roadOverRoad();
    expect(validateLayout(layout)).toEqual([]);
    expect(bridgesOf(layout)).toEqual([{ col: 6, row: 6, deckLayer: 'road', deckId: 'rr-up-6', underLayer: 'road', underId: 'rr-low-6' }]);
  });

  it('a road deck over track at 9 steps is one too-low issue naming 10, and at 10 is none', () => {
    const low = editedOverTrack('rot-10', (p) => withEndLevels(p, 9, 9));
    const issues = bridgeIssues(low).filter((i) => i.id === 'rot-10');
    expect(issues).toHaveLength(1);
    expect(must(issues[0]).message).toContain('10');
    expect(must(issues[0]).message.startsWith('Road piece')).toBe(true);
    expect(bridgeIssues(roadOverTrack())).toEqual([]);
  });

  it('a road deck over a road at 4 steps is one too-low issue naming 5, and at 5 is none', () => {
    const issues = bridgeIssues(overRoad(4));
    expect(issues).toHaveLength(1);
    expect(must(issues[0]).message).toContain('5');
    expect(bridgeIssues(overRoad(5))).toEqual([]);
  });

  it('two crossing road straights both on the ground are one same-height issue on the later piece, never an overlap or a gap', () => {
    const base = roadOverRoad();
    const layout: Layout = { ...base, road: (base.road ?? []).map((p) => (p.id.startsWith('rr-up-') ? withEndLevels(p, 0, 0) : p)) };
    const issues = validateLayout(layout);
    expect(issues.filter((i) => i.code === 'bridge')).toHaveLength(1);
    expect(must(issues.find((i) => i.code === 'bridge')).id).toBe('rr-up-6');
    expect(codesOf(issues)).toEqual(['bridge']);
  });

  it('track and road both at 5 on one square are one same-height issue on the road piece', () => {
    const layout = overTrack(roadStraight('deck', 3, 3, 1, 5), { id: 't3', kind: 'straight', col: 3, row: 3, rotation: 0, level: 5 });
    const issues = bridgeIssues(layout);
    expect(issues).toHaveLength(1);
    expect(must(issues[0]).id).toBe('deck');
    expect(must(issues[0]).message).toContain('same height');
  });

  it('a sloping road deck over track and over a road is a slope issue', () => {
    const track = bridgeIssues(overTrack(roadStraight('deck', 3, 3, 1, 10, 1)));
    expect(track.map((i) => i.id)).toEqual(['deck']);
    expect(must(track[0]).message).toContain('level');
    const road = bridgeIssues(overRoad(5, 1));
    expect(road.map((i) => i.id)).toEqual(['deck']);
    expect(must(road[0]).message).toContain('level');
  });

  it('what runs under a road deck lies flat and is reported once as grade-piece', () => {
    const trackUnder = overTrack(roadStraight('deck', 3, 3, 1, 10), { id: 't3', kind: 'straight', col: 3, row: 3, rotation: 0, level: 1, rise: 0 });
    const a = validateLayout(trackUnder).filter((i) => i.code === 'grade-piece');
    expect(a).toHaveLength(1);
    expect(must(a[0]).message).toContain('Track piece "t3" runs under a bridge');
    expect(validateLayout(trackUnder).filter((i) => i.code === 'bridge')).toEqual([]);

    const roadUnder = overRoad(5, 0, 1);
    const b = validateLayout(roadUnder).filter((i) => i.code === 'grade-piece');
    expect(b).toHaveLength(1);
    expect(must(b[0]).message).toContain('Road piece "low" runs under a bridge');

    const roadUnderTrackDeck = makeLayout(
      [0, 1, 2, 3, 4, 5, 6].map((col): TrackPiece => (col === 3 ? { id: 'td', kind: 'straight', col, row: 3, rotation: 0, level: 6 } : { id: `t${col}`, kind: 'straight', col, row: 3, rotation: 0 })),
      7,
      7,
      [],
      undefined,
      [0, 1, 2, 3, 4, 5, 6].map((row) => roadStraight(`a${row}`, 3, row, 1, row === 3 ? 2 : undefined)),
    );
    const c = validateLayout(roadUnderTrackDeck).filter((i) => i.code === 'grade-piece');
    expect(c).toHaveLength(1);
    expect(must(c[0]).message).toContain('Road piece "a3"');
  });

  it('two road straights on one axis, a curve and a straight, and a third piece are still road-overlap', () => {
    const same = makeLayout([], 4, 4, [], undefined, [roadStraight('a', 1, 1, 0), roadStraight('b', 1, 1, 2)]);
    expect(codesOf(validateLayout(same))).toContain('road-overlap');
    const bent = makeLayout([], 4, 4, [], undefined, [roadStraight('a', 1, 1, 0), { id: 'c', kind: 'curve', col: 1, row: 1, rotation: 0 }]);
    expect(codesOf(validateLayout(bent))).toContain('road-overlap');
    const three = makeLayout([], 4, 4, [], undefined, [roadStraight('a', 1, 1, 0), roadStraight('b', 1, 1, 1), roadStraight('c', 1, 1, 0)]);
    const overlaps = validateLayout(three).filter((i) => i.code === 'road-overlap');
    expect(overlaps.map((i) => i.id)).toEqual(['c']);
  });

  it('a road deck with an unreadable height is a grade-step only', () => {
    const issues = validateLayout(editedOverRoad('rr-up-6', (p) => ({ ...p, level: 5.5, rise: 0 })));
    expect(issues.filter((i) => i.id === 'rr-up-6').map((i) => i.code)).toEqual(['grade-step']);
    expect(issues.filter((i) => i.code === 'bridge')).toEqual([]);
  });

  it('the deck sets include a too-low deck, exclude a lone raised straight, and never draw two decks on one square', () => {
    const tooLow = overTrack(roadStraight('deck', 3, 3, 1, 3));
    expect([...roadBridgeDeckIds(tooLow)]).toEqual(['deck']);
    const lone = makeLayout([], 4, 4, [], undefined, [roadStraight('a', 1, 1, 0, 2, 0)]);
    expect([...roadBridgeDeckIds(lone)]).toEqual([]);

    const trackLower = overTrack(roadStraight('deck', 3, 3, 1, 6), { id: 't3', kind: 'straight', col: 3, row: 3, rotation: 0, level: 3 });
    expect([...roadBridgeDeckIds(trackLower)]).toEqual(['deck']);
    const trackHigher = overTrack(roadStraight('deck', 3, 3, 1, 3), { id: 't3', kind: 'straight', col: 3, row: 3, rotation: 0, level: 6 });
    expect([...bridgeDeckIds(trackHigher)]).toEqual(['t3']);
    expect([...roadBridgeDeckIds(trackHigher)]).toEqual([]);
    const equal = overTrack(roadStraight('deck', 3, 3, 1, 5), { id: 't3', kind: 'straight', col: 3, row: 3, rotation: 0, level: 5 });
    expect([...roadBridgeDeckIds(equal)]).toEqual([]);
    expect([...bridgeDeckIds(equal)]).toEqual([]);
  });

  it('the road walkers cross a road bridge: the route holds all 48 pieces, both on the shared square', () => {
    const layout = roadOverRoad();
    const route = roadRoute(layout);
    expect(route).toHaveLength(48);
    expect(route).toContain('rr-up-6');
    expect(route).toContain('rr-low-6');
    expect(roadConnected(layout)).toHaveLength(48);
    expect(roadGradeIssues(layout)).toEqual([]);
  });

  it('level crossings are never found on a road bridge, and another crossing on the same road still is', () => {
    expect(levelCrossings(roadOverTrack())).toEqual([]);
    expect(levelCrossings(roadOverRoad())).toEqual([]);
    const base = roadOverTrack();
    const withCrossing: Layout = { ...base, road: [...(base.road ?? []), roadStraight('x', 5, 10, 1)] };
    const found = levelCrossings(withCrossing);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ col: 5, row: 10 });
  });

  it('the road flat rule says under-bridge for a road under a higher deck and lets a free road lie on a flat track square', () => {
    expect(roadFlatReason(roadOverRoad(), must(roadOverRoad().road?.find((p) => p.id === 'rr-low-6')))).toBe('under-bridge');
    const layout = overTrack(undefined);
    expect(roadFlatReason(layout, roadStraight('free', 3, 3, 1))).toBeNull();
  });

  it('old layouts report nothing new and hold no road bridge', () => {
    for (const layout of [roadHumpLayout(), sampleLayout, bridgeEight(), trackOverRoad()]) {
      expect(bridgesOf(layout).filter((b) => b.deckLayer === 'road')).toEqual([]);
    }
    expect(validateLayout(roadHumpLayout())).toEqual([]);
    expect(validateLayout(sampleLayout)).toEqual([]);
    expect(validateLayout(bridgeEight())).toEqual([]);
    expect(validateLayout(trackOverRoad())).toEqual([]);
  });
});
