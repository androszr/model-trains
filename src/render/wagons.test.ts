import { Box3, Group, Mesh, MeshStandardMaterial, type Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { GOODS_KINDS, type GoodsKind } from '../track/goods';
import { BOGIE_SPAN, MAX_WAGON_COUNT, type PathSampler, WAGON_LENGTH, WAGON_WIDTH, wagonPoses } from '../track/wagons';
import { PALETTE } from './palette';
import { buildLocomotive } from './locomotive';
import { goodsRun, sampleLayout } from '../layouts/sample';
import { createDelivery, loadAboard, type DeliveryState, type Stop, stepDelivery } from '../drive/delivery';
import { stationAlong, walkMainRoute } from '../track/mainRoute';
import { routeStart } from '../track/route';
import { spanContains, stationsOf } from '../track/stations';
import { buildCoaches } from './coaches';
import { addBogieUnderframe, bogieGeometry, WAGON_WHEEL_RADIUS } from './wagons';
import { COACH_BOGIE_SPAN, COACH_BOGIE_WHEELBASE } from '../track/wagons';
import { TRACK_GAUGE } from '../track/constants';
import { underframeGeometry } from './wagons';
import { addTailLamp, addUnderframe, buildWagons, MAX_UNITS, placeWagons, setConsistLength, showLoad } from './wagons';

const railTop = 0.075;

function lineSampler(length: number): PathSampler {
  return { length, poseAt: (d) => ({ point: { x: d, z: 0 }, tangent: { x: 1, z: 0 } }) };
}

/** `list[i]`, failing the test rather than yielding `undefined`. */
function at<T>(list: readonly T[], i: number): T {
  const item = list[i];
  if (item === undefined) throw new Error(`no item at ${i}`);
  return item;
}

function isInLamp(o: Object3D): boolean {
  for (let p: Object3D | null = o; p; p = p.parent) if (p.name.startsWith('lamp-')) return true;
  return false;
}

function meshes(root: Object3D): Mesh[] {
  const found: Mesh[] = [];
  root.traverse((o) => {
    // Lamp fittings (emissive lens, additive glow) are checked in lamps.test.ts.
    if (o instanceof Mesh && !isInLamp(o)) found.push(o);
  });
  return found;
}

function placed() {
  const group = buildWagons();
  placeWagons(group, wagonPoses(lineSampler(10), 5), railTop);
  group.updateMatrixWorld(true);
  return group;
}

describe('buildWagons', () => {
  it('builds three named wagons', () => {
    const group = buildWagons();
    expect(group.name).toBe('wagons');
    expect(group.children.map((c) => c.name)).toEqual(['wagon-1', 'wagon-2', 'wagon-3']);
  });

  it('fits a tail lamp to the rear of every wagon, on the wagon rather than its body', () => {
    for (const wagon of buildWagons().children) {
      const lamp = wagon.children.find((c) => c.name === 'lamp-tail');
      expect(lamp).toBeDefined();
      expect(lamp?.position.x).toBeLessThan(0);
      expect(wagon.getObjectByName('body')?.getObjectByName('lamp-tail')).toBeUndefined();
    }
  });

  it('builds as many wagons as asked', () => {
    expect(buildWagons(1).children.map((c) => c.name)).toEqual(['wagon-1']);
  });

  it('casts a shadow from every mesh', () => {
    const all = meshes(buildWagons());
    expect(all.length).toBeGreaterThan(0);
    for (const m of all) expect(m.castShadow).toBe(true);
  });

  it('uses only palette colours', () => {
    const palette = Object.values(PALETTE) as number[];
    for (const m of meshes(buildWagons())) {
      expect(m.material).toBeInstanceOf(MeshStandardMaterial);
      expect(palette).toContain((m.material as MeshStandardMaterial).color.getHex());
    }
  });

  it('rests four wheels per wagon at rail height, the body above them', () => {
    for (const wagon of placed().children) {
      const wheels = wagon.children.filter((c) => c.name.startsWith('wheel-'));
      expect(wheels).toHaveLength(4);
      let wheelTop = -Infinity;
      for (const wheel of wheels) {
        const centre = wheel.getWorldPosition(new Vector3());
        expect(centre.y).toBeCloseTo(railTop + 0.035, 9);
        const box = new Box3().setFromObject(wheel);
        expect(box.min.y).toBeCloseTo(railTop, 9);
        wheelTop = Math.max(wheelTop, box.max.y);
      }
      const floor = wagon.getObjectByName('floor');
      if (!floor) throw new Error('no floor');
      expect(new Box3().setFromObject(floor).min.y).toBeGreaterThan(wheelTop);
    }
  });
});

describe('placeWagons', () => {
  it('puts each wagon where its pose says', () => {
    const poses = wagonPoses(lineSampler(10), 5);
    const group = buildWagons();
    placeWagons(group, poses, railTop);
    group.children.forEach((wagon, i) => {
      const pose = at(poses, i);
      expect(wagon.visible).toBe(true);
      expect(wagon.position.x).toBeCloseTo(pose.position.x, 9);
      expect(wagon.position.y).toBeCloseTo(railTop, 9);
      expect(wagon.position.z).toBeCloseTo(pose.position.z, 9);
      expect(wagon.rotation.y).toBeCloseTo(pose.yaw, 9);
    });
  });

  it('applies a turned pose', () => {
    const group = buildWagons(1);
    const pose = { position: { x: 1, z: 2 }, yaw: 0.7, frontBogie: { x: 0, z: 0 }, rearBogie: { x: 0, z: 0 }, y: 0, pitch: 0, frontBogieTurn: 0, rearBogieTurn: 0 };
    placeWagons(group, [pose], railTop);
    expect(at(group.children, 0).rotation.y).toBeCloseTo(0.7, 9);
    expect(at(group.children, 0).position.toArray()).toEqual([1, railTop, 2]);
  });

  it('hides wagons that have no pose', () => {
    const group = buildWagons();
    placeWagons(group, wagonPoses(lineSampler(10), 5).slice(0, 2), railTop);
    expect(group.children.map((c) => c.visible)).toEqual([true, true, false]);
  });

  it('builds the most wagons and shows only the first few', () => {
    const group = buildWagons(MAX_WAGON_COUNT);
    expect(group.children.map((c) => c.name)).toEqual(['wagon-1', 'wagon-2', 'wagon-3', 'wagon-4', 'wagon-5', 'wagon-6', 'wagon-7', 'wagon-8']);
    placeWagons(group, wagonPoses(lineSampler(10), 5, 3), railTop);
    expect(group.children.map((c) => c.visible)).toEqual([true, true, true, false, false, false, false, false]);
  });
});

describe('addUnderframe', () => {
  it('adds one chassis and four marked wheels', () => {
    const wagon = buildWagons(1).children[0];
    if (!wagon) throw new Error('no wagon');
    const parts = (wagon.children.find((c) => c.name === 'chassis') as Mesh);
    const wheel = wagon.children.find((c) => c.name === 'wheel-front-left') as Mesh;
    const vehicle = new Group();
    addUnderframe(vehicle, {
      iron: parts.material as MeshStandardMaterial,
      mark: parts.material as MeshStandardMaterial,
      chassis: parts.geometry as never,
      wheel: wheel.geometry as never,
    });
    expect(vehicle.children.map((c) => c.name).sort()).toEqual([
      'chassis',
      'wheel-front-left',
      'wheel-front-right',
      'wheel-rear-left',
      'wheel-rear-right',
    ]);
    for (const w of vehicle.children.filter((c) => c.name.startsWith('wheel-'))) {
      expect(w.children.some((c) => c.name === 'mark')).toBe(true);
    }
  });

  it('puts the wheels at the bogie span it is given', () => {
    const wagon = buildWagons(1).children[0];
    if (!wagon) throw new Error('no wagon');
    const chassis = wagon.children.find((c) => c.name === 'chassis') as Mesh;
    const wheel = wagon.children.find((c) => c.name === 'wheel-front-left') as Mesh;
    const vehicle = new Group();
    addUnderframe(
      vehicle,
      {
        iron: chassis.material as MeshStandardMaterial,
        mark: chassis.material as MeshStandardMaterial,
        chassis: chassis.geometry as never,
        wheel: wheel.geometry as never,
      },
      0.56,
    );
    for (const name of ['wheel-front-left', 'wheel-front-right']) {
      expect(vehicle.getObjectByName(name)?.position.x).toBeCloseTo(0.28, 9);
    }
    for (const name of ['wheel-rear-left', 'wheel-rear-right']) {
      expect(vehicle.getObjectByName(name)?.position.x).toBeCloseTo(-0.28, 9);
    }
  });

  it('leaves the goods wagon on its own chassis length and wheel span', () => {
    const wagon = buildWagons(1).children[0];
    if (!wagon) throw new Error('no wagon');
    const chassis = wagon.children.find((c) => c.name === 'chassis') as Mesh;
    chassis.geometry.computeBoundingBox();
    expect(chassis.geometry.boundingBox?.getSize(new Vector3()).x).toBeCloseTo(WAGON_LENGTH, 6);
    expect(wagon.getObjectByName('wheel-front-left')?.position.x).toBeCloseTo(BOGIE_SPAN / 2, 9);
    expect(wagon.getObjectByName('wheel-rear-left')?.position.x).toBeCloseTo(-BOGIE_SPAN / 2, 9);
  });

  it('puts the tail lamp at the rear end of a longer vehicle when given its length', () => {
    const vehicle = new Group();
    addTailLamp(vehicle, 0.8);
    const wagonSide = new Group();
    addTailLamp(wagonSide);
    const long = vehicle.getObjectByName('lamp-tail')?.position.x ?? 0;
    const short = wagonSide.getObjectByName('lamp-tail')?.position.x ?? 0;
    expect(long).toBeLessThan(short - 0.1);
  });
});

const kindsOf = (g: Group) => g.children.map((c) => c.userData.kind);
const names = (w: Object3D) => meshes(w).map((m) => m.name);

describe('wagon kinds', () => {
  const four = () => buildWagons(4, ['open', 'coal', 'tanker', 'brake']).children;
  const partsOf = (i: number) => names(at(four(), i));

  it('builds coal, tanker, brake by default', () => {
    expect(kindsOf(buildWagons())).toEqual(['coal', 'tanker', 'brake']);
  });

  it('honours an explicit list', () => {
    expect(kindsOf(buildWagons(2, ['open', 'tanker']))).toEqual(['open', 'tanker']);
  });

  it('gives the open wagon walls and no load', () => {
    expect(partsOf(0)).toContain('wall-left');
    expect(partsOf(0)).not.toContain('load');
  });

  it('gives the coal wagon a load and a heap', () => {
    expect(partsOf(1)).toEqual(expect.arrayContaining(['load', 'load-heap']));
  });

  it('gives the tanker a tank, filler and saddles and no walls', () => {
    const tanker = partsOf(2);
    expect(tanker).toEqual(expect.arrayContaining(['tank', 'filler', 'saddle-front', 'saddle-rear']));
    expect(tanker.some((n) => n.startsWith('wall-'))).toBe(false);
  });

  it('gives the brake van a cabin, roof, veranda rails and stovepipe and no walls', () => {
    const van = partsOf(3);
    expect(van).toEqual(expect.arrayContaining(['cabin', 'roof', 'rail-front', 'rail-rear', 'stovepipe']));
    expect(van.some((n) => n.startsWith('wall-'))).toBe(false);
  });

  it('heaps the coal above the wall tops', () => {
    const wagons = buildWagons(2, ['open', 'coal']);
    wagons.updateMatrixWorld(true);
    const top = (w: Object3D | undefined, name: string) => {
      const part = w?.getObjectByName(name);
      if (!part) throw new Error(`no ${name}`);
      return new Box3().setFromObject(part).max.y;
    };
    expect(top(wagons.children[1], 'load-heap')).toBeGreaterThan(top(wagons.children[0], 'wall-left'));
  });

  it('keeps a floor on every kind', () => {
    for (const wagon of four()) expect(wagon.getObjectByName('floor')).toBeDefined();
  });

  it('keeps exactly four wheels on every kind', () => {
    for (const wagon of four()) expect(wagon.children.filter((c) => c.name.startsWith('wheel-'))).toHaveLength(4);
  });

  // Lamp fittings (their glow cone) are measured in lamps.test.ts.
  const boxOf = (wagon: Object3D) => {
    const box = new Box3();
    for (const m of meshes(wagon)) box.union(new Box3().setFromObject(m));
    return box;
  };

  it('stays no wider than a wagon', () => {
    for (const wagon of four()) {
      const box = boxOf(wagon);
      expect(box.min.z).toBeGreaterThanOrEqual(-WAGON_WIDTH / 2 - 1e-9);
      expect(box.max.z).toBeLessThanOrEqual(WAGON_WIDTH / 2 + 1e-9);
    }
  });

  it('stays lower than the engine', () => {
    const engineTop = new Box3().setFromObject(buildLocomotive()).max.y;
    for (const wagon of four()) expect(boxOf(wagon).max.y).toBeLessThan(engineTop);
  });
});

describe('setConsistLength', () => {
  it('makes the last of three shown wagons the brake van', () => {
    const pool = buildWagons(8);
    setConsistLength(pool, 3);
    expect(kindsOf(pool).slice(0, 3)).toEqual(['coal', 'tanker', 'brake']);
  });

  it('re-dresses again when the length grows', () => {
    const pool = buildWagons(8);
    setConsistLength(pool, 3);
    setConsistLength(pool, 5);
    expect(kindsOf(pool).slice(0, 5)).toEqual(['coal', 'tanker', 'open', 'coal', 'brake']);
    expect(pool.children[2]?.getObjectByName('cabin')).toBeUndefined();
  });

  it('leaves every wagon with a body and a floor', () => {
    const pool = buildWagons(8);
    setConsistLength(pool, 4);
    expect(pool.children.every((w) => w.getObjectByName('floor') && w.getObjectByName('body'))).toBe(true);
  });
});

describe('showLoad', () => {
  const crateNames = (w: Object3D | undefined) => {
    const out: string[] = [];
    w?.traverse((o) => {
      if (/^crate-\d/.test(o.name)) out.push(o.name);
    });
    return out;
  };
  const first = (g: Group) => at(g.children, 0);
  const box = (o: Object3D | undefined) => new Box3().setFromObject(o as Object3D);

  it('dresses wagon-1 as an open wagon with a bed and the crates, keeping its consist kind', () => {
    const g = buildWagons();
    showLoad(g, { kind: 'crates', units: 3 });
    const names = meshes(first(g)).map((m) => m.name);
    expect(names).toEqual(expect.arrayContaining(['load-bed', 'crate-1', 'crate-2', 'crate-3', 'wall-left']));
    expect(names).not.toContain('load');
    expect(names).not.toContain('load-heap');
    expect(first(g).userData.kind).toBe('coal');
  });

  it('stands each crate above the wall tops and inside the wagon', () => {
    const g = buildWagons();
    showLoad(g, { kind: 'crates', units: 4 });
    g.updateMatrixWorld(true);
    const wagon = first(g);
    const wall = box(wagon.getObjectByName('wall-left'));
    const inner = box(wagon.getObjectByName('floor'));
    for (const n of crateNames(wagon)) {
      const b = box(wagon.getObjectByName(n));
      expect(b.max.y, n).toBeGreaterThan(wall.max.y);
      expect(b.min.x, n).toBeGreaterThanOrEqual(inner.min.x - 1e-6);
      expect(b.max.x, n).toBeLessThanOrEqual(inner.max.x + 1e-6);
      expect(b.min.z, n).toBeGreaterThanOrEqual(inner.min.z - 1e-6);
      expect(b.max.z, n).toBeLessThanOrEqual(inner.max.z + 1e-6);
    }
  });

  it('lays four crates in a row narrower than the inner length', () => {
    const g = buildWagons();
    showLoad(g, { kind: 'crates', units: 4 });
    g.updateMatrixWorld(true);
    const joint = new Box3();
    for (const n of crateNames(first(g))) joint.union(box(first(g).getObjectByName(n)));
    expect(crateNames(first(g))).toHaveLength(4);
    expect(joint.max.x - joint.min.x).toBeLessThan(box(first(g).getObjectByName('floor')).max.x - box(first(g).getObjectByName('floor')).min.x);
  });

  it('puts the coal body back at zero and does not rebuild for the same count', () => {
    const g = buildWagons();
    showLoad(g, { kind: 'crates', units: 2 });
    const body = first(g).getObjectByName('body');
    showLoad(g, { kind: 'crates', units: 2 });
    expect(first(g).getObjectByName('body')).toBe(body);
    showLoad(g, { kind: 'crates', units: 0 });
    const names = meshes(first(g)).map((m) => m.name);
    expect(names).toEqual(expect.arrayContaining(['load', 'load-heap']));
    expect(crateNames(first(g))).toHaveLength(0);
  });

  it('clamps to MAX_UNITS and treats negative and NaN as none', () => {
    const g = buildWagons();
    showLoad(g, { kind: 'crates', units: 9 });
    expect(crateNames(first(g))).toHaveLength(MAX_UNITS);
    showLoad(g, { kind: 'crates', units: -1 });
    expect(crateNames(first(g))).toHaveLength(0);
    showLoad(g, { kind: 'crates', units: 3 });
    showLoad(g, { kind: 'crates', units: Number.NaN });
    expect(crateNames(first(g))).toHaveLength(0);
  });

  it('leaves the other wagons with their own bodies', () => {
    const g = buildWagons(3);
    showLoad(g, { kind: 'crates', units: 3 });
    expect(kindsOf(g)).toEqual(['coal', 'tanker', 'brake']);
    expect(meshes(at(g.children, 1)).map((m) => m.name)).toContain('tank');
    expect(meshes(at(g.children, 2)).map((m) => m.name)).toContain('cabin');
    expect(crateNames(at(g.children, 1))).toHaveLength(0);
  });

  it('dresses the only wagon of a one-wagon train', () => {
    const g = buildWagons(1);
    showLoad(g, { kind: 'crates', units: 2 });
    expect(crateNames(first(g))).toHaveLength(2);
  });

  it('keeps the crates on wagon-1 when the length changes', () => {
    const g = buildWagons(MAX_WAGON_COUNT);
    showLoad(g, { kind: 'crates', units: 3 });
    setConsistLength(g, 5);
    expect(crateNames(first(g))).toHaveLength(3);
    expect(at(g.children, 4).userData.kind).toBe('brake');
    setConsistLength(g, 3);
    expect(crateNames(first(g))).toHaveLength(3);
  });

  it('success criterion: the first wagon shows crates, then sacks, then logs while aboard and nothing between', () => {
    const begin = routeStart(sampleLayout);
    const lap = begin ? walkMainRoute(sampleLayout, begin).length : 0;
    const span = (id: string): Stop => {
      const st = stationsOf(sampleLayout).find((s) => s.id === id);
      const sp = st && stationAlong(sampleLayout, st, begin);
      return { id, name: st?.name ?? '', start: sp?.start ?? 0, end: sp?.end ?? 0, length: sp?.length ?? 0 };
    };
    let state = createDelivery(goodsRun.stopIds.map(span), lap) as DeliveryState;
    const g = buildWagons();
    const shown = () => {
      const out: string[] = [];
      first(g).traverse((o) => {
        if (/^(crate|sack|log|churn)-\d/.test(o.name)) out.push(o.name);
      });
      return out;
    };
    const frame = (seconds: number, along: number, speed: number) => {
      for (let t = 0; t < seconds * 10 - 1e-9; t += 1) {
        const beside = state.run.stops.filter((stop) => spanContains(stop, along, lap)).map((stop) => stop.id);
        state = stepDelivery(state, { dt: 0.1, speed, beside, clearOfBranches: true });
        showLoad(g, loadAboard(state));
      }
    };
    const [north, yard, east] = state.run.stops as [Stop, Stop, Stop];
    expect(shown()).toEqual([]);
    frame(2.2, north.start + 4, 0);
    expect(shown()).toEqual(['crate-1', 'crate-2', 'crate-3']);
    frame(10, north.start + 24, 2);
    frame(2.2, yard.start + 2, 0);
    expect(state.delivered).toBe(1);
    expect(shown()).toEqual([]);
    frame(2.2, yard.start + 2, 0);
    expect(shown()).toEqual(['sack-1', 'sack-2', 'sack-3', 'sack-4']);
    frame(20, yard.start + 20, 2);
    frame(2.2, east.start + 4, 0);
    expect(state.delivered).toBe(2);
    expect(shown()).toEqual([]);
    frame(2.2, east.start + 4, 0);
    expect(shown()).toEqual(['log-1', 'log-2']);
  });

  const piecesOf = (g: Group, prefix: string) => {
    const out: Object3D[] = [];
    first(g).traverse((o) => {
      if (new RegExp(`^${prefix}-\\d`).test(o.name)) out.push(o);
    });
    return out;
  };

  it('puts sacks, logs and churns on the first wagon with a bed and no crates', () => {
    const g = buildWagons();
    showLoad(g, { kind: 'sacks', units: 4 });
    expect(piecesOf(g, 'sack')).toHaveLength(4);
    expect(piecesOf(g, 'crate')).toHaveLength(0);
    expect(first(g).getObjectByName('load-bed')).toBeDefined();
    showLoad(g, { kind: 'milk', units: 3 });
    expect(piecesOf(g, 'churn')).toHaveLength(3);
    showLoad(g, { kind: 'timber', units: 4 });
    expect(piecesOf(g, 'log')).toHaveLength(4);
  });

  it('rides the fourth log on top of the other three', () => {
    const g = buildWagons();
    showLoad(g, { kind: 'timber', units: 4 });
    g.updateMatrixWorld(true);
    const tops = piecesOf(g, 'log').map((o) => box(o).max.y);
    expect(tops[3]).toBeGreaterThan(Math.max(...tops.slice(0, 3)));
  });

  it('keeps every piece of every kind inside the wagon, at or above the bed top', () => {
    const prefix: Record<GoodsKind, string> = { crates: 'crate', sacks: 'sack', timber: 'log', milk: 'churn' };
    for (const kind of GOODS_KINDS) {
      for (let units = 1; units <= MAX_UNITS; units += 1) {
        const g = buildWagons();
        showLoad(g, { kind, units });
        g.updateMatrixWorld(true);
        const inner = box(first(g).getObjectByName('floor'));
        const bed = box(first(g).getObjectByName('load-bed'));
        const pieces = piecesOf(g, prefix[kind]);
        expect(pieces, `${kind} ${units}`).toHaveLength(units);
        for (const piece of pieces) {
          const b = box(piece);
          const label = `${kind} ${units} ${piece.name}`;
          expect(b.min.x, label).toBeGreaterThanOrEqual(inner.min.x - 1e-6);
          expect(b.max.x, label).toBeLessThanOrEqual(inner.max.x + 1e-6);
          expect(b.min.z, label).toBeGreaterThanOrEqual(inner.min.z - 1e-6);
          expect(b.max.z, label).toBeLessThanOrEqual(inner.max.z + 1e-6);
          expect(b.min.y, label).toBeGreaterThanOrEqual(bed.max.y - 1e-6);
        }
      }
    }
  });

  it('swaps the body when the kind changes at the same count, and not for the same load twice', () => {
    const g = buildWagons();
    showLoad(g, { kind: 'crates', units: 4 });
    const crates = first(g).getObjectByName('body');
    showLoad(g, { kind: 'crates', units: 4 });
    expect(first(g).getObjectByName('body')).toBe(crates);
    showLoad(g, { kind: 'sacks', units: 4 });
    expect(first(g).getObjectByName('body')).not.toBe(crates);
  });

  it('puts the consist body back for null, no units, a bad count or an unknown kind', () => {
    const bad: unknown[] = [null, { kind: 'sacks', units: 0 }, { kind: 'sacks', units: -2 }, { kind: 'sacks', units: Number.NaN }, { kind: 'coal', units: 3 }];
    for (const load of bad) {
      const g = buildWagons();
      showLoad(g, { kind: 'sacks', units: 2 });
      showLoad(g, load as never);
      expect(meshes(first(g)).map((m) => m.name), JSON.stringify(load)).toEqual(expect.arrayContaining(['load', 'load-heap']));
      expect(piecesOf(g, 'sack')).toHaveLength(0);
    }
  });

  it('dresses each kind in its own palette colour', () => {
    const colourOf = (kind: GoodsKind, name: string): number => {
      const g = buildWagons();
      showLoad(g, { kind, units: 1 });
      return ((first(g).getObjectByName(name) as Mesh).material as MeshStandardMaterial).color.getHex();
    };
    expect(colourOf('crates', 'crate-1')).toBe(PALETTE.crate);
    expect(colourOf('sacks', 'sack-1')).toBe(PALETTE.sack);
    expect(colourOf('timber', 'log-1')).toBe(PALETTE.timber);
    expect(colourOf('milk', 'churn-1')).toBe(PALETTE.churn);
  });

  it('never puts a crate on a coach', () => {
    const coaches = buildCoaches(3);
    placeWagons(coaches, wagonPoses(lineSampler(10), 3), railTop);
    coaches.updateMatrixWorld(true);
    expect(crateNames(coaches)).toHaveLength(0);
  });
});

describe('placeWagons on a grade', () => {
  it('lifts a wagon by its pose height and tilts it, yaw first', () => {
    const group = buildWagons(1);
    const pose = { position: { x: 1, z: 2 }, yaw: 0.7, frontBogie: { x: 0, z: 0 }, rearBogie: { x: 0, z: 0 }, y: 0.1, pitch: 0.05, frontBogieTurn: 0, rearBogieTurn: 0 };
    placeWagons(group, [pose], railTop);
    const wagon = at(group.children, 0);
    expect(wagon.position.y).toBeCloseTo(railTop + 0.1, 12);
    expect(wagon.rotation.z).toBeCloseTo(0.05, 12);
    expect(wagon.rotation.y).toBeCloseTo(0.7, 12);
    expect(wagon.rotation.order).toBe('YZX');
  });
});

describe('addBogieUnderframe', () => {
  function bogieCoach(): Group {
    const vehicle = new Group();
    const parts = {
      iron: new MeshStandardMaterial({ color: PALETTE.wheelIron }),
      mark: new MeshStandardMaterial({ color: PALETTE.wheelMark }),
      ...underframeGeometry(0.8),
      ...bogieGeometry(COACH_BOGIE_WHEELBASE),
    };
    addBogieUnderframe(vehicle, parts, COACH_BOGIE_SPAN, COACH_BOGIE_WHEELBASE);
    return vehicle;
  }

  it('adds a chassis and two bogies of four marked wheels, a pair of frames and a bolster', () => {
    const vehicle = bogieCoach();
    expect(vehicle.children.filter((c) => c.name === 'chassis')).toHaveLength(1);
    for (const [end, x] of [['front', COACH_BOGIE_SPAN / 2], ['rear', -COACH_BOGIE_SPAN / 2]] as const) {
      const bogie = vehicle.getObjectByName(`bogie-${end}`);
      expect(bogie?.parent).toBe(vehicle);
      expect(bogie?.position.x).toBeCloseTo(x, 9);
      const names = (bogie?.children ?? []).map((c) => c.name).sort();
      expect(names).toEqual(
        [
          'bolster', 'frame-left', 'frame-right',
          `wheel-${end}-lead-left`, `wheel-${end}-lead-right`, `wheel-${end}-trail-left`, `wheel-${end}-trail-right`,
        ].sort(),
      );
      for (const wheel of (bogie?.children ?? []).filter((c) => c.name.startsWith('wheel-'))) {
        expect(Math.abs(wheel.position.x)).toBeCloseTo(COACH_BOGIE_WHEELBASE / 2, 9);
        expect(wheel.position.x > 0).toBe(wheel.name.includes('-lead-'));
        expect(Math.abs(wheel.position.z)).toBeCloseTo(TRACK_GAUGE / 2, 9);
        expect(wheel.children.some((c) => c.name === 'mark')).toBe(true);
      }
    }
  });

  it('keeps every frame part below the chassis underside, in palette colours', () => {
    const vehicle = bogieCoach();
    vehicle.updateMatrixWorld(true);
    const palette = Object.values(PALETTE) as number[];
    for (const m of meshes(vehicle).filter((o) => o.name.startsWith('frame-') || o.name === 'bolster')) {
      expect(new Box3().setFromObject(m).max.y).toBeLessThanOrEqual(2 * WAGON_WHEEL_RADIUS + 1e-9);
      expect(palette).toContain((m.material as MeshStandardMaterial).color.getHex());
    }
  });

  it('turns each bogie by its pose and leaves the body and a wagon alone', () => {
    const coaches = buildCoaches(1);
    const pose = { position: { x: 1, z: 2 }, yaw: 0.7, frontBogie: { x: 0, z: 0 }, rearBogie: { x: 0, z: 0 }, y: 0, pitch: 0, frontBogieTurn: 0.3, rearBogieTurn: -0.2 };
    placeWagons(coaches, [pose], railTop);
    const coach = at(coaches.children, 0);
    expect(coach.getObjectByName('bogie-front')?.rotation.y).toBeCloseTo(0.3, 9);
    expect(coach.getObjectByName('bogie-rear')?.rotation.y).toBeCloseTo(-0.2, 9);
    expect(coach.rotation.y).toBeCloseTo(0.7, 9);
    const wagons = buildWagons(1);
    const before = meshes(at(wagons.children, 0)).map((m) => m.position.toArray());
    expect(() => placeWagons(wagons, [pose], railTop)).not.toThrow();
    expect(meshes(at(wagons.children, 0)).map((m) => m.position.toArray())).toEqual(before);
  });
});
