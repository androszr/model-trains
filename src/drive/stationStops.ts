/**
 * The game's stations, whatever the layout has: each station's track pieces and where they lie on the
 * main route, the passenger timetable's order and first target, and the goods run. Pure; any number of
 * stations, none included — with none the next stop and the delivery job are empty.
 */
import { type MainRoute, runAlong } from '../track/mainRoute';
import { stationRun, stationsOf } from '../track/stations';
import type { Layout, Station } from '../track/types';
import { createDelivery, type DeliveryState } from './delivery';
import { firstTarget, routeOrder } from './nextStop';

export interface StationStop {
  station: Station;
  /** The station's track piece ids, in run order. */
  ids: string[];
  /** Where those pieces lie along the main route, `undefined` when the route never reaches them. */
  along: ReturnType<typeof runAlong> | undefined;
}

export interface StationStopPlan {
  /** Every station with a readable run, in layout order. */
  stops: StationStop[];
  /** The passenger timetable's stops: every station but the goods yard. */
  passengerStops: StationStop[];
  /** Passenger station ids in the order the route reaches them; those it never reaches come after. */
  stopOrder: string[];
  stopById: Map<string, StationStop>;
  firstTargetId: string | undefined;
  delivery: DeliveryState | null;
}

/** `goods` names the goods run's stops in job order and the one station the passenger timetable leaves out. */
export function planStationStops(
  layout: Layout,
  mainRoute: MainRoute | null,
  goods?: { stopIds: readonly string[]; yardId: string },
): StationStopPlan {
  const stops = stationsOf(layout).flatMap((s): StationStop[] => {
    const run = stationRun(layout, s);
    if (!run) return [];
    const ids = run.map((p) => p.id);
    return [{ station: s, ids, along: mainRoute ? runAlong(mainRoute, layout, ids) : undefined }];
  });
  const passengerStops = stops.filter((s) => s.station.id !== goods?.yardId);
  const stopOrder = [
    ...routeOrder(passengerStops.flatMap((s) => (s.along ? [{ id: s.station.id, start: s.along.start }] : []))),
    ...passengerStops.filter((s) => !s.along).map((s) => s.station.id),
  ];
  const stopById = new Map(stops.map((s) => [s.station.id, s]));
  const toStop = (s: StationStop | undefined) =>
    s?.along ? { id: s.station.id, name: s.station.name, start: s.along.start, end: s.along.end, length: s.along.length } : undefined;
  const delivery =
    goods && mainRoute
      ? createDelivery(goods.stopIds.map((id) => toStop(stopById.get(id))), mainRoute.closed ? mainRoute.length : Number.POSITIVE_INFINITY)
      : null;
  return { stops, passengerStops, stopOrder, stopById, firstTargetId: firstTarget(passengerStops.map((s) => s.station.id)), delivery };
}
