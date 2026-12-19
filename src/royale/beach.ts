import { landscapeLight } from "./valley/terrain";
import * as THREE from "three";
import { makeResort } from "./beach/resort";
import { makeCoast } from "./beach/coast";
import { buildHarbour } from "./beach/harbour";
import { plantCoast } from "./beach/gardens";
import { groves } from "./groves";

function lightBay(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  radius: number,
) {
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.03;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  scene.fog = new THREE.FogExp2(0xb6d5e0, 0.00385);
  const sunlight = new THREE.DirectionalLight(0xffedcf, 4.65);
  sunlight.position.set(21, 33, 57);
  sunlight.castShadow = true;
  sunlight.shadow.mapSize.set(2048, 2048);
  const follow = landscapeLight(sunlight, radius, scene.fog, 0.39);
  const fill = new THREE.DirectionalLight(0xc0e2ff, 0.71);
  fill.position.set(-2, 1.6, -3);
  scene.add(
    sunlight,
    sunlight.target,
    fill,
    new THREE.HemisphereLight(0xb1deff, 0xf6c999, 1.22),
  );
  return { follow, sun: sunlight.position };
}

export function makeBeach(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  radius: number,
) {
  let seed = 74257;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const { follow, sun } = lightBay(scene, renderer, radius);
  const boats = Array.from({ length: 4 }, () => new THREE.Vector3());
  const sea = makeCoast(scene, radius, boats, sun, random);
  const rotateLens = buildHarbour(scene, radius);
  const resort = makeResort(scene, radius, random, boats);
  const breeze = plantCoast(scene, [...groves(1), ...resort.palms], random);
  return {
    update(time: number, _dt: number, focus: THREE.Vector3) {
      follow(focus);
      sea(time, focus);
      rotateLens(time);
      breeze(time, focus);
      resort.animate(time);
    },
  };
}
