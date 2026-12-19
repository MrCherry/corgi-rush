import * as T from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { afterEach, expect, it, vi } from "bun:test";
import { Graphics } from "../src/royale/graphics";
import { lake } from "../src/royale/lake";
import { grass } from "../src/royale/valley/meadow";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
});

function createRenderer(floatTargets = true) {
  return {
    shadowMap: { enabled: true },
    capabilities: { maxTextureSize: 4096 },
    extensions: { has: () => floatTargets },
    getDrawingBufferSize: (size: T.Vector2) => size.set(1280, 720),
    setPixelRatio: vi.fn(),
    setSize: vi.fn(),
    setRenderTarget: vi.fn(),
    render: vi.fn(),
  };
}

function prepareView(floatTargets = true) {
  const renderer = createRenderer(floatTargets);
  const graphics = new Graphics(renderer as unknown as T.WebGLRenderer);
  const loadProbe = vi
    .spyOn(HDRLoader.prototype, "loadAsync")
    .mockImplementation(async () => new T.DataTexture());
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera();
  const sun = new T.DirectionalLight();
  sun.castShadow = true;
  const sky = new T.HemisphereLight();
  const { mesh } = grass(() => 0.41, { value: 0 });
  const pollen = new T.Points(new T.PlaneGeometry(1, 1, 9, 9));
  pollen.frustumCulled = false;
  scene.add(sun, sky, mesh, pollen);

  function select(quality: number) {
    graphics.resize(quality, 1920, 1080, 2);
    return graphics.configure({ scene, region: 0 }, []);
  }
  function draw() {
    graphics.draw(scene, camera, 1, false, false);
  }
  return {
    renderer,
    graphics,
    select,
    draw,
    loadProbe,
    scene,
    sun,
    sky,
    grass: mesh.geometry,
    pollen,
  };
}

it("starts from the saved Low setting without HDR, shadow maps or extra passes", async () => {
  const modal = { open: true, innerHTML: "" };
  vi.stubGlobal("document", { getElementById: () => modal });
  vi.stubGlobal("localStorage", {
    getItem: () => JSON.stringify({ quality: 0 }),
  });
  vi.resetModules();
  const { settings, prefs } = await import("../src/royale/menu");
  settings();
  expect(modal.innerHTML).toContain('<option value="0" selected>Low');

  const { select, renderer, loadProbe, draw, sun, scene } = prepareView();
  await select(prefs.quality);
  draw();
  expect(loadProbe).not.toHaveBeenCalled();
  expect(renderer.render).toHaveBeenCalledOnce();
  expect(renderer.setRenderTarget).not.toHaveBeenCalled();
  expect(renderer.shadowMap.enabled).toBe(false);
  expect(sun.castShadow).toBe(false);
  expect(scene.environment).toBeNull();
  const [ratio] = renderer.setPixelRatio.mock.lastCall!;
  expect(1920 * 1080 * ratio ** 2).toBeLessThanOrEqual(1280 * 720);
});

it("restores full lighting and vegetation, then frees the GPU buffers on return to Low", async () => {
  const { select, renderer, loadProbe, draw, scene, sun, sky, grass, pollen } =
    prepareView();
  const blades = grass.instanceCount;
  const fill = sky.intensity;
  await select(0);
  expect(grass.instanceCount).toBeLessThan(blades / 3);
  expect(pollen.geometry.drawRange.count).toBeLessThan(50);

  await select(1);
  draw();
  expect(renderer.render).toHaveBeenCalledTimes(3);
  expect(renderer.shadowMap.enabled && sun.castShadow).toBe(true);
  expect(sun.shadow.mapSize.x).toBe(3072);
  expect(scene.environment).toBeInstanceOf(T.DataTexture);
  expect(sky.intensity).toBeLessThan(fill);
  expect(grass.instanceCount).toBe(blades);
  expect(pollen.geometry.drawRange.count).toBeGreaterThanOrEqual(100);

  await select(2);
  expect(sun.shadow.mapSize.x).toBe(4096);
  expect(loadProbe).toHaveBeenCalledOnce();

  const atlas = (sun.shadow.map = new T.WebGLRenderTarget());
  const freed = vi.fn();
  const [full, bounce] = renderer.setRenderTarget.mock.calls;
  for (const resource of [full[0], bounce[0], atlas, scene.environment])
    resource.addEventListener("dispose", freed);
  await select(0);
  expect(freed).toHaveBeenCalledTimes(4);
  expect(sun.shadow.map).toBeNull();
  expect(scene.environment).toBeNull();
  expect(sky.intensity).toBe(fill);
});

it("discards a late HDR response after switching to Low", async () => {
  const { select, loadProbe, scene, sky } = prepareView();
  const fill = sky.intensity;
  const pending = select(1);
  await select(0);
  await pending;
  expect(loadProbe).toHaveBeenCalledOnce();
  expect(scene.environment).toBeNull();
  expect(sky.intensity).toBe(fill);
});

it("renders directly when the GPU cannot draw to floating-point targets", async () => {
  const { select, loadProbe, draw, renderer } = prepareView(false);
  await select(1);
  draw();
  expect(renderer.render).toHaveBeenCalledOnce();
  expect(loadProbe).not.toHaveBeenCalled();
  expect(renderer.setRenderTarget).not.toHaveBeenCalled();
});

it("keeps the lake visible without a mirror camera on Low and restores reflections on demand", () => {
  const scene = new T.Scene();
  const loader = new T.TextureLoader();
  loader.load = () => new T.Texture();
  const water = lake(scene, loader, 192, new T.Texture(), false);
  const surface = scene.children[0];
  expect(surface).toBeInstanceOf(T.Mesh);
  expect(surface.visible).toBe(true);
  expect(scene.children.some((m) => m instanceof Reflector)).toBe(false);
  expect(surface.position.y).toBeCloseTo(0.085);

  water.setReflections(true);
  const mirror = scene.children.find((m) => m instanceof Reflector)!;
  expect(mirror.visible).toBe(true);
  expect(surface.visible).toBe(false);
  const freed = vi.fn();
  mirror.getRenderTarget().addEventListener("dispose", freed);

  water.setReflections(false);
  expect(mirror.visible).toBe(false);
  expect(surface.visible).toBe(true);
  expect(freed).toHaveBeenCalledOnce();
});

it.each([0, 1])(
  "prepares lighting during countdown without switching the menu renderer at quality %i",
  async (quality) => {
    const { renderer, loadProbe, graphics } = prepareView();
    graphics.resize(quality, 1920, 1080, 2);
    const scene = new T.Scene();
    const room = { scene, region: 4 };
    renderer.shadowMap.enabled = false;
    await graphics.prepareLighting(room);
    expect(renderer.shadowMap.enabled).toBe(false);
    await graphics.configure(room, []);
    expect(loadProbe).toHaveBeenCalledTimes(quality);
    if (quality)
      expect(loadProbe).toHaveBeenCalledWith("/royale/lighting/sakura.hdr");
  },
);
