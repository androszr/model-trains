import { AdditiveBlending, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Object3D, Scene, SpotLight, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { applyDaylight } from './daylight';
import { buildLamp, HEADLAMP_INTENSITY, lampRoles, RAIL_BEAM, RAIL_BEAM_NAME, setLampRole, setTrainLamps } from './lamps';
import { CELL_SIZE } from '../track/constants';
import { buildCoaches } from './coaches';
import { buildLocomotive } from './locomotive';
import { PALETTE } from './palette';
import { buildWagons } from './wagons';

function part(lamp: Object3D, name: string): Object3D {
  const found = lamp.getObjectByName(name);
  if (!found) throw new Error(`no ${name}`);
  return found;
}

function lensMaterial(lamp: Object3D): MeshStandardMaterial {
  const lens = part(lamp, 'lens');
  if (!(lens instanceof Mesh) || !(lens.material instanceof MeshStandardMaterial)) throw new Error('bad lens');
  return lens.material;
}

function glowMaterial(lamp: Object3D): MeshBasicMaterial {
  const glow = part(lamp, 'glow');
  if (!(glow instanceof Mesh) || !(glow.material instanceof MeshBasicMaterial)) throw new Error('bad glow');
  return glow.material;
}

function beamOf(lamp: Object3D): SpotLight {
  const beam = part(lamp, 'beam');
  if (!(beam instanceof SpotLight)) throw new Error('bad beam');
  return beam;
}

function railBeamOf(lamp: Object3D): SpotLight {
  const beam = part(lamp, RAIL_BEAM_NAME);
  if (!(beam instanceof SpotLight)) throw new Error('bad rail beam');
  return beam;
}

function roleOf(root: Object3D, name: string): unknown {
  return part(root, name).userData.role;
}

describe('buildLamp', () => {
  it('is a named group with housing, lens, beam and glow', () => {
    const lamp = buildLamp('nose', 1);
    expect(lamp).toBeInstanceOf(Group);
    expect(lamp.name).toBe('lamp-nose');
    expect(lamp.children.map((c) => c.name)).toEqual(expect.arrayContaining(['housing', 'lens', 'beam', 'glow']));
  });

  it('casts a shadow from the housing only', () => {
    const lamp = buildLamp('nose', 1);
    expect(part(lamp, 'housing').castShadow).toBe(true);
    expect(part(lamp, 'lens').castShadow).toBe(false);
    expect(part(lamp, 'glow').castShadow).toBe(false);
    expect(beamOf(lamp).castShadow).toBe(false);
  });

  it('makes the glow translucent, additive and depth-neutral', () => {
    const material = glowMaterial(buildLamp('nose', 1));
    expect(material.transparent).toBe(true);
    expect(material.depthWrite).toBe(false);
    expect(material.blending).toBe(AdditiveBlending);
  });

  it('opens the glow from a point at the lens out along +x', () => {
    const lamp = buildLamp('nose', 1);
    const glow = part(lamp, 'glow');
    if (!(glow instanceof Mesh)) throw new Error('bad glow');
    glow.updateMatrix();
    const position = glow.geometry.getAttribute('position');
    const points = Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(glow.matrix));
    const nearX = Math.min(...points.map((p) => p.x));
    const farX = Math.max(...points.map((p) => p.x));
    const lensX = part(lamp, 'lens').position.x;
    expect(nearX).toBeGreaterThan(lensX - 0.01);
    expect(nearX).toBeLessThan(lensX + 0.05);
    expect(farX).toBeGreaterThan(nearX + 1);
    const spread = (x: number) => Math.max(...points.filter((p) => Math.abs(p.x - x) < 1e-6).map((p) => Math.hypot(p.y, p.z)));
    expect(spread(nearX)).toBeLessThan(1e-6);
    expect(spread(farX)).toBeGreaterThan(0.2);
  });

  it('keeps the beam target in the lamp group, ahead of it', () => {
    const lamp = buildLamp('nose', 1);
    const beam = beamOf(lamp);
    expect(beam.target.parent).toBe(lamp);
    expect(beam.target.position.x).toBeGreaterThan(0);
  });

  it('shines along -x when facing -1', () => {
    const lamp = buildLamp('tail', -1);
    expect(lamp.rotation.y).toBe(Math.PI);
    expect(new Vector3(1, 0, 0).applyQuaternion(lamp.quaternion).x).toBeCloseTo(-1);
  });

  it('is built off and hidden', () => {
    const lamp = buildLamp('nose', 1);
    expect(lamp.userData.role).toBe('off');
    expect(lamp.visible).toBe(false);
  });
});

describe('setLampRole', () => {
  it('lights a head lamp with lens, beam and glow', () => {
    const lamp = buildLamp('nose', 1);
    setLampRole(lamp, 'head');
    expect(lamp.visible).toBe(true);
    expect(beamOf(lamp).visible).toBe(true);
    expect(part(lamp, 'glow').visible).toBe(true);
    expect(lensMaterial(lamp).emissive.getHex()).toBe(PALETTE.lampGlow);
    expect(beamOf(lamp).intensity).toBe(HEADLAMP_INTENSITY);
  });

  it('lights a tail lamp red with no beam or glow', () => {
    const lamp = buildLamp('tail', -1);
    setLampRole(lamp, 'head');
    setLampRole(lamp, 'tail');
    expect(lamp.visible).toBe(true);
    expect(beamOf(lamp).visible).toBe(false);
    expect(part(lamp, 'glow').visible).toBe(false);
    expect(lensMaterial(lamp).emissive.getHex()).toBe(PALETTE.lampRed);
  });

  it('hides an off lamp', () => {
    const lamp = buildLamp('nose', 1);
    setLampRole(lamp, 'head');
    setLampRole(lamp, 'off');
    expect(lamp.visible).toBe(false);
  });

  it('scales with strength and writes nothing when repeated', () => {
    const lamp = buildLamp('nose', 1);
    const numbers = () => [beamOf(lamp).intensity, glowMaterial(lamp).opacity, lensMaterial(lamp).emissiveIntensity];
    setLampRole(lamp, 'head');
    const full = numbers();
    setLampRole(lamp, 'head', 0.5);
    const half = numbers();
    expect(half).toEqual(full.map((n) => n * 0.5));
    setLampRole(lamp, 'head', 0.5);
    expect(numbers()).toEqual(half);
  });
});

describe('lampRoles', () => {
  it('makes the nose the head going forward', () => {
    expect(lampRoles('forward')).toEqual({ nose: 'head', tail: 'tail' });
  });

  it('swaps the ends in reverse', () => {
    expect(lampRoles('reverse')).toEqual({ nose: 'tail', tail: 'head' });
  });
});

describe('setTrainLamps', () => {
  it('lights the engine and the last visible wagon, and swaps in reverse', () => {
    const loco = buildLocomotive();
    const wagons = buildWagons(3);
    setTrainLamps(loco, wagons, 'forward');
    expect(roleOf(loco, 'lamp-nose')).toBe('head');
    expect(roleOf(part(wagons, 'wagon-3'), 'lamp-tail')).toBe('tail');
    expect(roleOf(part(wagons, 'wagon-1'), 'lamp-tail')).toBe('off');
    expect(roleOf(part(wagons, 'wagon-2'), 'lamp-tail')).toBe('off');

    part(wagons, 'wagon-3').visible = false;
    setTrainLamps(loco, wagons, 'forward');
    expect(roleOf(part(wagons, 'wagon-2'), 'lamp-tail')).toBe('tail');
    expect(roleOf(part(wagons, 'wagon-3'), 'lamp-tail')).toBe('off');

    setTrainLamps(loco, wagons, 'reverse');
    expect(roleOf(loco, 'lamp-nose')).toBe('tail');
    expect(roleOf(part(wagons, 'wagon-2'), 'lamp-tail')).toBe('head');
  });

  it('lights the last coach of a passenger train, and leads with it in reverse', () => {
    const loco = buildLocomotive();
    const coaches = buildCoaches(3);
    setTrainLamps(loco, coaches, 'forward');
    expect(roleOf(part(coaches, 'coach-3'), 'lamp-tail')).toBe('tail');
    expect(roleOf(part(coaches, 'coach-1'), 'lamp-tail')).toBe('off');
    setTrainLamps(loco, coaches, 'reverse');
    expect(roleOf(part(coaches, 'coach-3'), 'lamp-tail')).toBe('head');
  });

  it('gives a lone engine its role in reverse', () => {
    const loco = buildLocomotive();
    setTrainLamps(loco, buildWagons(0), 'reverse');
    expect(roleOf(loco, 'lamp-nose')).toBe('tail');
    expect(roleOf(loco, 'lamp-rear')).toBe('head');
    setTrainLamps(loco, buildWagons(0), 'forward');
    expect(roleOf(loco, 'lamp-rear')).toBe('tail');
  });

  it('keeps the engine rear lamp dark while a wagon is coupled, and lights it once all are hidden', () => {
    const loco = buildLocomotive();
    const wagons = buildWagons(2);
    setTrainLamps(loco, wagons, 'forward');
    expect(roleOf(loco, 'lamp-rear')).toBe('off');
    for (const w of wagons.children) w.visible = false;
    setTrainLamps(loco, wagons, 'forward');
    expect(roleOf(loco, 'lamp-rear')).toBe('tail');
  });

  it('does not throw when there are no lamps', () => {
    expect(() => setTrainLamps(new Group(), new Group(), 'forward')).not.toThrow();
  });
});

describe('the rail beam', () => {
  it('is built dark, narrow, short and shadowless (rails)', () => {
    const lamp = buildLamp('nose', 1);
    const rail = railBeamOf(lamp);
    expect(rail.intensity).toBe(0);
    expect(rail.castShadow).toBe(false);
    expect(rail.shadow.map).toBeNull();
    expect(rail.distance).toBe(RAIL_BEAM.distance);
    expect(rail.distance).toBeGreaterThan(0);
    expect(rail.distance).toBeLessThanOrEqual(2 * CELL_SIZE);
    expect(rail.angle).toBe(RAIL_BEAM.angle);
    expect(rail.angle).toBeLessThan(beamOf(lamp).angle);
    expect(rail.color.getHex()).toBe(PALETTE.lampGlow);
    expect(rail.target.parent).toBe(lamp);
    expect(rail.target.position.x).toBeGreaterThan(0);
    expect(rail.target.position.y).toBeLessThan(0);
    expect(rail.userData.glow).toEqual({ day: 0, dusk: RAIL_BEAM.intensity });
  });

  it('lands on the rail top within reach from the engine and from a wagon (rails)', () => {
    const loco = buildLocomotive();
    const wagons = buildWagons(1);
    const cases: { root: Object3D; lampName: string; ahead: 1 | -1 }[] = [
      { root: loco, lampName: 'lamp-nose', ahead: 1 },
      { root: part(wagons, 'wagon-1'), lampName: 'lamp-tail', ahead: -1 },
    ];
    for (const { root, lampName, ahead } of cases) {
      root.updateMatrixWorld(true);
      const rail = railBeamOf(part(root, lampName));
      const light = rail.getWorldPosition(new Vector3());
      const dir = rail.target.getWorldPosition(new Vector3()).sub(light);
      expect(light.y).toBeGreaterThan(0);
      expect(dir.y).toBeLessThan(0);
      const hit = light.clone().addScaledVector(dir, light.y / -dir.y);
      expect(hit.y).toBeCloseTo(0, 9);
      expect(hit.distanceTo(light)).toBeGreaterThan(0);
      expect(hit.distanceTo(light)).toBeLessThanOrEqual(RAIL_BEAM.distance);
      expect(Math.sign(hit.x - light.x)).toBe(ahead);
    }
  });

  it('shows only on a head lamp and ignores strength (rails)', () => {
    const lamp = buildLamp('nose', 1);
    setLampRole(lamp, 'head');
    expect(railBeamOf(lamp).visible).toBe(true);
    expect(railBeamOf(lamp).visible).toBe(beamOf(lamp).visible);
    setLampRole(lamp, 'tail');
    expect(railBeamOf(lamp).visible).toBe(false);
    expect(railBeamOf(lamp).visible).toBe(beamOf(lamp).visible);
    setLampRole(lamp, 'off');
    expect(lamp.visible).toBe(false);
    setLampRole(lamp, 'head', 0.5);
    expect(beamOf(lamp).intensity).toBe(HEADLAMP_INTENSITY / 2);
    expect(railBeamOf(lamp).intensity).toBe(0);
  });

  it('fades with the day on the whole train without adding a light (rails)', () => {
    const scene = new Scene();
    const world = new Group();
    const loco = buildLocomotive();
    const wagons = buildWagons(2);
    world.add(loco, wagons);
    scene.add(world);
    setTrainLamps(loco, wagons, 'forward');
    const spots = (): SpotLight[] => {
      const found: SpotLight[] = [];
      world.traverse((o) => {
        if (o instanceof SpotLight) found.push(o);
      });
      return found;
    };
    const rails = (): SpotLight[] => spots().filter((o) => o.name === RAIL_BEAM_NAME);
    const count = spots().length;
    expect(count).toBe(8); // two per lamp: the nose, the engine's rear and two wagon tails
    expect(rails()).toHaveLength(4);
    applyDaylight(scene, world, 1);
    for (const r of rails()) expect(r.intensity).toBe(RAIL_BEAM.intensity);
    for (const b of spots().filter((o) => o.name === 'beam')) expect(b.intensity).toBe(HEADLAMP_INTENSITY);
    applyDaylight(scene, world, 0.5);
    for (const r of rails()) expect(r.intensity).toBeCloseTo(RAIL_BEAM.intensity / 2, 12);
    applyDaylight(scene, world, 0);
    for (const r of rails()) expect(r.intensity).toBe(0);
    applyDaylight(scene, world, 1);
    applyDaylight(scene, world, 0);
    for (const r of rails()) expect(r.intensity).toBe(0);
    expect(spots()).toHaveLength(count);

    const visibleRails = (): SpotLight[] => {
      const found: SpotLight[] = [];
      world.traverseVisible((o) => {
        if (o instanceof SpotLight && o.name === RAIL_BEAM_NAME) found.push(o);
      });
      return found;
    };
    applyDaylight(scene, world, 1);
    expect(visibleRails()).toHaveLength(1);
    setTrainLamps(loco, wagons, 'reverse');
    const shown = visibleRails();
    expect(shown).toHaveLength(1);
    expect(shown[0]?.intensity).toBe(RAIL_BEAM.intensity);
    expect(railBeamOf(part(wagons, 'wagon-2')).visible).toBe(true);
    expect(railBeamOf(part(loco, 'lamp-nose')).visible).toBe(false);
  });
});
