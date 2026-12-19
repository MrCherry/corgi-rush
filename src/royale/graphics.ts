import * as T from "three";
import { lightArena } from "./environment";
import { Lighting } from "./rays";
import { SunShadows } from "./sun-shadows";
import type { Patch } from "./regions";

type Landscape = {
  scene: T.Scene;
  region: number;
  setReflections?: (enabled: boolean) => void;
};

function collectGrass(scene: T.Scene) {
  const grasses: { geometry: T.InstancedBufferGeometry; count: number }[] = [];
  for (const mesh of scene.children) {
    if (!(mesh instanceof T.Mesh)) continue;
    const geometry = mesh.geometry;
    if (!(geometry instanceof T.InstancedBufferGeometry)) continue;
    if (!geometry.hasAttribute("blade") && !geometry.hasAttribute("seed"))
      continue;
    grasses.push({ geometry, count: geometry.instanceCount });
  }
  return grasses;
}

function prepareLandscape(
  { scene, region, setReflections }: Landscape,
  renderer: T.WebGLRenderer,
) {
  const sources = scene.children
    .filter(
      (node) =>
        node instanceof T.HemisphereLight || node instanceof T.DirectionalLight,
    )
    .map((light) => ({
      light,
      intensity: light.intensity,
      castShadow: light.castShadow,
    }));
  const grasses = collectGrass(scene);
  const weather = scene.children.filter(
    (node): node is T.Points => node instanceof T.Points && !node.frustumCulled,
  );

  let ready: Promise<void> | undefined;
  function enable() {
    if (ready) return ready;
    for (const { light, castShadow } of sources) light.castShadow = castShadow;
    for (const { geometry, count } of grasses) geometry.instanceCount = count;
    for (const cloud of weather) cloud.geometry.setDrawRange(0, Infinity);
    setReflections?.(renderer.extensions.has("EXT_color_buffer_float"));
    const request = lightArena(
      scene,
      region,
      renderer,
      () => request === ready,
    );
    ready = request;
    return ready;
  }

  function disable() {
    ready = undefined;
    scene.environment?.dispose();
    scene.environment = null;
    for (const { light, intensity } of sources) {
      light.castShadow = false;
      light.intensity = intensity;
    }
    for (const { geometry, count } of grasses)
      geometry.instanceCount = Math.floor(count / 5);
    for (const { geometry } of weather)
      geometry.setDrawRange(
        0,
        Math.floor(geometry.attributes.position.count / 5),
      );
    setReflections?.(false);
  }

  return { enable, disable };
}

export class Graphics {
  private shadows = new SunShadows();
  private landscapes = new Map<T.Scene, ReturnType<typeof prepareLandscape>>();
  private lighting?: Lighting;
  private quality = 1;

  constructor(private renderer: T.WebGLRenderer) {}

  resize(quality: number, width: number, height: number, ratio: number) {
    this.quality = quality;
    const pixels = [1280 * 720, 2700000, 4900000][quality];
    this.renderer.setPixelRatio(
      Math.min(ratio, [1, 1.3, 2][quality], Math.sqrt(pixels / width / height)),
    );
    this.renderer.setSize(width, height, false);
  }

  prepareLighting(arena: Landscape) {
    const { scene } = arena;
    let landscape = this.landscapes.get(scene);
    if (!landscape) {
      landscape = prepareLandscape(arena, this.renderer);
      this.landscapes.set(scene, landscape);
    }
    if (this.quality !== 0) return landscape.enable();
  }

  configure(arena: Landscape, pools: Patch[]) {
    const { scene, region } = arena;
    const ready = this.prepareLighting(arena);
    const low = this.quality === 0;
    this.renderer.shadowMap.enabled = !low;
    if (low) {
      for (const other of this.landscapes.values()) other.disable();
      this.lighting?.dispose();
      this.lighting = undefined;
    } else if (this.renderer.extensions.has("EXT_color_buffer_float")) {
      this.lighting ??= new Lighting();
      this.lighting.terrain(region, pools);
    }

    this.shadows.configure(
      scene,
      this.quality,
      this.renderer.capabilities.maxTextureSize,
    );
    return ready;
  }

  draw(
    scene: T.Scene,
    camera: T.PerspectiveCamera,
    time: number,
    focus: boolean,
    disco: boolean,
  ) {
    if (!this.lighting) return this.renderer.render(scene, camera);
    this.lighting.draw(
      this.renderer,
      scene,
      camera,
      this.quality,
      time,
      focus,
      disco,
    );
  }
}
