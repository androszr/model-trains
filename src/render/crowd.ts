/**
 * Many things of the same make drawn together. A thing (a house, a tree, a fence, a lamp) is a place on the table
 * and a few pieces; each piece is one instance of a part, and every part is one `InstancedMesh` for each block of
 * 8x8 squares, so a big table costs a few draws and what is out of sight is not drawn. Things are found by id, and
 * a change touches only its own places. Sizes go into a piece's scale. Mobile and desktop share this one tree.
 */
import {
  type BufferGeometry,
  Color,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  type Object3D,
  Quaternion,
  Vector3,
} from 'three';
import { markGlow } from './daylight';
import { BoxSurfaceMaterial } from './look/boxSurface';
import { isShared } from './look/stuff';
import { PALETTE } from './palette';

/** How many squares each way one block holds. */
export const BLOCK_SQUARES = 8;
const FIRST_ROOM = 8;

export interface CrowdPart {
  geometry(): BufferGeometry;
  /** The stuff it is made of; a coloured part is asked in `untinted` for the crowd and in a colour for a copy. */
  material(colour: number): Material;
  /** Each piece has a colour of its own. */
  readonly coloured?: boolean;
  /** Lit at dusk and night. */
  readonly glow?: { day: number; dusk: number };
}

export type CrowdParts = Readonly<Record<string, CrowdPart>>;

export interface Piece {
  /** What it is called on a stand-alone copy. */
  readonly name: string;
  readonly part: string;
  /** From the thing's own place, before the thing is turned. */
  readonly at: readonly [number, number, number];
  readonly yaw?: number;
  readonly size?: readonly [number, number, number];
  readonly colour?: number;
}

export interface Place {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** About +y, in radians. */
  readonly yaw: number;
}

export interface Thing {
  readonly place: Place;
  readonly pieces: readonly Piece[];
}

/** A thing to bring a crowd into line with: `make` is asked only when the id is new or its `key` has changed. */
export interface Wanted {
  readonly id: string;
  readonly key: string;
  make(): Thing;
}

export interface Crowd {
  /** Holds the blocks, and nothing else. */
  readonly group: Group;
  /** Puts `id` in, in place of whatever had that id. */
  add(id: string, thing: Thing, key?: string): void;
  remove(id: string): void;
  /** Takes `id` out of the drawing and puts it back, without forgetting it. */
  hide(id: string, on: boolean): void;
  /** Moves `id` to `place`. */
  place(id: string, place: Place): void;
  has(id: string): boolean;
  /** Every id, in the order it was added. */
  ids(): string[];
  /** A copy of `id` that stands alone, a group named by it, for popping up; `release` it when it goes. */
  objectOf(id: string): Group | null;
  release(copy: Object3D): void;
  /** Takes out what is not wanted, adds what is new or changed and leaves the rest untouched. */
  sync(wanted: readonly Wanted[]): void;
}

/** What stand-alone copies of one drawing share. */
export interface Stock {
  readonly geometries: Map<string, BufferGeometry>;
  readonly materials: Map<string, Material>;
}

export const newStock = (): Stock => ({ geometries: new Map(), materials: new Map() });

function partOf(parts: CrowdParts, name: string): CrowdPart {
  const part = parts[name];
  if (!part) throw new Error(`no part called ${name}`);
  return part;
}

function geometryOf(stock: Stock, parts: CrowdParts, name: string): BufferGeometry {
  let geometry = stock.geometries.get(name);
  if (!geometry) stock.geometries.set(name, (geometry = partOf(parts, name).geometry()));
  return geometry;
}

/** A shared stuff is asked for every time, so what is built after a step down wears the new rung. */
function materialOf(stock: Stock, parts: CrowdParts, name: string, colour: number): Material {
  const key = `${name}|${colour}`;
  const known = stock.materials.get(key);
  if (known) return known;
  const material = partOf(parts, name).material(colour);
  if (!isShared(material)) stock.materials.set(key, material);
  return material;
}

/** One thing as a group of its own, named `id`, standing where the thing stands. */
export function standAlone(parts: CrowdParts, id: string, thing: Thing, stock: Stock = newStock()): Group {
  const group = new Group();
  group.name = id;
  group.position.set(thing.place.x, thing.place.y, thing.place.z);
  group.rotation.y = thing.place.yaw;
  for (const piece of thing.pieces) {
    const part = partOf(parts, piece.part);
    const mesh = new Mesh(geometryOf(stock, parts, piece.part), materialOf(stock, parts, piece.part, piece.colour ?? PALETTE.untinted));
    // A photographed surface is measured on the shape itself: sized into the shape, the bricks of a copy are
    // those of the crowd's instance. A parent's pop still grows them with the thing.
    const sized = piece.size !== undefined && mesh.material instanceof BoxSurfaceMaterial;
    if (piece.size && sized) {
      mesh.geometry = mesh.geometry.clone().scale(...piece.size);
      mesh.userData.ownGeometry = true;
    }
    mesh.name = piece.name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(...piece.at);
    mesh.rotation.y = piece.yaw ?? 0;
    if (piece.size && !sized) mesh.scale.set(...piece.size);
    if (part.glow) markGlow(mesh, part.glow);
    group.add(mesh);
  }
  return group;
}

interface Held {
  thing: Thing;
  key: string;
  hidden: boolean;
  /** For each piece, its block and where in the block it is; empty while hidden. */
  at: { block: string; index: number }[];
}

interface Block {
  mesh: InstancedMesh;
  /** Who stands at each index. */
  owners: { id: string; piece: number }[];
}

const UP = new Vector3(0, 1, 0);
const turn = new Quaternion();
const position = new Vector3();
const scale = new Vector3();
const whole = new Matrix4();
const local = new Matrix4();
const tint = new Color();

/** The piece's place on the table: the thing's, then its own. */
function matrixOf(place: Place, piece: Piece): Matrix4 {
  whole.compose(position.set(place.x, place.y, place.z), turn.setFromAxisAngle(UP, place.yaw), scale.set(1, 1, 1));
  local.compose(position.set(...piece.at), turn.setFromAxisAngle(UP, piece.yaw ?? 0), piece.size ? scale.set(...piece.size) : scale.set(1, 1, 1));
  return whole.multiply(local);
}

/** The bounds are worked out again when the block is next looked at, or it would vanish at the edge of the view. */
function touched(mesh: InstancedMesh): void {
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.boundingSphere = null;
  mesh.boundingBox = null;
}

export function createCrowd(parts: CrowdParts): Crowd {
  const group = new Group();
  group.name = 'crowd';
  const things = new Map<string, Held>();
  const blocks = new Map<string, Block>();
  const stock = newStock();

  function newMesh(name: string, room: number): InstancedMesh {
    const part = partOf(parts, name);
    const mesh = new InstancedMesh(geometryOf(stock, parts, name), materialOf(stock, parts, name, PALETTE.untinted), room);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (part.coloured) mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(room * 3), 3);
    if (part.glow) markGlow(mesh, part.glow);
    mesh.count = 0;
    return mesh;
  }

  /** The block for one part on one stretch of table, with room for one more. */
  function roomIn(key: string, part: string): Block {
    let block = blocks.get(key);
    if (!block) {
      block = { mesh: newMesh(part, FIRST_ROOM), owners: [] };
      blocks.set(key, block);
      group.add(block.mesh);
    } else if (block.owners.length === block.mesh.instanceMatrix.count) {
      const old = block.mesh;
      const next = newMesh(part, old.instanceMatrix.count * 2);
      next.instanceMatrix.array.set(old.instanceMatrix.array);
      if (next.instanceColor && old.instanceColor) next.instanceColor.array.set(old.instanceColor.array);
      next.count = old.count;
      group.remove(old);
      old.dispose();
      group.add(next);
      block.mesh = next;
    }
    return block;
  }

  function draw(id: string, held: Held): void {
    const { place, pieces } = held.thing;
    const stretch = `${Math.floor(place.x / BLOCK_SQUARES)},${Math.floor(place.z / BLOCK_SQUARES)}`;
    held.at = pieces.map((piece, n) => {
      const key = `${piece.part}:${stretch}`;
      const block = roomIn(key, piece.part);
      const index = block.owners.length;
      block.owners.push({ id, piece: n });
      block.mesh.setMatrixAt(index, matrixOf(place, piece));
      if (block.mesh.instanceColor) block.mesh.setColorAt(index, tint.setHex(piece.colour ?? PALETTE.untinted));
      block.mesh.count = block.owners.length;
      touched(block.mesh);
      return { block: key, index };
    });
  }

  /** Frees a part's shape and material once no block of it is left; drawn again, they are uploaded again. */
  function freeUnused(mesh: InstancedMesh): void {
    if ([...blocks.values()].some((other) => other.mesh.name === mesh.name)) return;
    mesh.geometry.dispose();
    const material = mesh.material as Material;
    if (!isShared(material)) material.dispose();
  }

  function erase(held: Held): void {
    // From the last piece: a thing's own pieces in one block then never move one another before they go.
    for (let n = held.at.length - 1; n >= 0; n -= 1) {
      const slot = held.at[n] as { block: string; index: number };
      const block = blocks.get(slot.block) as Block;
      const { mesh, owners } = block;
      const last = owners.length - 1;
      const moved = owners.pop() as { id: string; piece: number };
      if (slot.index !== last) {
        owners[slot.index] = moved;
        mesh.instanceMatrix.array.copyWithin(slot.index * 16, last * 16, last * 16 + 16);
        mesh.instanceColor?.array.copyWithin(slot.index * 3, last * 3, last * 3 + 3);
        const other = things.get(moved.id) as Held;
        (other.at[moved.piece] as { index: number }).index = slot.index;
      }
      mesh.count = owners.length;
      if (owners.length > 0) {
        touched(mesh);
        continue;
      }
      blocks.delete(slot.block);
      group.remove(mesh);
      mesh.dispose();
      freeUnused(mesh);
    }
    held.at = [];
  }

  function remove(id: string): void {
    const held = things.get(id);
    if (!held) return;
    erase(held);
    things.delete(id);
  }

  function add(id: string, thing: Thing, key = ''): void {
    remove(id);
    const held: Held = { thing, key, hidden: false, at: [] };
    things.set(id, held);
    draw(id, held);
  }

  return {
    group,
    add,
    remove,
    hide(id, on) {
      const held = things.get(id);
      if (!held || held.hidden === on) return;
      held.hidden = on;
      if (on) erase(held);
      else draw(id, held);
    },
    place(id, place) {
      const held = things.get(id);
      if (!held) return;
      erase(held);
      held.thing = { ...held.thing, place };
      if (!held.hidden) draw(id, held);
    },
    has: (id) => things.has(id),
    ids: () => [...things.keys()],
    objectOf(id) {
      const held = things.get(id);
      if (!held) return null;
      // Its own colours: a fresh stock of materials for the coloured pieces, the crowd's own for the lit ones.
      const own = newStock();
      for (const [name, geometry] of stock.geometries) own.geometries.set(name, geometry);
      for (const piece of held.thing.pieces) {
        if (partOf(parts, piece.part).coloured) continue;
        own.materials.set(`${piece.part}|${PALETTE.untinted}`, materialOf(stock, parts, piece.part, PALETTE.untinted));
      }
      return standAlone(parts, id, held.thing, own);
    },
    release(copy) {
      const kept = new Set(stock.materials.values());
      copy.removeFromParent();
      copy.traverse((node) => {
        const material = (node as Partial<Mesh>).material as Material | undefined;
        if (node.userData.ownGeometry === true) (node as Mesh).geometry.dispose();
        if (material && !kept.has(material) && !isShared(material)) material.dispose();
      });
    },
    sync(wanted) {
      const ids = new Set(wanted.map((entry) => entry.id));
      for (const id of [...things.keys()]) if (!ids.has(id)) remove(id);
      for (const entry of wanted) if (things.get(entry.id)?.key !== entry.key) add(entry.id, entry.make(), entry.key);
    },
  };
}

/** The crowd behind each group a builder handed out. */
const crowds = new WeakMap<Object3D, Crowd>();

/** A crowd whose group is called `name`, to be found again with `crowdOf`. */
export function namedCrowd(name: string, parts: CrowdParts): Crowd {
  const crowd = createCrowd(parts);
  crowd.group.name = name;
  crowds.set(crowd.group, crowd);
  return crowd;
}

export function crowdOf(group: Object3D | undefined): Crowd | null {
  return (group && crowds.get(group)) ?? null;
}
