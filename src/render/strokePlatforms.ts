/**
 * The drawn platforms while a Paint stroke is held: one that gives a square up to a junction is drawn so before the
 * button is let go, and put back when the stroke steps back or is broken off. Every redraw makes new materials, so
 * `onRedrawn` is where the caller gathers the lamps and lit windows again.
 */
import type { Group } from 'three';
import type { Layout } from '../track/types';
import { rebuildStations } from './world';

export interface StrokePlatforms {
  /** Draws the stations of `result`, when it changed those of `start`, the layout the stroke began on. */
  show(start: Layout, result: Layout): void;
  /** Puts the stations of `start` back, when `show` had changed them. */
  drop(start: Layout): void;
}

export function createStrokePlatforms(world: Group, yardIds: readonly string[], onRedrawn: () => void): StrokePlatforms {
  let shown = false;
  const show = (start: Layout, result: Layout): void => {
    const changed = result.structures !== start.structures;
    if (!changed && !shown) return;
    rebuildStations(world, result, { yardIds });
    shown = changed;
    onRedrawn();
  };
  return { show, drop: (start) => show(start, start) };
}
