import { startApp } from './app';
import { browserStore } from './drive/storage';
import { goodsRun, sampleLayout } from './layouts/sample';
import { formatIssues } from './track/issues';
import { validateLayout } from './track/validate';

const NO_3D = 'This browser cannot show the 3D map, because WebGL is turned off or not supported.';

function showMessage(element: HTMLElement | null, text: string): void {
  if (!element) return;
  element.textContent = text;
  element.hidden = false;
}

function main(): void {
  const canvas = document.querySelector<HTMLCanvasElement>('#scene');
  const message = document.querySelector<HTMLElement>('#message');
  // The panel drives nothing without a running scene, so every failure path
  // removes it rather than leaving dead buttons on screen.
  const throttlePanel = document.querySelector<HTMLElement>('#throttle');
  const viewPanel = document.querySelector<HTMLElement>('#view');
  const timetablePanel = document.querySelector<HTMLElement>('#timetable');
  if (!canvas) {
    throttlePanel?.remove();
    timetablePanel?.remove();
    viewPanel?.remove();
    showMessage(message, 'The page is missing its drawing area.');
    return;
  }

  const issues = validateLayout(sampleLayout);
  if (issues.length > 0) {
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

  let dispose: (() => void) | undefined;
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
    dispose = startApp(canvas, sampleLayout, { throttle: throttlePanel, readout, gauge, stopReadout, deliveryReadout, goods: goodsRun, resetView, timeOfDay, runDay, followTrain, lookDesk, mute, train, wagons, wagonsReadout,
      store: browserStore(),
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
    throttlePanel?.remove();
    timetablePanel?.remove();
    viewPanel?.remove();
    showMessage(message, NO_3D);
    return;
  }
  import.meta.hot?.dispose(() => dispose?.());
}

main();
