/**
 * Bridges: a raised track or road straight carried over a piece of track or over a road,
 * both on one square. Nothing is stored: a bridge is two pieces on one square the stored
 * shape already holds, and this module finds them and judges them. Pure and renderer-free;
 * read defensively, because the checker runs it on layouts it distrusts.
 */
import { CLEARANCE_OVER_ROAD, CLEARANCE_OVER_TRACK } from './constants';
import { endLevels, gradeIssues, isRaised, pieceLevel, pieceRise, roadGradeIssues, stepProblem } from './grade';
import { cellKey, crossAtRightAngles, isPieceKind, isRoadKind, isRotation } from './pieces';
import type { Layout, LayoutIssue, RoadPiece, TrackPiece } from './types';

/** What a bridge deck is carried over. */
export type BridgeUnder = 'track' | 'road';

/** A bridge found in a layout; derived, never stored. */
export interface Bridge {
  readonly col: number;
  readonly row: number;
  readonly deckLayer: 'track' | 'road';
  readonly deckId: string;
  readonly underLayer: BridgeUnder;
  readonly underId: string;
}

/** The steps a deck must stand over what is underneath: ten over track, five over a road. */
export function clearanceOver(layer: BridgeUnder): number {
  return layer === 'road' ? CLEARANCE_OVER_ROAD : CLEARANCE_OVER_TRACK;
}

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readableTrack(layout: Layout): TrackPiece[] {
  const list = (layout as { pieces?: unknown } | null)?.pieces;
  if (!Array.isArray(list)) return [];
  return list.filter(
    (p): p is TrackPiece =>
      isRecord(p) && isPieceKind(p.kind) && isRotation(p.rotation) && Number.isInteger(p.col) && Number.isInteger(p.row) && stepProblem(p) === null,
  );
}

function readableRoad(layout: Layout): RoadPiece[] {
  const list = (layout as { road?: unknown } | null)?.road;
  if (!Array.isArray(list)) return [];
  return list.filter(
    (p): p is RoadPiece =>
      isRecord(p) && isRoadKind(p.kind) && isRotation(p.rotation) && Number.isInteger(p.col) && Number.isInteger(p.row) && stepProblem(p) === null,
  );
}

function bySquare<T extends { col: number; row: number }>(pieces: readonly T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const piece of pieces) {
    const key = cellKey(piece.col, piece.row);
    const list = map.get(key);
    if (list) list.push(piece);
    else map.set(key, [piece]);
  }
  return map;
}

function topOf(piece: TrackPiece | RoadPiece): number {
  const [a, b] = endLevels(piece);
  return Math.max(a, b);
}

/** A deck standing over what is under it on one square. */
interface Cover {
  readonly deck: TrackPiece | RoadPiece;
  readonly deckLayer: 'track' | 'road';
  readonly under: TrackPiece | RoadPiece;
  readonly layer: BridgeUnder;
}

/** Every raised track straight standing over a lower readable track or road piece, in layout order. */
function trackCovers(layout: Layout): Cover[] {
  const track = readableTrack(layout);
  const road = bySquare(readableRoad(layout));
  const squares = bySquare(track);
  const found: Cover[] = [];
  for (const deck of track) {
    if (deck.kind !== 'straight' || !isRaised(deck)) continue;
    const key = cellKey(deck.col, deck.row);
    const other = (squares.get(key) ?? []).find((p) => p !== deck && topOf(p) < topOf(deck));
    if (other) {
      found.push({ deck, deckLayer: 'track', under: other, layer: 'track' });
      continue;
    }
    const beneath = (road.get(key) ?? []).find((p) => topOf(p) < topOf(deck));
    if (beneath) found.push({ deck, deckLayer: 'track', under: beneath, layer: 'road' });
  }
  return found;
}

/** Every raised road straight standing over a lower readable track or road piece, in layout order. */
function roadCovers(layout: Layout): Cover[] {
  const road = readableRoad(layout);
  const roads = bySquare(road);
  const squares = bySquare(readableTrack(layout));
  const found: Cover[] = [];
  for (const deck of road) {
    if (deck.kind !== 'straight' || !isRaised(deck)) continue;
    const key = cellKey(deck.col, deck.row);
    const track = (squares.get(key) ?? []).find((p) => topOf(p) < topOf(deck));
    if (track) {
      found.push({ deck, deckLayer: 'road', under: track, layer: 'track' });
      continue;
    }
    const other = (roads.get(key) ?? []).find((p) => p !== deck && topOf(p) < topOf(deck));
    if (other) found.push({ deck, deckLayer: 'road', under: other, layer: 'road' });
  }
  return found;
}

/** The ids of every raised track straight standing over another piece, even one still too low: what the drawing shows as a bridge. */
export function bridgeDeckIds(layout: Layout): Set<string> {
  return new Set(trackCovers(layout).map((c) => c.deck.id));
}

/** The ids of every raised road straight standing over a lower track or road piece, even one still too low. */
export function roadBridgeDeckIds(layout: Layout): Set<string> {
  return new Set(roadCovers(layout).map((c) => c.deck.id));
}

/** One finding of the bridge rules, with the layer of the piece it names. */
interface Finding {
  readonly layer: 'track' | 'road';
  readonly issue: LayoutIssue;
}

/** The bridges that pass the checker: track decks in `layout.pieces` order, then road decks in `layout.road` order. */
export function bridgesOf(layout: Layout): Bridge[] {
  const bad = new Set<string>();
  for (const issue of gradeIssues(layout)) if (issue.id !== undefined) bad.add(`track:${issue.id}`);
  for (const issue of roadGradeIssues(layout)) if (issue.id !== undefined) bad.add(`road:${issue.id}`);
  for (const finding of findings(layout)) if (finding.issue.id !== undefined) bad.add(`${finding.layer}:${finding.issue.id}`);
  return [...trackCovers(layout), ...roadCovers(layout)]
    .filter((c) => !bad.has(`${c.deckLayer}:${c.deck.id}`) && !bad.has(`${c.layer}:${c.under.id}`))
    .map((c) => ({ col: c.deck.col, row: c.deck.row, deckLayer: c.deckLayer, deckId: c.deck.id, underLayer: c.layer, underId: c.under.id }));
}

/**
 * The bridge rules, one `'bridge'` issue each: two lines crossing at the same height, a
 * deck that slopes, a deck too low. Anything under a raised deck is `grade-piece` (reported by
 * the grade rules) and a piece with an unreadable height is `grade-step`, so each mistake is
 * reported once. Every issue carries the deck's (or the later piece's) id.
 */
export function bridgeIssues(layout: Layout): LayoutIssue[] {
  return findings(layout).map((f) => f.issue);
}

function sameHeight(layer: 'track' | 'road', id: string, message: string): Finding {
  return { layer, issue: { code: 'bridge', id, message } };
}

function findings(layout: Layout): Finding[] {
  const found: Finding[] = [];
  const track = readableTrack(layout);
  const squares = bySquare(track);
  const road = bySquare(readableRoad(layout));

  for (const [key, here] of squares) {
    const roadHere = road.get(key) ?? [];
    if (here.length === 2) {
      const [first, second] = here as [TrackPiece, TrackPiece];
      if (!crossAtRightAngles(first, second)) continue;
      const topFirst = topOf(first);
      const topSecond = topOf(second);
      if (topFirst === topSecond) {
        found.push(
          sameHeight(
            'track',
            second.id,
            `Track pieces "${first.id}" and "${second.id}" cross on one square at the same height: raise one at least ${CLEARANCE_OVER_TRACK} steps with Slope to carry it over on a bridge.`,
          ),
        );
        continue;
      }
      const [deck, lower] = topFirst > topSecond ? [first, second] : [second, first];
      if (topOf(lower) !== 0 || pieceLevel(lower) !== 0 || pieceRise(lower) !== 0) continue;
      const problem = deckProblem('Track piece', deck, lower.id, 'track');
      if (problem) found.push({ layer: 'track', issue: { code: 'bridge', id: deck.id, message: problem } });
    } else if (here.length === 1 && roadHere.length >= 1) {
      const lone = here[0] as TrackPiece;
      const beneath = roadHere[0] as RoadPiece;
      if (roadHere.length === 1 && crossAtRightAngles(lone, beneath)) {
        const topTrack = topOf(lone);
        const topRoad = topOf(beneath);
        if (topTrack === topRoad) {
          if (topTrack > 0) {
            found.push(
              sameHeight(
                'road',
                beneath.id,
                `Road piece "${beneath.id}" and track piece "${lone.id}" cross on one square at the same height: raise the road at least ${CLEARANCE_OVER_TRACK} steps with Slope to carry it over on a bridge.`,
              ),
            );
          }
        } else if (topRoad > topTrack) {
          if (topTrack !== 0) continue;
          const problem = deckProblem('Road piece', beneath, lone.id, 'track');
          if (problem) found.push({ layer: 'road', issue: { code: 'bridge', id: beneath.id, message: problem } });
        } else {
          if (topRoad !== 0) continue;
          const problem = deckProblem('Track piece', lone, beneath.id, 'road');
          if (problem) found.push({ layer: 'track', issue: { code: 'bridge', id: lone.id, message: problem } });
        }
        continue;
      }
      if (lone.kind !== 'straight' || !isRaised(lone) || topOf(beneath) !== 0) continue;
      const problem = deckProblem('Track piece', lone, beneath.id, 'road');
      if (problem) found.push({ layer: 'track', issue: { code: 'bridge', id: lone.id, message: problem } });
    }
  }

  for (const [key, here] of road) {
    if (here.length !== 2 || squares.has(key)) continue;
    const [first, second] = here as [RoadPiece, RoadPiece];
    if (!crossAtRightAngles(first, second)) continue;
    const topFirst = topOf(first);
    const topSecond = topOf(second);
    if (topFirst === topSecond) {
      found.push(
        sameHeight(
          'road',
          second.id,
          `Road pieces "${first.id}" and "${second.id}" cross on one square at the same height: raise one at least ${CLEARANCE_OVER_ROAD} steps with Slope to carry it over on a bridge.`,
        ),
      );
      continue;
    }
    const [deck, lower] = topFirst > topSecond ? [first, second] : [second, first];
    if (topOf(lower) !== 0) continue;
    const problem = deckProblem('Road piece', deck, lower.id, 'road');
    if (problem) found.push({ layer: 'road', issue: { code: 'bridge', id: deck.id, message: problem } });
  }
  return found;
}

/** The sentence for a deck that is not a bridge yet, or `null` when it is one. */
function deckProblem(name: 'Track piece' | 'Road piece', deck: TrackPiece | RoadPiece, underId: string, layer: BridgeUnder): string | null {
  if (pieceRise(deck) !== 0) return `${name} "${deck.id}" carries a bridge over "${underId}", so it must be level on that square.`;
  const need = clearanceOver(layer);
  const height = pieceLevel(deck);
  if (height < need) {
    const over = layer === 'road' ? 'a road' : 'track';
    return `${name} "${deck.id}" crosses over "${underId}" too low: a bridge over ${over} stands at least ${need} steps high; this one stands ${height}.`;
  }
  return null;
}
