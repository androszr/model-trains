import { Box3, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { goodsRun, sampleLayout } from '../layouts/sample';
import { walkMainRoute } from '../track/mainRoute';
import { routeStart } from '../track/route';
import { stationCells, stationsOf } from '../track/stations';
import { must } from '../track/testLayouts';
import { buildFlag, FLAG, flagSpot, placeFlag } from './flag';
import { PALETTE } from './palette';

const main = walkMainRoute(sampleLayout, must(routeStart(sampleLayout)));

describe('buildFlag', () => {
  it('stands a pole with a pennant at the top, put away until there is somewhere to go', () => {
    const flag = buildFlag();
    expect(flag.visible).toBe(false);
    expect(flag.getObjectByName('pole')).toBeDefined();
    const cloth = flag.getObjectByName('pennant') as Mesh;
    expect((cloth.material as MeshStandardMaterial).color.getHex()).toBe(PALETTE.stopBoard);
    const box = new Box3().setFromObject(flag);
    expect(box.max.y).toBeGreaterThan(FLAG.pole);
    expect(box.getSize(new Vector3()).x).toBeGreaterThan(FLAG.length * 0.9);
  });
});

describe('flagSpot', () => {
  it('is on the platform side of the stop mark of the asked station', () => {
    const spot = must(flagSpot(sampleLayout, main, goodsRun.yardId));
    const yard = must(stationsOf(sampleLayout).find((s) => s.id === goodsRun.yardId));
    const cells = stationCells(sampleLayout, yard);
    const platformCols = cells.map((c) => c.col);
    expect(spot.x).toBeGreaterThan(Math.min(...platformCols));
    expect(spot.x).toBeLessThan(Math.max(...platformCols) + 1);
    const flag = buildFlag();
    placeFlag(flag, spot);
    expect([flag.position.x, flag.position.z, flag.rotation.y]).toEqual([spot.x, spot.z, spot.heading]);
  });

  it('is nowhere for a station the train never reaches', () => {
    expect(flagSpot(sampleLayout, main, 'station-99')).toBeNull();
  });
});
