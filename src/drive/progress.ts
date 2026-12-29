/**
 * What a delivery adds to the railway record, pure: stars to the player, and one delivery to the town of the
 * station delivered to, on a railway of the player's own. Both are added, never set, so a second tab's
 * stars are not written over. The ready-made railway (`railwayId` `null`) keeps the stars alone.
 */
import { bumpTown, type RailwayRecord } from './railwayRecord';

/** The one way stars are added, for a delivery and for an idea. Added, never set. */
export function addStars(record: RailwayRecord, stars: number): RailwayRecord {
  return { ...record, player: { ...record.player, stars: record.player.stars + stars } };
}

export function awardDelivery(record: RailwayRecord, railwayId: string | null, stationId: string, stars: number): RailwayRecord {
  const won = addStars(record, stars);
  return railwayId === null ? won : bumpTown(won, railwayId, stationId);
}
