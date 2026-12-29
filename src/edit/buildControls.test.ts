/** The building screen's DOM adapter, against hand-built stand-ins (the suite has no DOM). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Tool } from './edit';
import { attachBuildControls, type BuildHandlers, type BuildView, createDrawHint, HINT_MS, NOTE_MS } from './buildControls';

class Fake {
  readonly dataset: Record<string, string> = {};
  readonly attributes: Record<string, string> = {};
  readonly listeners = new Map<string, (event: unknown) => void>();
  readonly kids: Fake[] = [];
  textContent = '';
  hidden = false;
  disabled = false;
  blurred = 0;
  constructor(data: Record<string, string> = {}, kids: Fake[] = []) {
    Object.assign(this.dataset, data);
    this.kids = kids;
  }
  private all(): Fake[] {
    return [this as Fake, ...this.kids.flatMap((kid) => kid.all())];
  }
  private matches(selector: string): boolean {
    return [...selector.matchAll(/\[data-([\w-]+)(?:="([^"]*)")?\]/g)].every(([, key, value]) => {
      const held = this.dataset[key ?? ''];
      return held !== undefined && (value === undefined || held === value);
    });
  }
  querySelectorAll(selector: string): Fake[] {
    return this.all().filter((one) => selector.startsWith('[') && one.matches(selector));
  }
  querySelector(selector: string): Fake | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  closest(selector: string): Fake | null {
    return this.matches(selector) ? this : null;
  }
  contains(other: Fake): boolean {
    return this.all().includes(other);
  }
  addEventListener(type: string, listener: (event: unknown) => void): void {
    this.listeners.set(type, listener);
  }
  removeEventListener(type: string): void {
    this.listeners.delete(type);
  }
  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }
  removeAttribute(name: string): void {
    Reflect.deleteProperty(this.attributes, name);
  }
  blur(): void {
    this.blurred += 1;
  }
  focus(): void {}
  press(button: Fake, detail = 1): void {
    this.listeners.get('click')?.({ target: button, detail });
  }
}

const rows = ['track', 'station', 'decorate', 'rub', 'undo', 'redo', 'more', 'drive', 'trees', 'houses', 'road', 'slope', 'up', 'down', 'whole', 'view-left', 'table', 'tools'];
const element = (value: Fake): HTMLElement => value as unknown as HTMLElement;

function setUp() {
  const buttons = Object.fromEntries(rows.map((name) => [name, new Fake({ row: name })])) as Record<string, Fake>;
  const subs = Object.fromEntries(['main', 'trees', 'more', 'slope', 'table'].map((name) => [name, new Fake({ sub: name })])) as Record<string, Fake>;
  const bar = new Fake({}, [...Object.values(buttons), ...Object.values(subs)]);
  const message = new Fake();
  const flip = new Fake({ card: 'flip' });
  const remove = new Fake({ card: 'remove' });
  const card = new Fake({}, [flip, remove]);
  const cardName = new Fake();
  const handlers = {
    onToggle: vi.fn(),
    onTool: vi.fn(),
    onLayer: vi.fn(),
    onHistory: vi.fn(),
    onSlopeMode: vi.fn(),
    onBrushMode: vi.fn(),
    onBrushSize: vi.fn(),
    onFlipStation: vi.fn(),
    onRemoveStation: vi.fn(),
    onWholeTable: vi.fn(),
    onMoveView: vi.fn(),
  } satisfies BuildHandlers;
  const ui = attachBuildControls({ bar: element(bar), message: element(message), card: element(card), cardName: element(cardName) }, handlers);
  return { ui, buttons, subs, bar, message, card, cardName, flip, remove, handlers };
}

const view = (change: Partial<BuildView> = {}): BuildView => ({
  editing: true,
  tool: 'paint',
  layer: 'track',
  brushMode: 'tree',
  slopeMode: 'raise',
  message: 'Hold and drag to lay track.',
  canUndo: false,
  canRedo: false,
  drive: 'blocked',
  bigTable: false,
  station: null,
  ...change,
});

describe('the building row', () => {
  it('shows only while building, with the message and the DRIVE state', () => {
    const { ui, bar, message, buttons } = setUp();
    ui.render(view());
    expect(bar.hidden).toBe(false);
    expect(message.textContent).toBe('Hold and drag to lay track.');
    expect(buttons.drive?.dataset.ready).toBe('blocked');
    expect(buttons.undo?.disabled).toBe(true);
    for (const drive of ['ready', 'glow'] as const) {
      ui.render(view({ drive, canUndo: true }));
      expect(buttons.drive?.dataset.ready).toBe(drive);
    }
    expect(buttons.undo?.disabled).toBe(false);
    ui.render(view({ editing: false }));
    expect(bar.hidden).toBe(true);
  });

  const shownSets = (subs: Record<string, Fake>): string[] => Object.entries(subs).filter(([, sub]) => !sub.hidden).map(([name]) => name);

  it('swaps in More, keeps it for Road, and Tools goes back to Track', () => {
    const { ui, bar, buttons, subs, handlers } = setUp();
    ui.render(view());
    expect(shownSets(subs)).toEqual(['main']);
    bar.press(buttons.more as Fake);
    expect(shownSets(subs)).toEqual(['more']);
    bar.press(buttons.road as Fake);
    expect(handlers.onTool).toHaveBeenLastCalledWith('paint');
    expect(handlers.onLayer).toHaveBeenLastCalledWith('road');
    expect(shownSets(subs)).toEqual(['more']);
    bar.press(buttons.tools as Fake);
    expect(shownSets(subs)).toEqual(['main']);
    expect(handlers.onLayer).toHaveBeenLastCalledWith('road');
    expect(handlers.onTool).toHaveBeenLastCalledWith('paint');
    expect(buttons.tools?.blurred).toBe(1);
  });

  it('goes back on a second press of More or Table', () => {
    const { ui, bar, buttons, subs } = setUp();
    ui.render(view({ bigTable: true }));
    for (const [name, set] of [['more', 'more'], ['table', 'table']] as const) {
      bar.press(buttons[name] as Fake);
      expect(shownSets(subs)).toEqual([set]);
      bar.press(buttons[name] as Fake);
      expect(shownSets(subs)).toEqual(['main']);
    }
  });

  it('shows the whole of a small table from Table, with no set of its own', () => {
    const { ui, bar, buttons, subs, handlers } = setUp();
    ui.render(view());
    bar.press(buttons.table as Fake);
    expect(handlers.onWholeTable).toHaveBeenCalledOnce();
    expect(shownSets(subs)).toEqual(['main']);
  });

  it('drops the second click of a double-click only when the first swapped the set', () => {
    const { ui, bar, buttons, subs, handlers } = setUp();
    // As in the app: a choice is drawn at once.
    handlers.onTool.mockImplementation((tool: Tool) => ui.render(view({ tool })));
    ui.render(view());
    bar.press(buttons.decorate as Fake, 1);
    bar.press(buttons.houses as Fake, 2);
    expect(shownSets(subs)).toEqual(['trees']);
    expect(handlers.onBrushMode).toHaveBeenLastCalledWith('tree');
    bar.press(buttons.tools as Fake, 1);
    bar.press(buttons.more as Fake, 2);
    bar.press(buttons.more as Fake, 3);
    expect(shownSets(subs)).toEqual(['main']);
    bar.press(buttons.undo as Fake, 1);
    bar.press(buttons.undo as Fake, 2);
    expect(handlers.onHistory).toHaveBeenCalledTimes(2);
  });

  it('closes an open set when a key picks another tool', () => {
    const { ui, bar, buttons, subs } = setUp();
    ui.render(view());
    bar.press(buttons.more as Fake);
    ui.render(view({ tool: 'station' }));
    expect(shownSets(subs)).toEqual(['main']);
  });

  it('shows Trees and Houses for the brush, at one square, and Up and Down for Slope', () => {
    const { ui, bar, buttons, subs, handlers } = setUp();
    ui.render(view());
    bar.press(buttons.decorate as Fake);
    expect(handlers.onBrushMode).toHaveBeenLastCalledWith('tree');
    expect(handlers.onBrushSize).toHaveBeenLastCalledWith('small');
    expect(handlers.onTool).toHaveBeenLastCalledWith('scenery');
    ui.render(view({ tool: 'scenery' }));
    expect(shownSets(subs)).toEqual(['trees']);
    bar.press(buttons.houses as Fake);
    expect(handlers.onBrushMode).toHaveBeenLastCalledWith('building');
    ui.render(view({ tool: 'slope' }));
    expect(shownSets(subs)).toEqual(['slope']);
    bar.press(buttons.down as Fake);
    expect(handlers.onSlopeMode).toHaveBeenLastCalledWith('lower');
    expect(shownSets(subs)).toEqual(['slope']);
  });

  it('passes Undo, DRIVE and the table buttons on, and keeps focus after a key press', () => {
    const { ui, bar, buttons, subs, handlers } = setUp();
    ui.render(view({ bigTable: true }));
    bar.press(buttons.table as Fake);
    expect(shownSets(subs)).toEqual(['table']);
    bar.press(buttons.undo as Fake);
    expect(handlers.onHistory).toHaveBeenLastCalledWith('undo');
    bar.press(buttons.drive as Fake, 0);
    expect(handlers.onToggle).toHaveBeenCalledOnce();
    expect(buttons.drive?.blurred).toBe(0);
    bar.press(buttons.whole as Fake);
    bar.press(buttons['view-left'] as Fake);
    expect(handlers.onWholeTable).toHaveBeenCalledOnce();
    expect(handlers.onMoveView).toHaveBeenLastCalledWith(-1, 0);
  });

  it('stands the picked station in the message’s place, and a new note wins for a while', () => {
    vi.useFakeTimers();
    const { ui, message, card, cardName, flip, remove, handlers } = setUp();
    ui.render(view({ tool: 'station', message: '' }));
    expect([card.hidden, message.hidden]).toEqual([true, true]);
    ui.render(view({ tool: 'station', station: 'Mill Street', message: '' }));
    expect([card.hidden, message.hidden, cardName.textContent]).toEqual([false, true, 'Mill Street']);
    ui.render(view({ tool: 'station', station: 'Mill Street', message: 'Red square: track is in the way.' }));
    expect([card.hidden, message.hidden, message.dataset.size]).toEqual([true, false, '18']);
    vi.advanceTimersByTime(NOTE_MS);
    expect([card.hidden, message.hidden]).toEqual([false, true]);
    card.press(flip);
    card.press(remove);
    expect(handlers.onFlipStation).toHaveBeenCalledOnce();
    expect(handlers.onRemoveStation).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });
});

describe('the drawn hand', () => {
  afterEach(() => vi.useRealTimers());
  it('shows for one run, and goes at once when asked', () => {
    vi.useFakeTimers();
    const svg = new Fake();
    const hint = createDrawHint(element(svg));
    svg.attributes.hidden = '';
    hint.show();
    expect('hidden' in svg.attributes).toBe(false);
    vi.advanceTimersByTime(HINT_MS);
    expect('hidden' in svg.attributes).toBe(true);
    hint.show();
    hint.hide();
    expect('hidden' in svg.attributes).toBe(true);
  });
});
