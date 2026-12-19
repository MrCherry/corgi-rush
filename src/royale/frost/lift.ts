import * as T from "three";
import { Batch } from "../valley/geometry";

const V = T.Vector3;
const iron = 0x203146;
const track = 1.96;

function buildStation(b: Batch, x: number, y: number, z: number) {
  b.box(x, y + 0.352, z, 6.6, 0.416, 6.9, iron);
  b.box(x, y + 1.79, z, 6.24, 2.52, 6.48, 0xb42c34);
  b.box(x, y + 1.92, z, 6.28, 1.56, 6.54, 0xffca63);
  for (const s of [-1, 1]) {
    for (let i = -3; i <= 3; i++) {
      b.box(x + i, y + 1.92, z + s * 3.29, 0.116, 1.61, 0.12, iron);
      b.box(x + s * 3.172, y + 1.92, z + i, 0.12, 1.61, 0.116, iron);
    }
    b.box(x + s * 1.796, y + 3.705, z, 3.985, 0.46, 7.4, 0xeefaff, -s * 0.296);
  }
  b.box(x, y + 3.46, z, 5.92, 1.04, 6.54, 0xb42c34);
  b.box(x + 1.5, y + 5.6, z, 0.14, 3.6, 0.14, iron);
  b.ball(new V(x + 1.5, y + 7.4, z), 0.39, 0xff4222);
}

function buildTower(towers: Batch, x: number, y: number, z: number) {
  towers.box(x, y - 0.16, z, 0.63, 0.36, 5.38, iron);
  towers.box(x, y + 0.06, z, 0.75, 0.13, 5.49, 0xdef2ff);
  for (const j of [-1, 1]) {
    towers.beam(
      new V(x + j * 1.41, 0, z),
      new V(x + j * 0.33, y, z),
      0.39,
      iron,
      false,
    );
    towers.beam(
      new V(x, y - 2.85, z),
      new V(x, y - 0.29, z + j * 2.15),
      0.19,
      iron,
      false,
    );

    for (let i = 0; i < 13; i++) {
      const bottom = (y * i) / 13;
      towers.beam(
        new V(x + j * (1.41 - i * 0.083), bottom, z),
        new V(x - j * (1.327 - i * 0.083), bottom + y / 13, z),
        0.12,
        iron,
        false,
      );
    }
  }
  buildStation(towers, x, y, z);
  towers.piece(
    new T.CylinderGeometry(track, track, 0.18, 18),
    new V(x, y, z),
    new V(1, 1, 1),
    iron,
  );
}

function addGondolas(scene: T.Scene, carCount: number) {
  const car = new Batch();
  car.box(0, -0.55, 0, 0.138, 1.04, 0.131, iron);
  car.box(0, 0, 0, 0.62, 0.18, 0.23, iron);
  car.box(0, -1.06, 0, 2.52, 0.23, 1.76, 0xdc4147);
  car.box(0, -0.94, 0, 2.38, 0.13, 1.69, 0xebf7ff);
  car.box(0, -1.69, 0, 2.22, 1.12, 1.46, 0xffcb70);
  car.box(0, -2.39, 0, 2.37, 0.64, 1.55, 0xde393e);
  car.box(0, -2.7, 0, 2.14, 0.19, 1.36, 0x651e30);
  for (const s of [-1, 1]) {
    for (const x of [-1.12, 0, 1.12])
      car.box(x, -1.63, s * 0.749, 0.12, 1.19, 0.079, iron);
    car.box(0, -2.17, s * 0.789, 2.4, 0.09, 0.042, 0xfff0cc);
    // Silhouettes of furry passengers peeking through the glass.
    const x = 0.56 * s;
    car.ball(new V(x, -1.98, 0.766), 0.5, iron);
    for (const j of [-1, 1]) {
      car.face(
        iron,
        new V(x + j * 0.19, -1.88, 0.8),
        new V(x + j * 0.223, -1.5, 0.8),
        new V(x, -1.85, 0.8),
      );
    }
  }

  const cars = new T.InstancedMesh(
    car.geometry(),
    new T.MeshBasicMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      toneMapped: false,
    }),
    carCount,
  );
  cars.name = "Gondolas";
  cars.frustumCulled = false;
  scene.add(cars);
  return cars;
}

// The two cable runs curve around the terminal wheels. The cars travel
// continuously, even when the player looks over at the far end of the line.
export function cableway(scene: T.Scene, radius: number) {
  const z = -radius * 0.58;
  const width = Math.sqrt((radius + 12) ** 2 - z * z);
  const height = (x: number) =>
    28.5 + 12.5 * (x / width) ** 2 + (3.8 * x) / width;
  const segments = Math.ceil(width / 2.5);
  const carCount = 2 * Math.ceil(width / 22);
  const anchor = (i: number, side: number) => {
    const x = width * ((2 * i) / segments - 1);
    return new V(x, height(x), z + side * track);
  };

  const towers = new Batch();
  for (const s of [-1, 1]) {
    const x = s * width,
      y = height(x);
    buildTower(towers, x, y, z);
    for (let i = 0; i < segments; i++)
      towers.beam(anchor(i, s), anchor(i + 1, s), 0.046, iron);
  }
  scene.add(towers.mesh());

  const cars = addGondolas(scene, carCount);
  const pivot = new T.Object3D();
  const length = 2 * width + Math.PI * track;
  return (time: number) => {
    for (let i = 0; i < cars.count; i++) {
      const phase =
        (time * 4.12 + (i * length * 2) / carCount + 24) % (length * 2);
      const side = phase >= length ? -1 : 1;
      const run = phase % length;
      const bend = Math.max(0, (run - width * 2) / track);
      const x =
        side * (Math.min(2 * width, run) - width + Math.sin(bend) * track);
      const y = height(T.MathUtils.clamp(x, -width, width));
      pivot.position.set(x, y, z + side * Math.cos(bend) * track);
      pivot.rotation.set(
        0.025 * Math.sin(time + i),
        bend + (side > 0 ? 0 : Math.PI),
        0.05 * Math.cos(time * 1.23 + i),
      );
      pivot.updateMatrix();
      cars.setMatrixAt(i, pivot.matrix);
    }
    cars.instanceMatrix.needsUpdate = true;
  };
}
