import * as T from "three";
import { makeSakura } from "./sakura";
import { makeMoon } from "./moon";
import { makeMesa } from "./mesa";
import { makeBeach } from "./beach";
import { makeValley } from "./valley";
import { makeFrost } from "./frost";
import { makeOverpass } from "./overpass";
import { makePools } from "./pools";
import { makeToys } from "./toys";
import { makeLodges } from "./lodges";
import { regions } from "./regions";

export function makeArena(region: number, renderer: T.WebGLRenderer) {
  const scene = new T.Scene();
  const factory = [
    makeValley,
    makeBeach,
    makeFrost,
    makeMesa,
    makeSakura,
    makeMoon,
  ][region];
  const landscape = factory(scene, renderer, regions[region].size);
  // The key carries shape and grounded shadows. The sky fills the
  // underside of the coat without flattening the sunlit edges.
  for (const light of scene.children) {
    if (light instanceof T.HemisphereLight) light.intensity *= 0.81;
    if (light instanceof T.DirectionalLight && !light.castShadow)
      light.intensity *= 0.84;
  }
  const interior = new T.Scene();
  scene.add(interior);
  const bridge = makeOverpass(interior, region);
  const toys = makeToys(interior, region);
  const lodges = makeLodges(interior, region);
  const pools =
    region === 1 || region === 2 ? makePools(interior, region) : undefined;
  return {
    scene,
    interior,
    bridge,
    lodges,
    landscape,
    toys,
    pools,
    toneMapping: renderer.toneMapping,
    exposure: renderer.toneMappingExposure,
  };
}
