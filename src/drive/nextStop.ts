/**
 * Which station the timetable waits for next. Pure: no rendering, no DOM.
 * The stations' order is their order along the main loop; after a completed
 * stop the target moves on in the direction the train was travelling. On a
 * closed route the order wraps; on an open one (a line with buffer stops at its
 * ends) it turns back at either end.
 */

/** Station ids sorted by where their platform starts along the loop (ties by id). */
export function routeOrder(spans: readonly { id: string; start: number }[]): string[] {
  return [...spans].sort((a, b) => a.start - b.start || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).map((s) => s.id);
}

/**
 * The next station round the loop, wrapping when `closed`; an unknown
 * `current` gives the first. On an open order the step past either end turns
 * back (the last station heading forward gives the one before it).
 */
export function nextStation(order: readonly string[], current: string, heading: 'forward' | 'reverse', closed = true): string {
  const first = order[0];
  const at = order.indexOf(current);
  if (first === undefined) return current;
  if (at < 0) return first;
  const step = heading === 'forward' ? 1 : -1;
  if (!closed) {
    if (order.length === 1) return current;
    const to = at + step >= 0 && at + step < order.length ? at + step : at - step;
    return order[to] ?? first;
  }
  return order[(at + step + order.length) % order.length] ?? first;
}

/** The sign's wording, or nothing when there is no station to name. */
export function nextStopText(name: string | undefined): string {
  return name ? `Next stop: ${name}` : '';
}

/** The first target: the first station on the map, whatever its place round the loop. */
export function firstTarget(stationIds: readonly string[]): string | undefined {
  return stationIds[0];
}

/** The target after a frame: it moves only on the frame a stop becomes `boarded`. */
export function advanceTarget(
  order: readonly string[],
  current: string | undefined,
  before: string,
  after: string,
  heading: 'forward' | 'reverse',
  closed = true,
): string | undefined {
  if (current === undefined || before === 'boarded' || after !== 'boarded') return current;
  return nextStation(order, current, heading, closed);
}

/**
 * The direction the train was heading when it arrived: kept from the frame the
 * stop becomes `dwelling`, so a reverse pressed during the dwell cannot turn the target round.
 */
export function arrivalHeading(
  kept: 'forward' | 'reverse',
  before: string,
  after: string,
  headed: 'forward' | 'reverse',
): 'forward' | 'reverse' {
  return before !== 'dwelling' && after === 'dwelling' ? headed : kept;
}
