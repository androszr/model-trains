/**
 * Where the train is against the wish's stations, read off the route window each frame: who it stands
 * beside, whether it is clear of branches, how near the far end of a line it has come, and where STOP
 * counts. Pure; the rules that use it are `wishPlan.ts` and `ask.ts`.
 */
import type { MainRoute } from '../track/mainRoute';
import { spansOnRoute, trainClearOfBranches, type TrainRoute } from '../track/route';
import { stationsBeside } from '../track/stations';
import { trainSpan, type VehicleSize, vehicleCentres } from '../track/wagons';
import type { StationStop } from './stationStops';
import { nearestZone, noseAt, type StopZone } from './stopZone';
import { farEnd, type Wish } from './wishPlan';

export interface TrainOnRoute {
  readonly route: TrainRoute;
  /** The engine's distance along the route window. */
  readonly distance: number;
  readonly engineLength: number;
  readonly count: number;
  readonly gaps: readonly number[];
  readonly sizes: readonly VehicleSize[];
}

const span = (train: TrainOnRoute): { rear: number; front: number } =>
  trainSpan(train.distance, train.engineLength, train.count, train.gaps, train.sizes);

/** Which of `ids` have any vehicle of the train beside their platform. */
export function besideStations(train: TrainOnRoute, stops: ReadonlyMap<string, StationStop>, ids: readonly string[]): string[] {
  const places = ids.flatMap((id) => {
    const stop = stops.get(id);
    return stop ? [{ id, spans: spansOnRoute(train.route, stop.ids) }] : [];
  });
  return stationsBeside(places, vehicleCentres(train.distance, train.engineLength, train.count, train.gaps, train.sizes));
}

export function clearOfBranches(train: TrainOnRoute): boolean {
  const { rear, front } = span(train);
  return trainClearOfBranches(train.route, rear, front);
}

/** Where the main route begins: behind the start of an open one is negative. */
export function mainRouteStart(main: MainRoute): number {
  return Math.min(0, ...main.starts.values());
}

/** The main-route distance of a place along the window, by the piece it stands on; `null` off the main route. */
export function mainAt(route: TrainRoute, main: MainRoute, at: number): number | null {
  const segment = route.segmentAt(at);
  const start = main.starts.get(segment.piece.id);
  if (start === undefined) return null;
  const inside = at - segment.start;
  const forward = main.entries.get(segment.piece.id) === segment.entry;
  return start + (forward ? inside : segment.length - inside);
}

/** Where STOP counts for a station, as the route window holds its platform now. */
export function stationZone(
  train: TrainOnRoute,
  stops: ReadonlyMap<string, StationStop>,
  id: string,
  tunnelPieceIds: readonly string[],
): StopZone | null {
  const stop = stops.get(id);
  if (!stop) return null;
  const tunnels = tunnelPieceIds.length > 0 ? spansOnRoute(train.route, tunnelPieceIds) : [];
  return nearestZone(spansOnRoute(train.route, stop.ids), tunnels, noseAt(train.distance, train.engineLength));
}

export interface WishReading {
  readonly besideIds: string[];
  readonly clear: boolean;
  readonly toFarEnd: number;
  readonly reach: number;
  readonly zone: StopZone | null;
}

/** Everything the ask needs to know about the track this frame. */
export function readWish(
  train: TrainOnRoute,
  main: MainRoute,
  stops: ReadonlyMap<string, StationStop>,
  wish: Wish,
  tunnelPieceIds: readonly string[],
): WishReading {
  const { rear, front } = span(train);
  const along = stops.get(wish.toId)?.along;
  let toFarEnd = Number.POSITIVE_INFINITY;
  if (wish.kind === 'ride' && wish.open && along) {
    const end = farEnd(along, mainRouteStart(main), main.length);
    for (const at of [mainAt(train.route, main, rear), mainAt(train.route, main, front)]) {
      if (end !== null && at !== null) toFarEnd = Math.min(toFarEnd, Math.abs(end - at));
    }
  }
  return {
    besideIds: besideStations(train, stops, [...new Set([wish.fromId, wish.toId])]),
    clear: trainClearOfBranches(train.route, rear, front),
    toFarEnd,
    reach: (along?.length ?? 0) + front - rear,
    zone: stationZone(train, stops, wish.toId, tunnelPieceIds),
  };
}
