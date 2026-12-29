/**
 * A guide is a thing drawn to say what would happen (a see-through piece, a square, a glow). Its colour is the
 * message, so the real look's tone mapping never touches it, and it wears a copy, never a shared stuff. The
 * see-through pieces and trees are lit things in the flat look; in the real one they are drawn unlit, in the colour
 * the flat look's light would give them from above, whatever the time of day.
 */
import { Color, type Material, type Mesh, MeshBasicMaterial, MeshStandardMaterial, type Object3D } from 'three';
import { daylightAt } from '../daylight';
import { currentRung, flatCopy } from './stuff';

/** What the flat look's sun and sky give a face that looks up, as a factor on its colour. Shared by every guide. */
const flatLight = { value: new Color(1, 1, 1) };

/** Sets the guides' light to the flat look's at `position` (0 day, 1 dusk, 2 night). */
export function lightGuides(position: number): void {
  const light = daylightAt(position);
  const sun = light.sun.color.clone().multiplyScalar(light.sun.intensity * Math.max(0, light.sun.direction.y));
  flatLight.value.copy(sun.add(light.sky.clone().multiplyScalar(light.skyIntensity))).multiplyScalar(1 / Math.PI);
}

function unlit(material: MeshStandardMaterial): MeshBasicMaterial {
  const basic = new MeshBasicMaterial({ color: material.color, map: material.map, side: material.side });
  // Metal keeps little of its own colour.
  basic.color.multiplyScalar(1 - 0.7 * material.metalness);
  basic.onBeforeCompile = (shader) => {
    shader.uniforms.flatLight = flatLight;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 flatLight;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= flatLight;');
  };
  basic.customProgramCacheKey = () => 'guide';
  return basic;
}

/** Gives every mesh under `root` materials of its own that keep their colour in every rung. */
export function asGuide(root: Object3D): void {
  const copies = new Map<Material, Material>();
  const own = (material: Material): Material => {
    let copy = copies.get(material);
    if (!copy) {
      const flat = flatCopy(material) ?? material;
      copy = currentRung() !== 'plain' && flat instanceof MeshStandardMaterial ? unlit(flat) : flat;
      copy.toneMapped = false;
      copies.set(material, copy);
    }
    return copy;
  };
  root.traverse((node) => {
    const drawn = node as Partial<Mesh>;
    if (drawn.material) drawn.material = Array.isArray(drawn.material) ? drawn.material.map(own) : own(drawn.material);
  });
}
