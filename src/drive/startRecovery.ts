/**
 * The one-time way back when a saved railway will not start: the page reloads once with `?open=ready`,
 * which opens the ready-made railway and leaves the saved one as it is. Pure.
 */
const PARAM = 'open';
const READY = 'ready';

export function openReadyRequested(search: string): boolean {
  return new URLSearchParams(search).get(PARAM) === READY;
}

export function withOpenReady(href: string): string {
  const url = new URL(href);
  url.searchParams.set(PARAM, READY);
  return url.href;
}

export function withoutOpenReady(href: string): string {
  const url = new URL(href);
  if (url.searchParams.get(PARAM) === READY) url.searchParams.delete(PARAM);
  return url.href;
}
