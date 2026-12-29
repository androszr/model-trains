import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { stationCells, stationsOf } from '../track/stations';
import { bridgeEight, gradeLine, makeLayout, must, terminusLine } from '../track/testLayouts';
import type { Layout, Station, TrackPiece } from '../track/types';
import { checkLayout } from './edit';
import {
  BLANK_NAME_NOTE,
  BRIDGE_STATION_NOTE,
  changePlatformLength,
  MIN_PLATFORM_LENGTH,
  PLATFORM_BROKEN_NOTE,
  PLATFORM_LONGEST_NOTE,
  PLATFORM_SHORTEST_NOTE,
  platformLength,
  resizedWindow,
  DEFAULT_PLATFORM_LENGTH,
  flatRunThrough,
  SLOPED_STATION_NOTE,
  describeSelection,
  flipStation,
  freeRunFor,
  keepSelection,
  MAX_STATION_NAME_LENGTH,
  MOVE_HINT,
  moveStation,
  moveTap,
  normalizeStationName,
  renameStation,
  replaceStation,
  sameStationName,
  stationAnchor,
  platformWindowAt,
  nextStationId,
  nextStationName,
  placeStation,
  platformSide,
  platformWindow,
  removeStation,
  selectedStation,
  STATION_HINT,
  stationTap,
} from './station';

const line = (count: number, col = 2, row = 3, rotation: 0 | 1 = 0): TrackPiece[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `p-${i}`,
    kind: 'straight' as const,
    col: rotation === 0 ? col + i : col,
    row: rotation === 0 ? row : row + i,
    rotation,
  }));
/** Twelve straights on a 20 × 8 board along row 3, columns 2 to 13, no station. */
const twelve = (): Layout => makeLayout(line(12), 20, 8);
const bare = (): Layout => ({ ...terminusLine(), structures: [] });
const piece = (layout: Layout, id: string): TrackPiece => must(layout.pieces.find((p) => p.id === id));
const stationOf = (layout: Layout, id: string): Station => must(stationsOf(layout).find((s) => s.id === id));
const sample = (id: string): Station => stationOf(sampleLayout, id);

describe('platformWindow', () => {
  const run = line(20);
  it('takes five centred on the tapped piece', () => {
    expect(platformWindow(run, 10).map((p) => p.id)).toEqual(run.slice(8, 13).map((p) => p.id));
  });
  it('is clamped at each end of the run', () => {
    expect(platformWindow(run, 0).map((p) => p.id)).toEqual(run.slice(0, 5).map((p) => p.id));
    expect(platformWindow(run, 19).map((p) => p.id)).toEqual(run.slice(15, 20).map((p) => p.id));
  });
  it('gives the whole run when it is shorter, and one for a run of one', () => {
    expect(platformWindow(line(3), 1)).toHaveLength(3);
    expect(platformWindow(line(1), 0)).toHaveLength(1);
    expect(DEFAULT_PLATFORM_LENGTH).toBe(5);
  });
});

describe('platformSide', () => {
  it('is south for a west–east run and east for a north–south one when both sides are free', () => {
    expect(platformSide(twelve(), line(8))).toBe('S');
    expect(platformSide(makeLayout(line(8, 3, 1, 1), 8, 12), line(8, 3, 1, 1))).toBe('E');
  });
  it('takes the other side when a tree blocks the south platform square', () => {
    const layout = makeLayout(line(12), 20, 8, [{ id: 't', kind: 'tree', col: 5, row: 4 }]);
    expect(platformSide(layout, line(12))).toBe('N');
  });
  it('takes the side with fewer blocked squares when both are blocked', () => {
    const trees = [4, 5, 6].map((col, i) => ({ id: `t${i}`, kind: 'tree' as const, col, row: 4 }));
    const north = { id: 'n', kind: 'tree' as const, col: 4, row: 2 };
    expect(platformSide(makeLayout(line(12), 20, 8, [...trees, north]), line(12))).toBe('N');
  });
  it('uses the forecourt as the tie-break', () => {
    // One blocked square on each side; the south forecourt (row 5) has a tree, the north (row 1) is clear.
    const scenery = [
      { id: 'a', kind: 'tree' as const, col: 4, row: 4 },
      { id: 'b', kind: 'tree' as const, col: 4, row: 2 },
      { id: 'c', kind: 'tree' as const, col: 8, row: 5 },
    ];
    expect(platformSide(makeLayout(line(12), 20, 8, scenery), line(12))).toBe('N');
  });
  it('counts the board edge as blocked', () => {
    expect(platformSide(makeLayout(line(8, 1, 7), 12, 8), line(8, 1, 7))).toBe('N');
  });
});

describe('names and ids', () => {
  it('names stations Station 1, Station 2, skipping a taken name in any case', () => {
    expect(nextStationName(twelve())).toBe('Station 1');
    const taken = (name: string): Layout => ({ ...twelve(), structures: [{ id: 'x', kind: 'station', name, pieceIds: [], side: 'S' }] });
    expect(nextStationName(taken('Station 1'))).toBe('Station 2');
    expect(nextStationName(taken('  STATION 1 '))).toBe('Station 2');
    expect(nextStationName(taken('Eastgate'))).toBe('Station 1');
  });
  it('picks the smallest free id, skipping ids used anywhere and the reserved ones', () => {
    expect(nextStationId(twelve())).toBe('station-1');
    expect(nextStationId(twelve(), ['station-1', 'station-2'])).toBe('station-3');
    const withTree = makeLayout(line(12), 20, 8, [{ id: 'station-1', kind: 'tree', col: 0, row: 0 }]);
    expect(nextStationId(withTree)).toBe('station-2');
    expect(nextStationId(sampleLayout)).toBe('station-5');
  });
});

describe('placeStation', () => {
  it('puts a five-square station on a mid-line tap, selected, input unchanged', () => {
    const layout = twelve();
    const before = JSON.stringify(layout);
    const result = placeStation(layout, { col: 8, row: 3 });
    expect(JSON.stringify(layout)).toBe(before);
    const station = stationOf(result.layout, 'station-1');
    expect(station.pieceIds).toHaveLength(5);
    expect(station.pieceIds).toContain(piece(layout, 'p-6').id);
    expect(station.name).toBe('Station 1');
    expect(station.side).toBe('S');
    expect(result.selected).toBe('station-1');
    expect(result.note).toBeNull();
    expect(result.layout.pieces).toBe(layout.pieces);
    expect(result.layout.scenery).toBe(layout.scenery);
    expect(checkLayout(result.layout).issues).toEqual([]);
  });
  it('gives a three-square station on a three-square stretch', () => {
    const result = placeStation(makeLayout(line(3), 10, 6), { col: 3, row: 3 });
    expect(must(result.layout.structures)[0]?.pieceIds).toHaveLength(3);
  });
  it('gives a second station a different id and name, and never shares a piece with the first', () => {
    const first = placeStation(twelve(), { col: 8, row: 3 }).layout;
    // The first station holds p-4..p-8; the free stretches are p-0..p-3 to the west and p-9..p-11 to the east.
    const west = placeStation(first, { col: 2, row: 3 });
    expect(west.selected).toBe('station-2');
    expect(stationOf(west.layout, 'station-2').name).toBe('Station 2');
    expect(stationOf(west.layout, 'station-2').pieceIds).toEqual(['p-0', 'p-1', 'p-2', 'p-3']);
    const east = placeStation(first, { col: 13, row: 3 });
    expect(stationOf(east.layout, 'station-2').pieceIds).toEqual(['p-9', 'p-10', 'p-11']);
    expect(checkLayout(west.layout).issues.filter((i) => i.code === 'station-overlap')).toEqual([]);
  });
  it('leaves a curve, grass and a station piece with the hint and no selection', () => {
    const layout: Layout = { ...twelve(), pieces: [...twelve().pieces, { id: 'c', kind: 'curve', col: 14, row: 3, rotation: 0 }] };
    for (const cell of [{ col: 14, row: 3 }, { col: 0, row: 0 }]) {
      const result = placeStation(layout, cell);
      expect(result.layout).toBe(layout);
      expect(result.note).toBe(STATION_HINT);
      expect(result.selected).toBeNull();
    }
  });
  it('works on a layout whose structures key is absent', () => {
    const layout = twelve();
    expect('structures' in layout).toBe(false);
    expect(placeStation(layout, { col: 5, row: 3 }).layout.structures).toHaveLength(1);
  });
  it('skips the reserved ids', () => {
    const result = placeStation(twelve(), { col: 5, row: 3 }, ['station-1']);
    expect(result.selected).toBe('station-2');
  });
});

describe('removeStation', () => {
  it('removes only the selected station and leaves every piece by reference', () => {
    const result = removeStation(sampleLayout, 'station-2');
    expect(stationsOf(result.layout).map((s) => s.id)).toEqual(['station-1', 'station-3', 'station-4']);
    expect(result.layout.pieces).toBe(sampleLayout.pieces);
    expect(result.layout.road).toBe(sampleLayout.road);
    expect(result.layout.hill).toBe(sampleLayout.hill);
    expect(result.selected).toBeNull();
  });
  it('returns the same object for an unknown or no selection', () => {
    expect(removeStation(sampleLayout, 'nope').layout).toBe(sampleLayout);
    expect(removeStation(sampleLayout, null).layout).toBe(sampleLayout);
  });
  it('leaves an empty list, not a missing key, when the last goes', () => {
    const one = placeStation(twelve(), { col: 5, row: 3 }).layout;
    expect(removeStation(one, 'station-1').layout.structures).toEqual([]);
  });
});

describe('stationTap', () => {
  it('selects a station the raycast hit without changing the layout', () => {
    const result = stationTap(sampleLayout, null, null, { pickedId: 'station-3' });
    expect(result).toEqual({ layout: sampleLayout, note: null, selected: 'station-3' });
  });
  it('selects by platform square and by the station track, never placing a second', () => {
    const east = sample('station-2');
    const cell = must(stationCells(sampleLayout, east)[2]);
    expect(stationTap(sampleLayout, cell, null).selected).toBe('station-2');
    const track = piece(sampleLayout, must(sample('station-3').pieceIds[1]));
    const tapped = stationTap(sampleLayout, { col: track.col, row: track.row }, 'station-2');
    expect(tapped.selected).toBe('station-3');
    expect(tapped.layout).toBe(sampleLayout);
  });
  it('places and selects on a free straight, and clears with the hint on grass', () => {
    const placed = stationTap(twelve(), { col: 6, row: 3 }, null);
    expect(placed.selected).toBe('station-1');
    const grass = stationTap(placed.layout, { col: 0, row: 0 }, 'station-1');
    expect(grass).toEqual({ layout: placed.layout, note: STATION_HINT, selected: null });
    expect(stationTap(placed.layout, null, 'station-1').selected).toBeNull();
  });
});

describe('selection', () => {
  it('keeps a present station, drops a gone one, and never falls back to the first', () => {
    expect(keepSelection(sampleLayout, 'station-2')).toBe('station-2');
    expect(keepSelection(removeStation(sampleLayout, 'station-2').layout, 'station-2')).toBeNull();
    expect(keepSelection(sampleLayout, null)).toBeNull();
    expect(selectedStation(sampleLayout, null)).toBeUndefined();
  });
  it('describes the picked station or how to pick one', () => {
    expect(describeSelection(sampleLayout, 'station-2')).toBe(sample('station-2').name);
    expect(describeSelection(sampleLayout, null)).toMatch(/No station picked/);
  });
  it('leaves terminusLine untouched when nothing is picked', () => {
    expect(removeStation(bare(), null).layout).toEqual(bare());
  });
});

// ---- Move, flip and rename -------------------------------------------------------------------------

const prefixed = (prefix: string, count: number, col: number, row: number, rotation: 0 | 1 = 0): TrackPiece[] =>
  line(count, col, row, rotation).map((p, i) => ({ ...p, id: `${prefix}-${i}` }));

/**
 * A 24 × 10 board: a 20-piece west–east line on row 3 (`p-0..19`, columns 2 to 21) holding station `st-a` "Eastgate" on
 * `p-6..13` (south side); a second line on row 7 (`q-0..11`, columns 2 to 13) holding `st-b` "Other" on `q-0..3`; a three-piece
 * stretch on row 5 (`r-0..2`, columns 4 to 6); a north–south run down column 22 (`n-0..7`, rows 1 to 8); and a curve.
 */
function board(scenery: Layout['scenery'] = []): Layout {
  const pieces: TrackPiece[] = [
    ...prefixed('p', 20, 2, 3),
    ...prefixed('q', 12, 2, 7),
    ...prefixed('r', 3, 4, 5),
    ...prefixed('n', 8, 22, 1, 1),
    { id: 'k-0', kind: 'curve', col: 15, row: 5, rotation: 0 },
  ];
  const ids = (prefix: string, from: number, to: number): string[] => Array.from({ length: to - from + 1 }, (_, i) => `${prefix}-${from + i}`);
  const structures: Station[] = [
    { id: 'st-a', kind: 'station', name: 'Eastgate', pieceIds: ids('p', 6, 13), side: 'S' },
    { id: 'st-b', kind: 'station', name: 'Other', pieceIds: ids('q', 0, 3), side: 'S' },
  ];
  return makeLayout(pieces, 24, 10, scenery, structures);
}
const idsOf = (layout: Layout, id: string): string[] => stationOf(layout, id).pieceIds;
const at = (col: number, row: number) => ({ col, row });

describe('replaceStation', () => {
  it('swaps only the matching station and keeps every other part by reference', () => {
    const layout = board();
    const snapshot = structuredClone(layout);
    const next = replaceStation(layout, { ...stationOf(layout, 'st-a'), name: 'New' });
    expect(stationOf(next, 'st-a').name).toBe('New');
    expect(stationOf(next, 'st-b')).toBe(stationOf(layout, 'st-b'));
    expect(next.pieces).toBe(layout.pieces);
    expect(next.scenery).toBe(layout.scenery);
    expect(layout).toEqual(snapshot);
  });
});

describe('freeRunFor', () => {
  const layout = board();
  it('includes the station’s own pieces', () => {
    expect(freeRunFor(layout, 'st-a', piece(layout, 'p-8'))).toHaveLength(20);
  });
  it('stops at another station’s pieces', () => {
    expect(freeRunFor(layout, 'st-a', piece(layout, 'q-8')).map((p) => p.id)).toEqual(Array.from({ length: 8 }, (_, i) => `q-${4 + i}`));
  });
  it('is empty for a curve', () => {
    expect(freeRunFor(layout, 'st-a', piece(layout, 'k-0'))).toEqual([]);
  });
});

describe('platformWindowAt', () => {
  const run = line(20);
  it('equals platformWindow with no anchor', () => {
    for (const [r, i, n] of [[run, 10, 8], [run, 0, 8], [run, 19, 8], [line(3), 1, 8], [run, 5, 3], [run, 9, 4]] as const) {
      expect(platformWindowAt(r, i, n).map((p) => p.id)).toEqual(platformWindow(r, i, n).map((p) => p.id));
    }
  });
  it('puts the anchor piece on the index', () => {
    expect(platformWindowAt(run, 10, 8, 0)[0]?.id).toBe('p-10');
    expect(platformWindowAt(run, 10, 8, 7)[7]?.id).toBe('p-10');
  });
  it('is clamped at both ends, longer than the run gives the run, empty gives nothing', () => {
    expect(platformWindowAt(run, 0, 8, 7).map((p) => p.id)).toEqual(run.slice(0, 8).map((p) => p.id));
    expect(platformWindowAt(run, 19, 8, 0).map((p) => p.id)).toEqual(run.slice(12).map((p) => p.id));
    expect(platformWindowAt(line(3), 1, 8)).toHaveLength(3);
    expect(platformWindowAt([], 0, 8)).toEqual([]);
    expect(platformWindowAt(run, 3, 0)).toHaveLength(1);
  });
});

describe('stationAnchor', () => {
  const layout = board();
  it('is the same index by track piece and by platform square', () => {
    expect(stationAnchor(layout, 'st-a', at(10, 3))).toBe(2);
    expect(stationAnchor(layout, 'st-a', at(10, 4))).toBe(2);
  });
  it('is undefined for grass, another station, null and no selection', () => {
    expect(stationAnchor(layout, 'st-a', at(10, 9))).toBeUndefined();
    expect(stationAnchor(layout, 'st-a', at(3, 7))).toBeUndefined();
    expect(stationAnchor(layout, 'st-a', null)).toBeUndefined();
    expect(stationAnchor(layout, null, at(10, 3))).toBeUndefined();
  });
});

describe('moveStation', () => {
  const layout = board();
  it('slides along its own line keeping length 8 and side, the grabbed piece on the cell', () => {
    expect(moveStation(layout, 'st-a', at(10, 3), 2).layout).toBe(layout);
    const moved = moveStation(layout, 'st-a', at(14, 3), 2);
    expect(idsOf(moved.layout, 'st-a')).toEqual(Array.from({ length: 8 }, (_, i) => `p-${10 + i}`));
    expect(stationOf(moved.layout, 'st-a').side).toBe('S');
    expect(moved.selected).toBe('st-a');
  });
  it('onto a three-piece stretch it becomes three long', () => {
    const out = moveStation(layout, 'st-a', at(5, 5));
    expect(idsOf(out.layout, 'st-a')).toEqual(['r-0', 'r-1', 'r-2']);
  });
  it('onto the north–south run it takes the side platformSide gives (east on a tie)', () => {
    const out = moveStation(layout, 'st-a', at(22, 4));
    expect(stationOf(out.layout, 'st-a').side).toBe('E');
    expect(idsOf(out.layout, 'st-a')).toHaveLength(8);
  });
  it('onto a parallel line keeps its side', () => {
    const flipped = flipStation(layout, 'st-a').layout;
    const out = moveStation(flipped, 'st-a', at(10, 7));
    expect(stationOf(out.layout, 'st-a').side).toBe('N');
    expect(idsOf(out.layout, 'st-a').every((id) => id.startsWith('q-'))).toBe(true);
  });
  it('onto another station’s piece, a curve or grass is refused with the hint', () => {
    for (const cell of [at(3, 7), at(15, 5), at(10, 9)]) {
      const out = moveStation(layout, 'st-a', cell);
      expect(out.layout).toBe(layout);
      expect(out.note).toBe(MOVE_HINT);
    }
  });
  it('to the identical spot gives the same object and no note', () => {
    const out = moveStation(layout, 'st-a', at(11, 3));
    expect(out.layout).toBe(layout);
    expect(out.note).toBeNull();
  });
  it('keeps the id and name', () => {
    const out = moveStation(layout, 'st-a', at(14, 3));
    expect(stationOf(out.layout, 'st-a')).toMatchObject({ id: 'st-a', name: 'Eastgate' });
  });
  it('with no such station changes nothing', () => {
    expect(moveStation(layout, 'nope', at(14, 3))).toEqual({ layout, note: null, selected: null });
  });
  it('a move onto a tree is made and the checker reports it', () => {
    const treed = board([{ id: 'tr', kind: 'tree', col: 14, row: 4 }]);
    const out = moveStation(treed, 'st-a', at(14, 3), 2);
    expect(out.layout).not.toBe(treed);
    expect(checkLayout(out.layout).issues.some((i) => i.code === 'station-on-scenery')).toBe(true);
  });
  it('a move under the hill is made and the checker reports it', () => {
    const hilled: Layout = { ...board(), hill: { footprint: { col: 12, row: 2, cols: 4, rows: 3 }, height: 2, tunnel: { pieceIds: [] } } as unknown as NonNullable<Layout['hill']> };
    const out = moveStation(hilled, 'st-a', at(14, 3), 2);
    expect(out.layout).not.toBe(hilled);
    expect(checkLayout(out.layout).issues.some((i) => i.code === 'station-under-hill')).toBe(true);
  });
});

describe('moveTap', () => {
  const layout = board();
  it('another station’s square or pickedId selects it and keeps the layout', () => {
    expect(moveTap(layout, at(3, 7), 'st-a')).toEqual({ layout, note: null, selected: 'st-b', moving: false });
    expect(moveTap(layout, null, 'st-a', { pickedId: 'st-b' })).toEqual({ layout, note: null, selected: 'st-b', moving: false });
  });
  it('a free straight moves it, centred, and Move turns off', () => {
    const out = moveTap(layout, at(16, 3), 'st-a');
    expect(out.moving).toBe(false);
    expect(out.layout).not.toBe(layout);
    expect(idsOf(out.layout, 'st-a')).toContain('p-14');
  });
  it('grass gives the hint and stays armed', () => {
    const out = moveTap(layout, at(10, 9), 'st-a');
    expect(out).toEqual({ layout, note: MOVE_HINT, selected: 'st-a', moving: true });
  });
  it('its own spot changes nothing and turns Move off', () => {
    expect(moveTap(layout, at(11, 3), 'st-a')).toEqual({ layout, note: null, selected: 'st-a', moving: false });
  });
  it('with no selection Move is off', () => {
    expect(moveTap(layout, at(11, 3), null)).toEqual({ layout, note: null, selected: null, moving: false });
  });
});

describe('flipStation', () => {
  const layout = board();
  it('turns S to N and E to W, and twice is the start', () => {
    const once = flipStation(layout, 'st-a');
    expect(stationOf(once.layout, 'st-a').side).toBe('N');
    expect(flipStation(once.layout, 'st-a').layout).toEqual(layout);
    const east = moveStation(layout, 'st-a', at(22, 4)).layout;
    expect(stationOf(flipStation(east, 'st-a').layout, 'st-a').side).toBe('W');
  });
  it('an unknown selection gives the same object', () => {
    expect(flipStation(layout, 'nope')).toEqual({ layout, note: null, selected: null });
  });
});

describe('names', () => {
  it('normalises spaces, cuts to sixteen and drops control characters', () => {
    expect(normalizeStationName('  hilltop   halt ')).toBe('hilltop halt');
    expect(normalizeStationName('abcdefghijklmnopqrst')).toHaveLength(MAX_STATION_NAME_LENGTH);
    expect(normalizeStationName('a\tb\u0007c')).toBe('abc');
    expect(normalizeStationName('   ')).toBe('');
    expect(normalizeStationName('abcdefghijklmno pqrs')).toBe('abcdefghijklmno');
  });
  it('compares ignoring case and spacing at the ends only', () => {
    expect(sameStationName('Eastgate', ' EASTGATE ')).toBe(true);
    expect(sameStationName('East gate', 'Eastgate')).toBe(false);
  });
});

describe('renameStation', () => {
  const layout = board();
  it('renames only the picked station, keeping pieces, side and id', () => {
    const out = renameStation(layout, 'st-a', '  hilltop   halt ');
    expect(out.note).toBeNull();
    expect(stationOf(out.layout, 'st-a')).toEqual({ ...stationOf(layout, 'st-a'), name: 'hilltop halt' });
    expect(stationOf(out.layout, 'st-b')).toBe(stationOf(layout, 'st-b'));
  });
  it('refuses a blank name', () => {
    const out = renameStation(layout, 'st-a', '  ');
    expect(out.layout).toBe(layout);
    expect(out.note).toBe(BLANK_NAME_NOTE);
  });
  it('refuses another station’s name, ignoring case, on the shipped map', () => {
    const out = renameStation(sampleLayout, 'station-3', 'eastgate');
    expect(out.layout).toBe(sampleLayout);
    expect(out.note).toBe('A station called "eastgate" is already on the table.');
  });
  it('allows a station its own name in another case, and the identical name is no change', () => {
    expect(stationOf(renameStation(layout, 'st-a', 'EASTGATE').layout, 'st-a').name).toBe('EASTGATE');
    const same = renameStation(layout, 'st-a', 'Eastgate');
    expect(same.layout).toBe(layout);
    expect(same.note).toBeNull();
  });
});

// ---- Platform length -------------------------------------------------------------------------------

const pids = (from: number, to: number): string[] => Array.from({ length: to - from + 1 }, (_, i) => `p-${from + i}`);
const stationOn = (ids: string[], id = 'st', side: Station['side'] = 'S'): Station => ({ id, kind: 'station', name: id, pieceIds: ids, side });
/** Twelve straights `p-0..11` on row 3 with a station `st` on `p-2..9`, plus any others. */
const withStation = (...others: Station[]): Layout => makeLayout(line(12), 20, 8, [], [stationOn(pids(2, 9)), ...others]);
const listed = (layout: Layout, id = 'st'): string[] => [...idsOf(layout, id)].sort((a, b) => Number(a.slice(2)) - Number(b.slice(2)));

describe('platform length', () => {
  it('the shortest platform the buttons make is three squares', () => {
    expect(MIN_PLATFORM_LENGTH).toBe(3);
  });

  it('platformLength reads the length, the stretch and the two limits', () => {
    expect(platformLength(withStation(), 'st')).toEqual({ length: 8, max: 12, canLonger: true, canShorter: true });
    expect(platformLength(withStation(), null)).toBeNull();
    expect(platformLength(withStation(), 'nope')).toBeNull();
    const broken = withStation();
    const gap = { ...broken, pieces: broken.pieces.filter((p) => p.id !== 'p-5') };
    expect(platformLength(gap, 'st')).toEqual({ length: 8, max: 0, canLonger: false, canShorter: false });
  });

  it('resizedWindow takes turns at the two ends and Shorter undoes Longer', () => {
    const free = line(12);
    const ids = (w: { start: number; length: number }): string[] => free.slice(w.start, w.start + w.length).map((p) => p.id);
    const a = resizedWindow(free, 2, 8, 1);
    expect(ids(a)).toEqual(pids(2, 10));
    const b = resizedWindow(free, a.start, a.length, 1);
    expect(ids(b)).toEqual(pids(1, 10));
    const c = resizedWindow(free, b.start, b.length, -1);
    expect(ids(c)).toEqual(pids(2, 10));
    expect(ids(resizedWindow(free, c.start, c.length, -1))).toEqual(pids(2, 9));
  });

  it('resizedWindow uses the other end when one is blocked, and leaves a full run alone', () => {
    const free = line(12);
    expect(resizedWindow(free, 4, 8, 1)).toEqual({ start: 3, length: 9 });
    expect(resizedWindow(free, 0, 7, 1)).toEqual({ start: 0, length: 8 });
    expect(resizedWindow(free, 0, 12, 1)).toEqual({ start: 0, length: 12 });
  });

  it('resizedWindow never trims below one square', () => {
    expect(resizedWindow(line(12), 3, 1, -1)).toEqual({ start: 3, length: 1 });
  });

  it('two Longers then two Shorters restore the exact pieces, changing nothing else', () => {
    const layout = withStation();
    const snapshot = structuredClone(layout);
    let now = layout;
    for (const delta of [1, 1, -1, -1] as const) {
      const out = changePlatformLength(now, 'st', delta);
      expect(out.note).toBeNull();
      expect(out.selected).toBe('st');
      now = out.layout;
      expect(now.structures).not.toBe(layout.structures);
      expect(now.pieces).toBe(layout.pieces);
      expect(now.scenery).toBe(layout.scenery);
      expect(now.road).toBe(layout.road);
    }
    expect(listed(now)).toEqual(pids(2, 9));
    const grown = changePlatformLength(layout, 'st', 1).layout;
    expect(stationOf(grown, 'st')).toMatchObject({ id: 'st', name: 'st', side: 'S' });
    expect(layout).toEqual(snapshot);
  });

  it('refuses Longer on a full stretch and Shorter at three squares, with a note and the same object', () => {
    let now = withStation();
    for (let i = 0; i < 4; i++) now = changePlatformLength(now, 'st', 1).layout;
    expect(listed(now)).toEqual(pids(0, 11));
    const full = changePlatformLength(now, 'st', 1);
    expect(full.layout).toBe(now);
    expect(full.note).toBe(PLATFORM_LONGEST_NOTE);
    let small = withStation();
    for (let i = 0; i < 5; i++) small = changePlatformLength(small, 'st', -1).layout;
    expect(listed(small)).toEqual(pids(5, 7));
    const least = changePlatformLength(small, 'st', -1);
    expect(least.layout).toBe(small);
    expect(least.note).toBe(PLATFORM_SHORTEST_NOTE);
  });

  it('with nothing picked, or a broken run, changes nothing', () => {
    const layout = withStation();
    expect(changePlatformLength(layout, null, 1)).toEqual({ layout, note: null, selected: null });
    const gap = { ...layout, pieces: layout.pieces.filter((p) => p.id !== 'p-5') };
    const out = changePlatformLength(gap, 'st', 1);
    expect(out.layout).toBe(gap);
    expect(out.note).toBe(PLATFORM_BROKEN_NOTE);
  });

  it('is clamped by another station on the same stretch', () => {
    const layout = withStation(stationOn(pids(10, 11), 'other'));
    expect(platformLength(layout, 'st')).toMatchObject({ max: 10, canLonger: true });
    const first = changePlatformLength(layout, 'st', 1);
    expect(listed(first.layout)).toEqual(pids(1, 9));
    const second = changePlatformLength(first.layout, 'st', 1);
    expect(listed(second.layout)).toEqual(pids(0, 9));
    const third = changePlatformLength(second.layout, 'st', 1);
    expect(third.note).toBe(PLATFORM_LONGEST_NOTE);
    expect(listed(third.layout)).not.toContain('p-10');
  });

  it('greys both limits when two stations share a piece', () => {
    const layout = withStation(stationOn(['p-5'], 'other'));
    expect(platformLength(layout, 'st')).toMatchObject({ canLonger: false, canShorter: false });
    expect(changePlatformLength(layout, 'st', 1).note).toBe(PLATFORM_BROKEN_NOTE);
  });

  it('grows onto a tree and lets the checker report it', () => {
    const layout = makeLayout(line(12), 20, 8, [{ id: 'tree-1', kind: 'tree', col: 3, row: 4 }], [stationOn(pids(2, 9))]);
    let now = layout;
    for (let i = 0; i < 2; i++) now = changePlatformLength(now, 'st', 1).layout;
    expect(listed(now)).toContain('p-1');
    const issue = checkLayout(now).issues.find((i) => i.code === 'station-on-scenery');
    expect(issue).toBeDefined();
  });

  it('a lengthened station keeps its new length when moved where it fits', () => {
    const layout = makeLayout([...line(12), ...prefixed('q', 14, 2, 6)], 20, 10, [], [stationOn(pids(2, 9))]);
    const longer = changePlatformLength(layout, 'st', 1).layout;
    const moved = moveStation(longer, 'st', { col: 8, row: 6 });
    expect(idsOf(moved.layout, 'st')).toHaveLength(9);
  });
});

describe('stations and raised track', () => {
  // gradeLine: gl-0 … gl-26 along row 1 at columns 1 to 27; gl-10 … gl-25 (columns 11 to 26) are raised.
  const layout = gradeLine();
  const piece = (id: string): TrackPiece => must(layout.pieces.find((p) => p.id === id));

  it('flatRunThrough stops at the first raised piece each way, and is empty on a raised piece', () => {
    expect(flatRunThrough(layout, piece('gl-5')).map((p) => p.id)).toEqual(['gl-0', 'gl-1', 'gl-2', 'gl-3', 'gl-4', 'gl-5', 'gl-6', 'gl-7', 'gl-8', 'gl-9']);
    expect(flatRunThrough(layout, piece('gl-12'))).toEqual([]);
    expect(flatRunThrough(layout, piece('gl-26')).map((p) => p.id)).toEqual(['gl-26']);
  });

  it('a Station tap on a raised straight is refused with the note and no selection', () => {
    const out = placeStation(layout, { col: 13, row: 1 });
    expect(out.layout).toBe(layout);
    expect(out.note).toBe(SLOPED_STATION_NOTE);
    expect(out.selected).toBeNull();
  });

  it('a platform built beside the hump stops where the track starts to rise', () => {
    const out = placeStation(layout, { col: 9, row: 1 });
    expect(out.note).toBeNull();
    expect(must(stationsOf(out.layout)[0]).pieceIds).toEqual(['gl-5', 'gl-6', 'gl-7', 'gl-8', 'gl-9']);
    const foot = placeStation(layout, { col: 10, row: 1 });
    expect(must(stationsOf(foot.layout)[0]).pieceIds.every((id) => Number(id.slice(3)) <= 9)).toBe(true);
  });

  it('moving a station onto a raised straight is refused, and it cannot be lengthened onto the hump', () => {
    const built = placeStation(layout, { col: 5, row: 1 });
    const id = built.selected;
    const moved = moveStation(built.layout, id, { col: 14, row: 1 });
    expect(moved.layout).toBe(built.layout);
    expect(moved.note).toBe(SLOPED_STATION_NOTE);
    let grown = built.layout;
    for (let i = 0; i < 6; i += 1) grown = changePlatformLength(grown, id, 1).layout;
    const ids = must(stationsOf(grown)[0]).pieceIds;
    expect(ids.every((p) => Number(p.slice(3)) <= 9)).toBe(true);
    expect(ids.length).toBe(10);
  });
});

describe('stations and a bridge square', () => {
  it('refuses a Station tap on a bridge square and picks nothing', () => {
    const eight = bridgeEight();
    const placed = placeStation(eight, { col: 11, row: 11 });
    expect(placed.layout).toBe(eight);
    expect(placed.note).toBe(BRIDGE_STATION_NOTE);
    expect(placed.selected).toBeNull();
    expect(stationTap(eight, { col: 11, row: 11 }, null).note).toBe(BRIDGE_STATION_NOTE);
  });

  it('puts a platform on the lower line only up to the square before the bridge', () => {
    const eight = bridgeEight();
    const placed = placeStation(eight, { col: 8, row: 11 });
    expect(placed.note).toBeNull();
    const ids = must(placed.layout.structures?.[0]).pieceIds;
    expect(ids.every((id) => !id.endsWith('-11'))).toBe(true);
  });

  it('refuses a Move tap on a bridge square and keeps Move armed', () => {
    const eight = bridgeEight();
    const placed = placeStation(eight, { col: 5, row: 11 });
    const moved = moveTap(placed.layout, { col: 11, row: 11 }, placed.selected);
    expect(moved.layout).toBe(placed.layout);
    expect(moved.note).toBe(BRIDGE_STATION_NOTE);
    expect(moved.moving).toBe(true);
    expect(moved.selected).toBe(placed.selected);
  });
});
