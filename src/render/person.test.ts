import { Box3, type Group, type Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { HAND_LIFT, HEAD_BOB, HEAD_HZ } from './idle';
import { animatePerson, buildPerson, HAND_REST_Y, HEAD_REST_Y, PERSON_NAME } from './person';
import { CEILING_HEIGHT } from './roomCamera';

function part(root: Object3D, name: string): Object3D {
  const found = root.getObjectByName(name);
  if (!found) throw new Error(`no part named ${name}`);
  return found;
}

describe('buildPerson', () => {
  it('is a group with every named part', () => {
    const person = buildPerson();
    expect(person.name).toBe(PERSON_NAME);
    for (const name of ['torso', 'head', 'leg-left', 'leg-right', 'shoe-left', 'shoe-right', 'arm-left', 'arm-right', 'hand-left', 'hand-right', 'hair', 'neck', 'eye-left', 'eye-right']) {
      expect(person.getObjectByName(name), name).toBeDefined();
    }
  });

  it('sits under the ceiling with the hands at laptop height, one unit apart', () => {
    const person = buildPerson();
    person.updateMatrixWorld(true);
    expect(new Box3().setFromObject(person).max.y).toBeLessThan(CEILING_HEIGHT);
    const left = new Box3().setFromObject(part(person, 'hand-left')).getCenter(new Vector3());
    const right = new Box3().setFromObject(part(person, 'hand-right')).getCenter(new Vector3());
    expect(left.y).toBeCloseTo(HAND_REST_Y, 9);
    expect(right.y).toBeCloseTo(HAND_REST_Y, 9);
    expect(Math.abs(left.z - right.z)).toBeCloseTo(5.2, 9);
    expect(part(person, 'head').position.y).toBe(HEAD_REST_Y);
  });

  it('stays out of the shadow pass', () => {
    buildPerson().traverse((o) => {
      expect(o.castShadow).toBe(false);
      expect(o.receiveShadow).toBe(false);
    });
  });
});

describe('animatePerson', () => {
  function poseAt(person: Group, seconds: number): number[] {
    animatePerson(person, seconds);
    return ['head', 'hand-left', 'hand-right'].map((n) => part(person, n).position.y);
  }

  it('gives the same pose for the same time', () => {
    const person = buildPerson();
    const first = poseAt(person, 3.3);
    poseAt(person, 9.1);
    expect(poseAt(person, 3.3)).toEqual(first);
  });

  it('moves only a little', () => {
    const person = buildPerson();
    for (let k = 0; k < 300; k += 1) {
      const [head, left, right] = poseAt(person, k * 0.173);
      expect(Math.abs((head ?? 0) - HEAD_REST_Y)).toBeLessThanOrEqual(HEAD_BOB + 1e-9);
      expect((left ?? 0) - HAND_REST_Y).toBeLessThanOrEqual(HAND_LIFT + 1e-9);
      expect((right ?? 0) - HAND_REST_Y).toBeLessThanOrEqual(HAND_LIFT + 1e-9);
      expect((left ?? 0) - HAND_REST_Y).toBeGreaterThanOrEqual(-1e-9);
    }
  });

  it('repeats after one nod', () => {
    const person = buildPerson();
    const head = poseAt(person, 0.7)[0] ?? 0;
    expect(poseAt(person, 0.7 + 1 / HEAD_HZ)[0]).toBeCloseTo(head, 9);
  });
});
