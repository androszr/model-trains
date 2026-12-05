/**
 * The editor's DOM adapter, against hand-built stand-ins for the few DOM
 * pieces it touches (the suite runs in plain Node with no DOM).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type BoardSize, MAX_BOARD_SIZE, MIN_BOARD_SIZE } from './boardSize';
import { attachEditControls } from './controls';
import type { Layer, Tool } from './edit';

type Listener = (event: unknown) => void;

/** Which `data-*` key a `[data-…]` selector asks for. */
const dataKey = (selector: string): string => (selector.includes('data-size') ? 'size' : selector.includes('confirm') ? 'confirm' : selector.includes('history') ? 'history' : selector.includes('layer') ? 'layer' : 'tool');

class FakeElement {
  readonly listeners = new Map<string, Listener>();
  readonly dataset: Record<string, string> = {};
  readonly attributes: Record<string, string> = {};
  readonly children: FakeElement[] = [];
  textContent = '';
  hidden = false;
  value = '';
  min = '';
  max = '';
  step = '';
  valueAsNumber = Number.NaN;
  disabled = false;
  writes = 0;
  parent: FakeElement | null = null;
  blurred = 0;
  constructor(readonly tagName: string, tool?: string, layer?: string, history?: string, confirm?: string) {
    if (confirm) this.dataset.confirm = confirm;
    if (tool) this.dataset.tool = tool;
    if (layer) this.dataset.layer = layer;
    if (history) this.dataset.history = history;
  }
  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }
  yes: FakeElement | null = null;
  focused = 0;
  querySelector(selector: string): FakeElement | null {
    return selector.includes('data-confirm="yes"') ? this.yes : null;
  }
  focus(): void {
    this.focused += 1;
  }
  querySelectorAll(selector: string): FakeElement[] {
    const key = dataKey(selector);
    return this.children.filter((child) => key in child.dataset);
  }
  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, listener);
  }
  removeEventListener(type: string): void {
    this.listeners.delete(type);
  }
  contains(other: unknown): boolean {
    for (let node = other as FakeElement | null; node; node = node.parent) if (node === this) return true;
    return false;
  }
  closest(selector: string): FakeElement | null {
    const matches = selector === 'button' ? this.tagName === 'BUTTON' : dataKey(selector) in this.dataset;
    if (matches) return this;
    return this.parent ? this.parent.closest(selector) : null;
  }
  blur(): void {
    this.blurred += 1;
  }
}

const noClear = { onClear: () => undefined, onConfirmClear: () => undefined, onCancelClear: () => undefined, onSizeStep: () => undefined };
const windowListeners = new Map<string, Listener>();

beforeEach(() => {
  windowListeners.clear();
  vi.stubGlobal('Element', FakeElement);
  vi.stubGlobal('HTMLElement', FakeElement);
  vi.stubGlobal('window', {
    addEventListener: (type: string, l: Listener) => windowListeners.set(type, l),
    removeEventListener: (type: string) => windowListeners.delete(type),
  });
  vi.stubGlobal('document', { activeElement: null });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function setup() {
  const panel = new FakeElement('SECTION');
  const toggle = new FakeElement('BUTTON');
  const tools = new FakeElement('DIV');
  const problems = new FakeElement('OUTPUT');
  const buttons = (['straight', 'curve', 'remove', 'paint', 'erase'] as const).map((tool) => {
    const button = new FakeElement('BUTTON', tool);
    button.parent = tools;
    tools.children.push(button);
    return button;
  });
  const layerButtons = (['track', 'road'] as const).map((layer) => {
    const button = new FakeElement('BUTTON', undefined, layer);
    button.parent = tools;
    tools.children.push(button);
    return button;
  });
  const [undoButton, redoButton] = (['undo', 'redo'] as const).map((action) => {
    const button = new FakeElement('BUTTON', undefined, undefined, action);
    button.parent = tools;
    tools.children.push(button);
    return button;
  }) as [FakeElement, FakeElement];
  const toggles: number[] = [];
  const picked: Tool[] = [];
  const layers: Layer[] = [];
  const stepped: string[] = [];
  const heights: number[] = [];
  const hillSteps: number[] = [];
  const hill = new FakeElement('DIV');
  const hillHeight = new FakeElement('INPUT');
  const hillValue = new FakeElement('OUTPUT');
  const ui = attachEditControls(
    { panel, toggle, tools, problems, hill, hillHeight, hillValue } as unknown as Parameters<typeof attachEditControls>[0],
    { onToggle: () => toggles.push(1), onTool: (t) => picked.push(t), onLayer: (l) => layers.push(l), onHistory: (a) => stepped.push(a), onHillHeight: (h) => heights.push(h), onHillStep: (d) => hillSteps.push(d), ...noClear },
  );
  return { panel, toggle, tools, problems, buttons, layerButtons, toggles, picked, layers, stepped, undoButton, redoButton, ui, hill, hillHeight, hillValue, heights, hillSteps };
}

const key = (k: string, extra: Record<string, unknown> = {}) => ({
  key: k,
  code: '',
  repeat: false,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  target: null,
  preventDefault: () => undefined,
  ...extra,
});

describe('attachEditControls', () => {
  it('a click on the toggle asks to switch editing', () => {
    const { toggle, toggles } = setup();
    toggle.listeners.get('click')?.({});
    expect(toggles).toHaveLength(1);
  });

  it('a click inside a tool button picks that tool', () => {
    const { tools, buttons, picked } = setup();
    tools.listeners.get('click')?.({ target: buttons[1] });
    expect(picked).toEqual(['curve']);
  });

  it('a click on the Paint or Erase button picks that stroke tool', () => {
    const { tools, buttons, picked } = setup();
    tools.listeners.get('click')?.({ target: buttons[3] });
    tools.listeners.get('click')?.({ target: buttons[4] });
    expect(picked).toEqual(['paint', 'erase']);
  });

  it('window keys: P picks Paint and X picks Erase', () => {
    const { picked } = setup();
    windowListeners.get('keydown')?.(key('p'));
    windowListeners.get('keydown')?.(key('X'));
    expect(picked).toEqual(['paint', 'erase']);
  });

  it('a click on an unknown tool picks nothing', () => {
    const { tools, buttons, picked } = setup();
    if (buttons[0]) buttons[0].dataset.tool = 'bulldoze';
    tools.listeners.get('click')?.({ target: buttons[0] });
    expect(picked).toEqual([]);
  });

  it('window keys: B toggles and 1 picks Straight', () => {
    const { toggles, picked } = setup();
    windowListeners.get('keydown')?.(key('B'));
    windowListeners.get('keydown')?.(key('1'));
    windowListeners.get('keydown')?.(key('y'));
    expect(toggles).toHaveLength(1);
    expect(picked).toEqual(['straight']);
  });

  it('a click on a layer button picks that layer, and an unknown layer picks nothing', () => {
    const { tools, layerButtons, layers, picked } = setup();
    tools.listeners.get('click')?.({ target: layerButtons[1] });
    expect(layers).toEqual(['road']);
    if (layerButtons[0]) layerButtons[0].dataset.layer = 'sky';
    tools.listeners.get('click')?.({ target: layerButtons[0] });
    expect(layers).toEqual(['road']);
    expect(picked).toEqual([]);
  });

  it('window key T flips the layer from the last rendered view, and only while editing', () => {
    const { layers, ui } = setup();
    windowListeners.get('keydown')?.(key('T'));
    ui.render({ editing: false, tool: 'straight', layer: 'track', problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null });
    windowListeners.get('keydown')?.(key('T'));
    expect(layers).toEqual([]);
    ui.render({ editing: true, tool: 'straight', layer: 'track', problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null });
    windowListeners.get('keydown')?.(key('t'));
    ui.render({ editing: true, tool: 'straight', layer: 'road', problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null });
    windowListeners.get('keydown')?.(key('t'));
    expect(layers).toEqual(['road', 'track']);
  });

  it('render marks the chosen layer button pressed', () => {
    const { layerButtons, ui } = setup();
    ui.render({ editing: true, tool: 'straight', layer: 'road', problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null });
    expect(layerButtons.map((b) => b.attributes['aria-pressed'])).toEqual(['false', 'true']);
    ui.render({ editing: true, tool: 'straight', layer: 'track', problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null });
    expect(layerButtons.map((b) => b.attributes['aria-pressed'])).toEqual(['true', 'false']);
  });

  it('a mouse press on a tool button keeps focus off it', () => {
    const { tools, buttons } = setup();
    let prevented = 0;
    tools.listeners.get('mousedown')?.({ target: buttons[0], preventDefault: () => (prevented += 1) });
    expect(prevented).toBe(1);
  });

  it('render writes the toggle, hides the panel when not editing, and marks the chosen tool', () => {
    const { panel, toggle, buttons, ui } = setup();
    ui.render({ editing: false, tool: 'curve', layer: 'track', problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null });
    expect(toggle.textContent).toBe('Edit layout');
    expect(toggle.attributes['aria-pressed']).toBe('false');
    expect(panel.hidden).toBe(true);
    ui.render({ editing: true, tool: 'curve', layer: 'track', problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null });
    expect(toggle.textContent).toBe('Done editing');
    expect(toggle.attributes['aria-pressed']).toBe('true');
    expect(panel.hidden).toBe(false);
    expect(buttons.map((b) => b.attributes['aria-pressed'])).toEqual(['false', 'true', 'false', 'false', 'false']);
    ui.render({ editing: true, tool: 'paint', layer: 'track', problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null });
    expect(buttons.map((b) => b.attributes['aria-pressed'])).toEqual(['false', 'false', 'false', 'true', 'false']);
  });

  it('render puts the note before the problems and hides the output when there is no text', () => {
    const { problems, ui } = setup();
    ui.render({ editing: true, tool: 'straight', layer: 'track', problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null });
    expect(problems.hidden).toBe(true);
    ui.render({ editing: true, tool: 'straight', layer: 'track', problems: '1 problem:\n- Bad.', note: 'Careful.', canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null });
    expect(problems.textContent).toBe('Careful.\n1 problem:\n- Bad.');
    expect(problems.hidden).toBe(false);
    ui.render({ editing: true, tool: 'straight', layer: 'track', problems: '', note: 'Only a note.', canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null });
    expect(problems.textContent).toBe('Only a note.');
  });

  it('dispose removes every listener', () => {
    const { toggle, tools, ui } = setup();
    ui.dispose();
    expect(toggle.listeners.size).toBe(0);
    expect(tools.listeners.size).toBe(0);
    expect(windowListeners.size).toBe(0);
  });

  it('with no elements at all the keys still dispatch and nothing throws', () => {
    const toggles: number[] = [];
    const ui = attachEditControls(undefined, { onToggle: () => toggles.push(1), onTool: () => undefined, onLayer: () => undefined, onHistory: () => undefined, onHillHeight: () => undefined, onHillStep: () => undefined, ...noClear });
    windowListeners.get('keydown')?.(key('b'));
    expect(toggles).toHaveLength(1);
    expect(() => ui.render({ editing: true, tool: 'tree', layer: 'track', problems: 'x', note: 'y', canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null })).not.toThrow();
    ui.dispose();
  });

  it('a click on an undo or redo button asks to step, and an unknown one does nothing', () => {
    const { tools, undoButton, redoButton, stepped } = setup();
    tools.listeners.get('click')?.({ target: undoButton });
    tools.listeners.get('click')?.({ target: redoButton });
    undoButton.dataset.history = 'other';
    tools.listeners.get('click')?.({ target: undoButton });
    expect(stepped).toEqual(['undo', 'redo']);
  });

  it('Cmd+Z while editing undoes and is kept from the browser', () => {
    const { ui, stepped } = setup();
    ui.render({ editing: true, tool: 'straight', layer: 'track', problems: '', note: null, canUndo: true, canRedo: false, hillHeight: null, confirming: false, boardSize: null });
    let prevented = 0;
    windowListeners.get('keydown')?.(key('z', { metaKey: true, preventDefault: () => (prevented += 1) }));
    windowListeners.get('keydown')?.(key('Z', { metaKey: true, shiftKey: true, preventDefault: () => (prevented += 1) }));
    expect(stepped).toEqual(['undo', 'redo']);
    expect(prevented).toBe(2);
  });

  it('the same chord outside editing, or before any render, is left alone', () => {
    const { ui, stepped } = setup();
    let prevented = 0;
    const press = () => windowListeners.get('keydown')?.(key('z', { metaKey: true, preventDefault: () => (prevented += 1) }));
    press();
    ui.render({ editing: false, tool: 'straight', layer: 'track', problems: '', note: null, canUndo: true, canRedo: false, hillHeight: null, confirming: false, boardSize: null });
    press();
    expect(stepped).toEqual([]);
    expect(prevented).toBe(0);
  });

  it('render sets the undo and redo buttons disabled from canUndo and canRedo, writing only on change', () => {
    const { ui, undoButton, redoButton } = setup();
    ui.render({ editing: true, tool: 'straight', layer: 'track', problems: '', note: null, canUndo: false, canRedo: true, hillHeight: null, confirming: false, boardSize: null });
    expect(undoButton.disabled).toBe(true);
    expect(redoButton.disabled).toBe(false);
    let writes = 0;
    for (const button of [undoButton, redoButton]) {
      let value = button.disabled;
      Object.defineProperty(button, 'disabled', {
        get: () => value,
        set: (v: boolean) => {
          writes += 1;
          value = v;
        },
      });
    }
    ui.render({ editing: true, tool: 'straight', layer: 'track', problems: '', note: null, canUndo: false, canRedo: true, hillHeight: null, confirming: false, boardSize: null });
    expect(writes).toBe(0);
    ui.render({ editing: true, tool: 'straight', layer: 'track', problems: '', note: null, canUndo: true, canRedo: true, hillHeight: null, confirming: false, boardSize: null });
    expect(undoButton.disabled).toBe(false);
  });

  it('with no elements the chords still dispatch while editing and nothing throws', () => {
    const stepped: string[] = [];
    const ui = attachEditControls(undefined, { onToggle: () => undefined, onTool: () => undefined, onLayer: () => undefined, onHistory: (a) => stepped.push(a), onHillHeight: () => undefined, onHillStep: () => undefined, ...noClear });
    ui.render({ editing: true, tool: 'tree', layer: 'track', problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null });
    windowListeners.get('keydown')?.(key('y', { ctrlKey: true }));
    expect(stepped).toEqual(['redo']);
  });

  it('a mouse press on an undo button keeps focus off it', () => {
    const { tools, undoButton } = setup();
    let prevented = 0;
    tools.listeners.get('mousedown')?.({ target: undoButton, preventDefault: () => (prevented += 1) });
    expect(prevented).toBe(1);
  });

  it('sets the slider range from the checker constants at attach', () => {
    const { hillHeight } = setup();
    expect([hillHeight.min, hillHeight.max, hillHeight.step]).toEqual(['0.8', '2', '0.1']);
  });

  it('an input on the slider asks for that height', () => {
    const { hillHeight, heights } = setup();
    hillHeight.valueAsNumber = 1.3;
    hillHeight.listeners.get('input')?.({});
    expect(heights).toEqual([1.3]);
  });

  it('the ] key asks for one step up and [ one step down', () => {
    const { hillSteps } = setup();
    windowListeners.get('keydown')?.(key(']'));
    windowListeners.get('keydown')?.(key('['));
    expect(hillSteps).toEqual([1, -1]);
  });

  it('shows the hill row with the height only when there is a hill, writing only on change', () => {
    const { hill, hillHeight, hillValue, ui } = setup();
    const base = { editing: true, tool: 'straight', layer: 'track', problems: '', note: null, canUndo: false, canRedo: false } as const;
    ui.render({ ...base, hillHeight: null, confirming: false, boardSize: null });
    expect(hill.hidden).toBe(true);
    ui.render({ ...base, hillHeight: 1.2, confirming: false, boardSize: null });
    expect(hill.hidden).toBe(false);
    expect(hillHeight.value).toBe('1.2');
    expect(hillValue.textContent).toBe('1.2');
    let writes = 0;
    for (const target of [hillHeight, hillValue]) {
      for (const prop of ['value', 'textContent'] as const) {
        let held = target[prop];
        Object.defineProperty(target, prop, {
          get: () => held,
          set: (v: string) => {
            writes += 1;
            held = v;
          },
        });
      }
    }
    ui.render({ ...base, hillHeight: 1.2, confirming: false, boardSize: null });
    expect(writes).toBe(0);
  });

  it('while the Clear board question is open the hill slider is disabled and [ and ] ask for nothing', () => {
    const { hillHeight, hillSteps, ui } = setup();
    const base = { editing: true, tool: 'straight', layer: 'track', problems: '', note: null, canUndo: false, canRedo: false, hillHeight: 1.2 } as const;
    ui.render({ ...base, confirming: true, boardSize: null });
    expect(hillHeight.disabled).toBe(true);
    windowListeners.get('keydown')?.(key(']'));
    windowListeners.get('keydown')?.(key('['));
    expect(hillSteps).toEqual([]);
    ui.render({ ...base, confirming: false, boardSize: null });
    expect(hillHeight.disabled).toBe(false);
    windowListeners.get('keydown')?.(key(']'));
    expect(hillSteps).toEqual([1]);
  });

  describe('Clear board', () => {
    const view = (confirming: boolean, boardSize: BoardSize | null = null) => ({ editing: true, tool: 'straight' as const, layer: 'track' as const, problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming, boardSize });
    function withPrompt() {
      const clear = new FakeElement('BUTTON');
      const confirm = new FakeElement('DIV');
      const sizeCols = new FakeElement('OUTPUT');
      const sizeRows = new FakeElement('OUTPUT');
      const steppers = (['cols', 'rows'] as const).flatMap((axis) =>
        (['-1', '1'] as const).map((step) => {
          const button = new FakeElement('BUTTON');
          button.dataset.size = axis;
          button.dataset.step = step;
          button.parent = confirm;
          confirm.children.push(button);
          return button;
        }),
      );
      const [yes, no, other] = ['yes', 'no', 'maybe'].map((answer) => {
        const button = new FakeElement('BUTTON', undefined, undefined, undefined, answer);
        button.parent = confirm;
        confirm.children.push(button);
        return button;
      }) as [FakeElement, FakeElement, FakeElement];
      confirm.yes = yes;
      const calls: string[] = [];
      const picked: string[] = [];
      const steps: string[] = [];
      const ui = attachEditControls({ clear, confirm, sizeCols, sizeRows } as unknown as Parameters<typeof attachEditControls>[0], {
        onToggle: () => undefined,
        onTool: (t) => picked.push(t),
        onLayer: () => undefined,
        onHistory: () => undefined,
        onHillHeight: () => undefined,
        onHillStep: () => undefined,
        onClear: () => calls.push('clear'),
        onConfirmClear: () => calls.push('yes'),
        onCancelClear: () => calls.push('no'),
        onSizeStep: (axis, delta) => steps.push(`${axis}${delta}`),
      });
      return { clear, confirm, yes, no, other, calls, picked, steps, steppers, sizeCols, sizeRows, ui };
    }

    it('a click on Clear board asks to clear', () => {
      const { clear, calls } = withPrompt();
      clear.listeners.get('click')?.({});
      expect(calls).toEqual(['clear']);
    });

    it('Yes confirms, No cancels and any other answer does nothing', () => {
      const { confirm, yes, no, other, calls } = withPrompt();
      confirm.listeners.get('click')?.({ target: yes });
      confirm.listeners.get('click')?.({ target: no });
      confirm.listeners.get('click')?.({ target: other });
      expect(calls).toEqual(['yes', 'no']);
    });

    it('render shows the question, disables the button and focuses Yes once; hides it again after', () => {
      const { clear, confirm, yes, ui } = withPrompt();
      ui.render(view(true));
      expect(confirm.hidden).toBe(false);
      expect(clear.attributes['aria-disabled']).toBe('true');
      expect(yes.focused).toBe(1);
      ui.render(view(true));
      expect(yes.focused).toBe(1);
      ui.render(view(false));
      expect(confirm.hidden).toBe(true);
      expect(clear.attributes['aria-disabled']).toBe('false');
    });

    it('gives focus back to Clear board when the question closes', () => {
      const { clear, ui } = withPrompt();
      ui.render(view(true));
      expect(clear.focused).toBe(0);
      ui.render(view(false));
      expect(clear.focused).toBe(1);
    });

    it('Escape means No only while the question is open', () => {
      const { calls, ui } = withPrompt();
      ui.render(view(false));
      windowListeners.get('keydown')?.(key('Escape'));
      expect(calls).toEqual([]);
      ui.render(view(true));
      windowListeners.get('keydown')?.(key('Escape'));
      expect(calls).toEqual(['no']);
    });

    it('while the question is open B and 1 and a click on Clear board dispatch nothing', () => {
      const { clear, calls, picked, ui } = withPrompt();
      ui.render(view(true));
      windowListeners.get('keydown')?.(key('b'));
      windowListeners.get('keydown')?.(key('1'));
      clear.listeners.get('click')?.({});
      expect(picked).toEqual([]);
      expect(calls).toEqual([]);
    });

    it('a click on a stepper reports its axis and direction; a bad step reports nothing', () => {
      const { confirm, steppers, steps } = withPrompt();
      const [colsDown, colsUp, rowsDown] = steppers as [FakeElement, FakeElement, FakeElement];
      confirm.listeners.get('click')?.({ target: colsUp });
      confirm.listeners.get('click')?.({ target: rowsDown });
      confirm.listeners.get('click')?.({ target: colsDown });
      expect(steps).toEqual(['cols1', 'rows-1', 'cols-1']);
      const bad = new FakeElement('BUTTON');
      bad.dataset.size = 'cols';
      bad.dataset.step = '2';
      bad.parent = confirm;
      confirm.children.push(bad);
      confirm.listeners.get('click')?.({ target: bad });
      expect(steps).toHaveLength(3);
    });

    it('render writes the size into the readouts and leaves every stepper enabled inside the range', () => {
      const { steppers, sizeCols, sizeRows, ui } = withPrompt();
      ui.render(view(true, { cols: 40, rows: 24 }));
      expect(sizeCols.textContent).toBe('40');
      expect(sizeRows.textContent).toBe('24');
      expect(steppers.every((button) => !button.disabled)).toBe(true);
    });

    it('greys the minus buttons at the smallest size and the plus buttons at the largest', () => {
      const { steppers, ui } = withPrompt();
      ui.render(view(true, MIN_BOARD_SIZE));
      expect(steppers.map((button) => button.disabled)).toEqual([true, false, true, false]);
      ui.render(view(true, MAX_BOARD_SIZE));
      expect(steppers.map((button) => button.disabled)).toEqual([false, true, false, true]);
    });

    it('moves focus to the partner stepper when the focused one greys out at its limit', () => {
      const { steppers, ui } = withPrompt();
      const [colsDown, colsUp] = steppers as [FakeElement, FakeElement];
      ui.render(view(true, { cols: 9, rows: 24 }));
      vi.stubGlobal('document', { activeElement: colsDown });
      const before = colsUp.focused;
      ui.render(view(true, MIN_BOARD_SIZE));
      expect(colsDown.disabled).toBe(true);
      expect(colsUp.focused).toBe(before + 1);
    });

    it('writes the same size once, and nothing for a null size', () => {
      const { sizeCols, ui } = withPrompt();
      ui.render(view(true, { cols: 12, rows: 9 }));
      sizeCols.textContent = 'changed elsewhere';
      ui.render(view(true, { cols: 12, rows: 9 }));
      expect(sizeCols.textContent).toBe('changed elsewhere');
      ui.render(view(false, null));
      expect(sizeCols.textContent).toBe('changed elsewhere');
    });

    it('missing readouts throw nothing', () => {
      const ui = attachEditControls({ clear: null, confirm: null, sizeCols: null, sizeRows: null } as unknown as Parameters<typeof attachEditControls>[0], { onToggle: () => undefined, onTool: () => undefined, onLayer: () => undefined, onHistory: () => undefined, onHillHeight: () => undefined, onHillStep: () => undefined, ...noClear });
      expect(() => ui.render(view(true, { cols: 40, rows: 24 }))).not.toThrow();
    });

    it('dispose removes the new listeners', () => {
      const { clear, confirm, ui } = withPrompt();
      ui.dispose();
      expect(clear.listeners.size).toBe(0);
      expect(confirm.listeners.size).toBe(0);
    });

    it('a missing clear button and prompt throw nothing', () => {
      const ui = attachEditControls({ clear: null, confirm: null } as unknown as Parameters<typeof attachEditControls>[0], { onToggle: () => undefined, onTool: () => undefined, onLayer: () => undefined, onHistory: () => undefined, onHillHeight: () => undefined, onHillStep: () => undefined, ...noClear });
      expect(() => ui.render(view(true))).not.toThrow();
      expect(() => ui.dispose()).not.toThrow();
    });
  });
});
