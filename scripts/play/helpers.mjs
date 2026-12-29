/** Moves the play scripts share. */

/** A new railway, as a player starts one while driving: Railways, then New railway. The train must stand. */
export async function newRailway(play) {
  await play.button('#my-railways');
  await play.button('#railways-list .railway-new');
}

/**
 * Presses a piece of the building strip by its `data-row`, swapping the sets as a player would when it is
 * not on show: Tools back to the first set, then the piece that opens the set it lives in.
 */
export async function strip(play, name) {
  const selector = (row) => `#build-bar [data-sub]:not([hidden]) [data-row="${row}"], #build-tools > [data-row="${row}"], #build-drive[data-row="${row}"]`;
  const shown = (row) => play.evaluate(`[...document.querySelectorAll('${selector(row)}')].some((el) => el.getClientRects().length > 0)`);
  if (!(await shown(name))) {
    if (await shown('tools')) await play.button(selector('tools'));
    const opener = { road: 'more', slope: 'more', trees: 'decorate', houses: 'decorate', up: 'more', down: 'more', whole: 'table' }[name] ?? (name.startsWith('view-') ? 'table' : null);
    if (opener && !(await shown(name))) await play.button(selector(opener));
    if ((name === 'up' || name === 'down') && !(await shown(name))) await play.button(selector('slope'));
  }
  if (await shown(name)) await play.button(selector(name));
  // A table no bigger than a new one is shown whole by Table itself.
  else if (name !== 'whole') throw new Error(`no piece "${name}" in the strip`);
}
