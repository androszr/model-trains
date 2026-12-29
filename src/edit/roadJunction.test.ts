import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { roadConnected, roadRoute } from '../track/connectivity';
import type { Cell } from '../track/geometry';
import { headingStep, roadPortsOf } from '../track/pieces';
import { buildRoadPath } from '../track/roadPath';
import { makeLayout } from '../track/testLayouts';
import type { Heading, Layout, RoadPiece } from '../track/types';
import { checkLayout } from './edit';
import { eraseStroke, extendStroke } from './paint';
import { describeStrokePreview, previewPaintStroke } from './strokePreview';

function walk(start: Cell, moves: string): readonly Cell[] {
  let stroke: readonly Cell[] = extendStroke([], start);
  let { col, row } = start;
  for (const move of moves) {
    const { dcol, drow } = headingStep(move as Heading);
    col += dcol;
    row += drow;
    stroke = extendStroke(stroke, { col, row });
  }
  return stroke;
}

/** A 14 x 10 board with a straight road along row 4, both ends off the board edge. */
function mainRoad(): Layout {
  const road: RoadPiece[] = Array.from({ length: 14 }, (_, i) => ({ id: `m-${i}`, kind: 'straight' as const, col: i, row: 4, rotation: 0 as const }));
  return makeLayout([], 14, 10, [], undefined, road);
}

const roadAt = (layout: Layout, col: number, row: number): RoadPiece | undefined => (layout.road ?? []).find((r) => r.col === col && r.row === row);
const ports = (piece: RoadPiece | undefined): string[] => (piece ? [...roadPortsOf(piece)].sort() : []);
const junction = (): Layout => previewPaintStroke(mainRoad(), walk({ col: 6, row: 7 }, 'NNN'), 'road').result.layout;
const side = [{ col: 6, row: 5 }, { col: 6, row: 6 }, { col: 6, row: 7 }];

describe('a road junction made and taken away', () => {
  it('a Paint drag from open grass into the side of a straight road makes a tee with no problems', () => {
    const preview = previewPaintStroke(mainRoad(), walk({ col: 6, row: 7 }, 'NNN'), 'road');
    expect(preview.refused).toEqual([]);
    expect(ports(roadAt(preview.result.layout, 6, 4))).toEqual(['E', 'S', 'W']);
    expect(roadAt(preview.result.layout, 6, 4)?.kind).toBe('tee');
    expect(preview.ghost.road?.some((r) => r.kind === 'tee')).toBe(true);
    expect(describeStrokePreview(preview)).toBe('Laying 4 pieces.');
    expect(checkLayout(preview.result.layout).issues).toEqual([]);
    expect(roadConnected(preview.result.layout)).toHaveLength(17);
  });

  it('erasing the side road turns the junction back into plain straight road with no problems', () => {
    const erased = eraseStroke(junction(), side, 'road').layout;
    const piece = roadAt(erased, 6, 4);
    expect(piece?.kind).toBe('straight');
    expect(ports(piece)).toEqual(['E', 'W']);
    expect(erased.road).toHaveLength(14);
    expect(checkLayout(erased).issues).toEqual([]);
  });

  it('erasing only the first square of the side road also heals it, and the rest is listed as cut off', () => {
    const erased = eraseStroke(junction(), [{ col: 6, row: 5 }], 'road').layout;
    expect(roadAt(erased, 6, 4)?.kind).toBe('straight');
    expect(checkLayout(erased).issues.map((i) => i.code)).toEqual(['road-disconnected', 'road-disconnected']);
  });

  it('a junction off a straight leaves the shipped map\'s drive on the same squares and as long', () => {
    const squares = (layout: Layout): string[] => roadRoute(layout).map((id) => {
      const piece = (layout.road ?? []).find((r) => r.id === id);
      return `${piece?.col},${piece?.row}`;
    });
    const sideSteps: Array<[Heading, string]> = [['N', 'S'], ['S', 'N'], ['W', 'E'], ['E', 'W']];
    let found: Layout | undefined;
    search: for (const id of roadRoute(sampleLayout)) {
      const piece = (sampleLayout.road ?? []).find((r) => r.id === id);
      if (!piece || piece.kind !== 'straight') continue;
      for (const [away, towards] of sideSteps) {
        const { dcol, drow } = headingStep(away);
        const start = { col: piece.col + dcol * 3, row: piece.row + drow * 3 };
        const preview = previewPaintStroke(sampleLayout, walk(start, towards.repeat(3)), 'road');
        if (preview.refused.length > 0) continue;
        if (roadAt(preview.result.layout, piece.col, piece.row)?.kind !== 'tee') continue;
        if (checkLayout(preview.result.layout).issues.length > 0) continue;
        found = preview.result.layout;
        break search;
      }
    }
    expect(found).toBeDefined();
    const after = found as Layout;
    expect(roadRoute(after).length).toBe(roadRoute(sampleLayout).length);
    expect(squares(after)).toEqual(squares(sampleLayout));
    const pathBefore = buildRoadPath(sampleLayout);
    const pathAfter = buildRoadPath(after);
    expect(pathAfter?.length).toBeCloseTo(pathBefore?.length ?? -1);
  });

  it('a branch with room for ramps rises onto a bridge over a second road in the same drag', () => {
    // One road: along row 1, down column 13 and back west along row 8, so the bridge's two roads are one network.
    const along = (row: number, tag: string, count: number): RoadPiece[] => Array.from({ length: count }, (_, i) => ({ id: `${tag}-${i}`, kind: 'straight' as const, col: i, row, rotation: 0 as const }));
    const down: RoadPiece[] = Array.from({ length: 6 }, (_, i) => ({ id: `c-${i}`, kind: 'straight' as const, col: 13, row: 2 + i, rotation: 1 as const }));
    const corners: RoadPiece[] = [{ id: 'k-1', kind: 'curve', col: 13, row: 1, rotation: 2 }, { id: 'k-2', kind: 'curve', col: 13, row: 8, rotation: 3 }];
    const start = makeLayout([], 14, 17, [], undefined, [...along(1, 'a', 13), ...down, ...corners, ...along(8, 'b', 13)]);
    const result = previewPaintStroke(start, walk({ col: 6, row: 1 }, 'S'.repeat(14)), 'road').result.layout;
    expect(roadAt(result, 6, 1)?.kind).toBe('tee');
    const deck = (result.road ?? []).filter((r) => r.col === 6 && r.row === 8).find((r) => r.rotation === 1);
    expect(deck?.level === undefined ? undefined : [deck.level, (deck.level ?? 0) + (deck.rise ?? 0)]).toEqual([5, 5]);
    expect(checkLayout(result).issues).toEqual([]);
  });
});
