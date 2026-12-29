/**
 * Draws the picture for each rung: `plain` as it always was, `laptop` with the room light, tone mapping and a shadow
 * camera fitted to the view, and `full` the same with a sharper shadow. All three draw straight to the canvas.
 * `full`'s soft dark corners were cut: they took the graphics chip past its mark (8 to 10 ms against 7), at half and
 * at a quarter of the size too. It also watches the frames and steps down.
 */
import {
  ACESFilmicToneMapping,
  type DirectionalLight,
  NoToneMapping,
  type PerspectiveCamera,
  type Scene,
  type WebGLRenderer,
} from 'three';
import type { LightLook } from '../daylight';
import { fitSun } from '../lights';
import { roomShadeAt, setExactExposure, setRoomShade } from './exactColour';
import { lightGuides } from './guide';
import { buildRoomLight, type RoomLight } from './roomLight';
import { createFrameWatch, type LookChoice, rememberRung, type Rung, watchFrames } from './rungs';
import { fitShadow } from './shadowFit';
import { restuff, useRung } from './stuff';

const SHADOW_MAP: Record<Rung, number> = { plain: 2048, laptop: 1024, full: 4096 };
/** The soft shadow's blur, in shadow pixels. */
const SHADOW_BLUR = 2.4;

export interface Look {
  /** The rung in use now. */
  readonly rung: Rung;
  /** Which lights `applyDaylight` should set. */
  readonly lights: LightLook;
  /**
   * Counts the frame; returns true when the rung has just stepped down or the context has come back, so the lights
   * need setting again.
   * `visible` is whether the page is shown.
   */
  watch(dt: number, visible: boolean): boolean;
  /** Draws one picture. Nothing is drawn while the rung's materials are still being made ready. */
  render(size: { width: number; depth: number }, daylight: number): void;
  dispose(): void;
}

export function createLook(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, sun: DirectionalLight, choice: LookChoice): Look {
  let rung = choice.rung;
  let watch = createFrameWatch(rung);
  let room: RoomLight | null = null;
  let compiled = rung === 'plain';
  let compiling = false;
  let gone = false;
  const canvas = renderer.domElement;

  /** Puts the renderer, the light and the materials in the rung `next`, or the next one down it can draw. */
  const dress = (next: Rung): void => {
    rung = next;
    useRung(rung);
    if (rung !== 'plain' && !room) {
      try {
        room = buildRoomLight(renderer);
      } catch {
        rung = 'plain';
        useRung(rung);
      }
    }
    scene.environment = rung === 'plain' ? null : (room?.texture ?? null);
    scene.environmentRotation.y = 1.2;
    renderer.toneMapping = rung === 'plain' ? NoToneMapping : ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;
    if (sun.shadow.mapSize.x !== SHADOW_MAP[rung]) {
      sun.shadow.mapSize.set(SHADOW_MAP[rung], SHADOW_MAP[rung]);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    sun.shadow.radius = rung === 'plain' ? 1 : SHADOW_BLUR;
    sun.shadow.bias = rung === 'plain' ? -0.0005 : -0.0002;
    sun.shadow.normalBias = rung === 'plain' ? 0.02 : 0.008;
  };

  // The size of the table last drawn: what `plain`'s shadow camera goes back to covering.
  let table: { width: number; depth: number } | null = null;

  const compile = (): void => {
    compiling = true;
    const done = (): void => {
      compiling = false;
      compiled = true;
    };
    // A compile that fails still has to let the picture through: drawing compiles what is left.
    void renderer.compileAsync(scene, camera).then(done, done);
  };

  const stepDown = (next: Rung): void => {
    dress(next);
    rememberRung(rung);
    restuff(scene);
    if (rung === 'plain' && table) fitSun(sun, table);
    watch = createFrameWatch(rung);
    compiled = false;
  };

  // A graphics card that lost its memory once may again: draw the plainer way from then on.
  const onLost = (): void => {
    if (!gone && rung === 'full') stepDown('laptop');
  };

  // A context that comes back has lost what was painted into it: the room's light is made again, or the look is left
  // dark. `three` has its own state back by the time this runs.
  let relight = false;
  const onRestored = (): void => {
    if (gone || rung === 'plain') return;
    room?.dispose();
    room = null;
    dress(rung);
    if ((rung as Rung) === 'plain') {
      restuff(scene);
      rememberRung(rung);
      if (table) fitSun(sun, table);
    }
    watch = createFrameWatch(rung);
    compiling = false;
    compiled = false;
    relight = true;
  };

  // `plain` touches nothing: the renderer, the lights and the shadow stay as they were built.
  if (rung !== 'plain') {
    dress(rung);
    // Whatever was built for a rung that could not be drawn is moved to the one in use.
    if (rung !== choice.rung) restuff(scene);
    rememberRung(rung);
    watch = createFrameWatch(rung);
    compiled = (rung as Rung) === 'plain';
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
  } else useRung(rung);

  return {
    get rung() {
      return rung;
    },
    get lights() {
      return rung === 'plain' ? 'plain' : 'real';
    },
    watch(dt, visible) {
      if (relight) {
        relight = false;
        return true;
      }
      if (choice.pinned || compiling || !compiled) return false;
      watch = watchFrames(watch, dt, visible);
      if (watch.rung === rung) return false;
      stepDown(watch.rung);
      return true;
    },
    render(board, daylight) {
      table = board;
      if (!compiled) {
        if (!compiling) compile();
        return;
      }
      const exposure = (scene.userData.exposure as number | undefined) ?? 1;
      setExactExposure(rung === 'plain' ? 0 : exposure);
      setRoomShade(rung === 'plain' ? null : roomShadeAt(daylight));
      if (rung !== 'plain') {
        lightGuides(daylight);
        renderer.toneMappingExposure = exposure;
        fitShadow(sun, camera, board);
      }
      renderer.render(scene, camera);
    },
    dispose() {
      gone = true;
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      scene.environment = null;
      room?.dispose();
      room = null;
      // The same canvas and context serve the next app.
      renderer.toneMapping = NoToneMapping;
      renderer.toneMappingExposure = 1;
    },
  };
}
