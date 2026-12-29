/**
 * The prizes as the game holds them: the stars, what the record says is opened and chosen, plus what a
 * write has not kept yet. Read once and held, so a frame never reads the storage; `reload` after the stars
 * or the table change. A prize said once is not said again on this page, even when it could not be written.
 */
import { type Chosen, chosenPaint, openedPrizes, type Part, type Prize, PRIZES, tableStep } from './prizes';
import type { RailwayRecord } from './railwayRecord';
import { readRailways, type SaveOutcome, updateRailways } from './railwayStore';
import type { StorageLike } from './remembered';

export interface PrizeView {
  readonly stars: number;
  /** The ids said to the player: stored ones, known or not, and this page's. */
  readonly said: readonly unknown[];
  /** Open by the stars or by having been said. */
  readonly opened: readonly Prize[];
  readonly chosen: Chosen;
}

export interface PrizeKeeper {
  view(): PrizeView;
  reload(): void;
  /** The prize's message is on screen: it is opened, and a colour is chosen. */
  announce(prize: Prize): void;
  /** `id` is a prize's, or `default`. */
  choose(part: Part, id: string): void;
  /** The table size of the prizes said so far. */
  saidStep(): number;
  /** Writes what is still owed. */
  flush(): void;
}

export function createPrizeKeeper(storage: StorageLike | null, stars: () => number, settle: (outcome: SaveOutcome) => void): PrizeKeeper {
  const said = new Set<string>();
  /** Choices not written yet. */
  let picked: Partial<Record<Part, string>> = {};
  let owed = false;
  let view: PrizeView;
  let step = 0;

  const reload = (): void => {
    const { player } = readRailways(storage).record;
    const count = stars();
    const all: unknown[] = [...player.prizesOpened, ...[...said].filter((id) => !player.prizesOpened.includes(id))];
    const opened = openedPrizes(count, all);
    view = { stars: count, said: all, opened, chosen: chosenPaint(opened, { ...player.prizesChosen, ...picked }) };
    step = tableStep(PRIZES.filter((prize) => all.includes(prize.id)));
  };

  const flush = (): void => {
    if (!owed) return;
    const apply = (record: RailwayRecord): RailwayRecord => {
      const { prizesOpened, prizesChosen } = record.player;
      const added = [...said].filter((id) => !prizesOpened.includes(id));
      return { ...record, player: { ...record.player, prizesOpened: [...prizesOpened, ...added], prizesChosen: { ...prizesChosen, ...picked } } };
    };
    const outcome = updateRailways(storage, apply);
    settle(outcome);
    if (outcome !== 'saved') return;
    picked = {};
    owed = false;
  };

  reload();
  return {
    view: () => view,
    reload,
    announce(prize) {
      said.add(prize.id);
      if (prize.kind !== 'table') picked[prize.kind] = prize.id;
      owed = true;
      flush();
      reload();
    },
    choose(part, id) {
      picked[part] = id;
      owed = true;
      flush();
      reload();
    },
    saidStep: () => step,
    flush() {
      flush();
      reload();
    },
  };
}
