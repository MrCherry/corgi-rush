import { readFileSync } from "node:fs";
import * as T from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { afterEach, expect, it, vi } from "bun:test";
import { lightArena, probes } from "../src/royale/environment";
import { regions } from "../src/royale/regions";

afterEach(() => vi.restoreAllMocks());

const renderer = (supported: boolean) =>
  ({ extensions: { has: () => supported } }) as unknown as T.WebGLRenderer;

it.each(regions.map(({ name }, i) => [name, i] as const))(
  "ships real HDR lighting for %s with the direct source rolled off",
  (_name, i) => {
    const { file } = probes[i];
    const bytes = readFileSync("public/royale/lighting/" + file + ".hdr");
    const { width, height, data } = new HDRLoader()
      .setDataType(T.FloatType)
      .parse(Uint8Array.from(bytes).buffer);
    expect(width).toBe(2 * height);
    expect(data.length).toBe(4 * width * height);
    let peak = 0;
    for (let k = 0; k < data.length; k += 4)
      peak = Math.max(peak, data[k], data[k + 1], data[k + 2]);
    expect(peak).toBeGreaterThan(2);
    expect(peak).toBeLessThan(25);
  },
);

it("aligns the brightest part of the alpine HDRI with the shadow-casting key", async () => {
  const scene = new T.Scene();
  const key = new T.DirectionalLight();
  key.castShadow = true;
  key.position.set(-32, 28, -23);
  const hemisphere = new T.HemisphereLight();
  scene.add(key, hemisphere);
  const texture = new T.DataTexture();
  vi.spyOn(HDRLoader.prototype, "loadAsync").mockResolvedValue(texture);
  await lightArena(scene, 0, renderer(true));
  expect(scene.environment).toBe(texture);
  expect(texture.mapping).toBe(T.EquirectangularReflectionMapping);
  expect(hemisphere.intensity).toBeLessThan(1);
  expect(key.intensity).toBe(1);
  const bytes = readFileSync("public/royale/lighting/alps.hdr");
  const { data, width } = new HDRLoader()
    .setDataType(T.FloatType)
    .parse(Uint8Array.from(bytes).buffer);
  let peak = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] > data[peak]) peak = i;
  const longitude = ((((peak / 4) % width) + 0.5) / width - 0.5) * Math.PI * 2;
  const direction = key.position
    .clone()
    .applyAxisAngle(new T.Vector3(0, 1, 0), -scene.environmentRotation.y);
  expect(
    Math.abs(Math.atan2(direction.z, direction.x) - longitude),
  ).toBeLessThan(0.035);
});

it("retains the original lights if the GPU or probe is unavailable", async () => {
  const scene = new T.Scene();
  const hemi = new T.HemisphereLight(),
    fill = new T.DirectionalLight();
  scene.add(hemi, fill);
  const load = vi
    .spyOn(HDRLoader.prototype, "loadAsync")
    .mockRejectedValue(new Error("offline"));
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  await lightArena(scene, 0, renderer(false));
  expect(load).not.toHaveBeenCalled();
  await lightArena(scene, 0, renderer(true));
  expect(warn).toHaveBeenCalledOnce();
  expect(scene.environment).toBeNull();
  expect([hemi.intensity, fill.intensity]).toEqual([1, 1]);
});
