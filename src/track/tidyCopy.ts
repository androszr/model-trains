/**
 * The railway the train drives, however messy the drawing: one joined-up piece of the track, the one with
 * the most stations, then the longest, then the one laid first. The rest stays on the table. The copy is
 * only for driving: it is never saved, reported or drawn. Pure; never mutates and never throws.
 */
import { traceLoops, trackNetworks } from './connectivity';
import { pieceLength } from './geometry';
import { stationRun, stationsOf } from './stations';
import type { Layout, Station, TrackPiece } from './types';

/** Said when DRIVE is pressed on a table with no track: the only time Drive waits. */
export const NO_TRACK_NOTE = 'Lay some track first.';

export interface TidyCopy {
  /** The drawing with only the driven pieces and their stations; every other key is the drawing's own. */
  layout: Layout;
  /** Stations with a readable run that the train's piece of railway does not have. */
  leftOut: string[];
  /** The driven track has a loop. */
  closed: boolean;
}

interface Group {
  ids: ReadonlySet<string>;
  stations: Station[];
  length: number;
  /** Where the group's first piece stands in `layout.pieces`. */
  first: number;
}

/** `null` when there is no track at all. */
export function tidyCopy(layout: Layout): TidyCopy | null {
  const all: TrackPiece[] = Array.isArray(layout?.pieces) ? layout.pieces : [];
  const networks = trackNetworks(layout);
  if (networks.length === 0) return null;
  const runs = stationsOf(layout).flatMap((station) => {
    const run = stationRun(layout, station);
    return run && run.length > 0 ? [{ station, ids: run.map((piece) => piece.id) }] : [];
  });

  const groups = networks.map((network): Group => {
    const ids = new Set(network);
    let length = 0;
    let first = all.length;
    all.forEach((piece, i) => {
      if (!ids.has(piece?.id)) return;
      length += pieceLength(piece);
      first = Math.min(first, i);
    });
    return { ids, length, first, stations: runs.filter((r) => r.ids.every((id) => ids.has(id))).map((r) => r.station) };
  });
  const best = groups.reduce((a, b) => {
    if (b.stations.length !== a.stations.length) return b.stations.length > a.stations.length ? b : a;
    // Summed lengths of the same pieces in another order differ in the last digits: that is a tie.
    if (Math.abs(b.length - a.length) > 1e-9) return b.length > a.length ? b : a;
    return b.first < a.first ? b : a;
  });

  const copy: Layout = { ...layout, pieces: all.filter((piece) => best.ids.has(piece?.id)), structures: best.stations };
  const kept = new Set(best.stations);
  return {
    layout: copy,
    leftOut: runs.filter((r) => !kept.has(r.station)).map((r) => r.station.id),
    closed: traceLoops(copy).length > 0,
  };
}
