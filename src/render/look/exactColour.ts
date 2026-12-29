/**
 * A mark whose colour is its message (the gold stopping marks) keeps that colour in the real look. The `full` drawing
 * tone maps the whole picture, so instead of skipping the tone mapping the mark is given the light that comes out of
 * it as the colour wanted. In `plain` nothing changes.
 */
import { Color, type Material, type WebGLProgramParametersWithUniforms } from 'three';

/** The exposure the mark's colour is divided by; 0 means the flat look, where the material draws as it always did. */
const exposure = { value: 0 };

export function setExactExposure(value: number): void {
  exposure.value = value;
}

// three's filmic curve (ACESFilmic), as its shader has it: input matrix, fit, output matrix.
const INTO = [0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777];
const OUT = [1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602];
const times = (m: readonly number[], v: readonly number[]): number[] => [0, 1, 2].map((i) => [0, 1, 2].reduce((sum, j) => sum + (m[3 * i + j] ?? 0) * (v[j] ?? 0), 0));

/** What the tone mapping makes of the linear light `colour` at exposure 1. */
export function toneMapped(colour: readonly number[]): number[] {
  const fitted = times(INTO, colour.map((x) => x / 0.6)).map((x) => (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081));
  return times(OUT, fitted).map((x) => Math.min(1, Math.max(0, x)));
}

/** The linear light that the tone mapping, at exposure 1, turns into `hex` (as near as it can). */
export function beforeToneMapping(hex: number): Color {
  const wanted = new Color(hex).toArray();
  let light = [...wanted];
  for (let step = 0; step < 400; step++) {
    const got = toneMapped(light);
    light = light.map((value, i) => Math.min(20, Math.max(1e-5, value * (((wanted[i] ?? 0) + 1e-3) / ((got[i] ?? 0) + 1e-3)) ** 0.3)));
  }
  return new Color().fromArray(light);
}

/** Makes `material` come out as `hex` in the real look, whatever the light. */
export function keepColour(material: Material, hex: number): void {
  const light = beforeToneMapping(hex);
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.exactExposure = exposure;
    shader.uniforms.exactLight = { value: light };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float exactExposure; uniform vec3 exactLight;')
      .replace('#include <opaque_fragment>', 'if (exactExposure > 0.0) outgoingLight = exactLight / exactExposure;\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = () => 'exact-colour';
}

/**
 * Deep paint comes out of the filmic curve purer than it went in, and a green engine turns into green grass. In the
 * real look the paint is greyed and darkened a little first, which brings it back near its flat colour, still lit.
 */
export function keepPaint(material: Material): void {
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.exactExposure = exposure;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float exactExposure;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nif (exactExposure > 0.0) diffuseColor.rgb = 0.9 * mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), 0.15);');
  };
  material.customProgramCacheKey = () => 'kept-paint';
}

/** How much of its light a room surface keeps, per channel: all of it in `plain` and by day. */
const roomShade = { value: new Color(1, 1, 1) };

/**
 * The real look's night exposure is set for the table, and on the room it turns dim walls pale. These are the shares,
 * by day, dusk and night, that bring the walls and floor back near what `plain` shows, moonlit blue included.
 */
const ROOM_SHADE = [new Color(1, 1, 1), new Color(0.7, 0.71, 0.74), new Color(0.4, 0.44, 0.53)] as const;

export function roomShadeAt(position: number): Color {
  const p = Math.min(2, Math.max(0, position));
  const [day, dusk, night] = ROOM_SHADE;
  return p <= 1 ? day.clone().lerp(dusk, p) : dusk.clone().lerp(night, p - 1);
}

export function setRoomShade(value: Color | null): void {
  if (value) roomShade.value.copy(value);
  else roomShade.value.setScalar(1);
}

export function shadeRoom(material: Material): void {
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.roomShade = roomShade;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 roomShade;')
      .replace('#include <opaque_fragment>', 'outgoingLight *= roomShade;\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = () => 'room-shade';
}
