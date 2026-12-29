/**
 * The note of what a railway has built, as the game holds it: kept with that railway in the record under
 * `builder`, held here until a write keeps it. The ready-made railway has none. A table not yet in the
 * record gets its note at the next write after it is given an id.
 */
import { type Builder, readBuilder } from './buildAsk';
import type { Table } from './progressKeeper';
import { findRailway, isRailway } from './railwayRecord';
import { readRailways, type SaveOutcome, updateRailways } from './railwayStore';
import type { StorageLike } from './remembered';

export interface BuilderKeeper {
  read(table: Table): Builder | null;
  write(table: Table, builder: Builder): void;
  /** Writes what is still owed for this table; nothing owed means nothing is touched. */
  flush(table: Table): void;
}

export function createBuilderKeeper(storage: StorageLike | null, settle: (outcome: SaveOutcome) => void): BuilderKeeper {
  const held = new WeakMap<Table, Builder>();
  const owed = new WeakSet<Table>();

  const flush = (table: Table): void => {
    const builder = held.get(table);
    const id = table.id;
    if (!builder || !owed.has(table) || table.ready || id === null) return;
    // A note alone never writes over a record that cannot be read: it waits for the player's own change.
    if (readRailways(storage).state === 'setAside') return;
    const outcome = updateRailways(storage, (record) => ({
      ...record,
      railways: record.railways.map((entry) => (isRailway(entry) && entry.id === id ? { ...entry, builder } : entry)),
    }));
    settle(outcome);
    if (outcome === 'saved') owed.delete(table);
  };

  return {
    read(table) {
      if (table.ready) return null;
      return held.get(table) ?? readBuilder(findRailway(readRailways(storage).record, table.id)?.builder);
    },
    write(table, builder) {
      if (table.ready) return;
      held.set(table, builder);
      owed.add(table);
      flush(table);
    },
    flush,
  };
}
