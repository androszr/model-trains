/**
 * Room for a junction beside a platform, pure: a station gives up one end square of its run, by getting a square
 * shorter or, when it is as short as it may get, by sliding one square away along its straight. The station keeps
 * its id, name and side, so its town and counts stay. The checker judges the result. No three, no DOM.
 */
import { stationRun, stationsOf } from '../track/stations';
import type { Layout, Station } from '../track/types';
import { validateLayout } from '../track/validate';
import { freeRunFor, MIN_PLATFORM_LENGTH, replaceStation } from './station';

export interface PlatformRoomResult {
  layout: Layout;
  how: 'shorter' | 'moved';
}

const issueKeys = (layout: Layout): string[] => validateLayout(layout).map((issue) => `${issue.code}|${issue.id}|${issue.message}`);

/**
 * `layout` with `pieceId` no longer part of its station's platform, or `null`: the piece is no station's, is not an
 * end of the run, or neither way leaves a table the checker finds no new fault on. Never mutates.
 */
export function freePlatformSquare(layout: Layout, pieceId: string): PlatformRoomResult | null {
  const station = stationsOf(layout).find((s) => Array.isArray(s.pieceIds) && s.pieceIds.includes(pieceId));
  if (!station) return null;
  const run = stationRun(layout, station);
  if (!run) return null;
  const index = run.findIndex((p) => p.id === pieceId);
  if (index !== 0 && index !== run.length - 1) return null;
  const known = new Set(issueKeys(layout));
  const accept = (changed: Station, how: PlatformRoomResult['how']): PlatformRoomResult | null => {
    const next = replaceStation(layout, changed);
    return issueKeys(next).every((key) => known.has(key)) ? { layout: next, how } : null;
  };
  if (run.length - 1 >= MIN_PLATFORM_LENGTH) {
    const shorter = accept({ ...station, pieceIds: station.pieceIds.filter((id) => id !== pieceId) }, 'shorter');
    if (shorter) return shorter;
  }
  // The same length, one square along, away from the square given up.
  const free = freeRunFor(layout, station.id, run[0] as (typeof run)[number]);
  const start = free.findIndex((p) => p.id === run[0]?.id);
  const from = index === 0 ? start + 1 : start - 1;
  if (start < 0 || from < 0 || from + run.length > free.length) return null;
  const window = free.slice(from, from + run.length).map((p) => p.id);
  if (window.includes(pieceId)) return null;
  return accept({ ...station, pieceIds: window }, 'moved');
}
