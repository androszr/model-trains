import {
  AdditiveBlending,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  SpotLight,
} from 'three';
import { CELL_SIZE } from '../track/constants';
import { PALETTE } from './palette';

/** Name prefix of a lamp fitting; the full name is `lamp-<name>`. */
export const LAMP_NAME_PREFIX = 'lamp-';

export type LampRole = 'head' | 'tail' | 'off';
/** Structurally the same as `Direction` in `src/drive/throttle.ts`; render imports nothing from drive. */
export type LampDirection = 'forward' | 'reverse';

const LAMP_RADIUS = 0.018;
const LAMP_DEPTH = 0.02;
/** How far the lamp group sits proud of the body it is fitted to. */
export const LAMP_PROUD = LAMP_DEPTH / 2;
const LENS_THICKNESS = 0.004;
const LENS_EMISSIVE = 1.5;
export const HEADLAMP_INTENSITY = 8;
const BEAM_REACH = 2.5 * CELL_SIZE;
const BEAM_ANGLE = Math.PI / 7;
const GLOW_RADIUS = 0.22;
const GLOW_LENGTH = 1.2 * CELL_SIZE;
const GLOW_OPACITY = 0.12;

/**
 * One lamp fitting. Its local +x is the direction it shines (`facing` -1
 * turns it half a turn). Built `off`; `setLampRole` lights it.
 */
export function buildLamp(name: string, facing: 1 | -1): Group {
  const lamp = new Group();
  lamp.name = `${LAMP_NAME_PREFIX}${name}`;
  lamp.rotation.y = facing === 1 ? 0 : Math.PI;

  const housing = new Mesh(
    new CylinderGeometry(LAMP_RADIUS, LAMP_RADIUS, LAMP_DEPTH, 12),
    new MeshStandardMaterial({ color: PALETTE.locoBoiler, roughness: 0.7 }),
  );
  housing.name = 'housing';
  housing.rotation.z = Math.PI / 2;
  housing.castShadow = true;
  housing.receiveShadow = true;
  lamp.add(housing);

  // On the housing's +x face, not centred in it, or the opaque housing hides it.
  const lens = new Mesh(
    new CylinderGeometry(LAMP_RADIUS * 0.8, LAMP_RADIUS * 0.8, LENS_THICKNESS, 12),
    new MeshStandardMaterial({ color: PALETTE.lampGlow, emissive: PALETTE.lampGlow, emissiveIntensity: LENS_EMISSIVE }),
  );
  lens.name = 'lens';
  lens.rotation.z = Math.PI / 2;
  lens.position.x = LAMP_DEPTH / 2 + 0.002;
  lens.castShadow = false;
  lens.receiveShadow = false;
  lamp.add(lens);

  const beam = new SpotLight(PALETTE.lampGlow, HEADLAMP_INTENSITY, BEAM_REACH, BEAM_ANGLE, 0.6);
  beam.name = 'beam';
  beam.castShadow = false;
  beam.position.set(LAMP_DEPTH / 2 + 0.004, 0, 0);
  // The target must be in the scene graph or three.js leaves it at the origin.
  beam.target.position.set(BEAM_REACH, -0.1, 0);
  lamp.add(beam.target);
  lamp.add(beam);

  const glow = new Mesh(
    new ConeGeometry(GLOW_RADIUS, GLOW_LENGTH, 16, 1, true),
    new MeshBasicMaterial({
      color: PALETTE.lampGlow,
      transparent: true,
      opacity: GLOW_OPACITY,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    }),
  );
  glow.name = 'glow';
  // ConeGeometry's apex is +y; +90 degrees about z sends it to -x, the lens.
  glow.rotation.z = Math.PI / 2;
  glow.position.x = LAMP_DEPTH / 2 + 0.004 + GLOW_LENGTH / 2;
  glow.castShadow = false;
  glow.receiveShadow = false;
  lamp.add(glow);

  setLampRole(lamp, 'off');
  return lamp;
}

/**
 * Set what a lamp is doing. `strength` is the single brightness knob (the
 * dusk card turns it up); a repeated role and strength writes nothing.
 */
export function setLampRole(lamp: Object3D, role: LampRole, strength = 1): void {
  if (lamp.userData.role === role && lamp.userData.strength === strength) return;
  lamp.userData.role = role;
  lamp.userData.strength = strength;
  if (role === 'off') {
    lamp.visible = false;
    return;
  }
  lamp.visible = true;
  const lens = lamp.getObjectByName('lens');
  const beam = lamp.getObjectByName('beam');
  const glow = lamp.getObjectByName('glow');
  if (lens instanceof Mesh && lens.material instanceof MeshStandardMaterial) {
    lens.visible = true;
    lens.material.emissive.setHex(role === 'head' ? PALETTE.lampGlow : PALETTE.lampRed);
    lens.material.color.setHex(role === 'head' ? PALETTE.lampGlow : PALETTE.lampRed);
    lens.material.emissiveIntensity = LENS_EMISSIVE * strength;
  }
  if (beam instanceof SpotLight) {
    beam.visible = role === 'head';
    beam.intensity = HEADLAMP_INTENSITY * strength;
  }
  if (glow instanceof Mesh && glow.material instanceof MeshBasicMaterial) {
    glow.visible = role === 'head';
    glow.material.opacity = GLOW_OPACITY * strength;
  }
}

/** Which end leads: forward the engine's nose is the head, reverse the last wagon's tail. */
export function lampRoles(direction: LampDirection): { nose: LampRole; tail: LampRole } {
  return direction === 'forward' ? { nose: 'head', tail: 'tail' } : { nose: 'tail', tail: 'head' };
}

/**
 * Assign every lamp on the train once per frame. Missing lamps are skipped.
 * With no wagon visible (a light engine, or a hidden consist) the engine's own
 * rear lamp takes the tail's role.
 */
export function setTrainLamps(locomotive: Object3D, wagons: Object3D, direction: LampDirection, strength = 1): void {
  const roles = lampRoles(direction);
  const nose = locomotive.getObjectByName(`${LAMP_NAME_PREFIX}nose`);
  if (nose) setLampRole(nose, roles.nose, strength);
  let last: Object3D | undefined;
  for (const wagon of wagons.children) if (wagon.visible) last = wagon;
  const rear = locomotive.getObjectByName(`${LAMP_NAME_PREFIX}rear`);
  if (rear) setLampRole(rear, last ? 'off' : roles.tail, strength);
  for (const wagon of wagons.children) {
    const tail = wagon.getObjectByName(`${LAMP_NAME_PREFIX}tail`);
    if (tail) setLampRole(tail, wagon === last ? roles.tail : 'off', strength);
  }
}
