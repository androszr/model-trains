/** The Ideas button, card and message against hand-built stand-ins (the suite has no DOM). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attachIdeaCard, type IdeaCardElements, type IdeaFrame, NOTE_GAP_SECONDS, NOTE_SECONDS, type ScreenRect } from './ideaCard';
import type { IdeaCode } from './ideas';

class Fake {
  readonly listeners = new Map<string, (event: unknown) => void>();
  readonly dataset: Record<string, string> = {};
  readonly attributes: Record<string, string> = {};
  textContent = '';
  hidden = false;
  blurred = 0;
  rect: () => ScreenRect = () => ({ left: 0, top: 100, right: 200, bottom: 400 });
  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }
  addEventListener(type: string, listener: (event: unknown) => void): void {
    this.listeners.set(type, listener);
  }
  removeEventListener(type: string): void {
    this.listeners.delete(type);
  }
  blur(): void {
    this.blurred += 1;
  }
  getBoundingClientRect(): ScreenRect {
    return this.rect();
  }
  press(): void {
    this.listeners.get('click')?.({ detail: 1, currentTarget: this });
  }
}

let keydown: ((event: unknown) => void) | undefined;

beforeEach(() => {
  keydown = undefined;
  vi.stubGlobal('window', {
    addEventListener: (_: string, listener: (event: unknown) => void) => (keydown = listener),
    removeEventListener: () => (keydown = undefined),
  });
});
afterEach(() => vi.unstubAllGlobals());

function setUp({ own = true, stickers = [] as string[] } = {}) {
  const el = {
    toggle: new Fake(),
    label: new Fake(),
    count: new Fake(),
    card: new Fake(),
    text: new Fake(),
    hint: new Fake(),
    slots: Array.from({ length: 8 }, () => new Fake()),
    another: new Fake(),
    close: new Fake(),
    note: new Fake(),
  };
  el.card.hidden = true;
  el.note.hidden = true;
  const source = { own, stickers: [...stickers] };
  const opened: number[] = [];
  const skipped: IdeaCode[] = [];
  const card = attachIdeaCard(
    el as unknown as IdeaCardElements,
    { own: () => source.own, stickers: () => source.stickers },
    { onOpened: (n) => opened.push(n), onSkipped: (idea) => skipped.push(idea) },
  );
  const frame = (dt = 0.1, now: Partial<IdeaFrame> = {}): boolean => card.frame(dt, { driving: true, blocked: false, train: () => null, ...now });
  return { el, source, card, frame, opened, skipped };
}

describe('the Ideas card', () => {
  it('shows one idea and how far through the book, once opened', () => {
    const { el, opened } = setUp({ stickers: ['loop', 'bridge'] });
    expect(el.label.textContent).toBe('Ideas');
    expect(el.toggle.attributes['aria-label']).toBe('Ideas 2 of 8');
    expect(el.count.textContent).toBe('2 of 8');
    el.toggle.press();
    expect(el.card.hidden).toBe(false);
    expect(el.toggle.attributes['aria-expanded']).toBe('true');
    expect(el.text.textContent).toBe('Stop at two stations.');
    expect(el.hint.textContent).toBe('Build another station on a long straight.');
    expect(el.toggle.blurred).toBe(1);
    expect(opened).toEqual([2]);
  });

  it('fills the stickers earned in their own places', () => {
    const { el } = setUp({ stickers: ['loop', 'bridge'] });
    expect(el.slots.map((slot) => slot.textContent)).toEqual(['Loop', '', '', '', '', 'Bridge', '', '']);
    expect(el.slots[1]?.dataset.got).toBe('false');
  });

  it('passes to another idea and says which was passed over, keeping it through a new sticker', () => {
    const { el, source, card, skipped } = setUp();
    el.toggle.press();
    el.another.press();
    expect(el.text.textContent).toBe('Stop at two stations.');
    expect(skipped).toEqual(['loop']);
    source.stickers.push('bridge');
    card.announce('bridge');
    expect(el.text.textContent).toBe('Stop at two stations.');
    source.stickers.push('two_stations');
    card.announce('two_stations');
    expect(el.text.textContent).not.toBe('Stop at two stations.');
  });

  it('says to build your own on the ready-made railway, and repaints when the railway changes hands', () => {
    const { el, source, frame } = setUp({ own: false });
    expect(el.text.textContent).toBe('Build your own railway to earn stickers.');
    expect(el.hint.hidden).toBe(true);
    expect(el.another.hidden).toBe(true);
    source.own = true;
    frame();
    expect(el.text.textContent).toBe('Drive all the way round a loop.');
  });

  it('says so when every idea is done', () => {
    const { el } = setUp({ stickers: ['loop', 'two_stations', 'three_stations', 'side_line', 'level_crossing', 'bridge', 'night_ride', 'windmill'] });
    expect(el.text.textContent).toBe('You did every idea!');
    expect(el.another.hidden).toBe(true);
  });

  it('shuts on Close, Escape, a second press and building', () => {
    const { el, frame } = setUp();
    el.toggle.press();
    el.close.press();
    expect(el.card.hidden).toBe(true);
    el.toggle.press();
    keydown?.({ key: 'Escape', preventDefault: () => {} });
    expect(el.card.hidden).toBe(true);
    el.toggle.press();
    el.toggle.press();
    expect(el.card.hidden).toBe(true);
    el.toggle.press();
    frame(0.1, { driving: false });
    expect(el.card.hidden).toBe(true);
  });

  it('moves off the train to the other side, and shuts when neither is free', () => {
    const { el, frame } = setUp();
    const side = (): ScreenRect => (el.card.dataset.side === 'right' ? { left: 800, top: 100, right: 1000, bottom: 400 } : { left: 0, top: 100, right: 200, bottom: 400 });
    el.card.rect = side;
    el.toggle.press();
    frame(0.1, { train: () => ({ left: 100, top: 200, right: 150, bottom: 250 }) });
    expect(el.card.dataset.side).toBe('right');
    expect(el.card.hidden).toBe(false);
    frame(0.1, { train: () => ({ left: 0, top: 200, right: 1000, bottom: 250 }) });
    expect(el.card.hidden).toBe(true);
  });

  it('stays open when pressed with the train under both sides, until the train has been clear of it', () => {
    const { el, frame } = setUp();
    const wide = (): ScreenRect => ({ left: 0, top: 200, right: 1000, bottom: 250 });
    el.toggle.press();
    frame(0.1, { train: wide });
    frame(0.1, { train: wide });
    expect(el.card.hidden).toBe(false);
    frame(0.1, { train: () => ({ left: 0, top: 500, right: 1000, bottom: 550 }) });
    expect(el.card.hidden).toBe(false);
    frame(0.1, { train: wide });
    expect(el.card.hidden).toBe(true);
    el.toggle.press();
    frame(0.1, { train: wide });
    expect(el.card.hidden).toBe(false);
  });

  it('names all the stickers waiting in one message, after whatever blocks it, with one chime', () => {
    const { el, card, frame } = setUp();
    card.announce('loop');
    card.announce('bridge');
    expect(frame(1, { blocked: true })).toBe(false);
    expect(el.note.hidden).toBe(true);
    expect(frame()).toBe(true);
    expect(el.note.textContent).toBe('Loop and Bridge stickers! +4 stars.');
    expect(frame()).toBe(false);
    frame(NOTE_SECONDS);
    expect(el.note.hidden).toBe(true);
    expect(frame(5)).toBe(false);
    expect(el.note.hidden).toBe(true);
  });

  it('holds the words of a new sticker while the card is open', () => {
    const { el, card, frame } = setUp();
    el.toggle.press();
    card.announce('loop');
    expect(frame(1)).toBe(false);
    expect(el.note.hidden).toBe(true);
    el.close.press();
    expect(frame()).toBe(true);
    expect(el.note.hidden).toBe(false);
  });

  it('says a sticker that comes while a message is up in the next one', () => {
    const { el, card, frame } = setUp();
    card.announce('loop');
    expect(frame()).toBe(true);
    card.announce('night_ride');
    frame();
    expect(el.note.textContent).toBe('Loop sticker! +2 stars.');
    frame(NOTE_SECONDS);
    expect(frame(NOTE_GAP_SECONDS + 0.1)).toBe(true);
    expect(el.note.textContent).toBe('Night sticker! +2 stars.');
    frame(NOTE_SECONDS);
    expect(frame(5)).toBe(false);
  });
});
