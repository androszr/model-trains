/**
 * The load hopping off: up to six crates, or small people, arcing from the wagons to the platform. A
 * `cheer` group in board space, placed from the seconds since the delivery and freed when the cheer ends.
 */
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { PALETTE } from './palette';
import { buildPart, COATS, FIGURE, partMatrix, TROUSERS } from './people';

export const CHEER_NAME = 'cheer';
export const MAX_HOPPERS = 6;
export const HOP_SECONDS = 0.9;
/** Each sets off this long after the one before. */
export const HOP_STAGGER = 0.06;
export const HOP_HEIGHT = 0.6;
const CRATE_SIZE = 0.13;

export interface HopRig {
  readonly group: Group;
  /** Poses every hopper for `seconds` since the delivery. */
  place(seconds: number): void;
}

export interface HopInput {
  readonly kind: 'crates' | 'people';
  readonly units: number;
  /** Where they leave from (the wagons) and where they land (on the platform). */
  readonly from: readonly Vector3[];
  readonly to: readonly Vector3[];
}

/** Where hopper `i` is: on its arc, at rest at either end of it. */
function hopAt(from: Vector3, to: Vector3, i: number, seconds: number): Vector3 {
  const t = Math.min(1, Math.max(0, (seconds - i * HOP_STAGGER) / HOP_SECONDS));
  const at = from.clone().lerp(to, t);
  at.y += Math.sin(Math.PI * t) * HOP_HEIGHT;
  return at;
}

export function buildHop(input: HopInput): HopRig {
  const group = new Group();
  group.name = CHEER_NAME;
  const count = input.from.length > 0 && input.to.length > 0 ? Math.min(MAX_HOPPERS, Math.max(0, Math.floor(input.units))) : 0;
  const ends = Array.from({ length: count }, (_, i) => ({
    from: input.from[i % input.from.length] as Vector3,
    to: input.to[i % input.to.length] as Vector3,
  }));

  if (input.kind === 'crates') {
    const geometry = new BoxGeometry(CRATE_SIZE, CRATE_SIZE, CRATE_SIZE);
    const material = new MeshStandardMaterial({ color: PALETTE.crate, roughness: 0.9 });
    const boxes = ends.map((_, i) => {
      const box = new Mesh(geometry, material);
      box.name = `hop-${i + 1}`;
      box.castShadow = true;
      group.add(box);
      return box;
    });
    const place = (seconds: number): void => {
      ends.forEach(({ from, to }, i) => {
        const at = hopAt(from, to, i, seconds);
        boxes[i]?.position.set(at.x, at.y + CRATE_SIZE / 2, at.z);
      });
    };
    place(0);
    return { group, place };
  }

  const f = FIGURE;
  const legs = buildPart('legs', ends.map((_, i) => TROUSERS[i % TROUSERS.length] ?? PALETTE.trousersDark));
  const torsos = buildPart('torsos', ends.map((_, i) => COATS[i % COATS.length] ?? PALETTE.coatGrey));
  const heads = buildPart('heads', ends.map(() => PALETTE.skin));
  group.add(legs, torsos, heads);
  const place = (seconds: number): void => {
    ends.forEach(({ from, to }, i) => {
      const at = hopAt(from, to, i, seconds);
      legs.setMatrixAt(i, partMatrix(at, 0, new Vector3(0, f.legHeight / 2, 0), new Vector3(f.legWidth, f.legHeight, f.legDepth)));
      torsos.setMatrixAt(i, partMatrix(at, 0, new Vector3(0, f.legHeight + f.torsoHeight / 2, 0), new Vector3(f.torsoWidth, f.torsoHeight, f.torsoDepth)));
      heads.setMatrixAt(i, partMatrix(at, 0, new Vector3(0, f.legHeight + f.torsoHeight + f.headSize / 2, 0), new Vector3(f.headSize, f.headSize, f.headSize)));
    });
    for (const mesh of [legs, torsos, heads]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  };
  place(0);
  return { group, place };
}
