/**
 * The light of a real room, made from a small bright room in code: two windows, a lamp wall, a pale ceiling and a
 * warm floor, turned into the picture that shiny things mirror and everything is lit by. No file.
 */
import { BackSide, BoxGeometry, Color, DoubleSide, Mesh, MeshBasicMaterial, NoBlending, PlaneGeometry, PMREMGenerator, Scene, type Texture, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import { PALETTE } from '../palette';

export interface RoomLight {
  texture: Texture;
  dispose(): void;
}

function buildRoom(): Scene {
  const room = new Scene();
  const colour = (hex: number, strength: number): Color => new Color(hex).multiplyScalar(strength);
  const walls = new Mesh(new BoxGeometry(30, 14, 30), new MeshBasicMaterial({ color: colour(PALETTE.roomWall, 0.55), side: BackSide }));
  walls.position.y = 5;
  room.add(walls);
  const pane = (x: number, y: number, z: number, width: number, height: number, hex: number, strength: number): Mesh => {
    const mesh = new Mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({ color: colour(hex, strength), side: DoubleSide }));
    mesh.position.set(x, y, z);
    room.add(mesh);
    return mesh;
  };
  for (const z of [-4, 6]) pane(-14.8, 6, z, 7, 7, PALETTE.roomGlass, 9).rotation.y = Math.PI / 2;
  pane(4, 6, 14.8, 9, 6, PALETTE.roomGlass, 5);
  pane(0, 11.8, 0, 16, 16, PALETTE.roomGlass, 2.2).rotation.x = Math.PI / 2;
  pane(0, -1.9, 0, 30, 30, PALETTE.roomFloor, 0.35).rotation.x = Math.PI / 2;

  return room;
}

/** A room's light as the picture first had it, and as it had it after a start that found light being added. */
export interface RoomLights {
  plain: RoomLight;
  added: RoomLight;
}

type Adding = Pick<
  WebGL2RenderingContext,
  | 'BLEND' | 'BLEND_SRC_RGB' | 'BLEND_DST_RGB' | 'BLEND_SRC_ALPHA' | 'BLEND_DST_ALPHA' | 'SRC_ALPHA' | 'ONE'
  | 'getParameter' | 'enable' | 'disable' | 'blendFuncSeparate'
>;

/** Draws `make` with the context adding what is drawn to what is there, then puts the context back to plain. */
export function withAdding<T>(renderer: WebGLRenderer, make: () => T): T {
  const gl = renderer.getContext() as unknown as Adding;
  const before = [gl.BLEND_SRC_RGB, gl.BLEND_DST_RGB, gl.BLEND_SRC_ALPHA, gl.BLEND_DST_ALPHA].map((name) => gl.getParameter(name) as number);
  // `three` is told blending is off, and the context has it on, as when it was new to a context left adding.
  renderer.state.setBlending(NoBlending);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ONE, gl.ONE);
  try {
    return make();
  } finally {
    const [src, dst, srcAlpha, dstAlpha] = before as [number, number, number, number];
    gl.blendFuncSeparate(src, dst, srcAlpha, dstAlpha);
    gl.disable(gl.BLEND);
  }
}

/**
 * Both lights at once, at the first start, so no later start makes a shader for one: the second is made while the
 * first's generator still holds its shaders. Each has a generator of its own, since an adding draw keeps whatever a
 * used one has left behind.
 */
export function buildRoomLights(renderer: WebGLRenderer): RoomLights {
  const room = buildRoom();
  const first = new PMREMGenerator(renderer);
  const second = new PMREMGenerator(renderer);
  renderer.state.setBlending(NoBlending);
  const plain: WebGLRenderTarget = first.fromScene(room, 0.03);
  const added: WebGLRenderTarget = withAdding(renderer, () => second.fromScene(room, 0.03));
  first.dispose();
  second.dispose();
  room.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    node.geometry.dispose();
    (node.material as MeshBasicMaterial).dispose();
  });
  const light = (target: WebGLRenderTarget): RoomLight => ({ texture: target.texture, dispose: () => target.dispose() });
  return { plain: light(plain), added: light(added) };
}

// Two for each renderer, made once each: the game is started again for Drive, a new railway or a bigger table, and
// its light stays.
//
// Two, because the picture always had two. A game started again while the last thing drawn was added light (the
// headlamp's beam) made its room with that adding still on in the context, and the room came out about 4 of 255
// lighter, its darkest corner 15 (`three` takes a context it is new to for one with blending off). The person's words
// are that the game looks as it did, so a start that finds the adding on lights the room as it was lit then.
const kept = new WeakMap<WebGLRenderer, RoomLights>();

/** Whether the last thing drawn left the context adding light. */
export function leftAdding(gl: Pick<WebGL2RenderingContext, 'BLEND' | 'BLEND_DST_RGB' | 'ONE' | 'isEnabled' | 'getParameter'>): boolean {
  return gl.isEnabled(gl.BLEND) && gl.getParameter(gl.BLEND_DST_RGB) === gl.ONE;
}

export function keptRoomLight(renderer: WebGLRenderer, build: (renderer: WebGLRenderer) => RoomLights = buildRoomLights): RoomLight {
  // Read before anything is made, which changes it.
  const added = leftAdding(renderer.getContext() as WebGL2RenderingContext);
  let lights = kept.get(renderer);
  if (!lights) kept.set(renderer, (lights = build(renderer)));
  return added ? lights.added : lights.plain;
}

/** Frees them: the renderer is going away, or its context came back with nothing painted. */
export function dropRoomLight(renderer: WebGLRenderer): void {
  const lights = kept.get(renderer);
  lights?.plain.dispose();
  lights?.added.dispose();
  kept.delete(renderer);
}
