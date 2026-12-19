import {
  BufferAttribute,
  MathUtils,
  type BufferGeometry,
  type SkinnedMesh,
} from "three";
import { shareCoat, prepareSkin, bindSkinDetail } from "./animal-detail";

function splitNeckwear(geometry: BufferGeometry) {
  const flags = geometry.getAttribute("_coatmask");
  const indices = geometry.index!;
  let end = indices.count;
  while (end >= 3 && flags.getW(indices.getX(end - 3)) === 0) end -= 3;
  const bare = shareCoat(geometry, indices);
  bare.setDrawRange(0, end);
  return { dressed: geometry, bare };
}

function orderGroom(
  index: BufferAttribute,
  end: number,
  skin: Uint32Array,
  hairs: number[],
) {
  const order = new Uint32Array(index.count);
  const scarf = index.count - end;
  order.set(index.array.subarray(end));
  order.set(skin.subarray(0, skin.length - scarf), scarf);

  const base = skin.length;
  let cursor = base;
  for (let lane = 0; lane < 257; lane++) {
    for (let j = lane; j < hairs.length; j += 257) {
      const i = hairs[j];
      order[cursor++] = index.getX(i);
      order[cursor++] = index.getX(i + 1);
      order[cursor++] = index.getX(i + 2);
    }
  }
  return {
    index: new BufferAttribute(order, 1),
    base,
    scarf,
    extra: hairs.length,
  };
}

export function prepareDogDetail(geometry: BufferGeometry) {
  const full = splitNeckwear(geometry);
  const end = full.bare.drawRange.count;
  const { _look, _coatmask } = geometry.attributes;
  const { skin, hairs, levels } = prepareSkin(
    geometry,
    (i) => 2 * Math.round(_look.getW(i) * 8) + _coatmask.getW(i),
  );
  const groom = orderGroom(geometry.index!, end, skin, hairs);
  const models = levels.map(splitNeckwear);

  return (mesh: SkinnedMesh, hero: boolean, bare: boolean) => {
    const style = bare ? "bare" : "dressed";
    const start = bare ? groom.scarf : 0;
    const close = shareCoat(geometry, groom.index);
    close.setDrawRange(start, groom.base - start);
    const tiers = [close, ...models.map((model) => model[style])];
    const update = bindSkinDetail(mesh, tiers);
    mesh.geometry = hero ? full[style] : close;

    return (size: number, low: boolean) => {
      update(size, low);
      const coverage = MathUtils.smoothstep(size, 0.17, hero ? 0.31 : 0.57);
      if (hero && coverage === 1) {
        mesh.geometry = full[style];
        return;
      }

      const hairs = Math.round(groom.extra * coverage);
      close.setDrawRange(start, groom.base - start + 3 * hairs);
    };
  };
}
