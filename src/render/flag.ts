/**
 * The flag that says where to go: a pole and a pennant standing on the platform at the stop mark.
 * Where that is comes from the track (the platform walked in route order); this file holds only the
 * flag's own dimensions. Mobile and desktop share this one tree.
 */
import { BoxGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, Shape, ShapeGeometry } from 'three';
import { STOP_MARK_INSET } from '../drive/stopScore';
import { PLATFORM_EDGE_OFFSET } from '../track/constants';
import { type MainRoute, runAlong } from '../track/mainRoute';
import { besidePath, buildRunPath, type SidePlacement } from '../track/path';
import { stationRun, stationsOf } from '../track/stations';
import type { Layout, TrackPiece } from '../track/types';
import { PALETTE } from './palette';

/** The pole's height above the platform, its thickness, and the pennant's length and drop. */
export const FLAG = { pole: 1.4, radius: 0.025, length: 0.7, drop: 0.45, knob: 0.08, across: 0.15, base: 0.12 };
export const FLAG_NAME = 'flag';

export function buildFlag(): Group {
  const group = new Group();
  group.name = FLAG_NAME;
  const pole = new Mesh(new CylinderGeometry(FLAG.radius, FLAG.radius, FLAG.pole, 8), new MeshStandardMaterial({ color: PALETTE.signBoard }));
  pole.name = 'pole';
  pole.position.y = FLAG.base + FLAG.pole / 2;
  const knob = new Mesh(new BoxGeometry(FLAG.knob, FLAG.knob, FLAG.knob), new MeshStandardMaterial({ color: PALETTE.turnoutPad }));
  knob.name = 'knob';
  knob.position.y = FLAG.base + FLAG.pole;
  const shape = new Shape();
  shape.moveTo(0, 0);
  shape.lineTo(-FLAG.length, -FLAG.drop / 2);
  shape.lineTo(0, -FLAG.drop);
  shape.closePath();
  // It glows a little of its own colour, so it reads at night too.
  const cloth = new Mesh(
    new ShapeGeometry(shape),
    new MeshStandardMaterial({ color: PALETTE.stopBoard, emissive: PALETTE.stopBoard, emissiveIntensity: 0.35, side: DoubleSide }),
  );
  cloth.name = 'pennant';
  cloth.position.y = FLAG.base + FLAG.pole - FLAG.knob / 2;
  group.add(pole, knob, cloth);
  group.visible = false;
  return group;
}

/** The platform's side of the stop mark of `stationId`, as the main route reaches it; `null` when it never does. */
export function flagSpot(layout: Layout, main: MainRoute, stationId: string): SidePlacement | null {
  const station = stationsOf(layout).find((s) => s.id === stationId);
  const run = station ? stationRun(layout, station) : undefined;
  const along = run ? runAlong(main, layout, run.map((p) => p.id)) : undefined;
  if (!station || !run || !along) return null;
  const pieces = along.pieceIds.flatMap((id): TrackPiece[] => {
    const piece = run.find((p) => p.id === id);
    return piece ? [piece] : [];
  });
  const path = buildRunPath(pieces, main.entries.get(pieces[0]?.id ?? ''));
  return path ? besidePath(path, along.length - STOP_MARK_INSET, station.side, PLATFORM_EDGE_OFFSET + FLAG.across) : null;
}

/** Stands the flag at `spot`, the pennant trailing back along the track. */
export function placeFlag(flag: Group, spot: SidePlacement): void {
  flag.position.set(spot.x, 0, spot.z);
  flag.rotation.y = spot.heading;
}
