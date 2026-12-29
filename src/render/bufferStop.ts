import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { bufferStops } from '../track/bufferStops';
import type { Layout } from '../track/types';
import { PALETTE } from './palette';

// Model dimensions, not track maths: where a buffer stop stands comes from
// `bufferStopPlacement` through `bufferStops`.
/** Beam length across the rails. */
const BEAM_WIDTH = 0.34;
const BEAM_HEIGHT = 0.07;
const BEAM_DEPTH = 0.05;
/** Height of the beam's centre above the grass. */
const BEAM_CENTRE = 0.1;
const STRUT_WIDTH = 0.03;
const STRUT_HEIGHT = 0.1;
const STRUT_DEPTH = 0.03;
/** How far behind the beam face the struts' centres stand. */
const STRUT_SETBACK = 0.07;
/** How far apart the struts stand across the track. */
const STRUT_SPREAD = 0.24;
/** How far each strut rakes back, in radians. */
const STRUT_RAKE = 0.5;

/**
 * One buffer stop for every loose end of track, in board space, named
 * `buffer-stop:<pieceId>:<port>`. Each is built with its beam's face on the
 * placement point and turned to face the way a train runs into it.
 */
export function buildBufferStops(layout: Layout): Group {
  const group = new Group();
  group.name = 'buffer-stops';
  const beamMaterial = new MeshStandardMaterial({ color: PALETTE.bufferBeam, roughness: 0.6 });
  const frameMaterial = new MeshStandardMaterial({ color: PALETTE.bufferFrame, roughness: 0.8 });
  for (const stop of bufferStops(layout)) {
    const item = new Group();
    item.name = `buffer-stop:${stop.pieceId}:${stop.port}`;
    item.position.set(stop.point.x, 0, stop.point.z);
    item.rotation.y = stop.heading;

    // Local +x is the way the train runs in: the beam's face is the origin, the rest stands behind it (+x).
    const beam = new Mesh(new BoxGeometry(BEAM_DEPTH, BEAM_HEIGHT, BEAM_WIDTH), beamMaterial);
    beam.name = 'beam';
    beam.position.set(BEAM_DEPTH / 2, BEAM_CENTRE, 0);
    beam.castShadow = true;
    beam.receiveShadow = true;

    const frame = new Group();
    frame.name = 'frame';
    for (const side of [STRUT_SPREAD / 2, -STRUT_SPREAD / 2]) {
      const strut = new Mesh(new BoxGeometry(STRUT_DEPTH, STRUT_HEIGHT, STRUT_WIDTH), frameMaterial);
      strut.position.set(BEAM_DEPTH + STRUT_SETBACK / 2, BEAM_CENTRE - BEAM_HEIGHT / 2, side);
      strut.rotation.z = -STRUT_RAKE;
      strut.castShadow = true;
      strut.receiveShadow = true;
      frame.add(strut);
    }
    item.add(beam, frame);
    group.add(item);
  }
  return group;
}
