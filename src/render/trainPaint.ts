/**
 * Repainting the train that is already there: the engine's boiler and cab, the wagons' bodies, tank and
 * van and the coaches' bodies are materials named for it. Each remembers the colour it was built in, so
 * `null` puts that back. Loads keep their colours.
 */
import { Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { PALETTE } from './palette';

export const ENGINE_PAINT = 'paint-engine';
export const WAGON_PAINT = 'paint-wagons';

export const ENGINE_COLOURS: Readonly<Record<string, number>> = {
  blue: PALETTE.engineBlue,
  red: PALETTE.engineRed,
  purple: PALETTE.enginePurple,
  orange: PALETTE.engineOrange,
  pink: PALETTE.enginePink,
  white: PALETTE.engineWhite,
  black: PALETTE.engineBlack,
  gold: PALETTE.engineGold,
};

export const WAGON_COLOURS: Readonly<Record<string, number>> = {
  yellow: PALETTE.wagonYellow,
  green: PALETTE.wagonGreen,
  blue: PALETTE.wagonBlue,
  red: PALETTE.wagonRed,
  orange: PALETTE.wagonOrange,
  purple: PALETTE.wagonPurple,
};

/** Paints every named material under `root`; `engine` and `wagons` are colours, `null` the built one. */
export function paintTrain(root: Object3D, engine: number | null, wagons: number | null): void {
  const paint = (material: unknown): void => {
    if (!(material instanceof MeshStandardMaterial)) return;
    const wanted = material.name === ENGINE_PAINT ? engine : material.name === WAGON_PAINT ? wagons : undefined;
    if (wanted === undefined) return;
    material.userData.builtColour ??= material.color.getHex();
    material.color.setHex(wanted ?? (material.userData.builtColour as number));
  };
  root.traverse((node) => {
    // The wagons' pool keeps its materials: a body put on later wears them, shown now or not.
    const pool = node.userData.parts as Record<string, unknown> | undefined;
    if (pool) Object.values(pool).forEach(paint);
    if (node instanceof Mesh) [node.material].flat().forEach(paint);
  });
}
