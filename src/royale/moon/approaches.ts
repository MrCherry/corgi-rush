import * as T from "three";
import { Batch } from "../valley/geometry";
import { houseWorld, shelters } from "../shelters";

export function lightApproaches(scene: T.Scene) {
  const decks = new Batch(),
    lamps = new Batch();
  for (const h of shelters(5)) {
    const half = h.width / 2 - h.walls[1].w;
    for (const end of [-1, 1]) {
      const door = houseWorld(h, 0, end * (h.depth / 2));
      const origin = new T.Vector3(door.x, h.y, door.z);
      const yaw = h.yaw + (end < 0 ? Math.PI : 0);
      decks.at(origin, yaw);
      lamps.at(origin, yaw);

      layDeck(decks, lamps, half);
    }
  }

  const plates = decks.mesh();
  plates.receiveShadow = true;
  scene.add(
    plates,
    new T.Mesh(
      lamps.geometry(),
      new T.MeshBasicMaterial({ vertexColors: true }),
    ),
  );
}

function layDeck(decks: Batch, lamps: Batch, half: number) {
  decks.box(0, -0.041, 1.17, half * 2 + 0.32, 0.106, 1.46, 0x293449);
  for (let i = 0; i < 3; i++) {
    const z = 0.699 + 0.47 * i;
    decks.box(0, 0.015, z, half * 2 - 0.08, 0.018, 0.438, 0x778698);
    for (const s of [-1, 1]) {
      decks.box(s * half, 0.02, z, 0.235, 0.039, 0.41, 0x1e2b3c);
      lamps.box(s * half, 0.043, z, 0.086, 0.016, 0.32, 0x84f6ff);
      decks.box(s * (half - 0.24), 0.03, z, 0.183, 0.015, 0.395, 0xf3973e);
    }
  }
}
