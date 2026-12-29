/**
 * The stars and towns as the game holds them: what the record says, plus whatever a write has not kept
 * yet. An award is written the moment it is made; one that fails stays here, tied to the table it was won
 * on, and is tried again before the next write. A table not yet in the record gets its houses when it is
 * given an id. The ready-made railway's houses live here for the visit only. Idea stickers are the
 * player's, not a table's: each is paid once, and one a write has not kept is held the same way.
 */
import { earnIdea, type IdeaCode, IDEA_STARS } from './ideas';
import { awardDelivery } from './progress';
import { findRailway, type RailwayRecord } from './railwayRecord';
import { readRailways, type SaveOutcome, updateRailways } from './railwayStore';
import type { StorageLike } from './remembered';
import { markVisitorDelivered } from './visitor';

/** One railway on the table. `id` is `null` until the record holds it, and is filled in then. */
export interface Table {
  id: string | null;
  /** The ready-made railway as it came. */
  readonly ready: boolean;
}

interface Owed {
  readonly table: Table;
  readonly stationId: string;
  /** Stars not written yet. */
  stars: number;
  /** The day this delivery brought the visitor, until written: a record that already has one adds nothing. */
  visitorDay: string | undefined;
}

export interface ProgressKeeper {
  stars(): number;
  /** What the record holds, and what was earned this visit. */
  stickers(): unknown[];
  /** The idea's sticker and stars; false when it was already earned. */
  earn(code: IdeaCode): boolean;
  towns(table: Table): Record<string, number>;
  /**
   * `visitorDay` marks the delivery of that day's visitor, in the same write as its stars. `false` when the
   * write found it brought already, so nothing was added; a write that failed still counts.
   */
  award(table: Table, stationId: string, stars: number, visitorDay?: string): boolean;
  /** Writes what is still owed; nothing owed means nothing is touched. */
  flush(): void;
}

export function createProgressKeeper(storage: StorageLike | null, settle: (outcome: SaveOutcome) => void): ProgressKeeper {
  let owed: Owed[] = [];
  const visit: Record<string, number> = {};
  /** Awards a saved write left out: the record already had that day's visitor. */
  const turnedDown = new WeakSet<Owed>();
  /** Stickers earned this visit, so a failed write never pays one twice. */
  const won = new Set<IdeaCode>();
  /** Stickers not written yet. */
  let ideas: IdeaCode[] = [];
  /** True when a write can do something for this award now. */
  const writable = (entry: Owed): boolean => entry.stars > 0 || (!entry.table.ready && entry.table.id !== null);

  const flush = (): void => {
    if (ideas.length === 0 && !owed.some(writable)) return;
    const refused = new Set<Owed>();
    const apply = (record: RailwayRecord): RailwayRecord => {
      refused.clear();
      const awarded = owed.reduce((next, entry) => {
        let base = next;
        if (entry.visitorDay !== undefined) {
          // Another tab may have brought today's visitor already: then this one is no second reward.
          const player = markVisitorDelivered(next.player, entry.visitorDay);
          if (!player) {
            refused.add(entry);
            return next;
          }
          base = { ...next, player };
        }
        return awardDelivery(base, entry.table.ready ? null : entry.table.id, entry.stationId, entry.stars);
      }, record);
      return ideas.reduce(earnIdea, awarded);
    };
    const outcome = updateRailways(storage, apply);
    settle(outcome);
    if (outcome !== 'saved') return;
    ideas = [];
    for (const entry of refused) turnedDown.add(entry);
    for (const entry of owed) {
      entry.stars = 0;
      entry.visitorDay = undefined;
    }
    // What is left is a house waiting for its table to be given an id.
    owed = owed.filter((entry) => !refused.has(entry) && !entry.table.ready && entry.table.id === null);
  };

  const stickersWith = (stored: readonly unknown[]): unknown[] => [...stored, ...[...won].filter((code) => !stored.includes(code))];

  return {
    stars() {
      const { player } = readRailways(storage).record;
      const unkept = ideas.filter((code) => !player.stickers.includes(code)).length;
      return owed.reduce((sum, entry) => sum + entry.stars, player.stars + IDEA_STARS * unkept);
    },
    stickers: () => stickersWith(readRailways(storage).record.player.stickers),
    earn(code) {
      if (stickersWith(readRailways(storage).record.player.stickers).includes(code)) return false;
      won.add(code);
      ideas.push(code);
      flush();
      return true;
    },
    towns(table) {
      if (table.ready) return { ...visit };
      const towns: Record<string, number> = { ...(findRailway(readRailways(storage).record, table.id)?.towns ?? {}) };
      for (const entry of owed) if (entry.table === table) towns[entry.stationId] = (towns[entry.stationId] ?? 0) + 1;
      return towns;
    },
    award(table, stationId, stars, visitorDay) {
      if (table.ready) visit[stationId] = (visit[stationId] ?? 0) + 1;
      const entry: Owed = { table, stationId, stars, visitorDay };
      owed.push(entry);
      flush();
      return !turnedDown.has(entry);
    },
    flush,
  };
}
