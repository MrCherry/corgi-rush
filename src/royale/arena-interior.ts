import { Scene } from "three";
import { makeOverpass } from "./overpass";
import { makePools } from "./pools";
import { makeToys } from "./toys";
import { makeLodges } from "./lodges";

export async function makeInterior(region: number) {
  const interior = new Scene();
  interior.visible = false;
  const lodges = makeLodges(interior, region);
  const bridge = makeOverpass(interior, region);
  const toys = makeToys(interior, region);
  const pools =
    region === 1 || region === 2 ? makePools(interior, region) : undefined;

  return { interior, bridge, toys, pools, lodges: await lodges };
}
