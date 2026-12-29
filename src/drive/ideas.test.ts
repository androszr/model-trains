import { describe, expect, it } from 'vitest';
import { ALL_DONE_LINE, earnedCount, earnIdea, IDEA_STARS, IDEAS, nextIdea, READY_LINE, stickerLine, toggleLabel } from './ideas';
import { newPrizes, nextPrize, tableStep } from './prizes';
import { decodeRecord, emptyRecord, encodeRecord, type RailwayRecord } from './railwayRecord';
import { createProgressKeeper } from './progressKeeper';
import { awardDelivery } from './progress';
import { RAILWAYS_KEY, readRailways } from './railwayStore';
import type { StorageLike } from './remembered';

const all = (record: RailwayRecord): RailwayRecord => IDEAS.reduce((next, idea) => earnIdea(next, idea.code), record);

const memory = (refuse = { on: false }): StorageLike & { data: Map<string, string>; refuse: { on: boolean } } => {
  const data = new Map<string, string>();
  return {
    data,
    refuse,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (refuse.on) throw new Error('full');
      data.set(key, value);
    },
    removeItem: (key: string) => void data.delete(key),
  };
};

describe('the Ideas book', () => {
  it('holds the eight ideas in order, the crossing before the bridge and no tunnel', () => {
    expect(IDEAS.map((idea) => idea.code)).toEqual(['loop', 'two_stations', 'three_stations', 'side_line', 'level_crossing', 'bridge', 'night_ride', 'windmill']);
    expect(IDEA_STARS).toBe(2);
  });

  it('says everything in twelve words or fewer', () => {
    const lines = [...IDEAS.flatMap((idea) => [idea.text, idea.hint, idea.short]), stickerLine(IDEAS.slice(0, 2).map((i) => i.code)), stickerLine(['side_line', 'level_crossing']), READY_LINE, ALL_DONE_LINE, toggleLabel(8)];
    for (const line of lines) expect(line.split(/\s+/).length, line).toBeLessThanOrEqual(12);
  });

  it('names the new stickers and the stars they brought', () => {
    expect(stickerLine(['loop'])).toBe('Loop sticker! +2 stars.');
    expect(stickerLine(['loop', 'bridge'])).toBe('Loop and Bridge stickers! +4 stars.');
    expect(stickerLine(['loop', 'bridge', 'windmill'])).toBe('3 new stickers! +6 stars.');
  });

  it('shows the first unearned idea, passes over skipped ones and wraps', () => {
    expect(nextIdea([], 0)?.code).toBe('loop');
    expect(nextIdea(['loop'], 0)?.code).toBe('two_stations');
    expect(nextIdea(['two_stations'], 1)?.code).toBe('three_stations');
    expect(nextIdea([], 8)?.code).toBe('loop');
    expect(nextIdea([], 9)?.code).toBe('two_stations');
  });

  it('has no idea left when all eight are earned', () => {
    const stickers = IDEAS.map((idea) => idea.code);
    expect(nextIdea(stickers, 0)).toBeNull();
    expect(nextIdea(stickers, 5)).toBeNull();
    expect(earnedCount(stickers)).toBe(8);
  });

  it('pays a sticker and two stars once', () => {
    const once = earnIdea(emptyRecord(), 'loop');
    expect(once.player.stars).toBe(2);
    expect(once.player.stickers).toEqual(['loop']);
    expect(earnIdea(once, 'loop')).toBe(once);
  });

  it('after a full hour of play there is still a next prize ahead: all eight pay 16 stars once', () => {
    // Three stars every twenty seconds for an hour is 540; the book adds its 16 on top.
    const hour = awardDelivery(emptyRecord(), null, '', 540);
    const full = all(hour);
    expect(full.player.stars).toBe(556);
    expect(all(full)).toBe(full);
    expect(nextPrize(full.player.stars, [])).not.toBeNull();
  });

  it('opens a bigger table from idea stars as from delivery stars', () => {
    const five = IDEAS.slice(0, 5).reduce((next, idea) => earnIdea(next, idea.code), emptyRecord());
    expect(five.player.stars).toBe(10);
    expect(tableStep(newPrizes(five.player.stars, five.player.prizesOpened))).toBe(1);
  });

  it('keeps stickers and player keys it does not know through a write and a read', () => {
    const record = emptyRecord();
    record.player.stickers = ['tunnel', 7];
    record.player.hat = 'red';
    const back = decodeRecord(encodeRecord(earnIdea(record, 'bridge')));
    expect(back.kind === 'record' && back.record.player.stickers).toEqual(['tunnel', 7, 'bridge']);
    expect(back.kind === 'record' && back.record.player.hat).toBe('red');
    expect(earnedCount(['tunnel', 7, 'bridge'])).toBe(1);
  });
});

describe('keeping the stickers', () => {
  it('writes the sticker and the stars, and never pays it again after closing the game', () => {
    const storage = memory();
    const keeper = createProgressKeeper(storage, () => {});
    expect(keeper.earn('loop')).toBe(true);
    expect(keeper.earn('loop')).toBe(false);
    const again = createProgressKeeper(storage, () => {});
    expect(again.earn('loop')).toBe(false);
    expect(again.stars()).toBe(2);
    expect(again.stickers()).toEqual(['loop']);
  });

  it('does not pay what another tab has already kept', () => {
    const storage = memory();
    const mine = createProgressKeeper(storage, () => {});
    createProgressKeeper(storage, () => {}).earn('bridge');
    expect(mine.earn('bridge')).toBe(false);
    expect(readRailways(storage).record.player.stars).toBe(2);
  });

  it('holds a sticker a write refused, pays it once, and writes it later', () => {
    const storage = memory();
    const outcomes: string[] = [];
    const keeper = createProgressKeeper(storage, (outcome) => outcomes.push(outcome));
    storage.refuse.on = true;
    expect(keeper.earn('night_ride')).toBe(true);
    expect(keeper.earn('night_ride')).toBe(false);
    expect(keeper.stars()).toBe(2);
    expect(keeper.stickers()).toEqual(['night_ride']);
    expect(storage.data.has(RAILWAYS_KEY)).toBe(false);
    storage.refuse.on = false;
    keeper.flush();
    expect(outcomes).toEqual(['failed', 'saved']);
    expect(readRailways(storage).record.player).toMatchObject({ stars: 2, stickers: ['night_ride'] });
    expect(keeper.stars()).toBe(2);
  });
});
