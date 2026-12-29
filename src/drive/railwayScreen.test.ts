/** The My railways adapter against hand-built stand-ins (the suite has no DOM). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RailwayCard } from './railwayList';
import { ARM_MS, attachRailwayScreen, type RailwayScreenElements } from './railwayScreen';

class Fake {
  readonly listeners = new Map<string, (event: unknown) => void>();
  readonly dataset: Record<string, string> = {};
  readonly attributes: Record<string, string> = {};
  children: Fake[] = [];
  parentElement: Fake | null = null;
  className = '';
  type = '';
  textContent = '';
  hidden = false;
  disabled = false;
  inert = false;
  focused = 0;
  blurred = 0;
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
    this.focused += 1;
  }
  blur(): void {
    this.blurred += 1;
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
  find(className: string): Fake[] {
    return this.all().filter((one) => one.className === className);
  }
}

let keydown: ((event: unknown) => void) | undefined;

beforeEach(() => {
  vi.useFakeTimers();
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

const card = (patch: Partial<RailwayCard>): RailwayCard => ({
  id: 'railway-1',
  label: 'Railway 1',
  open: false,
  state: 'ok',
  map: { cols: 4, rows: 3, lines: [[{ x: 0, z: 0 }, { x: 1, z: 0 }]], stations: [{ x: 1, z: 1 }] },
  drawing: 'd',
  canGoBack: false,
  ...patch,
});

const CARDS: readonly RailwayCard[] = [
  card({ id: null, label: 'Ready-made' }),
  card({ open: true, canGoBack: true }),
  card({ id: 'railway-2', label: 'Railway 2', state: 'unreadable', map: null }),
];

function setUp() {
  const screen = new Fake();
  const behind = new Fake();
  const body = new Fake();
  const [title, note, list, ask, question, back] = [new Fake(), new Fake(), new Fake(), new Fake(), new Fake(), new Fake('button')];
  const [yes, no] = [new Fake('button'), new Fake('button')];
  screen.hidden = true;
  ask.hidden = true;
  body.append(behind, screen);
  const callbacks = { onOpen: vi.fn(), onGoBack: vi.fn(), onNew: vi.fn(), onReplace: vi.fn() };
  const elements = { screen, title, note, list, ask, question, yes, no, back } as unknown as RailwayScreenElements;
  const ui = attachRailwayScreen(elements, callbacks);
  return { ui, screen, behind, title, note, list, ask, question, yes, no, back, callbacks };
}

const key = (name: string) => ({ key: name, preventDefault: vi.fn(), stopPropagation: vi.fn() });

describe('the My railways screen', () => {
  it('draws a button for each card, the unreadable one dead, and focuses the open one', () => {
    const { ui, screen, behind, list, note } = setUp();
    ui.show(CARDS, 'browse', null);
    expect(screen.hidden).toBe(false);
    expect(behind.inert).toBe(true);
    expect(note.hidden).toBe(true);
    const faces = list.find('railway-card');
    expect(faces.map((face) => [face.tag, face.type, face.disabled])).toEqual([['button', 'button', false], ['button', 'button', false], ['button', 'button', true]]);
    expect(faces[1]?.dataset.open).toBe('true');
    expect(faces[1]?.focused).toBe(1);
    const earlier = list.find('railway-ride');
    expect(earlier).toHaveLength(1);
    expect(faces[1]?.all()).not.toContain(earlier[0]);
    expect(list.all().filter((one) => one.tag === 'polyline')).toHaveLength(2);
    expect(list.all().filter((one) => one.tag === 'circle')).toHaveLength(2);
  });

  it('opens, goes back and makes a new one', () => {
    const { ui, list, callbacks } = setUp();
    ui.show(CARDS, 'browse', 'A note.');
    list.find('railway-card')[0]?.press();
    list.find('railway-ride')[0]?.press();
    list.find('railway-new')[0]?.press();
    expect(callbacks.onOpen).toHaveBeenCalledExactlyOnceWith(CARDS[0]);
    expect(callbacks.onGoBack).toHaveBeenCalledExactlyOnceWith(CARDS[1]);
    expect(callbacks.onNew).toHaveBeenCalledOnce();
  });

  it('closes on Back and on Escape, and gives the focus back to the button that opened it', () => {
    const { ui, screen, behind, back } = setUp();
    const opener = new Fake('button');
    ui.show(CARDS, 'browse', null, opener as unknown as HTMLElement);
    back.press();
    expect([screen.hidden, behind.inert, ui.isOpen(), opener.focused]).toEqual([true, false, false, 1]);
    ui.show(CARDS, 'browse', null);
    keydown?.(key('Escape'));
    expect(ui.isOpen()).toBe(false);
  });

  it('keeps every key from the game only while it is open', () => {
    const { ui } = setUp();
    const closed = key(' ');
    keydown?.(closed);
    expect(closed.stopPropagation).not.toHaveBeenCalled();
    ui.show(CARDS, 'browse', null);
    for (const name of [' ', 'b', 'Tab', 'Enter']) {
      const event = key(name);
      keydown?.(event);
      expect(event.stopPropagation).toHaveBeenCalled();
      expect(event.preventDefault).not.toHaveBeenCalled();
    }
  });

  it('asks before replacing: No and Escape call nothing, Yes only after a moment', () => {
    const { ui, list, ask, question, yes, no, callbacks } = setUp();
    ui.show(CARDS, 'replace', null);
    expect(list.find('railway-new')).toEqual([]);
    expect(list.find('railway-ride')).toEqual([]);
    expect(list.find('railway-card').map((face) => face.disabled)).toEqual([true, false, true]);
    list.find('railway-card')[1]?.press();
    // The question stands on the list, which cannot be pressed meanwhile.
    expect([ask.hidden, list.hidden, list.inert, question.textContent, yes.textContent, no.textContent]).toEqual([false, false, true, 'Replace Railway 1 for good?', 'Yes, replace it', 'No, keep it']);
    no.press();
    expect([ask.hidden, list.hidden, list.inert, ui.isOpen()]).toEqual([true, false, false, true]);
    list.find('railway-card')[1]?.press();
    keydown?.(key('Escape'));
    expect([ask.hidden, ui.isOpen()]).toEqual([true, true]);
    list.find('railway-card')[1]?.press();
    yes.press();
    expect(yes.disabled).toBe(true);
    vi.advanceTimersByTime(ARM_MS);
    yes.press(2);
    expect(callbacks.onReplace).not.toHaveBeenCalled();
    yes.press();
    expect(callbacks.onReplace).toHaveBeenCalledExactlyOnceWith(CARDS[1]);
    expect(ui.isOpen()).toBe(false);
  });

  it('asks on its own, and No closes it again', () => {
    const { ui, screen, yes, no, list } = setUp();
    const go = vi.fn();
    list.hidden = false;
    ui.ask('Leave?', 'Yes, leave it', go);
    expect([ui.isOpen(), list.hidden, screen.dataset.alone]).toEqual([true, true, 'true']);
    keydown?.(key('Escape'));
    expect(ui.isOpen()).toBe(false);
    ui.ask('Leave?', 'Yes, leave it', go);
    no.press();
    expect(ui.isOpen()).toBe(false);
    ui.ask('Leave?', 'Yes, leave it', go);
    vi.advanceTimersByTime(ARM_MS);
    yes.press();
    expect(go).toHaveBeenCalledOnce();
  });

  it('says so when none of them can be replaced', () => {
    const { ui, note } = setUp();
    ui.show([CARDS[0] as RailwayCard, CARDS[2] as RailwayCard], 'replace', null);
    expect([note.hidden, note.textContent]).toEqual([false, 'These cannot be replaced.']);
  });
});
