/**
 * Watching the ride for the Ideas book, pure: one record of evidence a frame, and the ideas it shows were
 * done. Only driving the player's own railway counts, never building it. The state lives for one app, so
 * stations stopped at and the way round a loop are of this visit to the table.
 */
import { bridgesOf } from '../track/bridges';
import { levelCrossings } from '../track/crossings';
import type { Layout } from '../track/types';
import type { IdeaCode } from './ideas';

/** Squares to run in the dark for the night ride. */
export const NIGHT_SQUARES = 5;
const ROUNDING = 1e-6;

/** The pieces the train has to be on for the road ideas. */
export interface TrackFacts {
  readonly crossingPieceIds: ReadonlySet<string>;
  readonly trackDeckIds: ReadonlySet<string>;
}

/** Read from the whole drawing, not the tidy copy the train drives: that one leaves out track a bridge crosses over. */
export function trackFacts(drawing: Layout): TrackFacts {
  return {
    crossingPieceIds: new Set(levelCrossings(drawing).map((crossing) => crossing.trackPieceId)),
    trackDeckIds: new Set(bridgesOf(drawing).filter((bridge) => bridge.deckLayer === 'track').map((bridge) => bridge.deckId)),
  };
}

export interface IdeaEvidence extends TrackFacts {
  readonly own: boolean;
  readonly editing: boolean;
  /** Squares the train moved this frame, signed. */
  readonly moved: number;
  /** The main route's length when it is a loop, else `null`. */
  readonly loopLength: number | null;
  /** A ride round a loop was delivered this frame. */
  readonly rideRound: boolean;
  /** The stations beside the train on a frame the player brought it to rest, else empty. */
  readonly haltedAt: readonly string[];
  readonly onDivergingLeg: boolean;
  readonly enginePieceId: string | null;
  readonly night: boolean;
  readonly windmillStationIds: readonly string[];
}

export interface IdeaWatchState {
  /** The way run one way or the other: backing up takes it off again. */
  readonly net: number;
  /** Every station the player has stopped at. */
  readonly halted: readonly string[];
  /** Where the player's stop still holds the train. */
  readonly standingAt: readonly string[];
  readonly nightRun: number;
  /** Ideas already reported, so each is said once. */
  readonly done: readonly IdeaCode[];
}

export const NEW_IDEA_WATCH: IdeaWatchState = { net: 0, halted: [], standingAt: [], nightRun: 0, done: [] };

export function stepIdeaWatch(state: IdeaWatchState, seen: IdeaEvidence): { state: IdeaWatchState; done: IdeaCode[] } {
  if (!seen.own || seen.editing) return { state, done: [] };
  const moved = Number.isFinite(seen.moved) ? seen.moved : 0;
  const moving = moved !== 0;
  const net = seen.loopLength === null ? 0 : state.net + moved;
  const halted = seen.haltedAt.length > 0 ? [...new Set([...state.halted, ...seen.haltedAt])] : state.halted;
  const standingAt = seen.haltedAt.length > 0 ? seen.haltedAt : moving ? [] : state.standingAt;
  const nightRun = seen.night ? state.nightRun + Math.abs(moved) : state.nightRun;
  const on = (pieces: ReadonlySet<string>): boolean => moving && seen.enginePieceId !== null && pieces.has(seen.enginePieceId);

  const met: Record<IdeaCode, boolean> = {
    loop: seen.rideRound || (seen.loopLength !== null && seen.loopLength > 0 && Math.abs(net) >= seen.loopLength - ROUNDING),
    two_stations: halted.length >= 2,
    three_stations: halted.length >= 3,
    side_line: moving && seen.onDivergingLeg,
    level_crossing: on(seen.crossingPieceIds),
    bridge: on(seen.trackDeckIds),
    night_ride: nightRun >= NIGHT_SQUARES - ROUNDING,
    windmill: standingAt.some((id) => seen.windmillStationIds.includes(id)),
  };
  const done = (Object.keys(met) as IdeaCode[]).filter((code) => met[code] && !state.done.includes(code));
  return { state: { net, halted, standingAt, nightRun, done: done.length > 0 ? [...state.done, ...done] : state.done }, done };
}
