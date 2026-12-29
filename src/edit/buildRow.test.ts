import { BRUSH_FORECOURT_NOTE, BRUSH_HILL_NOTE, BRUSH_PLATFORM_NOTE, BRUSH_ROAD_NOTE, BRUSH_TRACK_NOTE } from './sceneryBrush';
import { describe, expect, it } from 'vitest';
import { HOW_LINES } from '../drive/buildAsk';
import { makeLayout, oval } from '../track/testLayouts';
import type { Layout, TrackPiece } from '../track/types';
import { choiceSettings, driveState, isBigTable, keyAllowed, MAX_MESSAGE_WORDS, rowMessage, shortMessage, stripSet, tapActs, UNKNOWN_LINE } from './buildRow';
import { buildStationTap, newRailwayLayout } from './buildStation';
import { EMPTY_BOARD_LINE, NO_START_LINE, type Tool } from './edit';
import { CODED_NOTES } from './noteCodes';
import { ONE_WAY_NOTES, ROOM_MADE_NOTE, TURN_BOTH_HINT } from './paint';
import { bridgeShortNote, ROAD_SLOPE_HINT, SLOPE_HINT } from './slope';
import { MOVE_HINT, STATION_HINT } from './station';

const words = (text: string): number => text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
const line = (): TrackPiece[] => [2, 3, 4, 5, 6].map((col) => ({ id: `p-${col}`, kind: 'straight' as const, col, row: 4, rotation: 0 as const }));
const state = (layout: Layout) => driveState(layout);

describe('choiceSettings', () => {
  it('maps every row choice', () => {
    expect(choiceSettings('track')).toMatchObject({ tool: 'paint', layer: 'track' });
    expect(choiceSettings('road')).toMatchObject({ tool: 'paint', layer: 'road' });
    expect(choiceSettings('station').tool).toBe('station');
    expect(choiceSettings('trees')).toMatchObject({ tool: 'scenery', brushMode: 'tree' });
    expect(choiceSettings('houses')).toMatchObject({ tool: 'scenery', brushMode: 'building' });
    expect(choiceSettings('rub').tool).toBe('erase');
    expect(choiceSettings('slope')).toMatchObject({ tool: 'slope', layer: 'track' });
    expect(choiceSettings('up').slopeMode).toBe('raise');
    expect(choiceSettings('down').slopeMode).toBe('lower');
  });
});

describe('keys while building', () => {
  it('keeps the row tools, and refuses the layer flip and the tools that left the screen', () => {
    for (const key of ['paint', 'station', 'scenery', 'erase', 'slope'] as const) expect(keyAllowed(key)).toBe(true);
    for (const tool of ['straight', 'curve', 'tree', 'building', 'rotate', 'remove', 'bulldoze'] satisfies Tool[]) expect(keyAllowed(tool)).toBe(false);
    expect(keyAllowed('layer')).toBe(false);
  });
  it('leaves Rub out to its stroke, never a tap', () => {
    expect(tapActs('erase')).toBe(false);
    for (const tool of ['paint', 'station', 'scenery', 'slope'] as const) expect(tapActs(tool)).toBe(true);
  });
});

describe('driveState', () => {
  it('is blocked only on a table with no track: red squares do not stop it', () => {
    expect(state(newRailwayLayout())).toBe('blocked');
    const broken = makeLayout(oval(2, 2, 6).map((p) => (p.id === 'o-top-3' ? { ...p, rotation: 1 as const } : p)), 16, 10);
    expect(state(broken)).toBe('ready');
  });
  it('is ready with a line and a station, or a loop without one, and glows with both', () => {
    const open = buildStationTap(makeLayout(line(), 16, 10), { col: 4, row: 4 }, null).layout;
    expect(open.structures).toHaveLength(1);
    expect(state(open)).toBe('ready');
    const loop = makeLayout(oval(2, 2, 8), 16, 10);
    expect(state(loop)).toBe('ready');
    const top = loop.pieces.find((p) => p.id === 'o-top-3');
    if (!top) throw new Error('no piece');
    expect(state(buildStationTap(loop, { col: top.col, row: top.row }, null).layout)).toBe('glow');
  });
  it('glows only for a loop and a station on the railway the train drives', () => {
    const loop = oval(2, 1, 8);
    const spur = line().map((p) => ({ ...p, id: `cut-${p.id}`, row: 7 }));
    const lineStation = { id: 'station-1', kind: 'station' as const, name: 'A', side: 'S' as const, pieceIds: spur.slice(0, 3).map((p) => p.id) };
    // The line has the only station, so the train drives the line: no loop, no glow.
    expect(state(makeLayout([...loop, ...spur], 16, 10, [], [lineStation]))).toBe('ready');
    const top = loop.filter((p) => p.id.startsWith('o-top')).slice(0, 3);
    const loopStation = { ...lineStation, id: 'station-2', side: 'N' as const, pieceIds: top.map((p) => p.id) };
    expect(state(makeLayout([...loop, ...spur], 16, 10, [], [lineStation, loopStation]))).toBe('glow');
  });
});

describe('stripSet', () => {
  const at = { tool: 'paint' as Tool, more: false, table: false, bigTable: false };
  it('gives one set for every state', () => {
    for (const tool of ['paint', 'station', 'erase'] as const) expect(stripSet({ ...at, tool })).toBe('main');
    expect(stripSet({ ...at, tool: 'scenery' })).toBe('trees');
    expect(stripSet({ ...at, tool: 'slope' })).toBe('slope');
    expect(stripSet({ ...at, more: true })).toBe('more');
    expect(stripSet({ ...at, table: true, bigTable: true })).toBe('table');
  });
  it('has no table set on a 16 x 10 table', () => {
    for (const tool of ['paint', 'station', 'scenery', 'slope', 'erase'] as const) {
      expect(stripSet({ ...at, tool, table: true, bigTable: isBigTable({ cols: 16, rows: 10 }) })).not.toBe('table');
    }
  });
});

describe('isBigTable', () => {
  it('is anything wider or deeper than 16 x 10', () => {
    expect(isBigTable({ cols: 16, rows: 10 })).toBe(false);
    expect(isBigTable({ cols: 17, rows: 10 })).toBe(true);
    expect(isBigTable({ cols: 16, rows: 11 })).toBe(true);
  });
});

describe('shortMessage', () => {
  const notes = [
    ...CODED_NOTES,
    ...Object.values(ONE_WAY_NOTES),
    ROOM_MADE_NOTE,
    TURN_BOTH_HINT,
    STATION_HINT,
    MOVE_HINT,
    SLOPE_HINT,
    ROAD_SLOPE_HINT,
    EMPTY_BOARD_LINE,
    NO_START_LINE,
    'Fix these before the train can come back.',
    bridgeShortNote(10, 'track'),
    'Laying 12 pieces — 2 squares can\'t be built: Track can only cross track straight over, at right angles.',
    'Laying 12 pieces, rising to a bridge 10 steps up.',
    '2 squares can\'t slope: Only straight track along the drag can slope.',
    'Raising 6 pieces — the top will be 2 steps up.',
    'Planting 3 trees — 2 squares can\'t take one: Track is in the way.',
    '2 track pieces, 3 trees, 1 building and 1 station will be removed.',
    'a sentence nobody wrote that runs on and on and on for far too long to read',
  ];
  it('fits every note in the strip’s message piece', () => {
    for (const note of [...notes, ...Object.values(HOW_LINES)]) {
      expect(shortMessage(note) === UNKNOWN_LINE ? note : shortMessage(note), note).toBeTruthy();
      expect(shortMessage(note).length, shortMessage(note)).toBeLessThanOrEqual(72);
    }
    for (const note of Object.values(HOW_LINES)) expect(words(note), note).toBeLessThanOrEqual(MAX_MESSAGE_WORDS);
  });
  it('says every note in at most twelve words', () => {
    for (const note of notes) {
      const short = shortMessage(note);
      expect(short, note).not.toBe('');
      expect(words(short), short).toBeLessThanOrEqual(MAX_MESSAGE_WORDS);
    }
  });
  it('says something of its own for every coded refusal', () => {
    for (const note of CODED_NOTES) expect(shortMessage(note), note).not.toBe(UNKNOWN_LINE);
  });
  it('says which squares and why when trees or houses cannot go there', () => {
    for (const reason of [BRUSH_TRACK_NOTE, BRUSH_ROAD_NOTE, BRUSH_PLATFORM_NOTE, BRUSH_FORECOURT_NOTE, BRUSH_HILL_NOTE]) {
      const why = `${reason.charAt(0).toLowerCase()}${reason.slice(1)}`;
      const one = shortMessage(`Planting 3 trees — 1 square can't take one: ${reason}`);
      const two = shortMessage(`Nothing new to plant here — 2 squares can't take one: ${reason}`);
      expect(one).toBe(`Red square: ${why}`);
      expect(two).toBe(`Red squares: ${why}`);
      expect(words(two), two).toBeLessThanOrEqual(MAX_MESSAGE_WORDS);
    }
  });
  it('keeps the counts, and calls an unknown note one that cannot go there', () => {
    expect(shortMessage('Laying 7 pieces — 2 squares can\'t be built: No piece fits there.')).toBe('2 squares can\'t be built.');
    expect(shortMessage('Laying 7 pieces.')).toBe('Laying 7 pieces.');
    expect(shortMessage('what is this')).toBe(UNKNOWN_LINE);
    expect(shortMessage(null)).toBe('');
  });
});

describe('rowMessage', () => {
  const base = { note: null, tool: 'paint' as Tool, hasTrack: false, spots: 0, hasStation: false, hasIssues: false };
  it('says how to start, what the Station tool wants and what to fix', () => {
    expect(rowMessage(base)).toBe('Hold and drag to lay track.');
    expect(rowMessage({ ...base, hasTrack: true })).toBe('');
    expect(rowMessage({ ...base, tool: 'station' })).toBe('Lay some track first.');
    expect(rowMessage({ ...base, tool: 'station', hasTrack: true })).toBe('Draw a longer straight here.');
    // Still searching: not the same as no room.
    expect(rowMessage({ ...base, tool: 'station', hasTrack: true, spots: null })).toBe('Click here to build a station.');
    expect(rowMessage({ ...base, tool: 'station', hasTrack: true, spots: 3 })).toBe('Click here to build a station.');
    expect(rowMessage({ ...base, tool: 'station', hasTrack: true, spots: 3, hasStation: true })).toBe('');
    expect(rowMessage({ ...base, tool: 'station', hasTrack: true, hasStation: true })).toBe('Draw a longer straight here.');
    expect(rowMessage({ ...base, hasTrack: true, hasIssues: true })).toBe('Red squares are not right. DRIVE still works.');
    expect(rowMessage({ ...base, hasIssues: true })).toBe('Hold and drag to lay track.');
    expect(rowMessage({ ...base, note: EMPTY_BOARD_LINE })).toBe('Lay some track first.');
  });
});
