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
  const landscape: ReturnType<typeof makeValley> & {
    setReflections?: (enabled: boolean) => void;
  } = factory(scene, renderer, regions[region].size, false);

  const interior = new T.Scene();
  scene.add(interior);
  const bridge = makeOverpass(interior, region);
  const toys = makeToys(interior, region);
  const lodges = makeLodges(interior, region);
  const pools =
    region === 1 || region === 2 ? makePools(interior, region) : undefined;

  return {
    scene,
    region,
    setReflections: landscape.setReflections,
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
