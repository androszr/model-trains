import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { makeLayout, must } from '../track/testLayouts';
import { abovePlatform, BUBBLE_HEIGHT, screenPoint } from './screenPoint';

const RECT = { left: 40, top: 70, width: 800, height: 600 };

function camera(): PerspectiveCamera {
  const made = new PerspectiveCamera(45, RECT.width / RECT.height, 0.05, 200);
  made.position.set(0, 10, 10);
  made.lookAt(0, 0, 0);
  made.updateMatrixWorld();
  return made;
}

describe('screenPoint', () => {
  it('puts the point looked at in the middle of the picture', () => {
    const at = must(screenPoint({ x: 0, y: 0, z: 0 }, camera(), RECT));
    expect(at.x).toBeCloseTo(440, 6);
    expect(at.y).toBeCloseTo(370, 6);
  });

  it('is null behind the camera', () => {
    expect(screenPoint({ x: 0, y: 30, z: 30 }, camera(), RECT)).toBeNull();
  });
});

describe('abovePlatform', () => {
  it('is over the middle platform square', () => {
    const pieces = [1, 2, 3].map((col) => ({ id: `s-${col}`, kind: 'straight' as const, col, row: 1, rotation: 0 as const }));
    const station = { id: 'a', kind: 'station' as const, name: 'A', side: 'S' as const, pieceIds: pieces.map((p) => p.id) };
    expect(abovePlatform(makeLayout(pieces, 6, 4, [], [station]), station)).toEqual({ x: 2.5, y: BUBBLE_HEIGHT, z: 2.5 });
    expect(abovePlatform(makeLayout([], 6, 4), station)).toBeNull();
  });
});
