/**
 * The editor's DOM adapter, against hand-built stand-ins for the few DOM
 * pieces it touches (the suite runs in plain Node with no DOM).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type BoardSize, MAX_BOARD_SIZE, MIN_BOARD_SIZE } from './boardSize';
import { attachEditControls, type ResizeView } from './controls';
import { MAX_STATION_NAME_LENGTH } from './station';
import type { Layer, Tool } from './edit';
import { NO_TRIM, SIDES } from './resize';

type Listener = (event: unknown) => void;

/** Which `data-*` key a `[data-…]` selector asks for. */
const dataKey = (selector: string): string => (selector.includes('data-edge-value') ? 'edgeValue' : selector.includes('data-edge') ? 'edge' : selector.includes('data-resize') ? 'resize' : selector.includes('data-size') ? 'size' : selector.includes('confirm') ? 'confirm' : selector.includes('history') ? 'history' : selector.includes('layer') ? 'layer' : 'tool');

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
  firstPlus: FakeElement | null = null;
  submit: FakeElement | null = null;
  maxLength = -1;
  querySelector(selector: string): FakeElement | null {
    if (selector === 'button[type="submit"]') return this.submit;
    if (selector === '[data-edge][data-step="1"]') return this.firstPlus;
    if (selector.includes('data-resize="yes"')) return this.yes;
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

const noPrompts = {
  onClear: () => undefined,
  onConfirmClear: () => undefined,
  onCancelClear: () => undefined,
  onCancelDrag: () => undefined,
  onSizeStep: () => undefined,
  onResize: () => undefined,
  onResizeStep: () => undefined,
  onConfirmResize: () => undefined,
  onCancelResize: () => undefined,
  onRemoveStation: () => undefined,
  onMoveStation: () => undefined,
  onFlipStation: () => undefined,
  onRenameStation: () => undefined,
  onPlatformLength: () => undefined,
};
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
    { onToggle: () => toggles.push(1), onTool: (t) => picked.push(t), onLayer: (l) => layers.push(l), onHistory: (a) => stepped.push(a), onHillHeight: (h) => heights.push(h), onHillStep: (d) => hillSteps.push(d), ...noPrompts },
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

  it('a click on the Bulldoze button picks the area tool, and the D key does too', () => {
    const { tools, buttons, picked } = setup();
    if (buttons[0]) buttons[0].dataset.tool = 'bulldoze';
    tools.listeners.get('click')?.({ target: buttons[0] });
    windowListeners.get('keydown')?.(key('d'));
    expect(picked).toEqual(['bulldoze', 'bulldoze']);
  });

  it('Escape with no question open throws the held box away once, only while editing', () => {
    const cancels: number[] = [];
    const ui = attachEditControls({} as unknown as Parameters<typeof attachEditControls>[0], {
      onToggle: () => undefined, onTool: () => undefined, onLayer: () => undefined, onHistory: () => undefined, onHillHeight: () => undefined, onHillStep: () => undefined,
      ...noPrompts, onCancelDrag: () => cancels.push(1),
    });
    windowListeners.get('keydown')?.(key('Escape'));
    expect(cancels).toEqual([]);
    ui.render({ editing: true, tool: 'bulldoze', layer: 'track', problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null });
    windowListeners.get('keydown')?.(key('Escape'));
    windowListeners.get('keydown')?.(key('Escape', { ctrlKey: true }));
    windowListeners.get('keydown')?.(key('Escape', { repeat: true }));
    expect(cancels).toEqual([1]);
  });

  it('with the Clear question open Escape answers No and does not cancel a box', () => {
    const calls: string[] = [];
    const clear = new FakeElement('BUTTON');
    const confirm = new FakeElement('DIV');
    const ui = attachEditControls({ clear, confirm } as unknown as Parameters<typeof attachEditControls>[0], {
      onToggle: () => undefined, onTool: () => undefined, onLayer: () => undefined, onHistory: () => undefined, onHillHeight: () => undefined, onHillStep: () => undefined,
      ...noPrompts, onCancelClear: () => calls.push('no'), onCancelDrag: () => calls.push('drag'),
    });
    ui.render({ editing: true, tool: 'bulldoze', layer: 'track', problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: true, boardSize: { cols: 8, rows: 6 }, resizing: false, resize: null });
    windowListeners.get('keydown')?.(key('Escape'));
    expect(calls).toEqual(['no']);
  });

  it('a click on an unknown tool picks nothing', () => {
    const { tools, buttons, picked } = setup();
    if (buttons[0]) buttons[0].dataset.tool = 'teleport';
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
    ui.render({ editing: false, tool: 'straight', layer: 'track', problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null });
    windowListeners.get('keydown')?.(key('T'));
    expect(layers).toEqual([]);
    ui.render({ editing: true, tool: 'straight', layer: 'track', problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null });
    windowListeners.get('keydown')?.(key('t'));
    ui.render({ editing: true, tool: 'straight', layer: 'road', problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null });
    windowListeners.get('keydown')?.(key('t'));
    expect(layers).toEqual(['road', 'track']);
  });

  it('render marks the chosen layer button pressed', () => {
    const { layerButtons, ui } = setup();
    ui.render({ editing: true, tool: 'straight', layer: 'road', problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null });
    expect(layerButtons.map((b) => b.attributes['aria-pressed'])).toEqual(['false', 'true']);
    ui.render({ editing: true, tool: 'straight', layer: 'track', problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null });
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
    ui.render({ editing: false, tool: 'curve', layer: 'track', problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null });
    expect(toggle.textContent).toBe('Edit layout');
    expect(toggle.attributes['aria-pressed']).toBe('false');
    expect(panel.hidden).toBe(true);
    ui.render({ editing: true, tool: 'curve', layer: 'track', problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null });
    expect(toggle.textContent).toBe('Done editing');
    expect(toggle.attributes['aria-pressed']).toBe('true');
    expect(panel.hidden).toBe(false);
    expect(buttons.map((b) => b.attributes['aria-pressed'])).toEqual(['false', 'true', 'false', 'false', 'false']);
    ui.render({ editing: true, tool: 'paint', layer: 'track', problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null });
    expect(buttons.map((b) => b.attributes['aria-pressed'])).toEqual(['false', 'false', 'false', 'true', 'false']);
  });

  it('render puts the note before the problems and hides the output when there is no text', () => {
    const { problems, ui } = setup();
    ui.render({ editing: true, tool: 'straight', layer: 'track', problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null });
    expect(problems.hidden).toBe(true);
    ui.render({ editing: true, tool: 'straight', layer: 'track', problems: '1 problem:\n- Bad.', note: 'Careful.', canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null });
    expect(problems.textContent).toBe('Careful.\n1 problem:\n- Bad.');
    expect(problems.hidden).toBe(false);
    ui.render({ editing: true, tool: 'straight', layer: 'track', problems: '', note: 'Only a note.', canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null });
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
    const ui = attachEditControls(undefined, { onToggle: () => toggles.push(1), onTool: () => undefined, onLayer: () => undefined, onHistory: () => undefined, onHillHeight: () => undefined, onHillStep: () => undefined, ...noPrompts });
    windowListeners.get('keydown')?.(key('b'));
    expect(toggles).toHaveLength(1);
    expect(() => ui.render({ editing: true, tool: 'tree', layer: 'track', problems: 'x', note: 'y', canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null })).not.toThrow();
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
    ui.render({ editing: true, tool: 'straight', layer: 'track', problems: '', note: null, canUndo: true, canRedo: false, hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null });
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
    ui.render({ editing: false, tool: 'straight', layer: 'track', problems: '', note: null, canUndo: true, canRedo: false, hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null });
    press();
    expect(stepped).toEqual([]);
    expect(prevented).toBe(0);
  });

  it('render sets the undo and redo buttons disabled from canUndo and canRedo, writing only on change', () => {
    const { ui, undoButton, redoButton } = setup();
    ui.render({ editing: true, tool: 'straight', layer: 'track', problems: '', note: null, canUndo: false, canRedo: true, hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null });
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
    ui.render({ editing: true, tool: 'straight', layer: 'track', problems: '', note: null, canUndo: false, canRedo: true, hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null });
    expect(writes).toBe(0);
    ui.render({ editing: true, tool: 'straight', layer: 'track', problems: '', note: null, canUndo: true, canRedo: true, hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null });
    expect(undoButton.disabled).toBe(false);
  });

  it('with no elements the chords still dispatch while editing and nothing throws', () => {
    const stepped: string[] = [];
    const ui = attachEditControls(undefined, { onToggle: () => undefined, onTool: () => undefined, onLayer: () => undefined, onHistory: (a) => stepped.push(a), onHillHeight: () => undefined, onHillStep: () => undefined, ...noPrompts });
    ui.render({ editing: true, tool: 'tree', layer: 'track', problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null });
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
    ui.render({ ...base, hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null });
    expect(hill.hidden).toBe(true);
    ui.render({ ...base, hillHeight: 1.2, confirming: false, boardSize: null, resizing: false, resize: null });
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
    ui.render({ ...base, hillHeight: 1.2, confirming: false, boardSize: null, resizing: false, resize: null });
    expect(writes).toBe(0);
  });

  it('while the Clear board question is open the hill slider is disabled and [ and ] ask for nothing', () => {
    const { hillHeight, hillSteps, ui } = setup();
    const base = { editing: true, tool: 'straight', layer: 'track', problems: '', note: null, canUndo: false, canRedo: false, hillHeight: 1.2 } as const;
    ui.render({ ...base, confirming: true, boardSize: null, resizing: false, resize: null });
    expect(hillHeight.disabled).toBe(true);
    windowListeners.get('keydown')?.(key(']'));
    windowListeners.get('keydown')?.(key('['));
    expect(hillSteps).toEqual([]);
    ui.render({ ...base, confirming: false, boardSize: null, resizing: false, resize: null });
    expect(hillHeight.disabled).toBe(false);
    windowListeners.get('keydown')?.(key(']'));
    expect(hillSteps).toEqual([1]);
  });

  describe('Clear board', () => {
    const view = (confirming: boolean, boardSize: BoardSize | null = null) => ({ editing: true, tool: 'straight' as const, layer: 'track' as const, problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming, boardSize, resizing: false, resize: null });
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
        onCancelDrag: () => undefined,
        onSizeStep: (axis, delta) => steps.push(`${axis}${delta}`),
        onResize: () => calls.push('resize'),
        onResizeStep: () => undefined,
        onConfirmResize: () => undefined,
        onCancelResize: () => calls.push('cancel-resize'),
        onRemoveStation: () => undefined,
        onMoveStation: () => undefined,
        onFlipStation: () => undefined,
        onRenameStation: () => undefined,
        onPlatformLength: () => undefined,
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
      const ui = attachEditControls({ clear: null, confirm: null, sizeCols: null, sizeRows: null } as unknown as Parameters<typeof attachEditControls>[0], { onToggle: () => undefined, onTool: () => undefined, onLayer: () => undefined, onHistory: () => undefined, onHillHeight: () => undefined, onHillStep: () => undefined, ...noPrompts });
      expect(() => ui.render(view(true, { cols: 40, rows: 24 }))).not.toThrow();
    });

    it('dispose removes the new listeners', () => {
      const { clear, confirm, ui } = withPrompt();
      ui.dispose();
      expect(clear.listeners.size).toBe(0);
      expect(confirm.listeners.size).toBe(0);
    });

    it('a missing clear button and prompt throw nothing', () => {
      const ui = attachEditControls({ clear: null, confirm: null } as unknown as Parameters<typeof attachEditControls>[0], { onToggle: () => undefined, onTool: () => undefined, onLayer: () => undefined, onHistory: () => undefined, onHillHeight: () => undefined, onHillStep: () => undefined, ...noPrompts });
      expect(() => ui.render(view(true))).not.toThrow();
      expect(() => ui.dispose()).not.toThrow();
    });
  });

  describe('Resize table', () => {
    const view = (resizing: boolean, resize: ResizeView | null = null, confirming = false) => ({ editing: true, tool: 'straight' as const, layer: 'track' as const, problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming, boardSize: null, resizing, resize });
    const open = (part: Partial<ResizeView> = {}): ResizeView => ({ trim: NO_TRIM, board: { cols: 40, rows: 24 }, size: { cols: 40, rows: 24 }, removal: 'Nothing will be removed.', ...part });
    function withResize() {
      const clear = new FakeElement('BUTTON');
      const resize = new FakeElement('BUTTON');
      const resizeConfirm = new FakeElement('DIV');
      const resizeSize = new FakeElement('OUTPUT');
      const resizeRemoval = new FakeElement('OUTPUT');
      const add = (element: FakeElement): FakeElement => {
        element.parent = resizeConfirm;
        resizeConfirm.children.push(element);
        return element;
      };
      const steppers = SIDES.flatMap((side) =>
        (['-1', '1'] as const).map((step) => {
          const button = add(new FakeElement('BUTTON'));
          button.dataset.edge = side;
          button.dataset.step = step;
          return button;
        }),
      );
      const readouts = SIDES.map((side) => {
        const output = add(new FakeElement('OUTPUT'));
        output.dataset.edgeValue = side;
        return output;
      });
      const [yes, no, other] = ['yes', 'no', 'maybe'].map((answer) => {
        const button = add(new FakeElement('BUTTON'));
        button.dataset.resize = answer;
        return button;
      }) as [FakeElement, FakeElement, FakeElement];
      resizeConfirm.yes = yes;
      resizeConfirm.firstPlus = steppers[1] ?? null;
      const calls: string[] = [];
      const picked: string[] = [];
      const steps: string[] = [];
      const ui = attachEditControls({ clear, resize, resizeConfirm, resizeSize, resizeRemoval } as unknown as Parameters<typeof attachEditControls>[0], {
        onToggle: () => calls.push('toggle'),
        onTool: (t) => picked.push(t),
        onLayer: () => undefined,
        onHistory: () => undefined,
        onHillHeight: () => undefined,
        onHillStep: () => undefined,
        onClear: () => calls.push('clear'),
        onConfirmClear: () => calls.push('yes-clear'),
        onCancelClear: () => calls.push('no-clear'),
        onCancelDrag: () => undefined,
        onSizeStep: () => undefined,
        onResize: () => calls.push('resize'),
        onResizeStep: (side, delta) => steps.push(`${side}${delta}`),
        onConfirmResize: () => calls.push('yes'),
        onCancelResize: () => calls.push('no'),
        onRemoveStation: () => undefined,
        onMoveStation: () => undefined,
        onFlipStation: () => undefined,
        onRenameStation: () => undefined,
        onPlatformLength: () => undefined,
      });
      const step = (side: string, delta: string): FakeElement => steppers.find((b) => b.dataset.edge === side && b.dataset.step === delta) as FakeElement;
      return { clear, resize, resizeConfirm, resizeSize, resizeRemoval, steppers, readouts, yes, no, other, calls, picked, steps, step, ui };
    }

    it('a click on Resize table asks to resize, and nothing while either question is open', () => {
      const { resize, calls, ui } = withResize();
      resize.listeners.get('click')?.({});
      expect(calls).toEqual(['resize']);
      ui.render(view(false, null, true));
      resize.listeners.get('click')?.({});
      ui.render(view(true, open()));
      resize.listeners.get('click')?.({});
      expect(calls).toEqual(['resize']);
    });

    it('a click on a side stepper reports the side and direction; a bad step reports nothing', () => {
      const { resizeConfirm, step, steps } = withResize();
      resizeConfirm.listeners.get('click')?.({ target: step('north', '1') });
      resizeConfirm.listeners.get('click')?.({ target: step('west', '-1') });
      const bad = new FakeElement('BUTTON');
      bad.dataset.edge = 'east';
      bad.dataset.step = '2';
      bad.parent = resizeConfirm;
      resizeConfirm.listeners.get('click')?.({ target: bad });
      expect(steps).toEqual(['north1', 'west-1']);
    });

    it('Yes confirms, No cancels and any other answer does nothing', () => {
      const { resizeConfirm, yes, no, other, calls } = withResize();
      resizeConfirm.listeners.get('click')?.({ target: yes });
      resizeConfirm.listeners.get('click')?.({ target: no });
      resizeConfirm.listeners.get('click')?.({ target: other });
      expect(calls).toEqual(['yes', 'no']);
    });

    it('render shows the question, focuses the first + once, writes the readouts and greys Yes and both buttons', () => {
      const { clear, resize, resizeConfirm, resizeSize, resizeRemoval, readouts, yes, steppers, ui } = withResize();
      const firstPlus = steppers[1] as FakeElement;
      ui.render(view(true, open()));
      expect(resizeConfirm.hidden).toBe(false);
      expect(firstPlus.focused).toBe(1);
      expect(readouts.map((r) => r.textContent)).toEqual(['0', '0', '0', '0']);
      expect(resizeSize.textContent).toBe('40 × 24 squares');
      expect(resizeRemoval.textContent).toBe('Nothing will be removed.');
      expect(yes.disabled).toBe(true);
      expect(clear.attributes['aria-disabled']).toBe('true');
      expect(resize.attributes['aria-disabled']).toBe('true');
      expect(steppers.every((button) => !button.disabled)).toBe(true);
      ui.render(view(true, open()));
      expect(firstPlus.focused).toBe(1);
    });

    it('shows a signed count and the new size, and enables Yes once something changed', () => {
      const { readouts, resizeSize, resizeRemoval, yes, ui } = withResize();
      ui.render(view(true, open({ trim: { ...NO_TRIM, west: 2, south: -3 }, size: { cols: 42, rows: 21 }, removal: '3 track pieces will be removed.' })));
      expect(readouts.map((r) => r.textContent)).toEqual(['0', '−3', '0', '+2']);
      expect(resizeSize.textContent).toBe('42 × 21 squares');
      expect(resizeRemoval.textContent).toBe('3 track pieces will be removed.');
      expect(yes.disabled).toBe(false);
    });

    it('greys every minus at the smallest table and every plus at the largest', () => {
      const { steppers, ui } = withResize();
      ui.render(view(true, open({ board: MIN_BOARD_SIZE, size: MIN_BOARD_SIZE })));
      expect(steppers.map((button) => button.disabled)).toEqual([true, false, true, false, true, false, true, false]);
      ui.render(view(true, open({ board: MAX_BOARD_SIZE, size: MAX_BOARD_SIZE })));
      expect(steppers.map((button) => button.disabled)).toEqual([false, true, false, true, false, true, false, true]);
    });

    it('writes the same question once', () => {
      const { resizeSize, ui } = withResize();
      ui.render(view(true, open()));
      resizeSize.textContent = 'changed elsewhere';
      ui.render(view(true, open()));
      expect(resizeSize.textContent).toBe('changed elsewhere');
    });

    it('Escape answers the resize question, not the clear one; B and 1 dispatch nothing', () => {
      const { calls, picked, ui } = withResize();
      ui.render(view(true, open()));
      windowListeners.get('keydown')?.(key('b'));
      windowListeners.get('keydown')?.(key('1'));
      windowListeners.get('keydown')?.(key('Escape'));
      expect(picked).toEqual([]);
      expect(calls).toEqual(['no']);
    });

    it('a click on Clear board does nothing while the resize question is open', () => {
      const { clear, calls, ui } = withResize();
      ui.render(view(true, open()));
      clear.listeners.get('click')?.({});
      expect(calls).toEqual([]);
    });

    it('closing the question hides it and gives focus back to Resize table once', () => {
      const { resize, resizeConfirm, clear, ui } = withResize();
      ui.render(view(true, open()));
      ui.render(view(false));
      expect(resizeConfirm.hidden).toBe(true);
      expect(resize.focused).toBe(1);
      expect(clear.attributes['aria-disabled']).toBe('false');
      ui.render(view(false));
      expect(resize.focused).toBe(1);
    });

    it('dispose removes the resize listeners', () => {
      const { resize, resizeConfirm, ui } = withResize();
      ui.dispose();
      expect(resize.listeners.size).toBe(0);
      expect(resizeConfirm.listeners.size).toBe(0);
    });

    it('missing elements throw nothing', () => {
      const ui = attachEditControls({ resize: null, resizeConfirm: null, resizeSize: null, resizeRemoval: null } as unknown as Parameters<typeof attachEditControls>[0], { onToggle: () => undefined, onTool: () => undefined, onLayer: () => undefined, onHistory: () => undefined, onHillHeight: () => undefined, onHillStep: () => undefined, ...noPrompts });
      expect(() => ui.render(view(true, open()))).not.toThrow();
      expect(() => ui.render(view(false))).not.toThrow();
      expect(() => ui.dispose()).not.toThrow();
    });
  });
  describe('Station tool', () => {
    const base = { editing: true, tool: 'station' as const, layer: 'track' as const, problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null };
    function withStation() {
      const station = new FakeElement('DIV');
      const stationName = new FakeElement('OUTPUT');
      const removeStation = new FakeElement('BUTTON');
      removeStation.parent = station;
      station.children.push(removeStation);
      const calls: string[] = [];
      const picked: Tool[] = [];
      const ui = attachEditControls({ station, stationName, removeStation } as unknown as Parameters<typeof attachEditControls>[0], {
        onToggle: () => undefined,
        onTool: (t) => picked.push(t),
        onLayer: () => undefined,
        onHistory: () => undefined,
        onHillHeight: () => undefined,
        onHillStep: () => undefined,
        ...noPrompts,
        onRemoveStation: () => calls.push('remove'),
      });
      return { station, stationName, removeStation, calls, picked, ui };
    }

    it('the row shows only while editing with the Station tool, and reads the label', () => {
      const { station, stationName, ui } = withStation();
      ui.render({ ...base, tool: 'straight', stationName: null, stationLabel: 'none' });
      expect(station.hidden).toBe(true);
      ui.render({ ...base, stationName: null, stationLabel: 'No station picked' });
      expect(station.hidden).toBe(false);
      expect(stationName.textContent).toBe('No station picked');
      ui.render({ ...base, editing: false, stationName: 'Eastgate', stationLabel: 'Eastgate' });
      expect(station.hidden).toBe(true);
      ui.render({ ...base, stationName: 'Eastgate', stationLabel: 'Eastgate' });
      expect(stationName.textContent).toBe('Eastgate');
    });

    it('Remove station is greyed with nothing picked and while a question is open', () => {
      const { removeStation, ui } = withStation();
      ui.render({ ...base, stationName: null, stationLabel: '' });
      expect(removeStation.disabled).toBe(true);
      ui.render({ ...base, stationName: 'Eastgate', stationLabel: 'Eastgate' });
      expect(removeStation.disabled).toBe(false);
      ui.render({ ...base, stationName: 'Eastgate', stationLabel: 'Eastgate', confirming: true });
      expect(removeStation.disabled).toBe(true);
      ui.render({ ...base, stationName: 'Eastgate', stationLabel: 'Eastgate', resizing: true });
      expect(removeStation.disabled).toBe(true);
    });

    it('a click calls onRemoveStation once, and nothing while a question is open', () => {
      const { removeStation, calls, ui } = withStation();
      ui.render({ ...base, stationName: 'Eastgate', stationLabel: 'Eastgate' });
      removeStation.listeners.get('click')?.({});
      expect(calls).toEqual(['remove']);
      ui.render({ ...base, stationName: 'Eastgate', stationLabel: 'Eastgate', confirming: true });
      removeStation.listeners.get('click')?.({});
      expect(calls).toEqual(['remove']);
    });

    it('key N picks the Station tool', () => {
      const { picked } = withStation();
      windowListeners.get('keydown')?.(key('n'));
      windowListeners.get('keydown')?.(key('N'));
      expect(picked).toEqual(['station', 'station']);
    });

    it('dispose removes the listeners', () => {
      const { station, removeStation, ui } = withStation();
      ui.dispose();
      expect(removeStation.listeners.size).toBe(0);
      expect(station.listeners.size).toBe(0);
    });
  });

  describe('Move, Flip side and Rename', () => {
    const base = { editing: true, tool: 'station' as const, layer: 'track' as const, problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null };
    function withRow(nullAll = false) {
      const station = new FakeElement('DIV');
      const mk = (tag: string, type?: string): FakeElement => {
        const el = new FakeElement(tag);
        el.parent = station;
        station.children.push(el);
        void type;
        return el;
      };
      const moveStation = mk('BUTTON');
      const flipStation = mk('BUTTON');
      const renameForm = mk('FORM');
      const renameField = mk('INPUT');
      const submit = mk('BUTTON');
      renameForm.submit = submit;
      const calls: string[] = [];
      const picked: Tool[] = [];
      const elements = nullAll ? { station, moveStation: null, flipStation: null, renameForm: null, renameField: null } : { station, moveStation, flipStation, renameForm, renameField };
      const ui = attachEditControls(elements as unknown as Parameters<typeof attachEditControls>[0], {
        onToggle: () => undefined,
        onTool: (t) => picked.push(t),
        onLayer: () => undefined,
        onHistory: () => undefined,
        onHillHeight: () => undefined,
        onHillStep: () => undefined,
        ...noPrompts,
        onMoveStation: () => calls.push('move'),
        onFlipStation: () => calls.push('flip'),
        onRenameStation: (name) => calls.push(`rename:${name}`),
        onPlatformLength: (delta) => calls.push(`platform:${delta}`),
      });
      return { moveStation, flipStation, renameForm, renameField, submit, calls, picked, ui };
    }
    const named = { ...base, stationName: 'Eastgate', stationLabel: 'Eastgate' };

    it('the field takes its limit from the module', () => {
      const { renameField } = withRow();
      expect(renameField.maxLength).toBe(MAX_STATION_NAME_LENGTH);
    });

    it('everything is disabled with no station picked, enabled with one, and disabled again while a question is open', () => {
      const { moveStation, flipStation, renameField, submit, ui } = withRow();
      ui.render({ ...base, stationName: null, stationLabel: '' });
      for (const el of [moveStation, flipStation, renameField, submit]) expect(el.disabled).toBe(true);
      ui.render(named);
      for (const el of [moveStation, flipStation, renameField, submit]) expect(el.disabled).toBe(false);
      expect(renameField.value).toBe('Eastgate');
      ui.render({ ...named, confirming: true });
      for (const el of [moveStation, flipStation, renameField, submit]) expect(el.disabled).toBe(true);
      ui.render({ ...named, resizing: true });
      for (const el of [moveStation, flipStation, renameField, submit]) expect(el.disabled).toBe(true);
    });

    it('Move and Flip clicks call once, and nothing with no station or a question open', () => {
      const { moveStation, flipStation, calls, ui } = withRow();
      ui.render({ ...base, stationName: null, stationLabel: '' });
      moveStation.listeners.get('click')?.({});
      flipStation.listeners.get('click')?.({});
      expect(calls).toEqual([]);
      ui.render(named);
      moveStation.listeners.get('click')?.({});
      flipStation.listeners.get('click')?.({});
      expect(calls).toEqual(['move', 'flip']);
      ui.render({ ...named, confirming: true });
      moveStation.listeners.get('click')?.({});
      flipStation.listeners.get('click')?.({});
      expect(calls).toEqual(['move', 'flip']);
    });

    it('Move shows pressed while armed', () => {
      const { moveStation, ui } = withRow();
      ui.render({ ...named, stationMoving: true });
      expect(moveStation.attributes['aria-pressed']).toBe('true');
      ui.render({ ...named, stationMoving: false });
      expect(moveStation.attributes['aria-pressed']).toBe('false');
    });

    it('submitting renames with the typed text, stops the page reload and leaves the field', () => {
      const { renameForm, renameField, calls, ui } = withRow();
      ui.render(named);
      renameField.value = 'Hilltop';
      let prevented = 0;
      renameForm.listeners.get('submit')?.({ preventDefault: () => (prevented += 1) });
      expect(prevented).toBe(1);
      expect(calls).toEqual(['rename:Hilltop']);
      expect(renameField.blurred).toBe(1);
    });

    it('a submit waits for a question and with no station picked', () => {
      const { renameForm, renameField, calls, ui } = withRow();
      ui.render({ ...base, stationName: null, stationLabel: '' });
      renameForm.listeners.get('submit')?.({ preventDefault: () => undefined });
      ui.render({ ...named, confirming: true });
      renameField.value = 'X';
      renameForm.listeners.get('submit')?.({ preventDefault: () => undefined });
      expect(calls).toEqual([]);
    });

    it('a re-render with another name leaves a focused field alone', () => {
      const { renameField, ui } = withRow();
      ui.render(named);
      renameField.value = 'Hill';
      vi.stubGlobal('document', { activeElement: renameField });
      ui.render({ ...named, stationName: 'Southmoor', stationLabel: 'Southmoor' });
      expect(renameField.value).toBe('Hill');
      vi.stubGlobal('document', { activeElement: null });
      ui.render({ ...named, stationName: 'Northfield', stationLabel: 'Northfield' });
      expect(renameField.value).toBe('Northfield');
    });

    it('Escape in the field puts the shown name back and leaves it', () => {
      const { renameField, ui } = withRow();
      ui.render(named);
      renameField.value = 'typing';
      renameField.listeners.get('keydown')?.({ key: 'Escape' });
      expect(renameField.value).toBe('Eastgate');
      expect(renameField.blurred).toBe(1);
    });

    it('a key typed in the field reaches no tool', () => {
      const { picked, ui } = withRow();
      ui.render(named);
      windowListeners.get('keydown')?.({ ...key('n'), target: { tagName: 'INPUT' } });
      expect(picked).toEqual([]);
    });

    it('dispose removes the new listeners, and null elements throw nothing', () => {
      const { moveStation, flipStation, renameForm, renameField, ui } = withRow();
      ui.dispose();
      for (const el of [moveStation, flipStation, renameForm, renameField]) expect(el.listeners.size).toBe(0);
      const bare = withRow(true);
      expect(() => bare.ui.render(named)).not.toThrow();
      expect(() => bare.ui.dispose()).not.toThrow();
    });
  });
});

describe('Shorter, Longer and the platform length line', () => {
  const base = { editing: true, tool: 'station' as const, layer: 'track' as const, problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null };
  const named = { ...base, stationName: 'Eastgate', stationLabel: 'Eastgate' };
  const limits = { length: 8, max: 12, canLonger: true, canShorter: true };
  function withPlatform(nullAll = false) {
    const station = new FakeElement('DIV');
    const platformShorter = new FakeElement('BUTTON');
    const platformLonger = new FakeElement('BUTTON');
    const platformLength = new FakeElement('OUTPUT');
    const calls: number[] = [];
    const elements = nullAll ? { station, platformShorter: null, platformLonger: null, platformLength: null } : { station, platformShorter, platformLonger, platformLength };
    const ui = attachEditControls(elements as unknown as Parameters<typeof attachEditControls>[0], {
      onToggle: () => undefined,
      onTool: () => undefined,
      onLayer: () => undefined,
      onHistory: () => undefined,
      onHillHeight: () => undefined,
      onHillStep: () => undefined,
      ...noPrompts,
      onMoveStation: () => undefined,
      onFlipStation: () => undefined,
      onRenameStation: () => undefined,
      onPlatformLength: (delta) => calls.push(delta),
    });
    return { platformShorter, platformLonger, platformLength, calls, ui };
  }

  it('a click on Longer asks for +1 and on Shorter for -1', () => {
    const { platformShorter, platformLonger, calls, ui } = withPlatform();
    ui.render({ ...named, platform: limits });
    platformLonger.listeners.get('click')?.({});
    platformShorter.listeners.get('click')?.({});
    expect(calls).toEqual([1, -1]);
  });

  it('shows the length and enables each button by its own limit', () => {
    const { platformShorter, platformLonger, platformLength, ui } = withPlatform();
    ui.render({ ...named, platform: limits });
    expect([platformShorter.disabled, platformLonger.disabled]).toEqual([false, false]);
    expect(platformLength.textContent).toBe('Platform: 8 squares');
    ui.render({ ...named, platform: { ...limits, canLonger: false } });
    expect([platformShorter.disabled, platformLonger.disabled]).toEqual([false, true]);
    ui.render({ ...named, platform: { ...limits, canShorter: false } });
    expect([platformShorter.disabled, platformLonger.disabled]).toEqual([true, false]);
  });

  it('with no station named, or no platform, both are disabled and the line is empty', () => {
    const { platformShorter, platformLonger, platformLength, calls, ui } = withPlatform();
    ui.render({ ...named, platform: limits });
    ui.render({ ...base, stationName: null, stationLabel: '', platform: null });
    expect([platformShorter.disabled, platformLonger.disabled, platformLength.textContent]).toEqual([true, true, '']);
    platformLonger.listeners.get('click')?.({});
    expect(calls).toEqual([]);
    ui.render({ ...named, platform: null });
    expect([platformShorter.disabled, platformLonger.disabled]).toEqual([true, true]);
  });

  it('a question open disables both and a click calls nothing', () => {
    const { platformShorter, platformLonger, calls, ui } = withPlatform();
    ui.render({ ...named, platform: limits });
    ui.render({ ...named, confirming: true, platform: limits });
    expect([platformShorter.disabled, platformLonger.disabled]).toEqual([true, true]);
    platformShorter.listeners.get('click')?.({});
    platformLonger.listeners.get('click')?.({});
    expect(calls).toEqual([]);
  });

  it('writes the line only when it changes', () => {
    const { platformLength, ui } = withPlatform();
    let writes = 0;
    let text = '';
    Object.defineProperty(platformLength, 'textContent', { get: () => text, set: (v: string) => { text = v; writes += 1; } });
    ui.render({ ...named, platform: limits });
    ui.render({ ...named, platform: limits });
    expect(writes).toBe(1);
    ui.render({ ...named, platform: { ...limits, length: 9 } });
    expect(writes).toBe(2);
  });

  it('dispose removes both listeners, and null elements throw nothing', () => {
    const { platformShorter, platformLonger, ui } = withPlatform();
    ui.dispose();
    expect(platformShorter.listeners.size + platformLonger.listeners.size).toBe(0);
    const bare = withPlatform(true);
    expect(() => bare.ui.render({ ...named, platform: limits })).not.toThrow();
    expect(() => bare.ui.dispose()).not.toThrow();
  });
});

describe('the Slope tool row', () => {
  const base = { editing: true, tool: 'slope' as const, layer: 'track' as const, problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null };
  function withSlope() {
    const tools = new FakeElement('DIV');
    const slopeButton = new FakeElement('BUTTON', 'slope');
    slopeButton.parent = tools;
    tools.children.push(slopeButton);
    const slope = new FakeElement('DIV');
    const slopeRaise = new FakeElement('BUTTON');
    const slopeLower = new FakeElement('BUTTON');
    for (const button of [slopeRaise, slopeLower]) {
      button.parent = slope;
      slope.children.push(button);
    }
    const picked: Tool[] = [];
    const modes: string[] = [];
    const cancels: number[] = [];
    const ui = attachEditControls({ tools, slope, slopeRaise, slopeLower } as unknown as Parameters<typeof attachEditControls>[0], {
      onToggle: () => undefined,
      onTool: (t) => picked.push(t),
      onLayer: () => undefined,
      onHistory: () => undefined,
      onHillHeight: () => undefined,
      onHillStep: () => undefined,
      ...noPrompts,
      onCancelDrag: () => cancels.push(1),
      onSlopeMode: (mode) => modes.push(mode),
    });
    return { tools, slopeButton, slope, slopeRaise, slopeLower, picked, modes, cancels, ui };
  }

  it('the Slope button picks the tool, and so does G', () => {
    const { tools, slopeButton, picked } = withSlope();
    tools.listeners.get('click')?.({ target: slopeButton });
    windowListeners.get('keydown')?.(key('g'));
    expect(picked).toEqual(['slope', 'slope']);
  });

  it('the row is hidden unless editing with a way set, and Raise and Lower follow it in aria-pressed', () => {
    const { slope, slopeRaise, slopeLower, ui } = withSlope();
    ui.render({ ...base, tool: 'straight', slopeMode: null });
    expect(slope.hidden).toBe(true);
    ui.render({ ...base, slopeMode: 'raise' });
    expect(slope.hidden).toBe(false);
    expect(slopeRaise.attributes['aria-pressed']).toBe('true');
    expect(slopeLower.attributes['aria-pressed']).toBe('false');
    ui.render({ ...base, slopeMode: 'lower' });
    expect(slopeRaise.attributes['aria-pressed']).toBe('false');
    expect(slopeLower.attributes['aria-pressed']).toBe('true');
    ui.render({ ...base, editing: false, slopeMode: 'lower' });
    expect(slope.hidden).toBe(true);
    ui.render({ ...base });
    expect(slope.hidden).toBe(true);
  });

  it('Raise and Lower call onSlopeMode, but not while a question is open', () => {
    const { slopeRaise, slopeLower, modes, ui } = withSlope();
    ui.render({ ...base, slopeMode: 'raise' });
    slopeLower.listeners.get('click')?.({});
    slopeRaise.listeners.get('click')?.({});
    expect(modes).toEqual(['lower', 'raise']);
    ui.render({ ...base, slopeMode: 'raise', confirming: true });
    slopeLower.listeners.get('click')?.({});
    expect(modes).toEqual(['lower', 'raise']);
  });

  it('Escape with no question open still reaches onCancelDrag while editing', () => {
    const { cancels, ui } = withSlope();
    ui.render({ ...base, slopeMode: 'raise' });
    windowListeners.get('keydown')?.(key('Escape'));
    expect(cancels).toEqual([1]);
  });

  it('missing elements throw nothing, and dispose takes the listeners away', () => {
    const bare = attachEditControls({} as unknown as Parameters<typeof attachEditControls>[0], { onToggle: () => undefined, onTool: () => undefined, onLayer: () => undefined, onHistory: () => undefined, onHillHeight: () => undefined, onHillStep: () => undefined, ...noPrompts });
    expect(() => bare.render({ ...base, slopeMode: 'raise' })).not.toThrow();
    const { slopeRaise, ui } = withSlope();
    ui.dispose();
    expect(slopeRaise.listeners.size).toBe(0);
  });
});

describe('the Scenery brush rows', () => {
  const base = { editing: true, tool: 'scenery' as const, layer: 'track' as const, problems: '', note: null, canUndo: false, canRedo: false, hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null };
  function withBrush() {
    const tools = new FakeElement('DIV');
    const brushButton = new FakeElement('BUTTON', 'scenery');
    brushButton.parent = tools;
    tools.children.push(brushButton);
    const brush = new FakeElement('DIV');
    const names = ['brushTree', 'brushBuilding', 'brushErase', 'brushSmall', 'brushMedium', 'brushLarge'] as const;
    const buttons = Object.fromEntries(names.map((n) => [n, new FakeElement('BUTTON')])) as Record<(typeof names)[number], FakeElement>;
    for (const button of Object.values(buttons)) {
      button.parent = brush;
      brush.children.push(button);
    }
    const picked: Tool[] = [];
    const modes: string[] = [];
    const sizes: string[] = [];
    const cancels: number[] = [];
    const ui = attachEditControls({ tools, brush, ...buttons } as unknown as Parameters<typeof attachEditControls>[0], {
      onToggle: () => undefined,
      onTool: (t) => picked.push(t),
      onLayer: () => undefined,
      onHistory: () => undefined,
      onHillHeight: () => undefined,
      onHillStep: () => undefined,
      ...noPrompts,
      onCancelDrag: () => cancels.push(1),
      onBrushMode: (mode) => modes.push(mode),
      onBrushSize: (size) => sizes.push(size),
    });
    return { tools, brushButton, brush, ...buttons, picked, modes, sizes, cancels, ui };
  }

  it('the Scenery button picks the tool, and so does C', () => {
    const { tools, brushButton, picked } = withBrush();
    tools.listeners.get('click')?.({ target: brushButton });
    windowListeners.get('keydown')?.(key('c'));
    expect(picked).toEqual(['scenery', 'scenery']);
  });

  it('the rows are hidden unless editing with a brush set, and each button follows the view in aria-pressed', () => {
    const b = withBrush();
    b.ui.render({ ...base, tool: 'straight', brush: null });
    expect(b.brush.hidden).toBe(true);
    b.ui.render({ ...base, brush: { mode: 'tree', size: 'medium' } });
    expect(b.brush.hidden).toBe(false);
    expect([b.brushTree, b.brushBuilding, b.brushErase].map((e) => e.attributes['aria-pressed'])).toEqual(['true', 'false', 'false']);
    expect([b.brushSmall, b.brushMedium, b.brushLarge].map((e) => e.attributes['aria-pressed'])).toEqual(['false', 'true', 'false']);
    b.ui.render({ ...base, brush: { mode: 'erase', size: 'large' } });
    expect([b.brushTree, b.brushBuilding, b.brushErase].map((e) => e.attributes['aria-pressed'])).toEqual(['false', 'false', 'true']);
    expect([b.brushSmall, b.brushMedium, b.brushLarge].map((e) => e.attributes['aria-pressed'])).toEqual(['false', 'false', 'true']);
    b.ui.render({ ...base, editing: false, brush: { mode: 'erase', size: 'large' } });
    expect(b.brush.hidden).toBe(true);
    b.ui.render({ ...base });
    expect(b.brush.hidden).toBe(true);
  });

  it('the buttons call onBrushMode and onBrushSize, but not while a question is open', () => {
    const b = withBrush();
    b.ui.render({ ...base, brush: { mode: 'tree', size: 'medium' } });
    b.brushBuilding.listeners.get('click')?.({});
    b.brushErase.listeners.get('click')?.({});
    b.brushTree.listeners.get('click')?.({});
    b.brushSmall.listeners.get('click')?.({});
    b.brushLarge.listeners.get('click')?.({});
    b.brushMedium.listeners.get('click')?.({});
    expect(b.modes).toEqual(['building', 'erase', 'tree']);
    expect(b.sizes).toEqual(['small', 'large', 'medium']);
    b.ui.render({ ...base, brush: { mode: 'tree', size: 'medium' }, confirming: true });
    b.brushErase.listeners.get('click')?.({});
    b.brushLarge.listeners.get('click')?.({});
    expect(b.modes).toHaveLength(3);
    expect(b.sizes).toHaveLength(3);
  });

  it('Escape with no question open still reaches onCancelDrag, and missing elements throw nothing', () => {
    const b = withBrush();
    b.ui.render({ ...base, brush: { mode: 'tree', size: 'medium' } });
    windowListeners.get('keydown')?.(key('Escape'));
    expect(b.cancels).toEqual([1]);
    const bare = attachEditControls({} as unknown as Parameters<typeof attachEditControls>[0], { onToggle: () => undefined, onTool: () => undefined, onLayer: () => undefined, onHistory: () => undefined, onHillHeight: () => undefined, onHillStep: () => undefined, ...noPrompts });
    expect(() => bare.render({ ...base, brush: { mode: 'tree', size: 'medium' } })).not.toThrow();
    expect(() => b.ui.dispose()).not.toThrow();
    expect(b.brushTree.listeners.get('click')).toBeUndefined();
  });
});
