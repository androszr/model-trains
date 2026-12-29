import { type Group, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { PRIZES } from '../drive/prizes';
import { buildCoaches } from './coaches';
import { buildLocomotive } from './locomotive';
import { PALETTE } from './palette';
import { ENGINE_COLOURS, paintTrain, WAGON_COLOURS } from './trainPaint';
import { buildWagons, setConsistLength, showLoad } from './wagons';

const colourOf = (root: Object3D, name: string): number => {
  const mesh = root.getObjectByName(name);
  if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial)) throw new Error(`no ${name}`);
  return mesh.material.color.getHex();
};
const train = (): [Group, Group, Group] => [buildLocomotive(), buildWagons(8), buildCoaches(2)];

describe('paintTrain', () => {
  it('has a colour for every colour prize', () => {
    for (const prize of PRIZES) {
      if (prize.kind === 'table') continue;
      expect((prize.kind === 'engine' ? ENGINE_COLOURS : WAGON_COLOURS)[prize.colour ?? ''], prize.id).toEqual(expect.any(Number));
    }
  });

  it('paints the engine, wagons and coaches, and puts their own colours back', () => {
    const [loco, wagons, coaches] = train();
    for (const root of [loco, wagons, coaches]) paintTrain(root, ENGINE_COLOURS.blue ?? 0, WAGON_COLOURS.yellow ?? 0);
    expect(colourOf(loco, 'boiler')).toBe(PALETTE.engineBlue);
    expect(colourOf(loco, 'cab')).toBe(PALETTE.engineBlue);
    expect(colourOf(wagons, 'floor')).toBe(PALETTE.wagonYellow);
    expect(colourOf(coaches, 'floor')).toBe(PALETTE.wagonYellow);
    expect(colourOf(coaches, 'roof')).toBe(PALETTE.coachRoof);
    for (const root of [loco, wagons, coaches]) paintTrain(root, null, null);
    expect(colourOf(loco, 'boiler')).toBe(PALETTE.locoBody);
    expect(colourOf(loco, 'cab')).toBe(PALETTE.locoCab);
    expect(colourOf(wagons, 'floor')).toBe(PALETTE.wagonBody);
    expect(colourOf(coaches, 'floor')).toBe(PALETTE.coachBody);
  });

  it('paints a body put on later, and leaves the load its colour', () => {
    const wagons = buildWagons(8);
    setConsistLength(wagons, 1);
    paintTrain(wagons, null, PALETTE.wagonGreen);
    setConsistLength(wagons, 4);
    expect(colourOf(wagons, 'tank')).toBe(PALETTE.wagonGreen);
    showLoad(wagons, { kind: 'crates', units: 3 });
    expect(colourOf(wagons, 'crate-1')).toBe(PALETTE.crate);
    expect(colourOf(wagons, 'load-bed')).toBe(PALETTE.wagonGreen);
  });
});
