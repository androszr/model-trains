/**
 * The three-sided material: a photographed surface laid from three sides by position, so it works on boxes and
 * swept track alike with no unwrapping. The picture gives grain only: it is divided by its own average colour and
 * multiplied by the material's palette colour. Until the pictures are in, the flat colour shows.
 */
import { MeshStandardMaterial, type Texture, Vector3, type WebGLProgramParametersWithUniforms } from 'three';

/** One photographed surface: its two pictures and what is known about them once they arrive. */
export interface Surface {
  colour: Texture;
  /** `null` where the bumps were cut: the recipe's `bump` is then 0 and nothing reads them. */
  bumps: Texture | null;
  /** The colour picture's average, in linear light; shared by every material that wears it. */
  average: { value: Vector3 };
  /** 1 once both pictures are in. */
  ready: { value: number };
}

/** How a surface is laid on one stuff. */
export interface Lay {
  /**
   * From where the picture is measured. `world`: the table's centre, which growing the table on both sides does not
   * move (grass, ballast). `local`: the thing's own corner of space, so courses of brick follow a turned house.
   */
  from: 'world' | 'local';
  /** World units one picture covers. */
  scale: number;
  /** How strong the bumps are; 0 is flat. */
  bump: number;
  /** 0 keeps the picture's colour variation, 1 only its light and dark. */
  tint: number;
  /** 0 to 1: how much a second, larger copy is mixed in to hide the repeat. */
  mix: number;
  /**
   * The palette colour times this, so that under the room light and its tone mapping the stuff comes out near the
   * flat look's colour, and the see-through guides over it keep theirs.
   */
  gain: readonly [number, number, number];
}

export class BoxSurfaceMaterial extends MeshStandardMaterial {
  surface: Surface | null = null;
  lay: Lay = { from: 'local', scale: 1, bump: 0, tint: 0, mix: 0, gain: [1, 1, 1] };

  override onBeforeCompile(shader: WebGLProgramParametersWithUniforms): void {
    const surface = this.surface;
    if (!surface) return;
    const { from, scale, bump, tint, mix, gain } = this.lay;
    Object.assign(shader.uniforms, {
      lookColour: { value: surface.colour },
      lookBumps: { value: surface.bumps ?? surface.colour },
      lookAverage: surface.average,
      lookReady: surface.ready,
      lookScale: { value: scale },
      lookBump: { value: bump },
      lookTint: { value: tint },
      lookMix: { value: mix },
      lookGain: { value: new Vector3(...gain) },
    });
    const world = from === 'world';
    // In a crowd one shape stands in many places, stretched to size: the picture is measured on the stretched
    // thing itself, wherever it stands, and its bumps are turned as it is.
    const own = `#ifdef USE_INSTANCING
          vec3 lookSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          lookAt3 = transformed * lookSize; lookNormal = objectNormal / lookSize;
          lookTurn3 = normalMatrix * mat3(instanceMatrix[0].xyz / lookSize.x, instanceMatrix[1].xyz / lookSize.y, instanceMatrix[2].xyz / lookSize.z);
        #else
          lookAt3 = transformed; lookNormal = objectNormal; lookTurn3 = normalMatrix;
        #endif`;
    const varyings = `varying vec3 lookAt3; varying vec3 lookNormal;${world ? '' : ' varying mat3 lookTurn3;'}`;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${varyings}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        ${world ? 'lookAt3 = (modelMatrix * vec4(transformed, 1.0)).xyz; lookNormal = mat3(modelMatrix) * objectNormal;' : own}`,
      );
    // Bumps are turned into view space by the same matrix the position was measured in.
    const toView = world ? 'mat3(viewMatrix)' : 'lookTurn3';
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        ${varyings}
        uniform sampler2D lookColour; uniform sampler2D lookBumps;
        uniform vec3 lookAverage; uniform vec3 lookGain;
        uniform float lookReady; uniform float lookScale; uniform float lookBump; uniform float lookTint; uniform float lookMix;`,
      )
      .replace(
        '#include <map_fragment>',
        `vec3 lookSide = abs(normalize(lookNormal));
        vec3 lookRight = vec3(1.0, 0.0, 0.0); vec3 lookUp = vec3(0.0, 1.0, 0.0); vec2 lookUv = lookAt3.xy;
        if (lookSide.y > 0.45) { lookUp = vec3(0.0, 0.0, -1.0); lookUv = lookAt3.xz * vec2(1.0, -1.0); }
        else if (lookSide.x > lookSide.z) { lookRight = vec3(0.0, 0.0, 1.0); lookUv = lookAt3.zy; }
        lookUv /= lookScale;
        diffuseColor.rgb *= lookGain;
        vec3 lookPicture = texture2D(lookColour, lookUv).rgb;
        if (lookMix > 0.0) lookPicture = mix(lookPicture, texture2D(lookColour, lookUv * 0.37 + 0.3).rgb, lookMix);
        if (lookReady > 0.5) {
          vec3 lookWeights = vec3(0.3, 0.6, 0.1);
          float lookLight = dot(lookPicture, lookWeights) / dot(lookAverage, lookWeights);
          diffuseColor.rgb *= mix(lookPicture / max(lookAverage, vec3(0.001)), vec3(lookLight), lookTint);
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `if (lookReady > 0.5 && lookBump > 0.0) {
          vec3 lookGrain = texture2D(lookBumps, lookUv).xyz * 2.0 - 1.0;
          mat3 lookTurn = ${toView};
          normal = normalize(normal + lookBump * (lookGrain.x * normalize(lookTurn * lookRight) + lookGrain.y * normalize(lookTurn * lookUp)));
        }`,
      );
  }

  override customProgramCacheKey(): string {
    return `box-surface-${this.lay.from}`;
  }

  override copy(source: MeshStandardMaterial): this {
    super.copy(source);
    if (source instanceof BoxSurfaceMaterial) {
      this.surface = source.surface;
      this.lay = source.lay;
    }
    return this;
  }
}
