import { groves } from "./groves";
import { addEquipment } from "./moon/surface";
import { landscapeLight } from "./valley/terrain";
import * as THREE from "three";
import { makeSky } from "./moon/sky";
import { makeRegolith } from "./moon/regolith";
import { makeOutpost } from "./moon/outpost";

export function makeMoon(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  radius: number,
) {
  let seed = 72631;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const sun = new THREE.DirectionalLight(0xfff0d7, 4.21);
  sun.position.set(-61, 48, 29);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const earthshine = new THREE.DirectionalLight(0x82c7ff, 1.21);
  earthshine.position.set(-1, 2, -5);
  scene.add(
    sun,
    sun.target,
    earthshine,
    new THREE.HemisphereLight(0xb9c4ff, 0xd3c2cb, 1.02),
  );
  scene.fog = new THREE.FogExp2(0x151838, 0.0028);
  const follow = landscapeLight(sun, radius, scene.fog);
  const loader = new THREE.TextureLoader().setPath("/royale/moon/");
  const sidereal = makeSky(scene, loader);
  addEquipment(scene, groves(5));
  const updateDebris = makeRegolith(scene, loader, radius, random);
  const animate = makeOutpost(scene, radius, random);
  return {
    update(time: number, _dt: number, focus: THREE.Vector3) {
      follow(focus);
      updateDebris(focus);
      sidereal.value = time;
      animate(time);
    },
  };
}
