import { describe, expect, it } from 'vitest';
import { LAYOUT_VERSION } from '../track/constants';
import { roadConnected, roadRoute, traceLoops, traceSiding } from '../track/connectivity';
import { levelCrossings } from '../track/crossings';
import { pieceCenterline, pieceLength } from '../track/geometry';
import { stationCells, stationsOf } from '../track/stations';
import type { Point2, TrackPiece } from '../track/types';
import { validateLayout } from '../track/validate';
import { LAYOUT_OFFSET as O, passingLoop, reservedZones, sampleLayout } from './sample';

const byId = new Map<string, TrackPiece>(sampleLayout.pieces.map((p) => [p.id, p]));
const close = (a: Point2, b: Point2): boolean => Math.hypot(a.x - b.x, a.z - b.z) < 1e-9;
const key = (c: { col: number; row: number }): string => `${c.col},${c.row}`;
const road = sampleLayout.road ?? [];

describe('sampleLayout', () => {
  it('passes its own checker', () => {
    expect(validateLayout(sampleLayout)).toEqual([]);
  });

  it('is a 40 × 24 board', () => {
    expect(sampleLayout.board).toEqual({ cols: 40, rows: 24 });
  });

  it('leaves open grass all round the original layout to grow into', () => {
    expect(O).toEqual({ col: 8, row: 5 });
    // The loop sits in the middle: the same free margin east and west, and north and south.
    const cols = sampleLayout.pieces.map((p) => p.col);
    const rows = sampleLayout.pieces.map((p) => p.row);
    expect(Math.min(...cols)).toBe(1 + O.col);
    expect(sampleLayout.board.cols - 1 - Math.max(...cols)).toBe(1 + O.col);
    expect(Math.min(...rows)).toBe(1 + O.row);
    expect(sampleLayout.board.rows - 1 - Math.max(...rows)).toBe(1 + O.row);
    // Nothing but the road stands in the margin.
    const inOriginal = (c: { col: number; row: number }): boolean =>
      c.col >= O.col && c.col < O.col + 24 && c.row >= O.row && c.row < O.row + 14;
    for (const item of [...sampleLayout.pieces, ...sampleLayout.scenery]) expect(inOriginal(item), item.id).toBe(true);
    const hill = sampleLayout.hill;
    expect(hill && inOriginal(hill.footprint)).toBe(true);
  });

  it('has one main loop of 64 pieces holding both turnouts, and 70 pieces in all', () => {
    const loops = traceLoops(sampleLayout);
    expect(loops).toHaveLength(1);
    expect(loops[0]).toHaveLength(64);
    expect(new Set(loops[0]).size).toBe(64);
    expect(loops[0]).toContain('t-east-n');
    expect(loops[0]).toContain('t-east-s');
    expect(sampleLayout.pieces).toHaveLength(70);
    for (const id of passingLoop.sidingIds) expect(loops[0], id).not.toContain(id);
  });

  it('is a bent loop: six curves on the main line, two more on the siding, one turning the other way', () => {
    const mainLoop = new Set(traceLoops(sampleLayout)[0]);
    const curves = sampleLayout.pieces.filter((p) => p.kind === 'curve');
    expect(curves.filter((p) => mainLoop.has(p.id))).toHaveLength(6);
    expect(curves.filter((p) => !mainLoop.has(p.id))).toHaveLength(2);
    expect(byId.get('c-jog-n')).toEqual({ id: 'c-jog-n', kind: 'curve', col: 12 + O.col, row: 8 + O.row, rotation: 1 });
  });

  it('has a passing loop in original column 21, rows 2..7, that rejoins from either turnout', () => {
    const siding = passingLoop.sidingIds.map((id) => byId.get(id) as TrackPiece);
    expect(siding.map((p) => p.col)).toEqual(Array(6).fill(21 + O.col));
    expect(siding.map((p) => p.row).sort((a, b) => a - b)).toEqual([2, 3, 4, 5, 6, 7].map((r) => r + O.row));
    expect(traceSiding(sampleLayout, 't-east-s')).toEqual({ pieceIds: [...passingLoop.sidingIds], end: 'rejoins', endId: 't-east-n' });
    const back = traceSiding(sampleLayout, 't-east-n');
    expect(back.pieceIds).toEqual([...passingLoop.sidingIds].reverse());
    expect(back.endId).toBe('t-east-s');
  });

  it('has no gap at any joint when walked in travel order', () => {
    const loop = traceLoops(sampleLayout)[0] ?? [];
    const ends = loop.map((id) => {
      const line = pieceCenterline(byId.get(id) as TrackPiece);
      return [line[0], line[line.length - 1]] as [Point2, Point2];
    });
    ends.forEach(([start, end], i) => {
      const [nextStart, nextEnd] = ends[(i + 1) % ends.length] as [Point2, Point2];
      const prev = ends[(i - 1 + ends.length) % ends.length] as [Point2, Point2];
      // Each piece shares one end with the next piece and its other end with the previous one.
      const sharesNext = [start, end].some((p) => close(p, nextStart) || close(p, nextEnd));
      const sharesPrev = [start, end].some((p) => close(p, prev[0]) || close(p, prev[1]));
      expect(sharesNext, `joint after ${loop[i] ?? '?'}`).toBe(true);
      expect(sharesPrev, `joint before ${loop[i] ?? '?'}`).toBe(true);
    });
  });

  // The main route is 58 cells of straight (two of them turnouts) and six quarter circles
  // of radius 1/2 (π/4 each); the siding adds four straights and two more quarter circles.
  it('is 58 + 3π/2 cells long on the main route and 62 + 2π counting every piece', () => {
    const mainLoop = new Set(traceLoops(sampleLayout)[0]);
    const length = (ps: TrackPiece[]): number => ps.reduce((sum, p) => sum + pieceLength(p), 0);
    expect(length(sampleLayout.pieces.filter((p) => mainLoop.has(p.id)))).toBeCloseTo(58 + (3 * Math.PI) / 2, 9);
    expect(length(sampleLayout.pieces)).toBeCloseTo(62 + 2 * Math.PI, 9);
  });

  it('has every reserved piece, each a straight, and room for a station', () => {
    for (const zone of Object.values(reservedZones)) {
      expect(zone.pieceIds.length).toBeGreaterThan(0);
      for (const id of zone.pieceIds) {
        expect(byId.get(id)?.kind, id).toBe('straight');
      }
    }
    expect(reservedZones.station.pieceIds.length).toBeGreaterThanOrEqual(6);
    expect(reservedZones.crossing.pieceIds).toEqual(['s-southeast-17']);
    expect(byId.get('s-southeast-17')?.rotation).toBe(0);
  });

  it('keeps every reserved cell clear of scenery and off the track', () => {
    const reserved = new Set(Object.values(reservedZones).flatMap((z) => z.clearCells.map(key)));
    const track = new Set(sampleLayout.pieces.map(key));
    expect(reserved.size).toBeGreaterThan(0);
    for (const item of sampleLayout.scenery) {
      expect(reserved.has(key(item)), item.id).toBe(false);
    }
    for (const cell of reserved) {
      expect(track.has(cell), cell).toBe(false);
    }
  });

  it('no scenery stands on the track, the road or a reserved cell', () => {
    const blocked = new Set([
      ...sampleLayout.pieces.map(key),
      ...road.map(key),
      ...Object.values(reservedZones).flatMap((z) => z.clearCells.map(key)),
    ]);
    expect(road.length).toBeGreaterThan(0);
    for (const item of sampleLayout.scenery) {
      expect(blocked.has(key(item)), item.id).toBe(false);
    }
  });

  it('has thirty-five trees and five buildings', () => {
    expect(sampleLayout.scenery.filter((s) => s.kind === 'tree')).toHaveLength(35);
    expect(sampleLayout.scenery.filter((s) => s.kind === 'building')).toHaveLength(5);
    expect(sampleLayout.scenery).toHaveLength(40);
  });

  it('the road is a station street, a junction and a country road: 27 pieces, 25 on the drive', () => {
    const route = roadRoute(sampleLayout);
    expect(road).toHaveLength(27);
    expect(route).toHaveLength(25);
    expect(route[0]).toBe('r-street-8');
    expect(route[route.length - 1]).toBe('r-south-18');
    expect(route).toContain('r-junction');
    expect(route).toContain('r-south-8');
    expect(route).not.toContain('r-town-18');
    const connected = roadConnected(sampleLayout);
    expect(connected).toHaveLength(27);
    expect(connected).toContain('r-town-18');
    expect(connected).toContain('r-town-19');
    for (const piece of road) {
      expect(connected.filter((id) => id === piece.id), piece.id).toHaveLength(1);
    }
    expect(road.find((p) => p.id === 'r-corner')).toBeUndefined();
    expect(road.find((p) => p.id === 'r-junction')?.kind).toBe('tee');
    // The south end leaves the board through its S port.
    const last = road.find((p) => p.id === 'r-south-18');
    expect(last).toMatchObject({ col: 17 + O.col, row: sampleLayout.board.rows - 1, kind: 'straight' });
  });

  it('puts sidewalks on the station street and the village street, and none on the country road', () => {
    for (let col = 8 + O.col; col <= 15 + O.col; col += 1) {
      const here = road.find((p) => p.col === col && p.row === 3 + O.row);
      expect(here?.sidewalks, `street at ${col}`).toBe(true);
    }
    for (const id of ['r-street-corner', 'r-junction', 'r-town-18', 'r-town-19']) {
      expect(road.find((p) => p.id === id)?.sidewalks, id).toBe(true);
    }
    for (const piece of road.filter((p) => p.id.startsWith('r-south-'))) {
      expect(piece.sidewalks, piece.id).toBeUndefined();
    }
    const crossing = road.find((p) => key(p) === key({ col: 17 + O.col, row: 8 + O.row }));
    expect(crossing?.sidewalks).toBeUndefined();
  });

  it('has exactly one level crossing, on the reserved piece', () => {
    const found = levelCrossings(sampleLayout);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ col: 17 + O.col, row: 8 + O.row, roadPieceId: 'r-south-8' });
    expect(found[0]?.trackPieceId).toBe(reservedZones.crossing.pieceIds[0]);
  });

  it('the road meets the track only at the reserved crossing', () => {
    const roadCells = new Set(road.map(key));
    const shared = sampleLayout.pieces.filter((p) => roadCells.has(key(p)));
    expect(shared.map(key)).toEqual([key({ col: 17 + O.col, row: 8 + O.row })]);
    const [track] = shared;
    expect(track?.id).toBe(reservedZones.crossing.pieceIds[0]);
    const over = road.find((p) => key(p) === key({ col: 17 + O.col, row: 8 + O.row }));
    expect(track?.kind).toBe('straight');
    expect(over?.kind).toBe('straight');
    expect(track?.rotation).toBe(0);
    expect(over?.rotation).toBe(1);
  });

  it('holds at least three trees and two buildings, inside and outside the loop', () => {
    const trees = sampleLayout.scenery.filter((s) => s.kind === 'tree');
    const buildings = sampleLayout.scenery.filter((s) => s.kind === 'building');
    expect(trees.length).toBeGreaterThanOrEqual(3);
    expect(buildings.length).toBeGreaterThanOrEqual(2);
    const inside = ({ col, row }: { col: number; row: number }): boolean => {
      const c = col - O.col;
      const r = row - O.row;
      return (c >= 2 && c <= 21 && r >= 2 && r <= 7) || (c >= 2 && c <= 11 && r >= 8 && r <= 11);
    };
    expect(sampleLayout.scenery.some(inside)).toBe(true);
    expect(sampleLayout.scenery.some((s) => !inside(s))).toBe(true);
  });

  it('has one station on the reserved north straight', () => {
    const stations = stationsOf(sampleLayout);
    expect(stations).toHaveLength(1);
    const [station] = stations;
    if (!station) return;
    expect(station.pieceIds).toEqual([...reservedZones.station.pieceIds]);
    expect(station.side).toBe('S');
    const clear = new Set(reservedZones.station.clearCells.map((c) => `${c.col},${c.row}`));
    const cells = stationCells(sampleLayout, station);
    expect(cells).toEqual(Array.from({ length: 8 }, (_, i) => ({ col: 8 + i + O.col, row: 2 + O.row })));
    for (const cell of cells) expect(clear.has(`${cell.col},${cell.row}`), `${cell.col},${cell.row}`).toBe(true);
  });

  it("keeps the station's street side free for a road", () => {
    for (let col = 8 + O.col; col <= 15 + O.col; col += 1) {
      const here = (item: { col: number; row: number }): boolean => item.col === col && item.row === 3 + O.row;
      expect(sampleLayout.pieces.some(here), `track at ${col},3`).toBe(false);
      expect(sampleLayout.scenery.some(here), `scenery at ${col},3`).toBe(false);
    }
  });

  it('has a hill over the reserved tunnel stretch', () => {
    const hill = sampleLayout.hill;
    expect(hill?.id).toBe('west-hill');
    // One value, not two copies: the hill's tunnel is the reserved zone's list.
    expect(hill?.tunnel.pieceIds).toBe(reservedZones.tunnel.pieceIds);
    expect(hill?.tunnel.pieceIds).toEqual(['s-west-5', 's-west-6', 's-west-7', 's-west-8']);
    const clear = new Set(reservedZones.tunnel.clearCells.map(key));
    const span = new Set(reservedZones.tunnel.pieceIds.map((id) => key(byId.get(id) as TrackPiece)));
    const fp = hill?.footprint ?? { col: 0, row: 0, cols: 0, rows: 0 };
    expect(fp.cols * fp.rows).toBe(12);
    const roadCells = new Set(road.map(key));
    const stationSquares = new Set(stationsOf(sampleLayout).flatMap((s) => stationCells(sampleLayout, s)).map(key));
    for (let col = fp.col; col < fp.col + fp.cols; col += 1) {
      for (let row = fp.row; row < fp.row + fp.rows; row += 1) {
        const cell = key({ col, row });
        // Every footprint cell is either kept clear for the hill or carries the tunnel itself,
        // and none of them carries the road or the station.
        expect(clear.has(cell) || span.has(cell), cell).toBe(true);
        expect(roadCells.has(cell), cell).toBe(false);
        expect(stationSquares.has(cell), cell).toBe(false);
      }
    }
    expect(validateLayout(sampleLayout)).toEqual([]);
  });

  it('carries the current layout version', () => {
    expect(sampleLayout.version).toBe(LAYOUT_VERSION);
  });
});
