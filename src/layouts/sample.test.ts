import { describe, expect, it } from 'vitest';
import { LAYOUT_VERSION } from '../track/constants';
import { carParkSquares, roadConnected, roadRoute, traceLoops, traceSiding } from '../track/connectivity';
import { levelCrossings } from '../track/crossings';
import { CAR_PARK_BAYS } from '../track/constants';
import { carParkBayCentres, pieceCenterline, pieceLength, sidewalkStrips } from '../track/geometry';
import { forecourtCells, forecourtClear, stationCells, stationsOf } from '../track/stations';
import { roadPortsOf, teeStem } from '../track/pieces';
import type { Point2, RoadPiece, TrackPiece } from '../track/types';
import { must } from '../track/testLayouts';
import { validateLayout } from '../track/validate';
import { goodsRun, LAYOUT_OFFSET as O, passingLoop, reservedZones, sampleLayout, southRise } from './sample';

const byId = new Map<string, TrackPiece>(sampleLayout.pieces.map((p) => [p.id, p]));
const close = (a: Point2, b: Point2): boolean => Math.hypot(a.x - b.x, a.z - b.z) < 1e-9;
const key = (c: { col: number; row: number }): string => `${c.col},${c.row}`;
const road = sampleLayout.road ?? [];
const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);

describe('sampleLayout', () => {
  it('passes its own checker', () => {
    expect(validateLayout(sampleLayout)).toEqual([]);
  });

  it('is a 40 × 24 board', () => {
    expect(sampleLayout.board).toEqual({ cols: 40, rows: 24 });
  });

  it('reaches almost every edge of the board with its one long loop', () => {
    expect(O).toEqual({ col: 8, row: 5 });
    const cols = sampleLayout.pieces.map((p) => p.col);
    const rows = sampleLayout.pieces.map((p) => p.row);
    expect(Math.min(...cols)).toBe(2);
    expect(Math.max(...cols)).toBe(38);
    expect(Math.min(...rows)).toBe(1);
    expect(Math.max(...rows)).toBe(22);
    // Only the road stands outside the track's bounds.
    const within = (c: { col: number; row: number }): boolean => c.col >= 2 && c.col <= 38 && c.row >= 1 && c.row <= 22;
    for (const piece of sampleLayout.pieces) expect(within(piece), piece.id).toBe(true);
    expect(road.some((p) => !within(p))).toBe(true);
    const hill = sampleLayout.hill;
    expect(hill && within(hill.footprint)).toBe(true);
  });

  it('has one main loop of 114 pieces holding both turnouts, and 120 pieces in all', () => {
    const loops = traceLoops(sampleLayout);
    expect(loops).toHaveLength(1);
    expect(loops[0]).toHaveLength(114);
    expect(new Set(loops[0]).size).toBe(114);
    expect(loops[0]).toContain('t-east-n');
    expect(loops[0]).toContain('t-east-s');
    expect(sampleLayout.pieces).toHaveLength(120);
    for (const id of passingLoop.sidingIds) expect(loops[0], id).not.toContain(id);
  });

  it('is a bent loop: twelve curves on the main line, two more on the siding, one turning the other way', () => {
    const mainLoop = new Set(traceLoops(sampleLayout)[0]);
    const curves = sampleLayout.pieces.filter((p) => p.kind === 'curve');
    expect(curves.filter((p) => mainLoop.has(p.id))).toHaveLength(12);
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

  // The main route is 100 cells of straight (two of them turnouts) and twelve quarter circles
  // of radius 1/2 (π/4 each); the siding adds four straights and two more quarter circles.
  it('is 102 + 3π cells long on the main route and 106 + 7π/2 counting every piece', () => {
    const mainLoop = new Set(traceLoops(sampleLayout)[0]);
    const length = (ps: TrackPiece[]): number => ps.reduce((sum, p) => sum + pieceLength(p), 0);
    expect(length(sampleLayout.pieces.filter((p) => mainLoop.has(p.id)))).toBeCloseTo(102 + 3 * Math.PI, 9);
    expect(length(sampleLayout.pieces)).toBeCloseTo(106 + (7 * Math.PI) / 2, 9);
  });

  it('has every reserved piece, each a straight, and room for a station', () => {
    for (const zone of Object.values(reservedZones)) {
      expect(zone.pieceIds.length).toBeGreaterThan(0);
      for (const id of zone.pieceIds) {
        expect(byId.get(id)?.kind, id).toBe('straight');
      }
    }
    expect(reservedZones.station.pieceIds.length).toBeGreaterThanOrEqual(6);
    expect(reservedZones.crossing.pieceIds).toEqual(['s-southeast-17', 's-north-7']);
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
      ...stationsOf(sampleLayout).flatMap((st) => [...stationCells(sampleLayout, st), ...forecourtCells(sampleLayout, st)]).map(key),
      ...Object.values(reservedZones).flatMap((z) => z.clearCells.map(key)),
    ]);
    expect(road.length).toBeGreaterThan(0);
    for (const item of sampleLayout.scenery) {
      expect(blocked.has(key(item)), item.id).toBe(false);
    }
  });

  it('dresses the back street with seven fences and three lamp posts', () => {
    const furniture = sampleLayout.furniture ?? [];
    expect(furniture).toHaveLength(10);
    expect(furniture.filter((f) => f.kind === 'fence')).toHaveLength(7);
    expect(furniture.filter((f) => f.kind === 'lamp')).toHaveLength(3);
    const square = (item: { col: number; row: number }) => `${item.col},${item.row}`;
    const houses = ['building-4', 'building-10', 'building-11', 'building-12', 'building-13'].map((id) => square(must(sampleLayout.scenery.find((s) => s.id === id))));
    const pavements = ['r-block-w', 'r-block-e', 'r-town-18'].map((id) => must(sampleLayout.road?.find((p) => p.id === id)));
    for (const pavement of pavements) expect(pavement.sidewalks).toBe(true);
    const pavementSquares = pavements.map(square);
    for (const fence of furniture.filter((f) => f.kind === 'fence')) expect(houses).toContain(square(fence));
    for (const lamp of furniture.filter((f) => f.kind === 'lamp')) expect(pavementSquares).toContain(square(lamp));
    expect(new Set(furniture.map((f) => `${f.col},${f.row},${f.side}`)).size).toBe(10);
    for (const item of furniture) {
      expect(item.col).toBeGreaterThanOrEqual(17 + O.col);
      expect(item.col).toBeLessThanOrEqual(20 + O.col);
      expect(item.row).toBeGreaterThanOrEqual(1 + O.row);
      expect(item.row).toBeLessThanOrEqual(4 + O.row);
    }
  });

  it('has forty-six trees and thirteen buildings', () => {
    expect(sampleLayout.scenery.filter((s) => s.kind === 'tree')).toHaveLength(46);
    expect(sampleLayout.scenery.filter((s) => s.kind === 'building')).toHaveLength(13);
    expect(sampleLayout.scenery).toHaveLength(59);
  });

  it('the road is a station street, a junction, a country road and a west leg run on to the north edge, and a back street and a station lane: 66 pieces, 55 on the drive', () => {
    const route = roadRoute(sampleLayout);
    expect(road).toHaveLength(66);
    expect(route).toHaveLength(55);
    expect(route[0]).toBe('r-north-0');
    expect(route[route.length - 1]).toBe('r-west-0');
    expect(route).toContain('r-junction');
    for (const id of ['r-north-6', 'r-north-corner', 'r-street-8', 'r-south-8', 'r-west-20', 'r-west-2']) expect(route).toContain(id);
    const connected = roadConnected(sampleLayout);
    for (const id of ['r-town-18', 'r-town-19', 'r-block-w', 'r-block-e', 'r-block-nw', 'r-block-ne']) {
      expect(route, id).not.toContain(id);
      expect(connected, id).toContain(id);
    }
    expect(connected).toHaveLength(road.length);
    expect(connected).toContain('r-town-18');
    expect(connected).toContain('r-town-19');
    for (const piece of road) {
      expect(connected.filter((id) => id === piece.id), piece.id).toHaveLength(1);
    }
    expect(road.find((p) => p.id === 'r-corner')).toBeUndefined();
    expect(road.find((p) => p.id === 'r-junction')?.kind).toBe('tee');
    // The west end leaves the board through its W port.
    expect(road.find((p) => p.id === 'r-west-0')).toMatchObject({ col: 0, row: 19, kind: 'straight' });
  });

  it('has a lane off the north leg into the wood ending in a station car park', () => {
    const at = (id: string) => road.find((p) => p.id === id);
    expect(at('r-north-7')).toMatchObject({ kind: 'tee', col: 15, row: 7, rotation: 1 });
    expect(at('r-lane-14')).toMatchObject({ kind: 'straight', col: 14, row: 7, rotation: 0 });
    expect(at('r-lane-corner')).toMatchObject({ kind: 'curve', col: 13, row: 7, rotation: 1 });
    expect(at('r-lane-13')).toMatchObject({ kind: 'straight', col: 13, row: 8, rotation: 1 });
    const park = at('r-car-park');
    expect(park).toMatchObject({ kind: 'car-park', col: 13, row: 9, rotation: 1 });
    expect(roadPortsOf(park as RoadPiece)).toEqual(['N']);
    const annex = at('r-car-park-east');
    expect(annex).toMatchObject({ kind: 'car-park-annex', col: 14, row: 9, rotation: 1 });
    expect(roadPortsOf(annex as RoadPiece)).toEqual([]);
    const scenery = (col: number, row: number) => sampleLayout.scenery.find((s) => s.col === col && s.row === row);
    expect(scenery(13, 8)).toBeUndefined();
    expect(scenery(13, 9)).toBeUndefined();
    expect(scenery(14, 9)).toBeUndefined();
    expect(sampleLayout.scenery.filter((s) => s.kind === 'tree')).toHaveLength(46);
    for (const [col, row] of [[12, 8], [12, 9], [12, 10], [13, 10]] as const) expect(scenery(col, row)?.kind, `${col},${row}`).toBe('tree');
    const route = roadRoute(sampleLayout);
    for (const id of ['r-north-6', 'r-north-7', 'r-north-corner']) expect(route).toContain(id);
    const lane = ['r-lane-14', 'r-lane-corner', 'r-lane-13', 'r-car-park', 'r-car-park-east'];
    const connected = roadConnected(sampleLayout);
    for (const id of lane) {
      expect(route, id).not.toContain(id);
      expect(connected, id).toContain(id);
    }
    expect(connected).toHaveLength(road.length);
    expect(road.length - route.length).toBe(11);
    const squares = carParkSquares(sampleLayout, 'r-car-park');
    expect(squares.map((p) => p.id)).toEqual(['r-car-park', 'r-car-park-east']);
    expect(carParkSquares(sampleLayout, 'r-car-park-east').map((p) => p.id).sort()).toEqual(['r-car-park', 'r-car-park-east']);
    expect(carParkSquares(sampleLayout, 'r-lane-13')).toEqual([]);
    const bays = squares.flatMap(carParkBayCentres);
    expect(bays).toHaveLength(2 * CAR_PARK_BAYS);
    for (const bay of bays) {
      expect(bay.x).toBeGreaterThanOrEqual(13);
      expect(bay.x).toBeLessThanOrEqual(15);
      expect(bay.z).toBeGreaterThanOrEqual(9.5);
      expect(bay.z).toBeLessThanOrEqual(10);
    }
    expect(validateLayout(sampleLayout)).toEqual([]);
  });

  it('has a second street block north of the village street', () => {
    const at = (id: string) => road.find((p) => p.id === id);
    expect(at('r-town-18')).toMatchObject({ kind: 'tee', col: 18 + O.col, row: 4 + O.row, rotation: 2 });
    expect(at('r-town-19')).toMatchObject({ kind: 'tee', col: 19 + O.col, row: 4 + O.row, rotation: 2 });
    expect(at('r-block-w')).toMatchObject({ kind: 'straight', col: 18 + O.col, row: 3 + O.row, rotation: 1 });
    expect(at('r-block-e')).toMatchObject({ kind: 'straight', col: 19 + O.col, row: 3 + O.row, rotation: 1 });
    expect(at('r-block-nw')).toMatchObject({ kind: 'curve', col: 18 + O.col, row: 2 + O.row, rotation: 1 });
    expect(at('r-block-ne')).toMatchObject({ kind: 'curve', col: 19 + O.col, row: 2 + O.row, rotation: 2 });
    for (const id of ['r-town-18', 'r-town-19', 'r-block-w', 'r-block-e', 'r-block-nw', 'r-block-ne']) {
      expect(at(id)?.sidewalks, id).toBe(true);
    }
    const loopSquares = new Set([18, 19].flatMap((c) => [2, 3].map((r) => key({ col: c + O.col, row: r + O.row }))));
    expect(sampleLayout.pieces.filter((p) => loopSquares.has(key(p)))).toEqual([]);
    const buildings = sampleLayout.scenery.filter((s) => s.kind === 'building');
    expect(buildings.find((b) => b.id === 'building-4')).toMatchObject({ col: 20 + O.col, row: 3 + O.row });
    expect(buildings.find((b) => b.col === 18 + O.col && b.row === 3 + O.row)).toBeUndefined();
  });

  it('the north street leaves the board through its north port, with a pavement from the corner up to the crossing', () => {
    expect(road.find((p) => p.id === 'r-north-0')).toMatchObject({ col: 15, row: 0, kind: 'straight', rotation: 1 });
    expect(road.find((p) => p.id === 'r-north-corner')?.sidewalks).toBe(true);
    expect(road.find((p) => p.id === 'r-north-7')?.sidewalks).toBe(true);
    for (let row = 0; row <= 6; row += 1) {
      expect(road.find((p) => p.id === `r-north-${row}`)?.sidewalks, `r-north-${row}`).toBeUndefined();
    }
    for (const id of ['r-lane-14', 'r-lane-corner', 'r-lane-13', 'r-car-park', 'r-car-park-east']) {
      expect(road.find((p) => p.id === id)?.sidewalks, id).toBeUndefined();
    }
  });

  it("the north-leg pavement stops at the crossing square's edge, clear of the track", () => {
    const tee = road.find((p) => p.id === 'r-north-7') as RoadPiece;
    const strips = sidewalkStrips(tee);
    expect(strips).toHaveLength(5);
    expect(teeStem(tee)).toBe('W');
    const points = strips.flat(2);
    for (const p of points) {
      expect(p.x).toBeGreaterThanOrEqual(15 - 1e-9);
      expect(p.x).toBeLessThanOrEqual(16 + 1e-9);
      expect(p.z).toBeGreaterThanOrEqual(7 - 1e-9);
      expect(p.z).toBeLessThanOrEqual(8 + 1e-9);
    }
    expect(Math.min(...points.map((p) => p.z))).toBeCloseTo(7, 9);
    expect(Math.max(...points.map((p) => p.z))).toBeCloseTo(8, 9);
    expect(road.find((p) => p.id === 'r-north-6')?.sidewalks).toBeUndefined();
  });

  it('puts sidewalks on the station street and the village street, and none on the country road', () => {
    for (let col = 8 + O.col; col <= 15 + O.col; col += 1) {
      const here = road.find((p) => p.col === col && p.row === 3 + O.row);
      expect(here?.sidewalks, `street at ${col}`).toBe(true);
    }
    for (const id of ['r-street-corner', 'r-junction', 'r-town-18', 'r-town-19']) {
      expect(road.find((p) => p.id === id)?.sidewalks, id).toBe(true);
    }
    for (const piece of road.filter((p) => p.id.startsWith('r-south-') || p.id.startsWith('r-west-'))) {
      expect(piece.sidewalks, piece.id).toBeUndefined();
    }
    const crossing = road.find((p) => key(p) === key({ col: 17 + O.col, row: 8 + O.row }));
    expect(crossing?.sidewalks).toBeUndefined();
  });

  it('has four level crossings, each a straight road over a straight track at right angles', () => {
    const found = levelCrossings(sampleLayout);
    expect(found).toEqual([
      { id: 'crossing-r-north-6', col: 15, row: 6, trackPieceId: 's-north-7', roadPieceId: 'r-north-6' },
      { id: 'crossing-r-south-8', col: 25, row: 13, trackPieceId: 's-southeast-17', roadPieceId: 'r-south-8' },
      { id: 'crossing-r-west-20', col: 20, row: 19, trackPieceId: 's-jog-14', roadPieceId: 'r-west-20' },
      { id: 'crossing-r-west-2', col: 2, row: 19, trackPieceId: 's-far-west-19', roadPieceId: 'r-west-2' },
    ]);
    expect(found.slice(0, 2).map((c) => c.trackPieceId).sort()).toEqual([...reservedZones.crossing.pieceIds].sort());
    // The only squares track and road share are those four, each straight over straight, turned a quarter.
    const roadCells = new Map(road.map((p) => [key(p), p]));
    const shared = sampleLayout.pieces.filter((p) => roadCells.has(key(p)));
    expect(shared.map(key)).toEqual(['15,6', '25,13', '20,19', '2,19']);
    for (const track of shared) {
      const over = roadCells.get(key(track));
      expect(track.kind).toBe('straight');
      expect(over?.kind).toBe('straight');
      expect(((track.rotation - (over?.rotation ?? 0)) % 2 + 2) % 2).toBe(1);
    }
  });

  it('holds trees and buildings, inside and outside the loop', () => {
    const trees = sampleLayout.scenery.filter((s) => s.kind === 'tree');
    const buildings = sampleLayout.scenery.filter((s) => s.kind === 'building');
    expect(trees.length).toBeGreaterThanOrEqual(3);
    expect(buildings.length).toBeGreaterThanOrEqual(2);
    const within = (c: number, r: number, c0: number, c1: number, r0: number, r1: number): boolean => c >= c0 && c <= c1 && r >= r0 && r <= r1;
    const inside = ({ col, row }: { col: number; row: number }): boolean =>
      within(col, row, 10, 29, 7, 13) || within(col, row, 26, 37, 2, 5) || within(col, row, 10, 19, 14, 21) || within(col, row, 3, 9, 15, 21);
    expect(sampleLayout.scenery.some(inside)).toBe(true);
    expect(sampleLayout.scenery.some((s) => !inside(s))).toBe(true);
  });

  it('has four stations with distinct names, Northfield first', () => {
    const stations = stationsOf(sampleLayout);
    expect(stations.map((s) => s.id)).toEqual(['station-1', 'station-2', 'station-3', 'station-4']);
    expect(stations.map((s) => s.name)).toEqual(['Northfield', 'Eastgate', 'Southmoor', 'Goods Yard']);
    const [north, east, south, yard] = stations;
    if (!north || !east || !south || !yard) return;
    expect(north.pieceIds).toEqual([...reservedZones.station.pieceIds]);
    expect(north.side).toBe('S');
    expect(stationCells(sampleLayout, north)).toEqual(Array.from({ length: 8 }, (_, i) => ({ col: 8 + i + O.col, row: 2 + O.row })));
    expect(stationCells(sampleLayout, east)).toEqual(range(28, 35).map((col) => ({ col, row: 2 })));
    expect(stationCells(sampleLayout, south)).toEqual(range(6, 13).map((col) => ({ col, row: 21 })));
    expect(stationCells(sampleLayout, yard)).toEqual(range(3, 6).map((col) => ({ col, row: 13 })));
    expect(yard.side).toBe('N');
    const zones = [reservedZones.station, reservedZones.stationEast, reservedZones.stationSouth, reservedZones.yard];
    stations.forEach((station, i) => {
      const clear = new Set((zones[i]?.clearCells ?? []).map(key));
      expect(station.pieceIds).toEqual([...(zones[i]?.pieceIds ?? [])]);
      // Northfield's forecourt is the station street, so only its platform is held in its zone.
      const owned = i === 0 ? stationCells(sampleLayout, station) : [...stationCells(sampleLayout, station), ...forecourtCells(sampleLayout, station)];
      for (const cell of owned) {
        expect(clear.has(key(cell)), `${station.id} ${key(cell)}`).toBe(true);
      }
      expect(forecourtClear(sampleLayout, station), station.id).toBe(true);
    });
  });

  it('names three distinct existing stations for the goods run, never Southmoor', () => {
    const ids = stationsOf(sampleLayout).map((s) => s.id);
    expect(goodsRun.stopIds).toHaveLength(3);
    expect(new Set(goodsRun.stopIds).size).toBe(3);
    for (const id of goodsRun.stopIds) expect(ids).toContain(id);
    expect(goodsRun.stopIds).toContain(goodsRun.yardId);
    expect(goodsRun.stopIds).not.toContain('station-3');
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

describe('the south rise', () => {
  const ends = (id: string): [number, number] => {
    const piece = must(byId.get(id));
    return [piece.level ?? 0, (piece.level ?? 0) + (piece.rise ?? 0)];
  };

  it('is the six straights east of Southmoor, west to east, with end heights 0-1 1-2 2-3 3-2 2-1 1-0', () => {
    expect(southRise.pieceIds).toEqual(range(14, 19).map((n) => `s-south-${n}`));
    expect(southRise.pieceIds.map(ends)).toEqual([[0, 1], [1, 2], [2, 3], [3, 2], [2, 1], [1, 0]]);
    for (const id of southRise.pieceIds) expect(must(byId.get(id)).kind).toBe('straight');
  });

  it('leaves every other piece flat, and the hump out of every reserved zone', () => {
    const hump = new Set(southRise.pieceIds);
    for (const piece of sampleLayout.pieces) {
      if (hump.has(piece.id)) continue;
      expect('level' in piece || 'rise' in piece).toBe(false);
    }
    for (const zone of Object.values(reservedZones)) {
      const ids = (zone as { pieceIds?: readonly string[] }).pieceIds ?? [];
      for (const id of ids) expect(hump.has(id)).toBe(false);
    }
  });

  it('keeps the map valid, the platforms flat and the stations in place', () => {
    expect(validateLayout(sampleLayout)).toEqual([]);
    for (const station of stationsOf(sampleLayout)) {
      for (const id of station.pieceIds) expect(ends(id)).toEqual([0, 0]);
    }
  });
});
