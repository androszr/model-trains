/** The prizes adapter and its keeper against hand-built stand-ins (the suite has no DOM). */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPrizeKeeper } from './prizeKeeper';
import { attachPrizeScreen, BANNER_FRAME_MS, BANNER_MS, HOORAY_ARM_MS, type PrizeElements } from './prizeScreen';
import { PRIZES } from './prizes';
import { emptyRecord, encodeRecord } from './railwayRecord';
import { RAILWAYS_KEY, readRailways } from './railwayStore';
import type { StorageLike } from './remembered';

class Fake {
  readonly listeners = new Map<string, (event: unknown) => void>();
  readonly dataset: Record<string, string> = {};
  readonly attributes: Record<string, string> = {};
  readonly style: Record<string, string> = {};
  children: Fake[] = [];
  parentElement: Fake | null = null;
  className = '';
  type = '';
  textContent = '';
  hidden = false;
  disabled = false;
  inert = false;
  constructor(readonly tag = 'div') {}
  append(...kids: Fake[]): void {
    for (const kid of kids) kid.parentElement = this;
    this.children.push(...kids);
  }
  replaceChildren(...kids: Fake[]): void {
    this.children = [];
    this.append(...kids);
  }
  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }
  addEventListener(type: string, listener: (event: unknown) => void): void {
    this.listeners.set(type, listener);
  }
  removeEventListener(type: string): void {
    this.listeners.delete(type);
  }
  focus(): void {
    holdFocus(this);
  }
  blur(): void {
    if (focused === this) holdFocus(null);
  }
  press(detail = 1): void {
    if (!this.disabled) this.listeners.get('click')?.({ detail, currentTarget: this });
  }
  querySelector(): Fake | null {
    return null;
  }
  all(): Fake[] {
    return [this as Fake, ...this.children.flatMap((kid) => kid.all())];
  }
}

let keydown: ((event: unknown) => void) | undefined;
let focused: unknown = null;
const holdFocus = (element: unknown): void => {
  focused = element;
};

beforeEach(() => {
  vi.useFakeTimers();
  focused = null;
  vi.stubGlobal('window', {
    addEventListener: (_type: string, listener: (event: unknown) => void) => void (keydown = listener),
    removeEventListener: () => void (keydown = undefined),
  });
  vi.stubGlobal('document', { createElement: (tag: string) => new Fake(tag), createElementNS: (_ns: string, tag: string) => new Fake(tag) });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function setup(stars: number, player: Record<string, unknown> = {}, refuse = false) {
  const record = emptyRecord();
  Object.assign(record.player, player);
  const data = new Map([[RAILWAYS_KEY, encodeRecord(record)]]);
  let writes = 0;
  const storage: StorageLike = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      if (refuse) throw new Error('full');
      writes += 1;
      data.set(key, value);
    },
    removeItem: (key) => void data.delete(key),
  };
  let count = stars;
  const keeper = createPrizeKeeper(storage, () => count, () => {});
  const parts = Object.fromEntries(
    ['bar', 'next', 'toGo', 'fill', 'screen', 'message', 'title', 'line', 'sample', 'hooray', 'shelf', 'shelfTitle', 'engineRow', 'wagonRow', 'close'].map((name) => [name, new Fake()]),
  ) as Record<keyof PrizeElements, Fake>;
  const body = new Fake();
  const game = new Fake();
  body.append(game, parts.screen);
  parts.screen.hidden = true;
  const gate = { open: true, asked: 0 };
  const calls = { opened: [] as string[], chosen: [] as string[], closed: [] as string[], shelf: 0 };
  const screen = attachPrizeScreen(parts as unknown as PrizeElements, keeper, {
    colour: () => 0x102030,
    onOpened: (prize) => calls.opened.push(prize.id),
    onClosed: (prize, how) => calls.closed.push(`${prize.id}:${how}`),
    onShelf: () => (calls.shelf += 1),
    mayOpen: () => {
      gate.asked += 1;
      return gate.open;
    },
    onChosen: (part, id) => calls.chosen.push(`${part}:${id}`),
  });
  const dismiss = (): void => {
    vi.advanceTimersByTime(HOORAY_ARM_MS);
    parts.hooray.press();
  };
  const swatch = (id: string, part = 'engine'): Fake => {
    const found = [...parts.engineRow.all(), ...parts.wagonRow.all()].find((one) => one.dataset.prize === id && one.dataset.part === part);
    if (!found) throw new Error(`no swatch ${id}`);
    return found;
  };
  const stored = () => readRailways(storage).record.player;
  return { gate, keeper, parts, screen, calls, game, dismiss, swatch, stored, data, writes: () => writes, setStars: (n: number) => ((count = n), screen.refresh()) };
}

describe('the bar and the message', () => {
  it('names the next prize and the stars to go', () => {
    const { parts, setStars } = setup(6);
    expect(parts.next.textContent).toBe('Next prize: a bigger table');
    expect(parts.toGo.textContent).toBe('4 stars to go');
    expect(parts.fill.style.width).toBe('60%');
    setStars(1100);
    expect(parts.next.textContent).toBe('Every prize is yours!');
    expect(parts.fill.style.width).toBe('100%');
  });

  it('says nothing while the train runs, then one message at a time, each written once', () => {
    const { parts, screen, calls, game, dismiss, stored, writes } = setup(30);
    screen.frame(false);
    expect(screen.bannerUp()).toBe(false);
    screen.frame(true);
    screen.frame(true);
    expect(calls.opened).toEqual(['table-1']);
    expect(parts.title.textContent).toBe('Bigger table!');
    expect(parts.message.hidden).toBe(false);
    // A banner: nothing behind is shut off, and no focus moves.
    expect([game.inert, parts.screen.hidden, screen.isOpen(), focused]).toEqual([false, true, false, null]);
    // The button is dead at first.
    parts.hooray.press();
    expect(screen.bannerUp()).toBe(true);
    dismiss();
    expect([screen.bannerUp(), parts.message.hidden, focused]).toEqual([false, true, null]);
    expect(calls.closed).toEqual(['table-1:hooray']);
    screen.frame(true);
    expect(calls.opened).toEqual(['table-1', 'engine-blue']);
    expect(parts.line.hidden).toBe(true);
    dismiss();
    screen.frame(true);
    expect(calls.opened).toHaveLength(2);
    expect(stored().prizesOpened).toEqual(['table-1', 'engine-blue']);
    expect(stored().prizesChosen).toEqual({ engine: 'engine-blue' });
    expect(writes()).toBe(2);
  });

  it('holds a table prize while a ride is under way, and lets the colours behind it through', () => {
    const { screen, calls, dismiss } = setup(30);
    screen.frame(true, true);
    expect(calls.opened).toEqual(['engine-blue']);
    expect(screen.tableDue()).toBe(true);
    dismiss();
    screen.frame(true, true);
    expect(calls.opened).toHaveLength(1);
    screen.frame(true, false);
    expect(calls.opened).toEqual(['engine-blue', 'table-1']);
    expect(screen.tableDue()).toBe(false);
  });

  it('takes the banner away on GO, on Build and after a while, and then says the next', () => {
    for (const how of ['go', 'build'] as const) {
      const { screen, calls } = setup(30);
      screen.frame(true);
      screen.left(how);
      expect(calls.closed).toEqual([`table-1:${how}`]);
      screen.frame(true);
      expect(calls.opened).toEqual(['table-1', 'engine-blue']);
      // With nothing up there is nothing to close.
      screen.left(how);
      screen.left(how);
      expect(calls.closed).toHaveLength(2);
      screen.dispose();
    }
    const { screen, calls, parts } = setup(10);
    screen.frame(true);
    // Frames count, not the wall: a stall of a whole minute is one frame's worth.
    vi.advanceTimersByTime(BANNER_MS * 2);
    screen.frame(false, false, 60);
    for (let ms = 2 * BANNER_FRAME_MS; ms < BANNER_MS; ms += BANNER_FRAME_MS) screen.frame(false, false, BANNER_FRAME_MS / 1000);
    expect(screen.bannerUp()).toBe(true);
    screen.frame(false, false, BANNER_FRAME_MS / 1000);
    expect([screen.bannerUp(), parts.message.hidden]).toEqual([false, true]);
    expect(calls.closed).toEqual(['table-1:time']);
  });

  it('names My prizes by its own title in the page', () => {
    const page = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    expect(/<div id="prize-screen"[^>]*>/.exec(page)?.[0]).toContain('aria-labelledby="prize-shelf-title"');
  });

  it('keeps My prizes a screen that shuts the game off', () => {
    const { parts, screen, game } = setup(0);
    screen.frame(true);
    parts.bar.press();
    expect([screen.isOpen(), parts.screen.hidden, game.inert]).toEqual([true, false, true]);
  });

  it('keeps what another build stored, and says a prize once even when nothing can be written', () => {
    const kept = setup(10, { prizesOpened: ['from-later'], prizesChosen: { sail: 'x' } });
    kept.screen.frame(true);
    expect(kept.stored().prizesOpened).toEqual(['from-later', 'table-1']);
    expect(kept.stored().prizesChosen).toEqual({ sail: 'x' });
    const full = setup(10, {}, true);
    full.screen.frame(true);
    full.dismiss();
    full.screen.frame(true);
    expect(full.calls.opened).toEqual(['table-1']);
    expect(full.keeper.saidStep()).toBe(1);
  });
});

describe('My prizes', () => {
  const said = PRIZES.filter((p) => p.stars <= 90).map((p) => p.id);

  it('stays shut on a refused press, which is told to the caller', () => {
    const { parts, screen, calls, gate } = setup(0);
    screen.frame(false);
    gate.open = false;
    parts.bar.press();
    expect(gate.asked).toBe(1);
    expect(parts.screen.hidden).toBe(true);
    expect(calls.shelf).toBe(0);
    // Standing again and allowed, the same press opens it.
    screen.frame(true);
    gate.open = true;
    parts.bar.press();
    expect(parts.screen.hidden).toBe(false);
    expect(calls.shelf).toBe(1);
  });

  it('opens only while the train stands', () => {
    const { parts, screen, calls } = setup(0);
    screen.frame(false);
    parts.bar.press();
    expect(screen.isOpen()).toBe(false);
    screen.frame(true);
    parts.bar.press();
    expect(screen.isOpen()).toBe(true);
    expect(calls.shelf).toBe(1);
    parts.close.press();
    expect(screen.isOpen()).toBe(false);
  });

  it('lets a won colour be picked and leaves a locked one alone', () => {
    const { parts, screen, calls, swatch, stored } = setup(90, { prizesOpened: said, prizesChosen: { engine: 'engine-red' } });
    screen.frame(true);
    parts.bar.press();
    expect(swatch('engine-red').attributes['aria-pressed']).toBe('true');
    expect(swatch('engine-purple').disabled).toBe(true);
    expect(swatch('engine-purple').all().map((one) => one.textContent).join('')).toBe('260');
    swatch('engine-purple').press();
    expect(calls.chosen).toEqual([]);
    swatch('engine-blue').press();
    expect(stored().prizesChosen.engine).toBe('engine-blue');
    expect(swatch('engine-blue').attributes['aria-pressed']).toBe('true');
    swatch('default').press();
    expect(stored().prizesChosen.engine).toBe('default');
    expect(calls.chosen).toEqual(['engine:engine-blue', 'engine:default']);
  });

  it('keeps the focus on the picked colour, and gives the bar it back after a keyboard open', () => {
    const { parts, screen, swatch } = setup(90, { prizesOpened: said });
    screen.frame(true);
    parts.bar.press(0);
    swatch('engine-blue').press(0);
    expect(focused).toBe(swatch('engine-blue'));
    parts.close.press(0);
    expect(focused).toBe(parts.bar);
    // Setting off lets go of the bar, so Space stops the train.
    screen.frame(false);
    expect(focused).toBeNull();
    screen.frame(true);
    parts.bar.press(1);
    parts.close.press();
    expect(focused).not.toBe(parts.bar);
  });

  it('holds every key back while the shelf is open, and none for a banner', () => {
    const press = (key: string) => {
      const event = { key, stopPropagation: vi.fn(), preventDefault: vi.fn() };
      keydown?.(event);
      return event;
    };
    const { parts, screen } = setup(10);
    expect(press(' ').stopPropagation).not.toHaveBeenCalled();
    screen.frame(true);
    expect(press(' ').stopPropagation).not.toHaveBeenCalled();
    screen.left('go');
    parts.bar.press();
    expect(press('w').stopPropagation).toHaveBeenCalled();
    expect(press('Escape').preventDefault).toHaveBeenCalled();
    expect(screen.isOpen()).toBe(false);
    screen.dispose();
    expect(keydown).toBeUndefined();
  });
});
