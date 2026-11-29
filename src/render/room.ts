import { BoxGeometry, Color, type DataTexture, Group, type Material, Mesh, MeshStandardMaterial } from 'three';
import { FRAME_MARGIN, SLAB_BOTTOM } from './board';
import { markGlow, markRoomSurface, markSkyPane } from './daylight';
import { PALETTE } from './palette';
import { buildPerson, SEAT_TOP } from './person';
import { PIXEL_SIZE, plankTexture, speckleTexture, stripeTexture, tiled, wallpaperTexture } from './pixelTexture';
import { DESK_Z, LAPTOP_AHEAD, PERSON_FROM_EAST_WALL, roomBox } from './roomCamera';

export const ROOM_NAME = 'room';
export const WALL_THICKNESS = 1;

/** The table's apron rails under the slab: how tall and how thick. */
export const APRON_HEIGHT = 1.5;
export const APRON_THICKNESS = 0.8;

const WINDOW_SIZE = 30;
const WINDOW_SILL = 22;
/** Top of the desk above the floor: about 76 cm at 4 cm a unit. */
const DESK_HEIGHT = 19;

type Vec = [number, number, number];

/** A box centred at `at`, outside the shadow pass. */
function box(name: string, size: Vec, material: Material, at: Vec): Mesh {
  const mesh = new Mesh(new BoxGeometry(...size), material);
  mesh.name = name;
  mesh.position.set(...at);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

function plain(color: number, roughness = 1): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, roughness });
}

function textured(texture: DataTexture, faceWidth: number, faceHeight: number, texelSize = PIXEL_SIZE): MeshStandardMaterial {
  return new MeshStandardMaterial({ map: tiled(texture, faceWidth, faceHeight, texelSize), roughness: 1 });
}

/**
 * The room around the board, in world space and at toy scale (a cell is about
 * 4 cm): a floor, four walls in a soft striped wallpaper with a skirting board
 * and a cornice, a ceiling, and the table's legs under the board. In the open
 * east end a desk stands against the east wall under a window, with a chair, a
 * person typing at a laptop and a lamp, plus a rug, a door, a shelf and a
 * poster. Every surface is a box (the textured ones with a tiny tiled texture
 * from the palette); none of it is in the shadow pass (the sun's shadow camera
 * covers only the board). A sibling of the world, never inside it.
 */
export function buildRoom(size: { width: number; depth: number }): Group {
  const room = roomBox(size);
  const group = new Group();
  group.name = ROOM_NAME;
  const width = room.maxX - room.minX;
  const depth = room.maxZ - room.minZ;
  const height = room.maxY - room.minY;
  const midX = (room.minX + room.maxX) / 2;
  const midY = (room.minY + room.maxY) / 2;
  const midZ = (room.minZ + room.maxZ) / 2;
  const floorY = room.minY;
  const wallTexture = wallpaperTexture(PALETTE.roomWall, PALETTE.roomWallDark);
  const wall = (w: number, h: number): MeshStandardMaterial => textured(wallTexture, w, h);
  // The ceiling is plain: a light colour with no flecks.
  const ceilingTexture = speckleTexture('ceiling', PALETTE.roomCeiling, PALETTE.roomCeiling, 0);

  group.add(
    box('floor', [width, WALL_THICKNESS, depth], textured(plankTexture('floor', PALETTE.roomFloor, PALETTE.roomFloorDark), width, depth), [midX, floorY - WALL_THICKNESS / 2, midZ]),
    box('ceiling', [width, WALL_THICKNESS, depth], textured(ceilingTexture, width, depth), [midX, room.maxY + WALL_THICKNESS / 2, midZ]),
    box('wall-north', [width + 2 * WALL_THICKNESS, height, WALL_THICKNESS], wall(width, height), [midX, midY, room.minZ - WALL_THICKNESS / 2]),
    box('wall-south', [width + 2 * WALL_THICKNESS, height, WALL_THICKNESS], wall(width, height), [midX, midY, room.maxZ + WALL_THICKNESS / 2]),
  );

  // The east wall: four pieces round a window opening over the desk.
  const wallX = room.maxX + WALL_THICKNESS / 2;
  const sill = floorY + WINDOW_SILL;
  const lintel = sill + WINDOW_SIZE;
  const openNorth = DESK_Z - WINDOW_SIZE / 2;
  const openSouth = DESK_Z + WINDOW_SIZE / 2;
  const east = new Group();
  east.name = 'wall-east';
  east.add(
    box('wall-east-below', [WALL_THICKNESS, WINDOW_SILL, depth], wall(depth, WINDOW_SILL), [wallX, floorY + WINDOW_SILL / 2, midZ]),
    box('wall-east-above', [WALL_THICKNESS, room.maxY - lintel, depth], wall(depth, room.maxY - lintel), [wallX, (lintel + room.maxY) / 2, midZ]),
    box('wall-east-north', [WALL_THICKNESS, WINDOW_SIZE, openNorth - room.minZ], wall(openNorth - room.minZ, WINDOW_SIZE), [wallX, sill + WINDOW_SIZE / 2, (room.minZ + openNorth) / 2]),
    box('wall-east-south', [WALL_THICKNESS, WINDOW_SIZE, room.maxZ - openSouth], wall(room.maxZ - openSouth, WINDOW_SIZE), [wallX, sill + WINDOW_SIZE / 2, (openSouth + room.maxZ) / 2]),
  );
  group.add(east, box('wall-west', [WALL_THICKNESS, height, depth], wall(depth, height), [room.minX - WALL_THICKNESS / 2, midY, midZ]));

  const window = new Group();
  window.name = 'window';
  // Half its colour is its own glow, so by day it reads as sky blue, not white.
  const pane = box(
    'window-pane',
    [0.2, WINDOW_SIZE, WINDOW_SIZE],
    new MeshStandardMaterial({ color: PALETTE.sky, emissive: PALETTE.sky, emissiveIntensity: 0.5, roughness: 1 }),
    [room.maxX + 0.6, sill + WINDOW_SIZE / 2, DESK_Z],
  );
  markSkyPane(pane);
  const frame = plain(PALETTE.windowFrame);
  const frameX = room.maxX - 0.75;
  window.add(
    pane,
    box('window-frame-top', [1.5, 1.5, WINDOW_SIZE + 3], frame, [frameX, lintel + 0.75, DESK_Z]),
    box('window-frame-bottom', [1.5, 1.5, WINDOW_SIZE + 3], frame, [frameX, sill - 0.75, DESK_Z]),
    box('window-frame-north', [1.5, WINDOW_SIZE, 1.5], frame, [frameX, sill + WINDOW_SIZE / 2, openNorth - 0.75]),
    box('window-frame-south', [1.5, WINDOW_SIZE, 1.5], frame, [frameX, sill + WINDOW_SIZE / 2, openSouth + 0.75]),
  );
  group.add(window);

  // The table: four legs under the board's timber slab.
  const table = new Group();
  table.name = 'table';
  const legHeight = SLAB_BOTTOM - room.minY;
  const legX = size.width / 2 + FRAME_MARGIN - 1.8;
  const legZ = size.depth / 2 + FRAME_MARGIN - 1.8;
  const legY = room.minY + legHeight / 2;
  const timber = plain(PALETTE.boardTimber, 0.8);
  table.add(
    box('leg-NW', [2.4, legHeight, 2.4], timber, [-legX, legY, -legZ]),
    box('leg-NE', [2.4, legHeight, 2.4], timber, [legX, legY, -legZ]),
    box('leg-SE', [2.4, legHeight, 2.4], timber, [legX, legY, legZ]),
    box('leg-SW', [2.4, legHeight, 2.4], timber, [-legX, legY, legZ]),
  );
  // The apron: a rail under the slab between each pair of legs, ends hidden in the legs.
  const apronY = SLAB_BOTTOM - APRON_HEIGHT / 2;
  const apronWood = (length: number): MeshStandardMaterial =>
    textured(plankTexture('apron', PALETTE.boardTimber, PALETTE.boardTimberDark), length, APRON_HEIGHT, 0.25);
  table.add(
    box('apron-N', [2 * legX, APRON_HEIGHT, APRON_THICKNESS], apronWood(2 * legX), [0, apronY, -legZ]),
    box('apron-E', [APRON_THICKNESS, APRON_HEIGHT, 2 * legZ], apronWood(2 * legZ), [legX, apronY, 0]),
    box('apron-S', [2 * legX, APRON_HEIGHT, APRON_THICKNESS], apronWood(2 * legX), [0, apronY, legZ]),
    box('apron-W', [APRON_THICKNESS, APRON_HEIGHT, 2 * legZ], apronWood(2 * legZ), [-legX, apronY, 0]),
  );
  group.add(table);

  // One seated scene at one scale: the hips rest on the seat, the thighs run under the desk top, the hands rest above it.
  const personX = room.maxX - PERSON_FROM_EAST_WALL;
  const deskX = personX + 13;
  group.add(box('rug', [40, 0.25, 30], textured(stripeTexture('rug', PALETTE.rug, PALETTE.rugDark, 4), 40, 30), [personX - 1, floorY + 0.125, DESK_Z]));

  // The desk against the east wall: a top 19 up, four legs and a drawer block, with the laptop and the lamp on it.
  const desk = new Group();
  desk.name = 'desk';
  const deskTop = floorY + DESK_HEIGHT;
  const wood = plain(PALETTE.deskWood);
  desk.add(box('desk-top', [16, 1, 30], textured(plankTexture('desk', PALETTE.deskWood, PALETTE.deskWoodDark), 16, 30), [deskX, deskTop - 0.5, DESK_Z]));
  [-1, 1].forEach((sx, i) =>
    [-1, 1].forEach((sz, j) => desk.add(box(`desk-leg-${i * 2 + j}`, [1.5, DESK_HEIGHT - 1, 1.5], wood, [deskX + sx * 7.25, floorY + (DESK_HEIGHT - 1) / 2, DESK_Z + sz * 14.25]))),
  );
  desk.add(box('desk-drawer', [12, 10, 8], plain(PALETTE.deskWoodDark), [deskX, floorY + 13, DESK_Z + 9.5]));
  desk.add(
    box('laptop-base', [5, 0.75, 8], plain(PALETTE.laptopBody, 0.6), [personX + LAPTOP_AHEAD, deskTop + 0.375, DESK_Z]),
    box('laptop-keys', [3.8, 0.1, 6.6], plain(PALETTE.laptopKeys, 0.8), [personX + LAPTOP_AHEAD - 0.2, deskTop + 0.8, DESK_Z]),
  );
  // A dark lid with a bright, slightly smaller screen face inset on the side that faces the person (−x).
  const screen = box(
    'laptop-screen',
    [0.1, 4.4, 7.2],
    new MeshStandardMaterial({ color: PALETTE.laptopScreen, emissive: PALETTE.laptopGlow, emissiveIntensity: 0.5, roughness: 0.6 }),
    [-0.28, 2.5, 0],
  );
  markGlow(screen, { day: 0.5, dusk: 1.2, night: 1.6 });
  const lid = box('laptop-lid', [0.45, 5.4, 8.4], plain(PALETTE.laptopLid, 0.5), [0, 2.5, 0]);
  // Hinged at the base's back edge and opened about 105 degrees: tilted 15 degrees back toward the wall.
  const hinge = new Group();
  hinge.name = 'laptop-hinge';
  hinge.position.set(personX + LAPTOP_AHEAD + 2.5, deskTop + 0.75, DESK_Z);
  hinge.rotation.z = (-15 * Math.PI) / 180;
  hinge.add(screen, lid);
  desk.add(hinge);
  desk.add(box('lamp-stem', [0.8, 9, 0.8], plain(PALETTE.lampPost), [deskX + 3, deskTop + 4.5, DESK_Z - 11]));
  const lampHead = box(
    'lamp-head',
    [3.5, 2, 3.5],
    new MeshStandardMaterial({ color: PALETTE.lampGlass, emissive: PALETTE.stationLampGlow, emissiveIntensity: 0 }),
    [deskX + 3, deskTop + 10, DESK_Z - 11],
  );
  markGlow(lampHead, { day: 0, dusk: 1 });
  desk.add(lampHead);
  group.add(desk);

  // The office chair, pulled up to the desk on the side away from the wall: a seat 11.5 up, a back rising 12 above it, a post and a cross base.
  const chair = new Group();
  chair.name = 'chair';
  chair.position.set(personX, floorY, DESK_Z);
  const chairMaterial = plain(PALETTE.chairSeat);
  const baseMaterial = plain(PALETTE.lampPost);
  chair.add(
    box('seat', [9, 1.25, 9], chairMaterial, [0, SEAT_TOP - 0.625, 0]),
    box('back', [1.25, 12, 9], chairMaterial, [-3.875, SEAT_TOP + 6, 0]),
    box('chair-post', [1.5, SEAT_TOP - 1.25 - 1, 1.5], baseMaterial, [0, 1 + (SEAT_TOP - 2.25) / 2, 0]),
    box('chair-base-a', [11, 1, 1.5], baseMaterial, [0, 0.5, 0]),
    box('chair-base-b', [1.5, 1, 11], baseMaterial, [0, 0.5, 0]),
  );
  group.add(chair);

  // The person is built facing +x, toward the desk and the window.
  const person = buildPerson();
  person.position.set(personX, floorY, DESK_Z);
  group.add(person);

  // The door, flush on the south wall.
  const door = new Group();
  door.name = 'door';
  door.add(
    box('door-panel', [20, 45, 0.75], plain(PALETTE.door), [40, floorY + 22.5, room.maxZ - 0.375]),
    box('door-handle', [1.5, 1.5, 1.5], plain(PALETTE.locoBrass, 0.4), [47, floorY + 22.5, room.maxZ - 1.5]),
  );
  group.add(door);

  // The shelf on the east wall, north of the window: three boards, six books.
  const shelf = new Group();
  shelf.name = 'shelf';
  const board = plain(PALETTE.shelf);
  const boardX = room.maxX - 2.5;
  const books = [PALETTE.lampRed, PALETTE.foliage, PALETTE.locoBrass, PALETTE.locoBody, PALETTE.wagonBody, PALETTE.canopy];
  [20, 32.5, 45].forEach((above, k) => {
    shelf.add(box(`shelf-board-${k}`, [5, 1, 25], board, [boardX, floorY + above, -5]));
    for (let n = 0; n < 2; n += 1) {
      const color = books[k * 2 + n] ?? PALETTE.lampRed;
      shelf.add(box(`book-${k * 2 + n}`, [3, 4, 1.5], plain(color), [boardX, floorY + above + 2.5, -10 + n * 5.5]));
    }
  });
  group.add(shelf);

  group.add(box('poster', [25, 17.5, 0.25], textured(speckleTexture('poster', PALETTE.poster, PALETTE.posterInk, 0.15), 25, 17.5), [0, floorY + 48, room.minZ + 0.125]));

  // A skirting board along the foot of every wall and a thin cornice under the ceiling.
  const trim = new Group();
  trim.name = 'trim';
  const skirting = plain(PALETTE.skirting);
  const cornice = plain(PALETTE.cornice);
  const sides: Array<[string, boolean, number]> = [
    ['north', true, room.minZ + 0.3],
    ['south', true, room.maxZ - 0.3],
    ['west', false, room.minX + 0.3],
    ['east', false, room.maxX - 0.3],
  ];
  for (const [side, alongX, at] of sides) {
    const run = alongX ? width : depth;
    const centre = alongX ? midX : midZ;
    const place = (y: number, thick: number, h: number): { size: Vec; position: Vec } =>
      alongX ? { size: [run, h, thick], position: [centre, y, at] } : { size: [thick, h, run], position: [at, y, centre] };
    const foot = place(floorY + 1.5, 0.6, 3);
    const top = place(room.maxY - 1.25, 1.2, 2.5);
    trim.add(box(`skirting-${side}`, foot.size, skirting, foot.position), box(`cornice-${side}`, top.size, cornice, top.position));
  }
  group.add(trim);

  // Every room surface (not the glowing laptop, lamp and sky pane) shows a dim moonlit copy of itself as the light fades,
  // so at night no wall falls to black. The board is not part of the room and is lit as before.
  const tint = new Color(PALETTE.roomNightTint);
  group.traverse((object) => {
    if (!(object instanceof Mesh) || object.userData.glow || object.userData.skyPane) return;
    const material = object.material;
    if (!(material instanceof MeshStandardMaterial)) return;
    if (material.map) {
      material.emissiveMap = material.map;
      material.emissive.copy(tint);
    } else {
      material.emissive.copy(material.color).multiply(tint);
    }
    material.emissiveIntensity = 0;
    markRoomSurface(object);
  });
  return group;
}
