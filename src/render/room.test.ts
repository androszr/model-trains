import { Box3, Group, Mesh, type MeshBasicMaterial, MeshStandardMaterial, NearestFilter, type Object3D, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { boardSize } from '../track/geometry';
import { FRAME_MARGIN, SLAB_BOTTOM } from './board';
import { collectGlow, collectRoomSurfaces, collectSkyPanes } from './daylight';
import { HAND_LIFT, HEAD_BOB, idlePose } from './idle';
import { animatePerson, HAND_REST_Y, HEAD_REST_Y, PERSON_NAME } from './person';
import { APRON_HEIGHT, buildRoom, ROOM_NAME, WALL_THICKNESS } from './room';
import { boxInView, CEILING_HEIGHT, deskView, GROUP_FLOOR, roomBox, TABLE_HEIGHT, windowOpening } from './roomCamera';
import { WINDOW_GLASS_NAME } from './windowGlass';

const size = boardSize(sampleLayout);
const bounds = roomBox(size);

function built(): Group {
  const room = buildRoom(size);
  room.updateMatrixWorld(true);
  return room;
}

function find(root: Object3D, name: string): Object3D {
  const found = root.getObjectByName(name);
  if (!found) throw new Error(`no object named ${name}`);
  return found;
}

function boxOf(root: Object3D): Box3 {
  return new Box3().setFromObject(root);
}

function meshes(root: Object3D): Mesh[] {
  const found: Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof Mesh) found.push(o);
  });
  return found;
}

describe('buildRoom', () => {
  it('holds the floor, ceiling, walls, window, table, rug, desk, chair, person, door, shelf and poster', () => {
    const room = built();
    expect(room.name).toBe(ROOM_NAME);
    expect(room.children.map((c) => c.name)).toEqual([
      'floor', 'ceiling', 'wall-north', 'wall-south', 'wall-east', 'wall-west', 'window', 'table', 'rug', 'desk', 'chair', 'person', 'door', 'shelf', 'poster', 'trim',
    ]);
  });

  it('puts the floor at the table height below the grass and the ceiling 27 above it', () => {
    const room = built();
    expect(boxOf(find(room, 'floor')).max.y).toBeCloseTo(-TABLE_HEIGHT, 9);
    expect(boxOf(find(room, 'ceiling')).min.y).toBeCloseTo(-TABLE_HEIGHT + CEILING_HEIGHT, 9);
  });

  it('puts the four walls inner faces on the room box', () => {
    const room = built();
    expect(boxOf(find(room, 'wall-north')).max.z).toBeCloseTo(bounds.minZ, 9);
    expect(boxOf(find(room, 'wall-south')).min.z).toBeCloseTo(bounds.maxZ, 9);
    expect(boxOf(find(room, 'wall-east')).min.x).toBeCloseTo(bounds.maxX, 9);
    expect(boxOf(find(room, 'wall-west')).max.x).toBeCloseTo(bounds.minX, 9);
  });

  it('keeps the board slab at least 5 units from every wall', () => {
    const halfW = size.width / 2 + FRAME_MARGIN;
    const halfD = size.depth / 2 + FRAME_MARGIN;
    expect(-halfW - bounds.minX).toBeGreaterThanOrEqual(5);
    expect(bounds.maxX - halfW).toBeGreaterThanOrEqual(5);
    expect(-halfD - bounds.minZ).toBeGreaterThanOrEqual(5);
    expect(bounds.maxZ - halfD).toBeGreaterThanOrEqual(5);
  });

  it('keeps the largest table clear of every wall and the desk east of it', () => {
    const big = { width: 80, depth: 48 };
    const box = roomBox(big);
    const room = buildRoom(big);
    const halfW = big.width / 2 + FRAME_MARGIN;
    const halfD = big.depth / 2 + FRAME_MARGIN;
    expect(-halfW - box.minX).toBeGreaterThanOrEqual(5);
    expect(box.maxX - halfW).toBeGreaterThanOrEqual(5);
    expect(-halfD - box.minZ).toBeGreaterThanOrEqual(5);
    expect(box.maxZ - halfD).toBeGreaterThanOrEqual(5);
    expect(boxOf(find(room, 'desk')).min.x).toBeGreaterThan(halfW);
  });

  it('keeps every room mesh out of the shadow pass', () => {
    for (const mesh of meshes(built())) {
      expect(mesh.castShadow, mesh.name).toBe(false);
      expect(mesh.receiveShadow, mesh.name).toBe(false);
    }
  });

  it('draws every texture crisp', () => {
    for (const mesh of meshes(built())) {
      const material = mesh.material;
      if (material instanceof MeshStandardMaterial && material.map) {
        expect(material.map.magFilter, mesh.name).toBe(NearestFilter);
        expect(material.map.minFilter, mesh.name).toBe(NearestFilter);
      }
    }
  });

  it('stands the table legs between the floor and the slab, inside its footprint', () => {
    const table = find(built(), 'table');
    const legs = table.children.filter((c) => c.name.startsWith('leg-'));
    expect(legs).toHaveLength(4);
    for (const leg of legs) {
      const box = boxOf(leg);
      expect(box.min.y).toBeCloseTo(-TABLE_HEIGHT, 6);
      expect(box.max.y).toBeCloseTo(SLAB_BOTTOM, 6);
      expect(Math.abs(box.min.x)).toBeLessThanOrEqual(size.width / 2 + FRAME_MARGIN);
      expect(Math.abs(box.max.x)).toBeLessThanOrEqual(size.width / 2 + FRAME_MARGIN);
      expect(Math.abs(box.min.z)).toBeLessThanOrEqual(size.depth / 2 + FRAME_MARGIN);
      expect(Math.abs(box.max.z)).toBeLessThanOrEqual(size.depth / 2 + FRAME_MARGIN);
    }
  });

  it('joins the legs with an apron under the slab', () => {
    const table = find(built(), 'table');
    expect(table.children.map((c) => c.name)).toEqual([
      'leg-NW', 'leg-NE', 'leg-SE', 'leg-SW', 'apron-N', 'apron-E', 'apron-S', 'apron-W',
    ]);
    const legX = size.width / 2 + FRAME_MARGIN - 1.8;
    const legZ = size.depth / 2 + FRAME_MARGIN - 1.8;
    for (const name of ['apron-N', 'apron-E', 'apron-S', 'apron-W']) {
      const box = boxOf(find(table, name));
      expect(box.max.y).toBeCloseTo(SLAB_BOTTOM, 6);
      expect(box.min.y).toBeCloseTo(SLAB_BOTTOM - APRON_HEIGHT, 6);
      expect(box.min.y).toBeGreaterThan(bounds.minY + 10);
      expect(Math.abs(box.min.x)).toBeLessThanOrEqual(legX + 1.2);
      expect(Math.abs(box.max.x)).toBeLessThanOrEqual(legX + 1.2);
      expect(Math.abs(box.min.z)).toBeLessThanOrEqual(legZ + 1.2);
      expect(Math.abs(box.max.z)).toBeLessThanOrEqual(legZ + 1.2);
    }
    const north = boxOf(find(table, 'apron-N'));
    expect(north.min.x).toBeCloseTo(-legX, 4);
    expect(north.max.x).toBeCloseTo(legX, 4);
    const material = ((find(table, 'apron-N') as Mesh).material as MeshStandardMaterial);
    expect(material.map).toBeTruthy();
  });

  it('glows the laptop screen and the lamp head, and nothing else', () => {
    const room = built();
    expect(collectGlow(room).map((m) => m.name).sort()).toEqual(['lamp-head', 'laptop-screen']);
    expect(find(room, 'laptop-screen').userData.glow).toEqual({ day: 0.5, dusk: 1.2, night: 1.6 });
  });

  it('has one faint glass pane in the east wall opening and no opaque sky pane', () => {
    const room = built();
    expect(collectSkyPanes(room)).toEqual([]);
    expect(room.getObjectByName('window-pane')).toBeUndefined();
    const glass = find(room, WINDOW_GLASS_NAME);
    expect(glass.parent).toBe(find(room, 'window'));
    const mesh = find(glass, 'glass') as Mesh;
    const box = boxOf(mesh);
    const opening = windowOpening(bounds);
    expect(box.min.y).toBeGreaterThanOrEqual(opening.minY - 1e-9);
    expect(box.max.y).toBeLessThanOrEqual(opening.maxY + 1e-9);
    expect(box.min.z).toBeGreaterThanOrEqual(opening.minZ - 1e-9);
    expect(box.max.z).toBeLessThanOrEqual(opening.maxZ + 1e-9);
    expect(box.min.x).toBeGreaterThanOrEqual(bounds.maxX);
    expect(box.max.x).toBeLessThanOrEqual(bounds.maxX + WALL_THICKNESS);
    const material = mesh.material as MeshBasicMaterial;
    expect(material.transparent).toBe(true);
    expect(material.opacity).toBeLessThan(0.2);
    expect(mesh.castShadow).toBe(false);
    expect(mesh.receiveShadow).toBe(false);
    const names = [...collectRoomSurfaces(room), ...collectGlow(room), ...collectSkyPanes(room)].map((m) => m.name);
    for (const name of names) expect(name === 'glass' || name.startsWith('reflection-')).toBe(false);
  });

  it('seats the person under the ceiling with the hands on the laptop', () => {
    const room = built();
    const person = find(room, PERSON_NAME);
    expect(person).toBeInstanceOf(Group);
    expect(boxOf(find(person, 'head')).max.y).toBeLessThan(bounds.maxY);
    const base = boxOf(find(room, 'laptop-base'));
    for (const name of ['hand-left', 'hand-right']) {
      const centre = boxOf(find(person, name)).getCenter(new Vector3());
      expect(Math.abs(centre.y - base.max.y)).toBeLessThanOrEqual(1.5);
      expect(centre.x).toBeGreaterThanOrEqual(base.min.x);
      expect(centre.x).toBeLessThanOrEqual(base.max.x);
      expect(centre.z).toBeGreaterThanOrEqual(base.min.z);
      expect(centre.z).toBeLessThanOrEqual(base.max.z);
    }
  });

  it('animates the head and hands from the idle pose and rests on a time that is not a number', () => {
    const person = find(built(), PERSON_NAME) as Group;
    const head = find(person, 'head');
    const left = find(person, 'hand-left');
    const right = find(person, 'hand-right');
    animatePerson(person, 0.4);
    const pose = idlePose(0.4);
    expect(head.position.y).toBeCloseTo(HEAD_REST_Y + pose.headBob, 9);
    expect(left.position.y).toBeCloseTo(HAND_REST_Y + pose.leftHand, 9);
    expect(right.position.y).toBeCloseTo(HAND_REST_Y + pose.rightHand, 9);
    expect(Math.abs(pose.headBob)).toBeLessThanOrEqual(HEAD_BOB);
    expect(pose.leftHand).toBeLessThanOrEqual(HAND_LIFT);
    animatePerson(person, Number.NaN);
    expect(head.position.y).toBe(HEAD_REST_Y);
    expect(left.position.y).toBe(HAND_REST_Y);
    expect(right.position.y).toBe(HAND_REST_Y);
  });

  it('builds the same texture bytes every time', () => {
    const mapOf = (room: Group): Uint8Array => {
      const material = (find(room, 'floor') as Mesh).material as MeshStandardMaterial;
      return (material.map?.image as { data: Uint8Array }).data;
    };
    expect(Array.from(mapOf(buildRoom(size)))).toEqual(Array.from(mapOf(buildRoom(size))));
  });

  it('is human-sized: the desk top is about 19 and a seated head about 32 above the floor', () => {
    const room = built();
    const floor = bounds.minY;
    expect(boxOf(find(room, 'desk-top')).max.y - floor).toBeCloseTo(19, 6);
    const head = boxOf(find(find(room, PERSON_NAME), 'head')).max.y - floor;
    expect(head).toBeGreaterThan(28);
    expect(head).toBeLessThan(36);
  });

  it('puts the desk against the east wall under the window and the board near the north-west corner', () => {
    const room = built();
    const desk = boxOf(find(room, 'desk-top'));
    const pane = boxOf(find(room, 'glass'));
    expect(bounds.maxX - desk.max.x).toBeLessThan(2);
    expect((desk.min.z + desk.max.z) / 2).toBeCloseTo((pane.min.z + pane.max.z) / 2, 6);
    expect(-size.width / 2 - bounds.minX).toBeGreaterThanOrEqual(15);
    expect(-size.width / 2 - bounds.minX).toBeLessThanOrEqual(20);
    expect(-size.depth / 2 - bounds.minZ).toBeGreaterThanOrEqual(15);
    expect(-size.depth / 2 - bounds.minZ).toBeLessThanOrEqual(20);
  });

  it('wears a face, shoes and hair, and turns the laptop screen to the person and its back to the room', () => {
    const room = built();
    const person = find(room, PERSON_NAME);
    for (const name of ['eye-left', 'eye-right', 'shoe-left', 'shoe-right', 'hair', 'neck']) expect(find(person, name)).toBeDefined();
    const screen = boxOf(find(room, 'laptop-screen')).getCenter(new Vector3());
    const lid = boxOf(find(room, 'laptop-lid')).getCenter(new Vector3());
    const head = boxOf(find(person, 'head')).getCenter(new Vector3());
    expect(lid.x).toBeGreaterThan(screen.x);
    expect(head.x).toBeLessThan(screen.x);
    const eye = boxOf(find(person, 'eye-left')).getCenter(new Vector3());
    expect(eye.x).toBeGreaterThan(head.x);
    expect(eye.x).toBeLessThan(screen.x);
  });

  it('has a skirting board and a cornice on every wall', () => {
    const trim = find(built(), 'trim');
    expect(trim.children.map((c) => c.name).sort()).toEqual([
      'cornice-east', 'cornice-north', 'cornice-south', 'cornice-west',
      'skirting-east', 'skirting-north', 'skirting-south', 'skirting-west',
    ]);
  });

  it('seats the person on the chair at the desk without touching the desk top', () => {
    const room = built();
    const person = find(room, PERSON_NAME);
    const seat = boxOf(find(room, 'seat'));
    const desk = boxOf(find(room, 'desk-top'));
    expect(Math.abs(boxOf(find(person, 'hips')).min.y - seat.max.y)).toBeLessThanOrEqual(0.5);
    for (const name of ['hand-left', 'hand-right', 'forearm-left', 'forearm-right']) {
      expect(boxOf(find(person, name)).min.y, name).toBeGreaterThan(desk.max.y);
    }
    for (const name of ['thigh-left', 'thigh-right']) {
      const thigh = boxOf(find(person, name));
      expect(thigh.max.y, name).toBeLessThan(desk.min.y);
      expect(thigh.max.x, name).toBeGreaterThan(desk.min.x);
    }
    expect(boxOf(find(person, 'shoe-left')).min.y).toBeCloseTo(bounds.minY, 6);
    expect(Math.abs(boxOf(find(room, 'laptop-base')).min.y - desk.max.y)).toBeLessThanOrEqual(0.01);
    person.traverse((o) => {
      if (o instanceof Mesh) expect(boxOf(o).intersectsBox(desk), o.name).toBe(false);
    });
  });

  it('puts the back of the chair behind the person and its seat under the thighs', () => {
    const room = built();
    const seat = boxOf(find(room, 'seat'));
    const back = boxOf(find(room, 'back'));
    const person = find(room, PERSON_NAME);
    expect(back.max.y - seat.max.y).toBeCloseTo(12, 6);
    expect(back.max.x).toBeLessThan(boxOf(find(person, 'torso')).min.x);
    expect(seat.max.y - bounds.minY).toBeGreaterThanOrEqual(11);
    expect(seat.max.y - bounds.minY).toBeLessThanOrEqual(12);
  });

  it('hangs the elbow at least 4 units under the shoulder, level with the front of the torso', () => {
    const person = find(built(), PERSON_NAME);
    const torso = boxOf(find(person, 'torso'));
    for (const side of ['left', 'right']) {
      const elbow = boxOf(find(person, `elbow-${side}`)).getCenter(new Vector3());
      expect(torso.max.y - elbow.y).toBeGreaterThanOrEqual(4);
      expect(Math.abs(elbow.x - torso.max.x)).toBeLessThanOrEqual(1);
      const hand = boxOf(find(person, `hand-${side}`)).getCenter(new Vector3());
      expect(hand.x).toBeGreaterThan(elbow.x + 5);
    }
  });

  it('gives the face a nose and a mouth', () => {
    const person = find(built(), PERSON_NAME);
    const head = boxOf(find(person, 'head')).getCenter(new Vector3());
    for (const name of ['nose', 'mouth']) expect(boxOf(find(person, name)).getCenter(new Vector3()).x, name).toBeGreaterThan(head.x);
  });

  it('opens the laptop about 105 degrees, leaning back from the person, its bright face turned to the head', () => {
    const room = built();
    const person = find(room, PERSON_NAME);
    const screen = find(room, 'laptop-screen') as Mesh;
    const lid = boxOf(find(room, 'laptop-lid'));
    const base = boxOf(find(room, 'laptop-base'));
    const quaternion = screen.getWorldQuaternion(new Quaternion());
    const normal = new Vector3(-1, 0, 0).applyQuaternion(quaternion);
    // Opened 105 degrees from the base: the face normal tilts 15 degrees up from level, toward the person (−x).
    expect(Math.asin(normal.y) * (180 / Math.PI)).toBeCloseTo(15, 3);
    expect(normal.x).toBeLessThan(0);
    const centre = boxOf(screen).getCenter(new Vector3());
    const toHead = boxOf(find(person, 'head')).getCenter(new Vector3()).sub(centre).normalize();
    expect(normal.dot(toHead)).toBeGreaterThan(0.5);
    // Leaning away: the top is further from the person than the hinge.
    expect(lid.max.x).toBeGreaterThan(base.max.x);
    expect(boxOf(find(room, 'laptop-keys')).min.y).toBeGreaterThanOrEqual(base.max.y - 0.01);
  });

  it('has a Look at desk view whose target is the laptop', () => {
    const room = built();
    const laptop = boxOf(find(room, 'laptop-base')).getCenter(new Vector3());
    const target = deskView(bounds).target;
    expect(Math.hypot(target.x - laptop.x, target.y - laptop.y, target.z - laptop.z)).toBeLessThan(3);
  });

  it.each([16 / 9, 390 / 844])('keeps the built seated group in frame in the desk view at aspect %f', (aspect) => {
    const room = built();
    const view = deskView(bounds, aspect, 45);
    const camera = { x: view.target.x + view.offset.x, y: view.target.y + view.offset.y, z: view.target.z + view.offset.z };
    const whole = new Box3();
    for (const name of [PERSON_NAME, 'chair', 'laptop-base', 'laptop-lid']) whole.union(boxOf(find(room, name)));
    // The feet and the chair's base, under GROUP_FLOOR, may be cut off.
    whole.min.y = Math.max(whole.min.y, bounds.minY + GROUP_FLOOR);
    expect(
      boxInView({ minX: whole.min.x, maxX: whole.max.x, minY: whole.min.y, maxY: whole.max.y, minZ: whole.min.z, maxZ: whole.max.z }, camera, view.target, aspect, 45),
    ).toBe(true);
  });
});
