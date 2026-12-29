import { PointLight, Scene, ShaderChunk, SpotLight, type Object3D, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../../layouts/sample';
import { buildStations } from '../station';
import { buildWorld } from '../world';
import { findLocomotive } from '../locomotive';
import { BEAM_STEP, createLampBallast, keepShaders, LAMP_STEP, skipDarkLamps } from './steady';

const lamps = (scene: Scene): { point: number; spot: number } => {
  let point = 0;
  let spot = 0;
  scene.traverseVisible((object: Object3D) => {
    if (object instanceof PointLight) point += 1;
    else if (object instanceof SpotLight) spot += 1;
  });
  return { point, spot };
};

describe('the number of lamps', () => {
  it('is the same with no station, one and six, and with the train put away', () => {
    const scene = new Scene();
    const ballast = createLampBallast(scene);
    const world = buildWorld(sampleLayout);
    scene.add(world);
    const [first] = sampleLayout.structures ?? [];
    if (!first) throw new Error('the sample has no station');
    const seen: { point: number; spot: number }[] = [];
    const locomotive = findLocomotive(world);
    if (!locomotive) throw new Error('no engine');
    for (const count of [0, 1, 6]) {
      const old = world.getObjectByName('stations');
      if (old) world.remove(old);
      const structures = Array.from({ length: count }, (_, i) => ({ ...first, id: `station-${i + 1}` }));
      world.add(buildStations({ ...sampleLayout, structures }));
      for (const shown of [true, false]) {
        locomotive.visible = shown;
        ballast.balance();
        seen.push(lamps(scene));
      }
    }
    expect(seen).toEqual(Array(6).fill({ point: LAMP_STEP, spot: BEAM_STEP }));
  });

  it('goes up a whole step past eight stations', () => {
    const scene = new Scene();
    for (let i = 0; i < LAMP_STEP + 2; i++) scene.add(new PointLight());
    createLampBallast(scene).balance();
    expect(lamps(scene).point).toBe(2 * LAMP_STEP);
  });
});

describe('a dark lamp', () => {
  it('is skipped by the point and spot loops alone', () => {
    skipDarkLamps();
    skipDarkLamps();
    const chunk = ShaderChunk.lights_fragment_begin;
    expect(chunk.match(/if \( directLight\.visible \) RE_Direct\(/g)).toHaveLength(2);
  });
});

describe('a shader once made', () => {
  it('is held on to once', () => {
    const programs = [{ usedTimes: 1 }];
    const renderer = { info: { programs } } as unknown as WebGLRenderer;
    keepShaders(renderer);
    keepShaders(renderer);
    expect(programs[0]?.usedTimes).toBe(2);
  });
});
