import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { bridgeDeckIds, roadBridgeDeckIds } from '../track/bridges';
import { ROAD_BRIDGE_DECK_WIDTH } from '../track/constants';
import { bridgeParts } from '../track/geometry';
import type { Layout } from '../track/types';
import { PALETTE } from './palette';

/**
 * The bridges of `layout`: for every raised straight that stands over another piece in `context` (the
 * layout the whole railway is judged in; a ghost passes the stroke's result so a drag across a line
 * previews a bridge), a `bridge:<id>` group of a deck slab, two low side walls and two stone end walls.
 * Every position comes from `bridgeParts`. `layer` `'road'` draws the road's decks (group `road-bridges`, wider, for the
 * pavements). The group is always returned, empty when there is none.
 */
export function buildBridges(layout: Layout, context: Layout = layout, layer: 'track' | 'road' = 'track'): Group {
  const group = new Group();
  const road = layer === 'road';
  group.name = road ? 'road-bridges' : 'bridges';
  const decks = road ? roadBridgeDeckIds(context) : bridgeDeckIds(context);
  const pieces = road ? (Array.isArray(layout.road) ? layout.road : []) : layout.pieces;
  const stone = new MeshStandardMaterial({ color: PALETTE.bridgeStone, roughness: 1 });
  const slab = new MeshStandardMaterial({ color: PALETTE.bridgeDeck, roughness: 1 });
  for (const piece of pieces) {
    if (!decks.has(piece.id)) continue;
    const parts = road ? bridgeParts(piece, ROAD_BRIDGE_DECK_WIDTH) : bridgeParts(piece);
    if (!parts) continue;
    const bridge = new Group();
    bridge.name = `bridge:${piece.id}`;
    for (const part of parts) {
      const mesh = new Mesh(new BoxGeometry(part.length, part.height, part.width), part.part === 'deck' ? slab : stone);
      mesh.name = part.part;
      mesh.position.set(part.x, part.y, part.z);
      mesh.rotation.y = part.angle;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      bridge.add(mesh);
    }
    group.add(bridge);
  }
  return group;
}
