// The window's faint pane and the lamp reflections on it (plan `plans/2026-12-04-reflect-lamps-in-window-at-night.md`).
import { AdditiveBlending, BoxGeometry, Group, Mesh, MeshBasicMaterial, type Object3D, Sprite, SpriteMaterial, Vector3 } from 'three';
import { LAMP_NAME_PREFIX } from './lamps';
import { PALETTE } from './palette';
import { type Glass, HALO_RADIUS, type Reflector, reflectionSpot, type Vec3 } from './reflection';
import { type RoomBox, windowOpening } from './roomCamera';
import { puffTexture } from './smoke';

export const WINDOW_GLASS_NAME = 'window-glass';
export const GLASS_OPACITY = 0.08;
export const GLASS_THICKNESS = 0.1;
/** How far into the wall's thickness the pane's centre sits from the inner face. */
export const GLASS_INSET = 0.3;
/** A hair on the room side of the pane, so a spot draws over the glass and never z-fights it. */
export const SPOT_LIFT = 0.05;
export const SPOT_OPACITY = 0.6;

const POOL_NAME = 'reflections';

export function buildWindowGlass(room: RoomBox): Group {
  const opening = windowOpening(room);
  const group = new Group();
  group.name = WINDOW_GLASS_NAME;
  const glass: Glass = {
    x: opening.x + GLASS_INSET - GLASS_THICKNESS / 2,
    minY: opening.minY,
    maxY: opening.maxY,
    minZ: opening.minZ,
    maxZ: opening.maxZ,
  };
  group.userData.glass = glass;
  const pane = new Mesh(
    new BoxGeometry(GLASS_THICKNESS, opening.maxY - opening.minY, opening.maxZ - opening.minZ),
    new MeshBasicMaterial({ color: PALETTE.roomGlass, transparent: true, opacity: GLASS_OPACITY, depthWrite: false }),
  );
  pane.name = 'glass';
  pane.position.set(opening.x + GLASS_INSET, (opening.minY + opening.maxY) / 2, (opening.minZ + opening.maxZ) / 2);
  pane.castShadow = false;
  pane.receiveShadow = false;
  const pool = new Group();
  pool.name = POOL_NAME;
  group.add(pane, pool);
  return group;
}

/** Every station lamp head under the world's `stations` group. */
export function collectStationLampHeads(world: Object3D): Mesh[] {
  const stations = world.getObjectByName('stations');
  const found: Mesh[] = [];
  if (!stations) return found;
  stations.traverse((o) => {
    if (o instanceof Mesh && o.name === 'head' && o.parent?.name.startsWith(LAMP_NAME_PREFIX)) found.push(o);
  });
  return found;
}

const scratch = new Vector3();

function worldOf(object: Object3D): Vec3 {
  object.getWorldPosition(scratch);
  return { x: scratch.x, y: scratch.y, z: scratch.z };
}

export function stationReflector(head: Object3D): Reflector {
  return { position: worldOf(head), radius: HALO_RADIUS.station, color: PALETTE.stationLampGlow };
}

/** The engine's nose lamp as a reflector, or none when it is missing or off. */
export function engineLampOf(locomotive: Object3D): Reflector[] {
  const lamp = locomotive.getObjectByName(`${LAMP_NAME_PREFIX}nose`);
  if (!lamp || !lamp.visible) return [];
  const role = lamp.userData.role;
  if (role !== 'head' && role !== 'tail') return [];
  return [{ position: worldOf(lamp), radius: HALO_RADIUS.engine, color: role === 'head' ? PALETTE.lampGlow : PALETTE.lampRed }];
}

let spotTexture: ReturnType<typeof puffTexture> | undefined;

function grow(pool: Object3D, count: number): void {
  spotTexture ??= puffTexture();
  while (pool.children.length < count) {
    const sprite = new Sprite(
      new SpriteMaterial({ map: spotTexture, transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: 0 }),
    );
    sprite.name = `reflection-${pool.children.length}`;
    sprite.renderOrder = 1;
    sprite.castShadow = false;
    sprite.receiveShadow = false;
    sprite.visible = false;
    pool.add(sprite);
  }
}

/** Put one soft spot on the glass for every reflector that shows; hide the rest. */
export function placeReflections(group: Object3D, camera: Vec3, reflectors: readonly Reflector[], strength: number): void {
  const glass = group.userData.glass as Glass | undefined;
  const pool = group.getObjectByName(POOL_NAME);
  if (!glass || !pool) return;
  grow(pool, reflectors.length);
  pool.children.forEach((child, i) => {
    const sprite = child as Sprite;
    const reflector = reflectors[i];
    const spot = reflector && strength > 0 ? reflectionSpot(camera, reflector.position, glass) : null;
    if (!reflector || !spot) {
      sprite.visible = false;
      return;
    }
    const d = 2 * reflector.radius * spot.scale;
    sprite.visible = true;
    sprite.position.set(glass.x - SPOT_LIFT, spot.y, spot.z);
    sprite.scale.set(d, d, 1);
    sprite.material.color.setHex(reflector.color);
    sprite.material.opacity = SPOT_OPACITY * strength;
  });
}
