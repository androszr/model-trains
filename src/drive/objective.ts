/**
 * The one objective the screen shows, chosen by the train on the rails. A
 * freight train works the delivery job; a passenger train keeps the
 * timetable. The Timetable's "Next stop" and the Driving panel's instruction
 * both read this, so they always name the same station. Pure.
 */
import { deliveryTarget, describeDelivery, type DeliveryState } from './delivery';
import type { TrainKind } from './train';

export interface Objective {
  /** The station to stop at next, or nothing when there is no goal to name. */
  stationName?: string;
  /** The Driving panel's instruction line; empty hides it. */
  instruction: string;
  /** True while the passenger timetable is not being run (a freight train is chosen). */
  timetablePaused: boolean;
}

export function currentObjective(kind: TrainKind, delivery: DeliveryState | null, passengerStop: string | undefined): Objective {
  if (kind === 'freight') {
    if (!delivery) return { instruction: '', timetablePaused: true };
    return { stationName: deliveryTarget(delivery).name, instruction: describeDelivery(delivery), timetablePaused: true };
  }
  return {
    stationName: passengerStop,
    instruction: passengerStop ? `Stop at ${passengerStop} to pick up passengers` : '',
    timetablePaused: false,
  };
}
