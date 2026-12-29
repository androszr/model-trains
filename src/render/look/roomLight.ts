/**
 * The light of a real room, made from a small bright room in code: two windows, a lamp wall, a pale ceiling and a
 * warm floor, turned into the picture that shiny things mirror and everything is lit by. No file.
 */
import { BackSide, BoxGeometry, Color, DoubleSide, Mesh, MeshBasicMaterial, PlaneGeometry, PMREMGenerator, Scene, type Texture, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import { PALETTE } from '../palette';

export interface RoomLight {
  texture: Texture;
  dispose(): void;
}

export function buildRoomLight(renderer: WebGLRenderer): RoomLight {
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

  const generator = new PMREMGenerator(renderer);
  const target: WebGLRenderTarget = generator.fromScene(room, 0.03);
  generator.dispose();
  room.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    node.geometry.dispose();
    (node.material as MeshBasicMaterial).dispose();
  });
  return { texture: target.texture, dispose: () => target.dispose() };
}
