import { Box3, Mesh, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { VISITORS } from '../drive/visitor';
import { HOP_SECONDS } from './cheer';
import { buildVisitor, hopVisitor, VISITOR_MAX, VISITOR_NAME } from './visitor';

describe('visitor models', () => {
  it.each(VISITORS)('builds the %s inside the open wagon, without chance', (kind) => {
    const random = vi.spyOn(Math, 'random');
    const model = buildVisitor(kind);
    expect(model.name).toBe(VISITOR_NAME);
    expect(model.userData.visitor).toBe(kind);
    expect(model.children.filter((child) => child instanceof Mesh).length).toBeGreaterThan(3);
    model.updateMatrixWorld(true);
    const box = new Box3().setFromObject(model, true);
    const size = box.getSize(new Vector3());
    expect(size.x).toBeLessThanOrEqual(VISITOR_MAX.length);
    expect(size.y).toBeLessThanOrEqual(VISITOR_MAX.height);
    expect(size.z).toBeLessThanOrEqual(VISITOR_MAX.width);
    expect(box.min.y).toBeGreaterThanOrEqual(-0.01);
    // Tall enough to show over the wagon's walls.
    expect(box.max.y).toBeGreaterThan(0.15);
    // The mesh ids three.js hands out use chance; the model's shape does not.
    const again = buildVisitor(kind);
    expect(again.children.map((c) => c.position.toArray())).toEqual(model.children.map((c) => c.position.toArray()));
    random.mockRestore();
  });

  it('hops from the wagon to the platform and stays there', () => {
    const model = buildVisitor('rocket');
    const hop = hopVisitor(model, new Vector3(0, 0.1, 0), new Vector3(1, 0.05, 1));
    expect(model.position.toArray()).toEqual([0, 0.1, 0]);
    hop.place(HOP_SECONDS / 2);
    expect(model.position.y).toBeGreaterThan(0.4);
    hop.place(HOP_SECONDS * 3);
    expect(model.position.toArray()).toEqual([1, 0.05, 1]);
  });
});
