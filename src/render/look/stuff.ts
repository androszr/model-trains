/**
 * The stuffs of the table: `stuff(name, colour, options)` is the material for one, shared by everything made of it.
 * In `plain` it is the flat twin, today's colour and roughness; in the other rungs a photographed surface in the same
 * colour. Shared materials and their pictures outlive a rebuild of the table (`disposeTree` asks `isShared`) and are
 * freed together by `freeStuff`. Anything that fades or recolours one must copy it first.
 */
import { type Material, Mesh, MeshStandardMaterial, type Object3D, RepeatWrapping, SRGBColorSpace, Texture, TextureLoader, Vector3 } from 'three';
import { BoxSurfaceMaterial, type Lay, type Surface } from './boxSurface';
import type { Rung } from './rungs';
import ballastColour from './surfaces/gravel_stones_c.jpg';
import brickBumps from './surfaces/red_brick_03_n.jpg';
import brickColour from './surfaces/red_brick_03_c.jpg';
import concreteBumps from './surfaces/concrete_floor_worn_001_n.jpg';
import concreteColour from './surfaces/concrete_floor_worn_001_c.jpg';
import grassColour from './surfaces/leafy_grass_c.jpg';

export type StuffName = 'grass' | 'ballast' | 'brick' | 'concrete';

export interface StuffOptions {
  /** The flat twin's roughness: today's. */
  roughness: number;
}

// The ground has no bumps: they were cut for the graphics chip, and their pictures with them.
const RECIPES: Record<StuffName, { files: [string, string | null]; lay: Lay; roughness: number }> = {
  grass: { files: [grassColour, null], lay: { from: 'world', scale: 1.5, bump: 0, tint: 0.38, mix: 0.45, gain: [0.795, 0.78, 0.93] }, roughness: 1 },
  ballast: { files: [ballastColour, null], lay: { from: 'world', scale: 0.5, bump: 0, tint: 0.3, mix: 0, gain: [0.77, 0.77, 0.79] }, roughness: 1 },
  brick: { files: [brickColour, brickBumps], lay: { from: 'local', scale: 0.27, bump: 1.2, tint: 0.6, mix: 0, gain: [0.93, 0.9, 0.9] }, roughness: 0.9 },
  concrete: { files: [concreteColour, concreteBumps], lay: { from: 'local', scale: 0.9, bump: 0.6, tint: 0.5, mix: 0, gain: [0.87, 0.87, 0.87] }, roughness: 0.9 },
};

/** Smoothing across distance. */
const ANISOTROPY = 8;
const AVERAGE_PIXELS = 32;

interface Recipe {
  name: StuffName;
  colour: number;
  roughness: number;
}

let current: Rung = 'plain';
const materials = new Map<string, MeshStandardMaterial>();
const surfaces = new Map<StuffName, Surface>();
const recipes = new WeakMap<Material, Recipe>();

/** The rung every later `stuff` call builds for. */
export function useRung(rung: Rung): void {
  current = rung;
}

export function currentRung(): Rung {
  return current;
}

/** The picture's average colour in linear light, worked out once, when it arrives. */
function averageOf(image: CanvasImageSource, into: Vector3): void {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = AVERAGE_PIXELS;
  const paint = canvas.getContext('2d', { willReadFrequently: true });
  if (!paint) return;
  paint.drawImage(image, 0, 0, AVERAGE_PIXELS, AVERAGE_PIXELS);
  const data = paint.getImageData(0, 0, AVERAGE_PIXELS, AVERAGE_PIXELS).data;
  const linear = (byte: number): number => {
    const v = byte / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const sum = new Vector3();
  for (let i = 0; i < data.length; i += 4) sum.add(new Vector3(linear(data[i] ?? 0), linear(data[i + 1] ?? 0), linear(data[i + 2] ?? 0)));
  into.copy(sum.divideScalar(AVERAGE_PIXELS * AVERAGE_PIXELS));
}

function picture(url: string, onLoad: (texture: Texture) => void): Texture {
  // With no page (the tests) there is nothing to load into: an empty picture stands in.
  const texture = typeof document === 'undefined' ? new Texture() : new TextureLoader().load(url, onLoad);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = ANISOTROPY;
  return texture;
}

function surfaceOf(name: StuffName): Surface {
  const known = surfaces.get(name);
  if (known) return known;
  const [colourFile, bumpFile] = RECIPES[name].files;
  const average = { value: new Vector3(1, 1, 1) };
  const ready = { value: 0 };
  let arrived = 0;
  const arrive = (): void => {
    arrived += 1;
    if (arrived === (bumpFile ? 2 : 1)) ready.value = 1;
  };
  const colour = picture(colourFile, (texture) => {
    averageOf(texture.image as CanvasImageSource, average.value);
    arrive();
  });
  colour.colorSpace = SRGBColorSpace;
  const surface: Surface = { colour, bumps: bumpFile ? picture(bumpFile, arrive) : null, average, ready };
  surfaces.set(name, surface);
  return surface;
}

/** The shared material of `name` in `colour` for the rung in use. */
export function stuff(name: StuffName, colour: number, options: Partial<StuffOptions> = {}): MeshStandardMaterial {
  const roughness = options.roughness ?? RECIPES[name].roughness;
  const key = `${current}|${name}|${colour}|${roughness}`;
  let material = materials.get(key);
  if (material) return material;
  if (current === 'plain') material = new MeshStandardMaterial({ color: colour, roughness });
  else {
    const dressed = new BoxSurfaceMaterial({ color: colour, roughness });
    dressed.surface = surfaceOf(name);
    dressed.lay = RECIPES[name].lay;
    material = dressed;
  }
  materials.set(key, material);
  recipes.set(material, { name, colour, roughness });
  return material;
}

/** Whether `material` is one of the shared ones, which a single rebuild must not free. A copy is not. */
export function isShared(material: Material): boolean {
  return recipes.has(material);
}

/**
 * The flat, unshared twin of a shared material: same colour and roughness, free to be faded. `null` for a material
 * that is nobody else's already.
 */
export function flatCopy(material: Material): MeshStandardMaterial | null {
  const recipe = recipes.get(material);
  return recipe ? new MeshStandardMaterial({ color: recipe.colour, roughness: recipe.roughness }) : null;
}

/** How many pictures the shared materials hold: the same after any number of rebuilds. */
export function stuffTextureCount(): number {
  return [...surfaces.values()].reduce((count, surface) => count + (surface.bumps ? 2 : 1), 0);
}

/**
 * Moves everything under `root` that wears a shared material to the rung in use, station parts seen through
 * included (they go back to the new material when they turn solid again).
 */
export function restuff(root: Object3D): void {
  const twin = (material: unknown): MeshStandardMaterial | null => {
    const recipe = recipes.get(material as Material);
    return recipe ? stuff(recipe.name, recipe.colour, { roughness: recipe.roughness }) : null;
  };
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const worn = twin(node.material);
    if (worn) node.material = worn;
    const solid = twin(node.userData.solidMaterial);
    if (solid) node.userData.solidMaterial = solid;
  });
}

/** Frees every shared material and picture: the app is going away. */
export function freeStuff(): void {
  for (const material of materials.values()) material.dispose();
  for (const surface of surfaces.values()) {
    surface.colour.dispose();
    surface.bumps?.dispose();
  }
  materials.clear();
  surfaces.clear();
}
