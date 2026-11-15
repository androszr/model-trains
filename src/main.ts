import { startApp } from './app';
import { sampleLayout } from './layouts/sample';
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
  if (!canvas) {
    throttlePanel?.remove();
    showMessage(message, 'The page is missing its drawing area.');
    return;
  }

  const issues = validateLayout(sampleLayout);
  if (issues.length > 0) {
    throttlePanel?.remove();
    showMessage(message, formatIssues(issues));
    return;
  }

  const readout = document.querySelector<HTMLElement>('#throttle-readout');

  let dispose: (() => void) | undefined;
  try {
    dispose = startApp(canvas, sampleLayout, { throttle: throttlePanel, readout });
  } catch (error) {
    console.error(error);
    throttlePanel?.remove();
    showMessage(message, NO_3D);
    return;
  }
  import.meta.hot?.dispose(() => dispose?.());
}

main();
