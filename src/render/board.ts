import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { boardSize } from '../track/geometry';
import type { Layout } from '../track/types';
import { PALETTE } from './palette';

/** Timber frame margin around the grass, in board units. */
export const FRAME_MARGIN = 0.25;
export const SLAB_THICKNESS = 0.3;
export const GRASS_THICKNESS = 0.02;
/** The slab's underside, in board space and world `y` alike: where a table leg meets it. */
export const SLAB_BOTTOM = -GRASS_THICKNESS - SLAB_THICKNESS + 0.01;

/**
 * The baseboard in board space: a timber slab with a small frame margin,
 * topped by a grass surface whose top face is at y = 0.
 */
export function buildBoard(layout: Layout): Group {
  const { width, depth } = boardSize(layout);
  const group = new Group();
  group.name = 'board';

  const timber = new Mesh(
    new BoxGeometry(width + 2 * FRAME_MARGIN, SLAB_THICKNESS, depth + 2 * FRAME_MARGIN),
    new MeshStandardMaterial({ color: PALETTE.boardTimber, roughness: 0.8 }),
  );
  timber.name = 'timber';
  timber.position.set(width / 2, -GRASS_THICKNESS - SLAB_THICKNESS / 2 + 0.01, depth / 2);
  timber.castShadow = true;
  timber.receiveShadow = true;

  const grass = new Mesh(
    new BoxGeometry(width, GRASS_THICKNESS, depth),
    new MeshStandardMaterial({ color: PALETTE.grass, roughness: 1 }),
  );
  grass.name = 'grass';
  grass.position.set(width / 2, -GRASS_THICKNESS / 2, depth / 2);
  grass.receiveShadow = true;

  group.add(timber, grass);
  return group;
}
