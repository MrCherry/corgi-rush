import * as T from "three";
import { makeValley } from "./valley";
import { regions } from "./regions";
import { loadSceneTextures } from "./scene-textures";

export function makeBackdrop(
  renderer: T.WebGLRenderer,
  manager?: T.LoadingManager,
) {
  const scene = new T.Scene();
  const landscape = makeValley(scene, renderer, manager);
  return {
    scene,
    region: 0,
    landscape,
    toneMapping: renderer.toneMapping,
    exposure: renderer.toneMappingExposure,
  };
}

const landscapes = [
  undefined,
  async () => (await import("./beach")).makeBeach,
  async () => (await import("./frost")).makeFrost,
  async () => (await import("./mesa")).makeMesa,
  async () => (await import("./sakura")).makeSakura,
  async () => (await import("./moon")).makeMoon,
];

type Backdrop = ReturnType<typeof makeBackdrop>;
type Landscape = Pick<Backdrop["landscape"], "update"> & {
  setReflections?: (enabled: boolean) => void;
};

async function loadLandscape(
  region: number,
  renderer: T.WebGLRenderer,
  backdrop?: Backdrop,
) {
  const load = landscapes[region];
  if (!load) {
    const park = backdrop ?? makeBackdrop(renderer);
    await park.landscape.loadFullSize();
    return park;
  }

  const create = await load();
  return loadSceneTextures(() => {
    const scene = new T.Scene();
    const { toneMapping, toneMappingExposure } = renderer;
    const { enabled, type } = renderer.shadowMap;

    try {
      const landscape: Landscape = create(
        scene,
        renderer,
        regions[region].size,
        false,
      );
      return {
        scene,
        region,
        landscape,
        setReflections: landscape.setReflections,
        toneMapping: renderer.toneMapping,
        exposure: renderer.toneMappingExposure,
      };
    } finally {
      renderer.toneMapping = toneMapping;
      renderer.toneMappingExposure = toneMappingExposure;
      renderer.shadowMap.enabled = enabled;
      renderer.shadowMap.type = type;
    }
  });
}

async function loadInterior(region: number) {
  const { makeInterior } = await import("./arena-interior");
  return loadSceneTextures(() => makeInterior(region));
}

export async function makeArena(
  region: number,
  renderer: T.WebGLRenderer,
  backdrop?: Backdrop,
) {
  const [arena, details] = await Promise.all([
    loadLandscape(region, renderer, backdrop),
    loadInterior(region),
  ]);
  arena.scene.add(details.interior);
  return { ...arena, ...details };
}
