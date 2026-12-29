import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { boardSize } from '../track/geometry';
import type { Layout } from '../track/types';
import { PALETTE } from './palette';
import { stuff } from './look/stuff';
import { plankTexture, speckleTexture, tiled } from './pixelTexture';

/** Timber frame margin around the grass, in board units. */
export const FRAME_MARGIN = 0.25;
export const SLAB_THICKNESS = 0.3;
export const GRASS_THICKNESS = 0.02;
/** The slab's underside, in board space and world `y` alike: where a table leg meets it. */
export const SLAB_BOTTOM = -GRASS_THICKNESS - SLAB_THICKNESS + 0.01;
/** How far the fascia's top stands above the grass. */
export const LIP_HEIGHT = 0.06;
/** Width of the bare-earth strip along each grass edge. */
export const VERGE_WIDTH = 0.35;
export const VERGE_THICKNESS = 0.01;
/** A corner post's circumradius: turned an eighth of a turn, its flat faces reach exactly the frame margin beyond the grass. */
export const CORNER_RADIUS = FRAME_MARGIN / Math.cos(Math.PI / 8);
/** How far a corner post stands above the lip. */
export const CORNER_PROUD = 0.02;
/** A corner post's bottom is lifted this far off the slab's underside, so no two faces are coplanar there. */
export const POST_LIFT = 0.002;
/** How far each fascia board stops short of the grass corner: the span the post's flat face already covers. */
export const BOARD_TRIM = FRAME_MARGIN * Math.tan(Math.PI / 8);
/** World units one texel covers on the board's wood and earth (16 texels = 0.4 units). */
export const BOARD_TEXEL = 0.025;

const FASCIA_HEIGHT = LIP_HEIGHT - SLAB_BOTTOM;

/**
 * The baseboard in board space: a timber slab the size of the grass, topped by
 * a grass surface whose top face is at y = 0, a ring of bare earth on the
 * grass, and a wood fascia (four boards and four octagonal corner posts) that
 * fills the frame margin and rises to a lip above the grass. The outer
 * footprint stays `width + 2 * FRAME_MARGIN` by `depth + 2 * FRAME_MARGIN` and
 * `SLAB_BOTTOM` is still where the table legs meet the slab.
 */
export function buildBoard(layout: Layout): Group {
  const { width, depth } = boardSize(layout);
  const group = new Group();
  group.name = 'board';

  const timber = new Mesh(
    new BoxGeometry(width, SLAB_THICKNESS, depth),
    new MeshStandardMaterial({ color: PALETTE.boardTimber, roughness: 0.8 }),
  );
  timber.name = 'timber';
  timber.position.set(width / 2, -GRASS_THICKNESS - SLAB_THICKNESS / 2 + 0.01, depth / 2);
  timber.castShadow = true;
  timber.receiveShadow = true;

  const grass = new Mesh(
    new BoxGeometry(width, GRASS_THICKNESS, depth),
    stuff('grass', PALETTE.grass, { roughness: 1 }),
  );
  grass.name = 'grass';
  grass.position.set(width / 2, -GRASS_THICKNESS / 2, depth / 2);
  grass.receiveShadow = true;

  const speckle = speckleTexture('verge', PALETTE.verge, PALETTE.vergeDark, 0.25);
  const strip = (name: string, w: number, d: number, x: number, z: number): Mesh => {
    const mesh = new Mesh(
      new BoxGeometry(w, VERGE_THICKNESS, d),
      new MeshStandardMaterial({ map: tiled(speckle, w, d, BOARD_TEXEL), roughness: 1 }),
    );
    mesh.name = name;
    mesh.position.set(x, VERGE_THICKNESS / 2, z);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    return mesh;
  };
  const verge = new Group();
  verge.name = 'verge';
  verge.add(
    strip('verge-N', width, VERGE_WIDTH, width / 2, VERGE_WIDTH / 2),
    strip('verge-E', VERGE_WIDTH, depth - 2 * VERGE_WIDTH, width - VERGE_WIDTH / 2, depth / 2),
    strip('verge-S', width, VERGE_WIDTH, width / 2, depth - VERGE_WIDTH / 2),
    strip('verge-W', VERGE_WIDTH, depth - 2 * VERGE_WIDTH, VERGE_WIDTH / 2, depth / 2),
  );

  const plank = plankTexture('fascia', PALETTE.boardTimber, PALETTE.boardTimberDark);
  const fasciaY = (LIP_HEIGHT + SLAB_BOTTOM) / 2;
  // Every board is built long along x (so the texture's u runs along it on the side and the top) and turned for W and E.
  const board = (name: string, length: number, x: number, z: number, turned: boolean): Mesh => {
    const mesh = new Mesh(
      new BoxGeometry(length, FASCIA_HEIGHT, FRAME_MARGIN),
      new MeshStandardMaterial({ map: tiled(plank, length, FASCIA_HEIGHT, BOARD_TEXEL), roughness: 0.8 }),
    );
    mesh.name = name;
    mesh.position.set(x, fasciaY, z);
    if (turned) mesh.rotation.y = Math.PI / 2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };
  const postHeight = FASCIA_HEIGHT + CORNER_PROUD - POST_LIFT;
  const postMaterial = new MeshStandardMaterial({ color: PALETTE.boardTimberDark, roughness: 0.8 });
  const post = (name: string, x: number, z: number): Mesh => {
    const mesh = new Mesh(new CylinderGeometry(CORNER_RADIUS, CORNER_RADIUS, postHeight, 8), postMaterial);
    mesh.name = name;
    mesh.rotation.y = Math.PI / 8;
    mesh.position.set(x, (LIP_HEIGHT + CORNER_PROUD + SLAB_BOTTOM + POST_LIFT) / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };
  const fascia = new Group();
  fascia.name = 'fascia';
  fascia.add(
    board('fascia-N', width - 2 * BOARD_TRIM, width / 2, -FRAME_MARGIN / 2, false),
    board('fascia-E', depth - 2 * BOARD_TRIM, width + FRAME_MARGIN / 2, depth / 2, true),
    board('fascia-S', width - 2 * BOARD_TRIM, width / 2, depth + FRAME_MARGIN / 2, false),
    board('fascia-W', depth - 2 * BOARD_TRIM, -FRAME_MARGIN / 2, depth / 2, true),
    post('corner-NW', 0, 0),
    post('corner-NE', width, 0),
    post('corner-SE', width, depth),
    post('corner-SW', 0, depth),
  );

  group.add(timber, grass, verge, fascia);
  return group;
}
