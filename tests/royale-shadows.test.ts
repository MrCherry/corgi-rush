import { expect, it, vi } from "bun:test";
import {
  Bone,
  DirectionalLight,
  FogExp2,
  Group,
  Scene,
  ShaderChunk,
  Vector3,
  WebGLRenderTarget,
} from "three";
import { landscapeLight } from "../src/royale/valley/terrain";
import { SunShadows } from "../src/royale/sun-shadows";
import { pawShadow } from "../src/royale/props";

it.each([2048, 3072, 4096])(
  "anchors the sun to whole texels while running onto a roof at %i",
  (size) => {
    const key = new DirectionalLight();
    key.position.set(-32, 28, -23);
    const { shadow } = key;
    shadow.mapSize.set(size, size);
    const follow = landscapeLight(key, 192, new FogExp2());
    key.updateMatrixWorld();
    const fixed = new Vector3(72, 12, 16);
    function sample(at: Vector3) {
      follow(at);
      shadow.updateMatrices(key);
      return fixed.clone().applyMatrix4(shadow.matrix).multiplyScalar(size);
    }
    const from = sample(fixed);
    const delta = sample(new Vector3(69.77, 21.63, 23.88)).sub(from);
    for (const axis of [delta.x, delta.y])
      expect(axis).toBeCloseTo(Math.round(axis), 7);
    expect(delta.z).toBeCloseTo(0);
    const { camera } = shadow;
    const texel = (camera.right - camera.left) / size;
    expect(-shadow.bias * (camera.far - camera.near)).toBeLessThan(texel / 2);
    expect(shadow.normalBias).toBeLessThan(texel);
    follow(new Vector3(90, 90, 0));
    expect(camera.left).toBeLessThan(-192);
    expect(camera.right).toBeGreaterThan(192);
  },
);

it("releases the previous shadow buffer on a quality or arena change", () => {
  const scene = new Scene();
  const key = new DirectionalLight();
  key.castShadow = true;
  scene.add(key);
  const sun = new SunShadows();
  expect(ShaderChunk.shadowmap_pars_fragment).toContain("gap * shadowRadius");
  sun.configure(scene, 2, 2048);
  expect(key.shadow.mapSize.x).toBe(2048);
  const map = (key.shadow.map = new WebGLRenderTarget(2048, 2048));
  const dispose = vi.fn();
  map.addEventListener("dispose", dispose);
  sun.configure(scene, 2, 8192);
  expect(map.width).toBe(key.shadow.mapSize.x);
  expect(map.height).toBe(4096);
  sun.configure(scene, 2, 8192);
  expect(dispose).toHaveBeenCalledTimes(1);
  sun.configure(new Scene(), 1, 8192);
  expect(dispose).toHaveBeenCalledTimes(2);
  expect(key.shadow.map).toBeNull();
});

it("keeps all four pads on a tilted surface and fades the lifted paw independently", () => {
  const rig = new Group();
  rig.position.set(47.8, 3.2, -13.1);
  rig.rotation.set(0.27, 0.62, -0.07);
  const contact = pawShadow(1.37, 2.24, 0.094);
  const feet = Array.from({ length: 4 }, (_, i) => {
    const bone = new Bone();
    bone.position.set(i % 2 ? 0.23 : -0.23, 0.094, i < 2 ? 0.47 : -0.47);
    return bone;
  });
  rig.add(contact.mesh, ...feet);
  contact.update(feet);
  const { pads, opacity, detail } = contact.mesh.material.uniforms;
  for (const [i, pad] of pads.value.entries()) {
    expect(pad.x * 1.37).toBeCloseTo(feet[i].position.x);
    expect(pad.y).toBeCloseTo(0);
    expect(pad.z * 2.24).toBeCloseTo(feet[i].position.z + 0.04);
  }
  feet[2].position.y += 0.13;
  contact.update(feet, 0.8, 0.7);
  expect(pads.value[2].y).toBeCloseTo(0.13);
  expect(pads.value[0].y).toBeCloseTo(0);
  expect(opacity.value).toBe(0.8);
  expect(detail.value).toBe(0.7);
});
