import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { forecourtHasStreet } from '../track/stations';
import { deadEnds, traceLoops } from '../track/connectivity';
import { withEndLevels } from '../track/grade';
import { bridgeEight, makeLayout, oval, roadOverRoad, roadOverTrack } from '../track/testLayouts';
import { decodeSavedLayout, encodeSavedLayout } from '../track/savedLayout';
import type { Layout, RoadPiece, TrackPiece } from '../track/types';
import { applyTool, AREA_TOOLS, canLeaveEditing, checkLayout, describeProblems, EMPTY_BOARD_LINE, LAYERS, SCENERY_TOOLS, tapNote, SLOPE_TOOLS, leaveRefusal, nextId, NO_START_LINE, startLine, STATION_TOOLS, STROKE_TOOLS, TOOLS } from './edit';
import { divergingPort, portsOf } from '../track/pieces';
import { paintStroke, extendStroke } from './paint';
import { BRIDGE_SQUARE_NOTE, RAISED_NOTE, RAISED_ROAD_NOTE, RAISED_ROAD_PIECE_NOTE, TRACK_ON_RAISED_ROAD_NOTE } from './paint';
import { ROAD_SLOPE_HINT, SLOPE_HINT } from './slope';

const empty = makeLayout([], 6, 6);
const loop = (): Layout => makeLayout(oval(1, 1, 2), 6, 6);
const snapshot = (layout: Layout): string => JSON.stringify(layout);

function at(layout: Layout, id: string): TrackPiece {
  const piece = layout.pieces.find((p) => p.id === id);
  if (!piece) throw new Error(`no piece ${id}`);
  return piece;
}

/** Takes one piece out of the shipped map through the editor's own remove tool. */
function without(id: string): Layout {
  const piece = at(sampleLayout, id);
  return applyTool(sampleLayout, 'remove', { col: piece.col, row: piece.row }).layout;
}

/** A straight of the main loop that no station, the tunnel or a turnout leans on, and whose loss leaves exactly two dead ends. */
function plainPiece(): TrackPiece {
  const leaned = new Set<string>([...(sampleLayout.structures ?? []).flatMap((s) => s.pieceIds), ...(sampleLayout.hill?.tunnel.pieceIds ?? [])]);
  const mainLoop = new Set(traceLoops(sampleLayout)[0]);
  const found = sampleLayout.pieces.find((p) => {
    if (p.kind !== 'straight' || leaned.has(p.id) || !mainLoop.has(p.id)) return false;
    return deadEnds(without(p.id)).length === 2;
  });
  if (!found) throw new Error('no plain straight on the sample\'s main loop');
  return found;
}

describe('TOOLS', () => {
  it('lists the six tools in key order', () => {
    expect(TOOLS).toEqual(['straight', 'curve', 'tree', 'building', 'rotate', 'remove']);
  });

  it('lists Paint and Erase after them, apart from the keys 1 to 6', () => {
    expect(STROKE_TOOLS).toEqual(['paint', 'erase']);
    expect(STROKE_TOOLS.some((tool) => TOOLS.includes(tool))).toBe(false);
  });
});

describe('AREA_TOOLS', () => {
  it('is Bulldoze alone, apart from every other tool', () => {
    expect(AREA_TOOLS).toEqual(['bulldoze']);
    expect([...TOOLS, ...STROKE_TOOLS, ...STATION_TOOLS].some((tool) => AREA_TOOLS.includes(tool))).toBe(false);
  });

  it('a tap clears a square of its track-or-road and scenery whichever layer is chosen, and never falls through to Remove', () => {
    const layout = makeLayout(
      [{ id: 't-1', kind: 'straight', col: 3, row: 3, rotation: 0 }],
      8,
      8,
      [{ id: 'tree-1', kind: 'tree', col: 5, row: 5 }],
      undefined,
      [{ id: 'r-1', kind: 'straight', col: 3, row: 3, rotation: 1 }],
    );
    for (const layer of LAYERS) {
      const crossing = applyTool(layout, 'bulldoze', { col: 3, row: 3 }, undefined, layer);
      expect(crossing.layout.pieces).toEqual([]);
      expect(crossing.layout.road).toEqual([]);
      expect(crossing.note).toBeNull();
      expect(applyTool(layout, 'bulldoze', { col: 5, row: 5 }, undefined, layer).layout.scenery).toEqual([]);
    }
    const empty = applyTool(layout, 'bulldoze', { col: 0, row: 0 });
    expect(empty.layout).toBe(layout);
    expect(empty.note).toBe('Nothing to clear there.');
  });
});

describe('STATION_TOOLS', () => {
  it('is the Station tool alone, apart from every other tool', () => {
    expect(STATION_TOOLS).toEqual(['station']);
    expect([...TOOLS, ...STROKE_TOOLS].some((tool) => STATION_TOOLS.includes(tool))).toBe(false);
  });

  it('a Station tap through applyTool never changes the layout, on a track square, a road square or grass, on both layers', () => {
    const track = at(sampleLayout, 's-southeast-17');
    const road = (sampleLayout.road ?? [])[0];
    if (!road) throw new Error('no road on the sample');
    const cells = [{ col: track.col, row: track.row }, { col: road.col, row: road.row }, { col: 0, row: 0 }];
    for (const layer of LAYERS) {
      for (const cell of cells) expect(applyTool(sampleLayout, 'station', cell, undefined, layer).layout).toBe(sampleLayout);
    }
  });
});

describe('nextId', () => {
  it('is the smallest free number and skips a taken one', () => {
    expect(nextId(empty, 'straight')).toBe('straight-1');
    const taken = applyTool(empty, 'straight', { col: 0, row: 0 }).layout;
    expect(nextId(taken, 'straight')).toBe('straight-2');
  });

  it('counts ids anywhere in the layout, not only in its own list', () => {
    const odd = { ...empty, scenery: [{ id: 'tree-1', kind: 'building' as const, col: 0, row: 0 }] };
    expect(nextId(odd, 'tree')).toBe('tree-2');
  });
});

describe('applyTool', () => {
  it('lays a straight on an empty square facing the fixed way', () => {
    const result = applyTool(empty, 'straight', { col: 2, row: 3 });
    expect(result.note).toBeNull();
    expect(result.layout.pieces).toEqual([{ id: 'straight-1', kind: 'straight', col: 2, row: 3, rotation: 0 }]);
  });

  it('turns the piece a quarter on a second tap with the same tool, and round again after four', () => {
    let layout = applyTool(empty, 'straight', { col: 0, row: 0 }).layout;
    const rotations: number[] = [];
    for (let i = 0; i < 4; i++) {
      layout = applyTool(layout, 'straight', { col: 0, row: 0 }).layout;
      rotations.push(layout.pieces[0]?.rotation ?? -1);
    }
    expect(rotations).toEqual([1, 2, 3, 0]);
    expect(layout.pieces).toHaveLength(1);
  });

  it('swaps a straight for a curve, keeping the direction and the count', () => {
    let layout = applyTool(empty, 'straight', { col: 0, row: 0 }).layout;
    layout = applyTool(layout, 'rotate', { col: 0, row: 0 }).layout;
    const result = applyTool(layout, 'curve', { col: 0, row: 0 });
    expect(result.layout.pieces).toEqual([{ id: 'curve-1', kind: 'curve', col: 0, row: 0, rotation: 1 }]);
  });

  it('refuses track on a tree, and a tree on track, with a note and the same object back', () => {
    const treed = applyTool(empty, 'tree', { col: 1, row: 1 }).layout;
    const onTree = applyTool(treed, 'straight', { col: 1, row: 1 });
    expect(onTree.layout).toBe(treed);
    expect(onTree.note).toMatch(/tree or building/);
    const tracked = applyTool(empty, 'curve', { col: 1, row: 1 }).layout;
    const onTrack = applyTool(tracked, 'building', { col: 1, row: 1 });
    expect(onTrack.layout).toBe(tracked);
    expect(onTrack.note).toMatch(/track/);
  });

  it('plants a tree on an empty square', () => {
    const result = applyTool(empty, 'tree', { col: 4, row: 4 });
    expect(result.layout.scenery).toEqual([{ id: 'tree-1', kind: 'tree', col: 4, row: 4 }]);
  });

  it('swaps a tree for a building with a fresh id, and says so when it is already there', () => {
    const treed = applyTool(empty, 'tree', { col: 4, row: 4 }).layout;
    const swapped = applyTool(treed, 'building', { col: 4, row: 4 });
    expect(swapped.layout.scenery).toEqual([{ id: 'building-1', kind: 'building', col: 4, row: 4 }]);
    const again = applyTool(treed, 'tree', { col: 4, row: 4 });
    expect(again.layout).toBe(treed);
    expect(again.note).toBe('There is already a tree here.');
  });

  it('turns track with the Turn tool, and does nothing on an empty square', () => {
    const tracked = applyTool(empty, 'straight', { col: 0, row: 0 }).layout;
    expect(applyTool(tracked, 'rotate', { col: 0, row: 0 }).layout.pieces[0]?.rotation).toBe(1);
    const nothing = applyTool(empty, 'rotate', { col: 0, row: 0 });
    expect(nothing.layout).toBe(empty);
    expect(nothing.note).toMatch(/Nothing to turn/);
  });

  it('removes track and scenery from a square; says so when there is nothing', () => {
    const base = applyTool(empty, 'straight', { col: 2, row: 2 }).layout;
    const both = { ...base, scenery: [{ id: 'tree-1', kind: 'tree' as const, col: 2, row: 2 }] };
    const cleared = applyTool(both, 'remove', { col: 2, row: 2 });
    expect(cleared.layout.pieces).toEqual([]);
    expect(cleared.layout.scenery).toEqual([]);
    const none = applyTool(empty, 'remove', { col: 2, row: 2 });
    expect(none.layout).toBe(empty);
    expect(none.note).toBe('Nothing on that square.');
  });

  it('leaves the road alone and says so', () => {
    const roaded = makeLayout([], 4, 4, [], undefined, [{ id: 'r-1', kind: 'straight', col: 1, row: 1, rotation: 0 }]);
    const result = applyTool(roaded, 'remove', { col: 1, row: 1 });
    expect(result.layout).toBe(roaded);
    expect(result.note).toBe('That square has road on it — switch to Road to lift it.');
  });

  it('leaves a turnout alone with every tap tool but Turn', () => {
    const turnout = sampleLayout.pieces.find((p) => p.kind.startsWith('turnout'));
    if (!turnout) throw new Error('the sample has turnouts');
    for (const tool of TOOLS.filter((t) => t !== 'rotate')) {
      const result = applyTool(sampleLayout, tool, { col: turnout.col, row: turnout.row });
      expect(result.layout).toBe(sampleLayout);
      expect(result.note).toMatch(/Turnouts/);
    }
  });

  it('Turn on a turnout flips which side its branch leaves, keeping its toe, its name and its square', () => {
    const turnout = sampleLayout.pieces.find((p) => p.kind.startsWith('turnout'));
    if (!turnout) throw new Error('the sample has turnouts');
    const once = applyTool(sampleLayout, 'rotate', { col: turnout.col, row: turnout.row });
    const flipped = once.layout.pieces.find((p) => p.id === turnout.id) as TrackPiece;
    expect(flipped.kind).toBe(turnout.kind === 'turnout-left' ? 'turnout-right' : 'turnout-left');
    expect(portsOf(flipped)).toEqual(portsOf(turnout));
    expect(divergingPort(flipped)).not.toBe(divergingPort(turnout));
    expect(once.note).toBeNull();
    const twice = applyTool(once.layout, 'rotate', { col: turnout.col, row: turnout.row });
    expect(twice.layout.pieces.find((p) => p.id === turnout.id)).toEqual(turnout);
  });

  it('a tap with Paint changes nothing, on both layers, on a square with track and with road', () => {
    const crossing = sampleLayout.pieces.find((p) => (sampleLayout.road ?? []).some((r) => r.col === p.col && r.row === p.row));
    if (!crossing) throw new Error('the sample has a level crossing');
    const turnout = sampleLayout.pieces.find((p) => p.kind.startsWith('turnout')) as TrackPiece;
    for (const layer of LAYERS) {
      for (const piece of [crossing, turnout]) {
        const result = applyTool(sampleLayout, 'paint', { col: piece.col, row: piece.row }, sampleLayout, layer);
        expect(result.layout).toBe(sampleLayout);
        expect(result.note).toBeNull();
      }
    }
  });

  it('a tap with Erase lifts that one piece of the chosen layer, turnouts included', () => {
    const crossing = sampleLayout.pieces.find((p) => (sampleLayout.road ?? []).some((r) => r.col === p.col && r.row === p.row)) as TrackPiece;
    const cell = { col: crossing.col, row: crossing.row };
    const track = applyTool(sampleLayout, 'erase', cell, sampleLayout, 'track');
    expect(track.layout.pieces).toHaveLength(sampleLayout.pieces.length - 1);
    expect(track.layout.road).toBe(sampleLayout.road);
    const road = applyTool(sampleLayout, 'erase', cell, sampleLayout, 'road');
    expect(road.layout.road).toHaveLength((sampleLayout.road ?? []).length - 1);
    expect(road.layout.pieces).toBe(sampleLayout.pieces);
    const turnout = sampleLayout.pieces.find((p) => p.kind.startsWith('turnout')) as TrackPiece;
    expect(applyTool(sampleLayout, 'erase', { col: turnout.col, row: turnout.row }).layout.pieces.some((p) => p.id === turnout.id)).toBe(false);
    expect(applyTool(empty, 'erase', { col: 0, row: 0 }).layout).toBe(empty);
  });

  it('never alters its input, and passes the road, structures and hill through by reference', () => {
    const before = snapshot(sampleLayout);
    const piece = plainPiece();
    for (const tool of TOOLS) {
      const result = applyTool(sampleLayout, tool, { col: piece.col, row: piece.row });
      expect(snapshot(sampleLayout)).toBe(before);
      expect(result.layout.road).toBe(sampleLayout.road);
      expect(result.layout.structures).toBe(sampleLayout.structures);
      expect(result.layout.hill).toBe(sampleLayout.hill);
    }
  });
});

describe('checkLayout, canLeaveEditing and describeProblems', () => {
  it('finds the shipped map clean and startable', () => {
    const check = checkLayout(sampleLayout);
    expect(check.issues).toEqual([]);
    expect(check.startable).toBe(true);
    expect(canLeaveEditing(check)).toBe(true);
    expect(describeProblems(check)).toBe('');
  });

  it('takes a piece out of the loop and still lets the train come back', () => {
    const check = checkLayout(without(plainPiece().id));
    expect(check.issues).toEqual([]);
    expect(check.startable).toBe(true);
    expect(canLeaveEditing(check)).toBe(true);
    expect(describeProblems(check)).toBe('');
  });

  it('puts the piece back and everything clears', () => {
    const piece = plainPiece();
    const cut = without(piece.id);
    const back = applyTool(cut, 'straight', { col: piece.col, row: piece.row }).layout;
    const restored = { ...back, pieces: back.pieces.map((p) => (p.col === piece.col && p.row === piece.row ? { ...p, rotation: piece.rotation } : p)) };
    // The new piece has a new id, so a station or the tunnel may not name it; this plain piece is named by neither.
    expect(checkLayout(restored).issues).toEqual([]);
    expect(canLeaveEditing(checkLayout(restored))).toBe(true);
  });

  it('names the station when one of its pieces is taken away', () => {
    const station = sampleLayout.structures?.[0];
    if (!station) throw new Error('the sample has a station');
    const issues = checkLayout(without(station.pieceIds[0] ?? '')).issues;
    expect(issues.some((i) => i.code === 'station-piece' && i.id === station.id)).toBe(true);
  });

  it('names the hill when a piece of its tunnel is taken away', () => {
    const hill = sampleLayout.hill;
    if (!hill) throw new Error('the sample has a hill');
    const issues = checkLayout(without(hill.tunnel.pieceIds[0] ?? '')).issues;
    expect(issues.some((i) => i.code === 'tunnel-span' && i.id === hill.id)).toBe(true);
  });

  it('refuses two separate rings and an empty board', () => {
    const rings = makeLayout([...oval(0, 0, 1, 'a'), ...oval(0, 4, 1, 'b')], 6, 8);
    const check = checkLayout(rings);
    expect(check.issues.every((i) => i.code === 'stray-piece')).toBe(true);
    expect(check.issues).toHaveLength(6);
    expect(canLeaveEditing(check)).toBe(false);
    expect(canLeaveEditing(checkLayout(empty))).toBe(false);
  });

  it('lets a clean single loop leave', () => {
    const check = checkLayout(loop());
    expect(canLeaveEditing(check)).toBe(true);
    expect(describeProblems(check)).toBe('');
  });
});

describe('putting a piece back', () => {
  /** Removes the piece, lays a straight on its square with the starting layout as the id source, and turns it to match. */
  function putBack(id: string): Layout {
    const piece = at(sampleLayout, id);
    const cell = { col: piece.col, row: piece.row };
    let layout = applyTool(sampleLayout, 'remove', cell).layout;
    layout = applyTool(layout, 'straight', cell, sampleLayout).layout;
    while (layout.pieces.find((p) => p.col === cell.col && p.row === cell.row)?.rotation !== piece.rotation) layout = applyTool(layout, 'rotate', cell, sampleLayout).layout;
    return layout;
  }

  it('gives a station piece its old name back, so the layout is clean again', () => {
    const id = sampleLayout.structures?.[0]?.pieceIds[0] ?? '';
    const layout = putBack(id);
    expect(layout.pieces.some((p) => p.id === id)).toBe(true);
    expect(canLeaveEditing(checkLayout(layout))).toBe(true);
  });

  it('gives a tunnel piece its old name back, so the layout is clean again', () => {
    const id = sampleLayout.hill?.tunnel.pieceIds[0] ?? '';
    expect(canLeaveEditing(checkLayout(putBack(id)))).toBe(true);
  });

  it('takes a fresh name when the old one is held elsewhere or there is no starting layout', () => {
    const piece = at(sampleLayout, sampleLayout.pieces[0]?.id ?? '');
    const cell = { col: piece.col, row: piece.row };
    const cut = applyTool(sampleLayout, 'remove', cell).layout;
    expect(applyTool(cut, 'straight', cell).layout.pieces.at(-1)?.id).toBe('straight-1');
    expect(applyTool(cut, 'straight', cell, sampleLayout).layout.pieces.at(-1)?.id).toBe(piece.id);
  });
});

describe('applyTool on the road layer', () => {
  const road = (id: string, kind: RoadPiece['kind'], col: number, row: number, rotation: RoadPiece['rotation']): RoadPiece => ({ id, kind, col, row, rotation });
  const cell = { col: 2, row: 2 };
  const noRoad = makeLayout([], 6, 6);
  const withRoad = (): Layout => makeLayout([], 6, 6, [], undefined, [road('r-1', 'straight', 2, 2, 0)]);
  /** A track loop whose top straight at (1,0) has a road straight over it at right angles: one level crossing. */
  const crossing = (): Layout => makeLayout(oval(0, 0, 2), 4, 3, [], undefined, [road('r', 'straight', 1, 0, 1)]);

  it('a road edited on the road layer survives the saved-layout round trip, sidewalks and all', () => {
    const walked = sampleLayout.road?.find((piece) => piece.sidewalks === true && piece.kind === 'straight');
    const other = sampleLayout.road?.find((piece) => piece !== walked && piece.kind === 'straight');
    if (!walked || !other) throw new Error('the sample needs two road straights, one with sidewalks');
    const lifted = applyTool(sampleLayout, 'remove', walked, sampleLayout, 'road').layout;
    const relaid = applyTool(lifted, 'straight', walked, sampleLayout, 'road').layout;
    const edited = applyTool(relaid, 'rotate', other, sampleLayout, 'road').layout;
    expect(edited.road).not.toEqual(sampleLayout.road);
    const decoded = decodeSavedLayout(encodeSavedLayout(edited));
    if (decoded.kind !== 'layout') throw new Error(`expected a layout, got ${decoded.kind}`);
    expect(decoded.layout.road).toEqual(edited.road);
    expect(decoded.layout.road?.find((piece) => piece.id === walked.id)?.sidewalks).toBe(true);
  });

  it('names the two layers, track first', () => {
    expect(LAYERS).toEqual(['track', 'road']);
  });

  it('lays a road straight on a layout with no road key, the pieces shared and the input untouched', () => {
    const before = snapshot(noRoad);
    const result = applyTool(noRoad, 'straight', cell, undefined, 'road');
    expect(result.note).toBeNull();
    expect(result.layout.road).toEqual([{ id: 'road-straight-1', kind: 'straight', col: 2, row: 2, rotation: 0 }]);
    expect(result.layout.pieces).toBe(noRoad.pieces);
    expect(result.layout.scenery).toBe(noRoad.scenery);
    expect(snapshot(noRoad)).toBe(before);
    expect('road' in noRoad).toBe(false);
  });

  it('turns the same tool a quarter-turn, and swaps the kind in place keeping the turn', () => {
    const turnedOnce = applyTool(withRoad(), 'straight', cell, undefined, 'road').layout;
    expect(turnedOnce.road?.[0]?.rotation).toBe(1);
    const curved = applyTool(turnedOnce, 'curve', cell, undefined, 'road').layout;
    expect(curved.road).toEqual([{ id: 'road-curve-1', kind: 'curve', col: 2, row: 2, rotation: 1 }]);
  });

  it('keeps the sidewalks mark when a piece is swapped or turned', () => {
    const walked = makeLayout([], 6, 6, [], undefined, [{ ...road('r-1', 'straight', 2, 2, 0), sidewalks: true }]);
    expect(applyTool(walked, 'curve', cell, undefined, 'road').layout.road?.[0]?.sidewalks).toBe(true);
    expect(applyTool(walked, 'rotate', cell, undefined, 'road').layout.road?.[0]?.sidewalks).toBe(true);
  });

  it('refuses road on a tree square with a note, returning the same object', () => {
    const treed = makeLayout([], 6, 6, [{ id: 'tree-1', kind: 'tree', col: 2, row: 2 }]);
    const result = applyTool(treed, 'straight', cell, undefined, 'road');
    expect(result.layout).toBe(treed);
    expect(result.note).toBe('That square has a tree or building on it — remove it first.');
  });

  it('turns a road piece with Turn, and says which layer to use where only rails stand', () => {
    expect(applyTool(withRoad(), 'rotate', cell, undefined, 'road').layout.road?.[0]?.rotation).toBe(1);
    const rails = loop();
    const track = rails.pieces[0];
    const result = applyTool(rails, 'rotate', { col: track?.col ?? 0, row: track?.row ?? 0 }, undefined, 'road');
    expect(result.layout).toBe(rails);
    expect(result.note).toBe('Nothing to turn on that square — switch to Track to turn the rails.');
    expect(applyTool(empty, 'rotate', cell, undefined, 'road').note).toBe('Nothing to turn on that square.');
  });

  it('lifts a road piece and keeps the road key, empty', () => {
    const result = applyTool(withRoad(), 'remove', cell, undefined, 'road');
    expect(result.layout.road).toEqual([]);
    expect('road' in result.layout).toBe(true);
  });

  it('on the road layer, Remove on a square with only rails does nothing and says so', () => {
    const rails = loop();
    const track = rails.pieces[0];
    const result = applyTool(rails, 'remove', { col: track?.col ?? 0, row: track?.row ?? 0 }, undefined, 'road');
    expect(result.layout).toBe(rails);
    expect(result.note).toBe('That square has track on it — switch to Track to lift it.');
    expect(applyTool(empty, 'remove', cell, undefined, 'road').note).toBe('Nothing on that square.');
  });

  it('at a level crossing, Remove on the road layer lifts only the road', () => {
    const layout = crossing();
    const result = applyTool(layout, 'remove', { col: 1, row: 0 }, undefined, 'road').layout;
    expect(result.road).toEqual([]);
    expect(result.pieces).toBe(layout.pieces);
  });

  it('at a level crossing, Remove on the track layer lifts only the rails', () => {
    const layout = crossing();
    const result = applyTool(layout, 'remove', { col: 1, row: 0 }, undefined, 'track').layout;
    expect(result.pieces.some((p) => p.col === 1 && p.row === 0)).toBe(false);
    expect(result.pieces).toHaveLength(layout.pieces.length - 1);
    expect(result.road).toBe(layout.road);
  });

  it('on the track layer, Remove on a road-only square says to switch to Road', () => {
    const layout = withRoad();
    const result = applyTool(layout, 'remove', cell, undefined, 'track');
    expect(result.layout).toBe(layout);
    expect(result.note).toBe('That square has road on it — switch to Road to lift it.');
  });

  it('never refuses road on track: the checker reports it', () => {
    const rails = loop();
    const track = rails.pieces.find((p) => p.kind === 'curve');
    const result = applyTool(rails, 'straight', { col: track?.col ?? 0, row: track?.row ?? 0 }, undefined, 'road');
    expect(result.note).toBeNull();
    expect(checkLayout(result.layout).issues.map((i) => i.code)).toContain('road-on-track');
  });

  it('places trees the same on either layer', () => {
    expect(applyTool(empty, 'tree', cell, undefined, 'road').layout.scenery).toEqual(applyTool(empty, 'tree', cell, undefined, 'track').layout.scenery);
  });

  it('numbers new road ids past a taken one, and the input is never mutated', () => {
    const layout = makeLayout([], 6, 6, [], undefined, [road('road-straight-1', 'straight', 0, 0, 0)]);
    const before = snapshot(layout);
    const result = applyTool(layout, 'straight', cell, undefined, 'road');
    expect(result.layout.road?.map((r) => r.id)).toEqual(['road-straight-1', 'road-straight-2']);
    expect(snapshot(layout)).toBe(before);
  });

  it('on the shipped map, lifting a road piece gives only cut-off complaints and blocks leaving; laying it back clears them', () => {
    const lonely = (r: RoadPiece): boolean => !(sampleLayout.pieces.some((p) => p.col === r.col && p.row === r.row) || sampleLayout.scenery.some((s) => s.col === r.col && s.row === r.row));
    const candidate = (sampleLayout.road ?? []).find((r) => {
      if (r.kind !== 'straight' || r.sidewalks || !lonely(r)) return false;
      const issues = checkLayout(applyTool(sampleLayout, 'remove', { col: r.col, row: r.row }, undefined, 'road').layout).issues;
      return issues.length > 0 && issues.every((i) => i.code === 'road-disconnected');
    });
    if (!candidate) throw new Error('the sample has a road straight whose loss only cuts the road');
    const at = { col: candidate.col, row: candidate.row };
    const cut = applyTool(sampleLayout, 'remove', at, undefined, 'road').layout;
    const check = checkLayout(cut);
    expect(check.issues.every((i) => i.code === 'road-disconnected')).toBe(true);
    expect(canLeaveEditing(check)).toBe(false);
    const cutIds = check.issues.map((i) => i.id);
    expect(new Set(cutIds).size).toBe(cutIds.length);
    expect(describeProblems(check)).toMatch(/^\d+ problems?:/);
    let back = applyTool(cut, 'straight', at, undefined, 'road').layout;
    while (back.road?.find((r) => r.col === at.col && r.row === at.row)?.rotation !== candidate.rotation) back = applyTool(back, 'straight', at, undefined, 'road').layout;
    expect(checkLayout(back).issues).toEqual([]);
    expect(canLeaveEditing(checkLayout(back))).toBe(true);
  });

  it('lays a lifted street piece back whole, so the forecourt keeps its street', () => {
    const original = sampleLayout.road?.find((r) => r.id === 'r-street-9');
    const station = sampleLayout.structures?.[0];
    if (!original || !station) throw new Error('the sample has r-street-9 and a station');
    const at = { col: original.col, row: original.row };
    expect(forecourtHasStreet(sampleLayout, station)).toBe(true);
    let layout = applyTool(sampleLayout, 'remove', at, sampleLayout, 'road').layout;
    layout = applyTool(layout, original.kind as 'straight' | 'curve', at, sampleLayout, 'road').layout;
    while (layout.road?.find((r) => r.col === at.col && r.row === at.row)?.rotation !== original.rotation) layout = applyTool(layout, 'rotate', at, sampleLayout, 'road').layout;
    expect(layout.road?.find((r) => r.col === at.col && r.row === at.row)).toEqual(original);
    expect(forecourtHasStreet(layout, station)).toBe(true);
  });
});

describe('start wording and the refusal reason', () => {
  it('startLine says empty table, nothing to stand on, or nothing', () => {
    expect(startLine(checkLayout(empty))).toBe(EMPTY_BOARD_LINE);
    expect(startLine({ issues: [], startable: false, pieceCount: 3 })).toBe(NO_START_LINE);
    expect(startLine(checkLayout(sampleLayout))).toBeNull();
    expect(EMPTY_BOARD_LINE).not.toMatch(/loop/i);
    expect(NO_START_LINE).not.toMatch(/loop/i);
  });

  it('describeProblems on an empty table carries the empty-table line', () => {
    expect(describeProblems(checkLayout(empty))).toBe(`1 problem:\n- ${EMPTY_BOARD_LINE}`);
  });

  it('leaveRefusal is blank when leaving is allowed and the start reason when that is all that is wrong', () => {
    expect(leaveRefusal(checkLayout(sampleLayout))).toBe('');
    expect(leaveRefusal(checkLayout(empty))).toBe(EMPTY_BOARD_LINE);
    expect(leaveRefusal({ issues: [], startable: false, pieceCount: 3 })).toBe(NO_START_LINE);
  });

  it('leaveRefusal points at the list when the checker has complaints', () => {
    // Turn one plain straight a quarter: its neighbours now meet a piece that does not connect back.
    const piece = plainPiece();
    const broken = applyTool(sampleLayout, 'rotate', { col: piece.col, row: piece.row }).layout;
    expect(checkLayout(broken).issues.length).toBeGreaterThan(0);
    expect(leaveRefusal(checkLayout(broken))).toBe('Fix these before the train can come back.');
  });
});

describe('the Slope tool and raised track', () => {
  const raisedLine = (): Layout => {
    const pieces: TrackPiece[] = [0, 1, 2].map((i): TrackPiece => ({ id: `r-${i}`, kind: 'straight', col: i + 1, row: 2, rotation: 0 }));
    return makeLayout(pieces.map((p, i) => (i === 1 ? withEndLevels(p, 1, 1) : p)), 6, 6);
  };

  it('SLOPE_TOOLS is the one tool and shares no tool with the other lists', () => {
    expect(SLOPE_TOOLS).toEqual(['slope']);
    for (const other of [TOOLS, STROKE_TOOLS, AREA_TOOLS, STATION_TOOLS]) expect(other.some((t) => SLOPE_TOOLS.includes(t))).toBe(false);
  });

  it('a tap with Slope changes nothing on either layer, on track or grass, and never falls through to Remove', () => {
    const layout = raisedLine();
    for (const layer of ['track', 'road'] as const) {
      for (const cell of [{ col: 2, row: 2 }, { col: 4, row: 4 }]) {
        const out = applyTool(layout, 'slope', cell, undefined, layer);
        expect(out.layout).toBe(layout);
        expect(out.note).toBe(layer === 'road' ? ROAD_SLOPE_HINT : SLOPE_HINT);
      }
    }
  });

  it('Straight, Curve and Turn refuse a raised straight and leave its heights', () => {
    const layout = raisedLine();
    for (const tool of ['straight', 'curve', 'rotate'] as const) {
      const out = applyTool(layout, tool, { col: 2, row: 2 });
      expect(out.layout).toBe(layout);
      expect(out.note).toBe(RAISED_NOTE);
    }
  });

  it('a road tool on a square with raised track is refused', () => {
    const layout = raisedLine();
    const out = applyTool(layout, 'straight', { col: 2, row: 2 }, undefined, 'road');
    expect(out.layout).toBe(layout);
    expect(out.note).toBe(RAISED_ROAD_NOTE);
    expect(applyTool(layout, 'straight', { col: 1, row: 2 }, undefined, 'road').layout).not.toBe(layout);
  });

  it('Remove lifts a raised piece and leaves its neighbours as they are', () => {
    const layout = raisedLine();
    const out = applyTool(layout, 'remove', { col: 2, row: 2 });
    expect(out.layout.pieces.map((p) => p.id)).toEqual(['r-0', 'r-2']);
    expect(out.layout.pieces[0]).toBe(layout.pieces[0]);
    expect(out.layout.pieces[1]).toBe(layout.pieces[2]);
  });
});

describe('raised road under the tap tools', () => {
  const raisedRoad = (): Layout => {
    const road: RoadPiece[] = [0, 1, 2].map((i): RoadPiece => ({ id: `rr-${i}`, kind: 'straight', col: i + 1, row: 2, rotation: 0 }));
    return makeLayout([], 6, 6, [], undefined, road.map((p, i) => (i === 1 ? withEndLevels(p, 1, 1) : p)));
  };

  it('road-layer Straight, Curve and Turn on a raised road piece change nothing and say why', () => {
    const layout = raisedRoad();
    for (const tool of ['straight', 'curve', 'rotate'] as const) {
      const out = applyTool(layout, tool, { col: 2, row: 2 }, undefined, 'road');
      expect(out.layout).toBe(layout);
      expect(out.note).toBe(RAISED_ROAD_PIECE_NOTE);
    }
  });

  it('Turn on a flat road straight still turns it', () => {
    const layout = raisedRoad();
    const out = applyTool(layout, 'rotate', { col: 1, row: 2 }, undefined, 'road');
    expect(out.layout).not.toBe(layout);
    expect(out.layout.road?.[0]?.rotation).toBe(1);
  });

  it('track-layer Straight and Curve on a square with raised road are refused', () => {
    const layout = raisedRoad();
    for (const tool of ['straight', 'curve'] as const) {
      const out = applyTool(layout, tool, { col: 2, row: 2 });
      expect(out.layout).toBe(layout);
      expect(out.note).toBe(TRACK_ON_RAISED_ROAD_NOTE);
    }
  });

  it('road-layer Remove lifts a raised road piece and leaves its neighbours alone', () => {
    const layout = raisedRoad();
    const out = applyTool(layout, 'remove', { col: 2, row: 2 }, undefined, 'road');
    expect(out.layout.road?.map((r) => r.id)).toEqual(['rr-0', 'rr-2']);
    expect(out.layout.road?.[0]).toBe(layout.road?.[0]);
  });
});

describe('the tap tools on a bridge square', () => {
  const eight = bridgeEight();
  const square = { col: 11, row: 11 };

  it('refuses Straight, Curve and Turn with one short reason and changes nothing', () => {
    for (const tool of ['straight', 'curve', 'rotate'] as const) {
      const out = applyTool(eight, tool, square);
      expect(out.layout).toBe(eight);
      expect(out.note).toBe(BRIDGE_SQUARE_NOTE);
    }
  });

  it('lifts the upper line with Remove and leaves the line below', () => {
    const out = applyTool(eight, 'remove', square);
    expect(out.note).toBeNull();
    expect(out.layout.pieces.filter((p) => p.col === 11 && p.row === 11).map((p) => p.id)).toEqual(['b8-low-11']);
    expect(out.layout.pieces).toHaveLength(87);
  });

  it('lifts the upper line with an Erase tap and clears both with Bulldoze', () => {
    const erased = applyTool(eight, 'erase', square);
    expect(erased.layout.pieces.filter((p) => p.col === 11 && p.row === 11).map((p) => p.id)).toEqual(['b8-low-11']);
    const cleared = applyTool(eight, 'bulldoze', square);
    expect(cleared.layout.pieces.filter((p) => p.col === 11 && p.row === 11)).toEqual([]);
  });
});

describe('the tap tools on a road-bridge square', () => {
  const eight = roadOverRoad();
  const square = { col: 6, row: 6 };

  it('Straight, Curve and Turn on the Road layer refuse with the bridge-square reason and change nothing', () => {
    for (const tool of ['straight', 'curve', 'rotate'] as const) {
      const out = applyTool(eight, tool, square, undefined, 'road');
      expect(out.layout).toBe(eight);
      expect(out.note).toBe(BRIDGE_SQUARE_NOTE);
    }
  });

  it('Remove on the Road layer lifts the upper road and leaves the road below', () => {
    const out = applyTool(eight, 'remove', square, undefined, 'road');
    expect(out.note).toBeNull();
    expect((out.layout.road ?? []).filter((p) => p.col === 6 && p.row === 6).map((p) => p.id)).toEqual(['rr-low-6']);
    expect(out.layout.road).toHaveLength(47);
  });

  it('an Erase tap on the Road layer lifts the upper road', () => {
    const out = applyTool(eight, 'erase', square, undefined, 'road');
    expect((out.layout.road ?? []).filter((p) => p.col === 6 && p.row === 6).map((p) => p.id)).toEqual(['rr-low-6']);
  });

  it('on the Track layer Turn under a raised road refuses, and Remove lifts the track and leaves the road', () => {
    const over = roadOverTrack();
    const deckSquare = { col: 11, row: 10 };
    const turned = applyTool(over, 'rotate', deckSquare);
    expect(turned.layout).toBe(over);
    expect(turned.note).toBe(BRIDGE_SQUARE_NOTE);
    const removed = applyTool(over, 'remove', deckSquare);
    expect(removed.layout.pieces.some((p) => p.id === 'rt-top-11')).toBe(false);
    expect(removed.layout.road).toBe(over.road);
  });
});

describe('the Scenery brush tool', () => {
  it('SCENERY_TOOLS is the one tool and shares no tool with the other lists', () => {
    expect(SCENERY_TOOLS).toEqual(['scenery']);
    for (const other of [TOOLS, STROKE_TOOLS, AREA_TOOLS, SLOPE_TOOLS, STATION_TOOLS]) expect(other.some((t) => SCENERY_TOOLS.includes(t))).toBe(false);
  });

  it('a tap with the brush changes nothing on either layer, on track or grass, with no note, and never falls through to Remove', () => {
    const layout = makeLayout(oval(1, 1, 2), 6, 6, [{ id: 'tree-1', kind: 'tree', col: 4, row: 4 }]);
    for (const layer of ['track', 'road'] as const) {
      for (const cell of [{ col: 1, row: 1 }, { col: 4, row: 4 }, { col: 5, row: 0 }]) {
        const out = applyTool(layout, 'scenery', cell, undefined, layer);
        expect(out.layout).toBe(layout);
        expect(out.note).toBeNull();
      }
    }
  });

  it('tapNote keeps the line the brush release left, and passes every other tool\'s note through', () => {
    const layout = makeLayout([], 6, 6);
    const out = applyTool(layout, 'scenery', { col: 1, row: 1 });
    expect(tapNote('scenery', 'Nothing new to plant here.', out)).toBe('Nothing new to plant here.');
    expect(tapNote('scenery', null, out)).toBeNull();
    expect(tapNote('slope', 'old', { layout, note: 'new' })).toBe('new');
  });
});

describe('Remove on a junction', () => {
  it('lifting the first square of the side road turns the junction back into a straight', () => {
    const road: RoadPiece[] = Array.from({ length: 14 }, (_, i) => ({ id: `m-${i}`, kind: 'straight' as const, col: i, row: 4, rotation: 0 as const }));
    let stroke: readonly { col: number; row: number }[] = [];
    for (const row of [7, 6, 5, 4]) stroke = extendStroke(stroke, { col: 6, row });
    const junction = paintStroke(makeLayout([], 14, 10, [], undefined, road), stroke, 'road').layout;
    const at = (layout: Layout, col: number, row: number): RoadPiece | undefined => (layout.road ?? []).find((r) => r.col === col && r.row === row);
    expect(at(junction, 6, 4)?.kind).toBe('tee');
    const out = applyTool(junction, 'remove', { col: 6, row: 5 }, undefined, 'road');
    expect(out.note).toBeNull();
    expect(at(out.layout, 6, 4)?.kind).toBe('straight');
    expect(at(out.layout, 6, 6)?.kind).toBe('straight');
    expect(at(out.layout, 6, 7)?.kind).toBe('straight');
  });
});

