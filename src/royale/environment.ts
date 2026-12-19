import * as T from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";

// Probes include the reflected sky and ground. The key supplies the direct,
// shadowed light. Keep a little diffuse fill for foliage and the animal coats.
export const probes = [
  { file: "alps", intensity: 1.17, hemisphere: 0.34, fill: 0.58 },
  { file: "mondello", intensity: 0.77, hemisphere: 0.32, fill: 0.5 },
  { file: "frost", intensity: 0.46, hemisphere: 0.46, fill: 0.65 },
  { file: "mesa", intensity: 0.35, hemisphere: 0.32, fill: 0.48 },
  { file: "sakura", intensity: 0.38, hemisphere: 0.32, fill: 0.56 },
  { file: "moon", intensity: 0.72, hemisphere: 0.58, fill: 0.71 },
];

export async function lightArena(
  scene: T.Scene,
  region: number,
  renderer: T.WebGLRenderer,
  isCurrent = () => true,
) {
  if (
    !renderer.extensions.has("EXT_color_buffer_float") &&
    !renderer.extensions.has("EXT_color_buffer_half_float")
  )
    return;

  const { file, intensity, hemisphere, fill } = probes[region];
  const url = `/royale/lighting/${file}.hdr`;
  let sky: T.DataTexture;
  try {
    sky = await new HDRLoader().loadAsync(url);
  } catch (error) {
    // Keep the full-strength analytic lights on a failed asset request.
    console.warn(`Missing light probe ${url}`, error);
    return;
  }
  if (!isCurrent()) {
    sky.dispose();
    return;
  }

  sky.mapping = T.EquirectangularReflectionMapping;
  sky.wrapS = T.RepeatWrapping;
  sky.name = file;
  scene.environment = sky;
  scene.environmentIntensity = intensity;
  for (const light of scene.children) {
    if (light instanceof T.HemisphereLight) light.intensity *= hemisphere;
    if (!(light instanceof T.DirectionalLight)) continue;
    if (!light.castShadow) light.intensity *= fill;
    else if (file !== "moon") {
      // The four source panoramas put the sun/moon at longitude +36°.
      // Three samples the map with the inverse of the scene rotation.
      scene.environmentRotation.y =
        Math.PI / 5 - Math.atan2(light.position.z, light.position.x);
    }
  }
}
