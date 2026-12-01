import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { traceLoops } from '../track/connectivity';
import { makeLayout, oval } from '../track/testLayouts';
import type { Layout, TrackPiece } from '../track/types';
import { applyTool, canLeaveEditing, checkLayout, describeProblems, nextId, TOOLS } from './edit';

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

/** A straight of the main loop that no station, the tunnel or a turnout leans on, and whose loss leaves exactly two loose ends. */
function plainPiece(): TrackPiece {
  const leaned = new Set<string>([...(sampleLayout.structures ?? []).flatMap((s) => s.pieceIds), ...(sampleLayout.hill?.tunnel.pieceIds ?? [])]);
  const mainLoop = new Set(traceLoops(sampleLayout)[0]);
  const found = sampleLayout.pieces.find((p) => {
    if (p.kind !== 'straight' || leaned.has(p.id) || !mainLoop.has(p.id)) return false;
    const loose = checkLayout(without(p.id)).issues.filter((i) => i.code === 'dangling-port');
    return loose.length === 2;
  });
  if (!found) throw new Error('no plain straight on the sample\'s main loop');
  return found;
}

describe('TOOLS', () => {
  it('lists the six tools in key order', () => {
    expect(TOOLS).toEqual(['straight', 'curve', 'tree', 'building', 'rotate', 'remove']);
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
    expect(result.note).toBe("The road can't be edited yet.");
  });

  it('leaves a turnout alone', () => {
    const turnout = sampleLayout.pieces.find((p) => p.kind.startsWith('turnout'));
    if (!turnout) throw new Error('the sample has turnouts');
    for (const tool of TOOLS) {
      const result = applyTool(sampleLayout, tool, { col: turnout.col, row: turnout.row });
      expect(result.layout).toBe(sampleLayout);
      expect(result.note).toMatch(/Turnouts/);
    }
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
  it('finds the shipped map clean and a single closed loop', () => {
    const check = checkLayout(sampleLayout);
    expect(check.issues).toEqual([]);
    expect(check.singleLoop).toBe(true);
    expect(canLeaveEditing(check)).toBe(true);
    expect(describeProblems(check)).toBe('');
  });

  it('gives two loose ends for a removed loop piece, and refuses to leave', () => {
    const check = checkLayout(without(plainPiece().id));
    expect(check.issues.filter((i) => i.code === 'dangling-port')).toHaveLength(2);
    expect(check.singleLoop).toBe(false);
    expect(canLeaveEditing(check)).toBe(false);
    const lines = describeProblems(check).split('\n');
    expect(lines[0]).toBe(`${check.issues.length + 1} problems:`);
    expect(lines).toHaveLength(check.issues.length + 2);
    expect(lines.at(-1)).toMatch(/not one closed loop/);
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

  it('refuses two separate rings and an empty board, though the checker is content', () => {
    const rings = makeLayout([...oval(0, 0, 1, 'a'), ...oval(0, 4, 1, 'b')], 6, 8);
    expect(checkLayout(rings).issues).toEqual([]);
    expect(canLeaveEditing(checkLayout(rings))).toBe(false);
    expect(describeProblems(checkLayout(rings))).toBe('1 problem:\n- The track is not one closed loop, so the train has nowhere to run.');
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
