import { Group } from "three";
import { makeCat } from "./cat-model";
import { incline } from "./ground";
import { pawShadow } from "./props";
import type { Cats } from "./cats";

function houseCat(appearance: number) {
  const model = makeCat(appearance);
  const contacts = pawShadow(1.07, 1.76, 0.078);
  contacts.mesh.position.y = 0.022;
  model.root.add(contacts.mesh);
  return { ...model, appearance, contacts };
}

// A coat can occur twice in a match. Each resident needs its own skeleton
// and paw shadows, even if both can be seen through the same doorway.
export class CatView {
  readonly group = new Group();
  private pool: ReturnType<typeof houseCat>[] = [];
  private active: ReturnType<typeof houseCat>[] = [];

  start(cats?: Cats) {
    for (const model of this.active) model.root.visible = false;
    this.active = (cats?.residents ?? []).map(({ appearance }) => {
      let model = this.pool.find(
        (m) => m.appearance === appearance && !m.root.visible,
      );
      if (!model) {
        model = houseCat(appearance);
        this.pool.push(model);
        this.group.add(model.root);
      }
      model.root.visible = true;
      return model;
    });
  }

  update(
    cats: Cats,
    region: number,
    time: number,
    camera?: { x: number; y: number; z: number },
    low = camera !== undefined,
    focalLength = 1.92,
  ) {
    // Let the actual walls, furniture and floor occlude cats and their shadows.
    for (const [i, cat] of cats.residents.entries()) {
      const model = this.active[i];
      const { x, y, z, yaw } = cat;
      model.root.position.set(x, y + 0.02 + cat.lift, z);
      const distance = camera ? model.root.position.distanceTo(camera) : 0;
      model.root.visible = !low || distance < 48;
      if (!model.root.visible) continue;

      model.updateDetail(focalLength / Math.max(distance, 0.1), low);
      model.contacts.mesh.position.y = 0.022 - cat.lift;
      const { dx, dz } = incline(region, x, z, y + 0.12);
      const s = Math.sin(yaw),
        c = Math.cos(yaw);
      model.root.rotation.set(
        -Math.atan(dx * s + dz * c),
        yaw,
        Math.atan(dx * c - dz * s),
        "YXZ",
      );

      model.pose(
        time,
        cat.anger,
        cat.swipe,
        cat.side,
        cat.stride,
        cat.crouch,
        cat.travel,
        cat.lowTarget,
        cat.leap,
      );
      model.contacts.update(model.paws);
    }
  }
}
