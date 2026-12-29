/**
 * What keeps a picture from stopping while a shader is made (plan `goals/2026-12-24-little-towns/plans/48-smooth-play.md`).
 * `three` makes one program for every number of lamps in the scene, and throws a program away with its last wearer.
 * So the lamps always come to the same number (dark ones make it up), a program once made is kept for the renderer's
 * life, and a dark lamp is skipped on each dot, so the ones that make up the number cost next to nothing and add exactly
 * nothing to the picture.
 */
import { Group, PointLight, type Scene, ShaderChunk, SpotLight, type WebGLRenderer } from 'three';
import { PALETTE } from '../palette';

/** Station lamps come in steps of this many: eight stations' worth before the number changes. */
export const LAMP_STEP = 16;
/** The engine's two headlamp beams. */
export const BEAM_STEP = 2;
export const BALLAST_NAME = 'lamp-ballast';

const skipped = 'if ( directLight.visible ) RE_Direct(';

/** The point and spot lamp loops light a dot only when the lamp gives it any light. */
export function skipDarkLamps(): void {
  const chunk = ShaderChunk.lights_fragment_begin;
  if (chunk.includes(skipped)) return;
  const from = chunk.indexOf('#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )');
  const to = chunk.indexOf('#if ( NUM_SUN_LIGHTS > 0 ) && defined( RE_Direct )');
  // A newer `three` that words its loops otherwise draws as it always did.
  if (from < 0 || to < from) return;
  ShaderChunk.lights_fragment_begin = chunk.slice(0, from) + chunk.slice(from, to).replaceAll('RE_Direct( directLight,', `${skipped} directLight,`) + chunk.slice(to);
}

export interface LampBallast {
  /** Makes the lamps shown come to a whole step; call before a picture or a compile. */
  balance(): void;
}

const stepped = (count: number, step: number): number => Math.max(1, Math.ceil(count / step)) * step;

export function createLampBallast(scene: Scene): LampBallast {
  const ballast = new Group();
  ballast.name = BALLAST_NAME;
  scene.add(ballast);
  const points: PointLight[] = [];
  const spots: SpotLight[] = [];
  /** Shows as many dark lamps as make `count` real ones up to `step`, making any still missing. */
  const fill = <T extends PointLight | SpotLight>(pool: T[], count: number, step: number, make: () => T): void => {
    const wanted = stepped(count, step) - count;
    while (pool.length < wanted) {
      const lamp = make();
      // Far below the table: it gives no light, and nothing stands where it is.
      lamp.position.y = -100;
      pool.push(lamp);
      ballast.add(lamp);
    }
    pool.forEach((lamp, i) => (lamp.visible = i < wanted));
  };
  return {
    balance() {
      let point = 0;
      let spot = 0;
      ballast.visible = false;
      scene.traverseVisible((object) => {
        if (object instanceof PointLight) point += 1;
        else if (object instanceof SpotLight) spot += 1;
      });
      ballast.visible = true;
      fill(points, point, LAMP_STEP, () => new PointLight(PALETTE.lampGlow, 0, 1));
      fill(spots, spot, BEAM_STEP, () => new SpotLight(PALETTE.lampGlow, 0, 1));
    },
  };
}

const kept = new WeakSet<object>();

/** Holds on to every program the renderer has made, so none is made again when it is next worn. */
export function keepShaders(renderer: Pick<WebGLRenderer, 'info'>): void {
  for (const program of renderer.info.programs ?? []) {
    if (kept.has(program)) continue;
    kept.add(program);
    program.usedTimes += 1;
  }
}
