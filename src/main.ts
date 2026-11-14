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
  if (!canvas) {
    showMessage(message, 'The page is missing its drawing area.');
    return;
  }

  const issues = validateLayout(sampleLayout);
  if (issues.length > 0) {
    showMessage(message, formatIssues(issues));
    return;
  }

  let dispose: (() => void) | undefined;
  try {
    dispose = startApp(canvas, sampleLayout);
  } catch (error) {
    console.error(error);
    showMessage(message, NO_3D);
    return;
  }
  import.meta.hot?.dispose(() => dispose?.());
}

main();
