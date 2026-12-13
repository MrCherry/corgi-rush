import { regions } from "./regions";
import { landscapeLight } from "./valley/terrain";
import * as THREE from "three";
import { skyGLSL } from "./valley/sky";
import { makeMeadow } from "./valley/meadow";
import { makeFestival } from "./valley/festival";

function panorama(scene: THREE.Scene, loader: THREE.TextureLoader) {
  function photo(file: string) {
    const map = loader.load(file);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    return map;
  }

  const light = photo("light.webp");
  light.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = light;
  scene.environmentIntensity = 0.48;
  scene.environmentRotation.y = -Math.PI;

  // The Alps stay on the horizon as the player moves. Compress only the
  // elevation so the ridgeline remains visible from the chase camera.
  const wind = { value: 0 };
  const uniforms = {
    alps: { value: photo("alps.webp") },
    clouds: { value: photo("clouds.webp") },
    wind,
  };
  const backdrop = new THREE.Mesh(
    new THREE.SphereGeometry(1, 32, 16),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 ray;
        void main() {
          ray = position;
          vec4 clip = projectionMatrix * vec4(mat3(viewMatrix)*ray, 1.);
          gl_Position = clip.xyww;
        }`,
      fragmentShader: `
        varying vec3 ray;
        ${skyGLSL}
        void main() {
          gl_FragColor = vec4(ridgeLight(ray),1.);
          #include <colorspace_fragment>
        }`,
    }),
  );
  backdrop.frustumCulled = false;
  backdrop.renderOrder = 100;
  scene.add(backdrop);
  return uniforms;
}

export function makeValley(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  radius = regions[0].size,
) {
  let seed = 0x1833eb;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const sun = new THREE.DirectionalLight(0xffdfae, 4.65);
  sun.position.set(-32, 28, -23);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const fill = new THREE.DirectionalLight(0xfff6e8, 0.73);
  fill.position.set(1, 2, 4);
  scene.add(
    sun,
    sun.target,
    fill,
    new THREE.HemisphereLight(0xc6e8ff, 0xe6be94, 1.5),
  );
  const fog = (scene.fog = new THREE.FogExp2(0xb9dbef, 0.00405));
  const groundHaze = fog.color.clone();
  const airHaze = new THREE.Color().setRGB(0.317, 0.49, 0.596);
  const follow = landscapeLight(sun, radius, fog, 0.41);
  const loader = new THREE.TextureLoader().setPath("/royale/valley/");
  const lightFocus = new THREE.Vector3();
  const sky = panorama(scene, loader);
  const grass = makeMeadow(scene, loader, random, sky);
  const festival = makeFestival(scene, random);
  return {
    update(time: number, _dt: number, focus: THREE.Vector3) {
      // Keep local shadows tight when running along a high ridgeline.
      lightFocus.copy(focus);
      lightFocus.y = Math.max(0, focus.y - 10);
      follow(lightFocus);
      fog.color.lerpColors(
        groundHaze,
        airHaze,
        THREE.MathUtils.smoothstep(focus.y, 5, 68),
      );
      sky.wind.value = (time * 0.00039) % 1;
      grass(time, focus);
      festival(time);
    },
  };
}
