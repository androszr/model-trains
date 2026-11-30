import { collapsedFor, createPanel, isOpen, PANEL_IDS, PEEK_GRACE_SECONDS, panelEvent, panelsSlot, withCollapsed, type PanelEvent, type PanelId, type PanelState } from './panels';
import { readSetting, writeSetting } from './session';
import type { KeyValueStore } from './storage';

export interface PanelElements {
  panel: HTMLElement | null;
  head: HTMLElement | null;
  toggle: HTMLElement | null;
  body: HTMLElement | null;
}

export interface PanelOptions {
  /** True where a hovering pointer exists; otherwise taps open and close a tab. */
  canHover: boolean;
  /** Runs `run` after `ms`; returns a canceller. Defaults to `setTimeout`. */
  schedule?: (run: () => void, ms: number) => () => void;
}

const defaultSchedule = (run: () => void, ms: number): (() => void) => {
  const handle = setTimeout(run, ms);
  return () => clearTimeout(handle);
};

type Handler = (event: never) => void;

/**
 * The fold buttons' DOM adapter. The rule book is `panels.ts`; this only
 * reports enter, leave, focus and clicks to it and paints the result, on
 * change. Only a toggle writes the remembered state.
 */
export function attachPanelControls(
  panels: Partial<Record<PanelId, PanelElements>>,
  store: KeyValueStore,
  options: PanelOptions,
): { dispose: () => void } {
  const schedule = options.schedule ?? defaultSchedule;
  const saved = readSetting(store, panelsSlot);
  const states = new Map<PanelId, PanelState>();
  const cancels = new Map<PanelId, () => void>();
  const removers: Array<() => void> = [];
  const shown = new Map<PanelId, string>();

  const listen = (target: EventTarget | null | undefined, type: string, handler: Handler): void => {
    if (!target) return;
    target.addEventListener(type, handler as EventListener);
    removers.push(() => target.removeEventListener(type, handler as EventListener));
  };
  const inside = (container: HTMLElement | null, node: unknown): boolean =>
    container !== null && node !== null && node !== undefined && container.contains(node as Node);

  const paint = (id: PanelId): void => {
    const els = panels[id];
    const state = states.get(id);
    if (!els || !state) return;
    const open = isOpen(state);
    const key = `${open}|${state.collapsed}|${state.peeking}`;
    if (shown.get(id) === key) return;
    shown.set(id, key);
    els.toggle?.setAttribute('aria-expanded', String(open));
    if (els.body) els.body.hidden = !open;
    if (els.panel) {
      els.panel.dataset.collapsed = String(state.collapsed);
      els.panel.dataset.peek = String(state.peeking);
    }
  };

  const apply = (id: PanelId, event: PanelEvent): void => {
    const state = states.get(id);
    if (!state) return;
    states.set(id, panelEvent(state, event));
    paint(id);
  };

  for (const id of PANEL_IDS) {
    const els = panels[id];
    if (!els) continue;
    states.set(id, createPanel(collapsedFor(saved, id)));
    paint(id);

    listen(els.toggle, 'click', (event: { detail?: number }) => {
      apply(id, 'toggle');
      const now = states.get(id);
      if (now) writeSetting(store, panelsSlot, withCollapsed(readSetting(store, panelsSlot), id, now.collapsed));
      if ((event.detail ?? 0) > 0) els.toggle?.blur();
    });
    listen(els.head, 'click', (event: { target?: unknown }) => {
      if (!inside(els.toggle, event.target)) apply(id, 'tap-tab');
    });
    listen(els.panel, 'focusin', () => apply(id, 'focus-in'));
    listen(els.panel, 'focusout', (event: { relatedTarget?: unknown }) => {
      if (!inside(els.panel, event.relatedTarget)) apply(id, 'focus-out');
    });
    if (options.canHover) {
      listen(els.panel, 'pointerenter', (event: { pointerType?: string }) => {
        if (event.pointerType === 'touch') return;
        cancels.get(id)?.();
        cancels.delete(id);
        apply(id, 'enter');
      });
      listen(els.panel, 'pointerleave', (event: { pointerType?: string }) => {
        if (event.pointerType === 'touch') return;
        apply(id, 'leave');
        cancels.get(id)?.();
        cancels.set(
          id,
          schedule(() => {
            cancels.delete(id);
            apply(id, 'leave-elapsed');
          }, PEEK_GRACE_SECONDS * 1000),
        );
      });
    }
  }

  const doc = typeof document === 'undefined' ? undefined : document;
  listen(doc, 'pointerdown', (event: { target?: unknown }) => {
    for (const id of states.keys()) {
      if (!inside(panels[id]?.panel ?? null, event.target)) apply(id, 'outside-tap');
    }
  });

  return {
    dispose: () => {
      for (const remove of removers) remove();
      removers.length = 0;
      for (const cancel of cancels.values()) cancel();
      cancels.clear();
    },
  };
}
