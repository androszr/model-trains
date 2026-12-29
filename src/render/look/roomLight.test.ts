import { NoBlending, type WebGLRenderer } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { dropRoomLight, keptRoomLight, type RoomLight, type RoomLights, withAdding } from './roomLight';

/** A renderer whose context was left with `enabled` blending onto `dst`, and what was done to it, in order. */
function fake(enabled: boolean, dst: number) {
  const done: string[] = [];
  const left = { enabled, dst };
  const gl = {
    BLEND: 3042,
    BLEND_SRC_RGB: 32969,
    BLEND_DST_RGB: 32968,
    BLEND_SRC_ALPHA: 32971,
    BLEND_DST_ALPHA: 32970,
    SRC_ALPHA: 770,
    ONE: 1,
    isEnabled: () => left.enabled,
    getParameter: (name: number) => (name === 32968 ? left.dst : 0),
    enable: () => done.push('on'),
    disable: () => done.push('off'),
    blendFuncSeparate: (...funcs: number[]) => done.push(funcs.join(',')),
  };
  const renderer = { getContext: () => gl, state: { setBlending: (blending: number) => done.push(blending === NoBlending ? 'told off' : 'told') } } as unknown as WebGLRenderer;
  const light = (): RoomLight => ({ texture: {} as RoomLight['texture'], dispose: vi.fn() });
  const lights: RoomLights = { plain: light(), added: light() };
  const build = vi.fn(() => lights);
  return { renderer, build, lights, done, left };
}

describe("the room's light kept with a renderer", () => {
  it('makes both at the first start and none at a later one', () => {
    const { renderer, build, lights, left } = fake(false, 1);
    expect(keptRoomLight(renderer, build)).toBe(lights.plain);
    left.enabled = true;
    expect(keptRoomLight(renderer, build)).toBe(lights.added);
    left.dst = 771;
    expect(keptRoomLight(renderer, build)).toBe(lights.plain);
    expect(build).toHaveBeenCalledOnce();
    dropRoomLight(renderer);
    expect(lights.plain.dispose).toHaveBeenCalledOnce();
    expect(lights.added.dispose).toHaveBeenCalledOnce();
  });

  it('draws the added one with the context adding, and leaves it as it was', () => {
    const { renderer, done } = fake(false, 1);
    withAdding(renderer, () => done.push('made'));
    expect(done).toEqual(['told off', 'on', '770,1,1,1', 'made', '0,1,0,0', 'off']);
  });
});
