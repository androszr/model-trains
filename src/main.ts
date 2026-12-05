import { startApp } from './app';
import type { PanelElements } from './drive/panelControls';
import type { PanelId } from './drive/panels';
import { clearSavedLayout, loadSavedLayout, saveLayout } from './drive/layoutStore';
import { browserStorage } from './drive/remembered';
import type { EditHistory } from './edit/history';
import { browserStore } from './drive/storage';
import { goodsRun, sampleLayout } from './layouts/sample';
import { formatIssues } from './track/issues';
import type { Layout } from './track/types';
import { validateLayout } from './track/validate';

const NO_3D = 'This browser cannot show the 3D map, because WebGL is turned off or not supported.';

function showMessage(element: HTMLElement | null, text: string): void {
  if (!element) return;
  element.textContent = text;
  element.hidden = false;
}

function panelElements(id: string, root: string): PanelElements {
  const panel = document.querySelector<HTMLElement>(root);
  return {
    panel,
    head: panel?.querySelector<HTMLElement>('.panel-head') ?? null,
    toggle: panel?.querySelector<HTMLElement>('.panel-toggle') ?? null,
    body: document.querySelector<HTMLElement>(`#${id}-body`),
  };
}

function main(): void {
  const canvas = document.querySelector<HTMLCanvasElement>('#scene');
  const message = document.querySelector<HTMLElement>('#message');
  // The panel drives nothing without a running scene, so every failure path
  // removes it rather than leaving dead buttons on screen.
  const throttlePanel = document.querySelector<HTMLElement>('#throttle');
  const viewPanel = document.querySelector<HTMLElement>('#view');
  const timetablePanel = document.querySelector<HTMLElement>('#timetable');
  const editPanel = document.querySelector<HTMLElement>('#edit');
  const editToggle = document.querySelector<HTMLElement>('#edit-toggle');
  const shipped = document.querySelector<HTMLElement>('#shipped-layout');
  if (!canvas) {
    shipped?.remove();
    editPanel?.remove();
    editToggle?.remove();
    throttlePanel?.remove();
    timetablePanel?.remove();
    viewPanel?.remove();
    showMessage(message, 'The page is missing its drawing area.');
    return;
  }

  // The layout the person saved last time, when there is a sound one; otherwise the shipped one.
  // A copy that cannot be used is left in storage untouched (a newer game may still want it).
  const storage = browserStorage();
  const loaded = loadSavedLayout(storage);
  if (loaded.kind === 'ignored') console.warn(`Saved layout ignored (${loaded.reason}): ${loaded.detail}`);
  const firstLayout = loaded.kind === 'saved' ? loaded.layout : sampleLayout;

  const issues = validateLayout(firstLayout);
  if (issues.length > 0) {
    shipped?.remove();
    editPanel?.remove();
    editToggle?.remove();
    throttlePanel?.remove();
    timetablePanel?.remove();
    viewPanel?.remove();
    showMessage(message, formatIssues(issues));
    return;
  }

  const readout = document.querySelector<HTMLElement>('#throttle-readout');
  const gauge = document.querySelector<HTMLElement>('#throttle-gauge');
  const stopReadout = document.querySelector<HTMLElement>('#stop-readout');
  const deliveryReadout = document.querySelector<HTMLElement>('#delivery-readout');

  const setShippedButton = (visible: boolean): void => {
    if (shipped) shipped.hidden = !visible;
  };
  // A readable or an unreadable copy can both be thrown away.
  setShippedButton(loaded.kind !== 'none');

  let dispose: (() => void) | undefined;
  // Done editing hands back a clean edited layout; the page starts a fresh app on it, so
  // everything derived from the track (route, platforms, crossings, people) is built again.
  // `onLayoutSettled` also saves it in the browser, so a reload comes back to it.
  const start = (layout: Layout, history?: EditHistory): void => {
    try {
      const resetView = document.querySelector<HTMLElement>('#reset-view');
      const timeOfDay = document.querySelector<HTMLElement>('#time-of-day');
      const followTrain = document.querySelector<HTMLElement>('#follow-train');
      const lookDesk = document.querySelector<HTMLElement>('#look-desk');
      const mute = document.querySelector<HTMLElement>('#mute');
      const train = document.querySelector<HTMLElement>('#train');
      const wagons = document.querySelector<HTMLElement>('#wagons');
      const wagonsReadout = document.querySelector<HTMLElement>('#wagons-readout');
      const runDay = document.querySelector<HTMLElement>('#run-day');
      dispose = startApp(canvas, layout, { throttle: throttlePanel, readout, gauge, stopReadout, deliveryReadout, goods: goodsRun, resetView, timeOfDay, runDay, followTrain, lookDesk, mute, train, wagons, wagonsReadout,
        store: browserStore(),
        onLayoutSettled: (settled) => {
          if (saveLayout(storage, settled)) {
            setShippedButton(true);
            return;
          }
          // A failed write must not leave an older copy to come back stale on reload.
          clearSavedLayout(storage);
          console.warn('Could not save the layout');
          setShippedButton(loadSavedLayout(storage).kind !== 'none');
        },
        edit: {
          panel: editPanel,
          toggle: editToggle,
          tools: document.querySelector<HTMLElement>('.edit-tools'),
          problems: document.querySelector<HTMLElement>('#edit-problems'),
          hill: document.querySelector<HTMLElement>('.edit-hill'),
          hillHeight: document.querySelector<HTMLInputElement>('#hill-height'),
          hillValue: document.querySelector<HTMLElement>('#hill-height-value'),
          clear: document.querySelector<HTMLElement>('#edit-clear'),
          confirm: document.querySelector<HTMLElement>('#edit-confirm'),
          sizeCols: document.querySelector<HTMLElement>('#edit-size-cols'),
          sizeRows: document.querySelector<HTMLElement>('#edit-size-rows'),
          resize: document.querySelector<HTMLElement>('#edit-resize'),
          resizeConfirm: document.querySelector<HTMLElement>('#edit-resize-confirm'),
          resizeSize: document.querySelector<HTMLElement>('#edit-resize-size'),
          resizeRemoval: document.querySelector<HTMLElement>('#edit-resize-removal'),
          history,
          onLayout: (next, kept) => {
            dispose?.();
            start(next, kept);
          },
        },
        canHover: window.matchMedia('(hover: hover)').matches,
        // Only the objective folds (and folded it still names the next stop); the cab and the view
        // toolbar are always open, small enough not to need it. A fold remembered for them from an
        // older page is ignored, never applied with no button left to undo it.
        panels: {
          timetable: panelElements('timetable', '#timetable'),
        } satisfies Partial<Record<PanelId, PanelElements>>,
        timetable: {
          panel: timetablePanel,
          stationRow: document.querySelector<HTMLElement>('#timetable-stop'),
          stationName: document.querySelector<HTMLElement>('#timetable-stop-name'),
          station: document.querySelector<HTMLElement>('#timetable-station'),
          next: document.querySelector<HTMLElement>('#timetable-next'),
          waiting: document.querySelector<HTMLElement>('#timetable-waiting'),
          carried: document.querySelector<HTMLElement>('#timetable-carried'),
          punctuality: document.querySelector<HTMLElement>('#timetable-punctuality'),
        },
      });
    } catch (error) {
      console.error(error);
      editPanel?.remove();
      editToggle?.remove();
      throttlePanel?.remove();
      timetablePanel?.remove();
      viewPanel?.remove();
      shipped?.remove();
      showMessage(message, NO_3D);
      return;
    }
  };
  start(firstLayout);
  shipped?.addEventListener('click', (event) => {
    // A mouse click leaves the button focused, and a focused button swallows Space, the stop key.
    if (event.detail > 0 && event.currentTarget instanceof HTMLElement) event.currentTarget.blur();
    clearSavedLayout(storage);
    dispose?.();
    start(sampleLayout);
    setShippedButton(false);
  });
  import.meta.hot?.dispose(() => dispose?.());
}

main();
