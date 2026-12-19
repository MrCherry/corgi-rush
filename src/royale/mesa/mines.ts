import * as T from "three";
import { Batch, point, TAU } from "../valley/geometry";

const V = T.Vector3;
const plank = 0x965037,
  timber = 0x512d21,
  iron = 0x372c2d,
  zinc = 0x8e7970;
const rust = 0xa53c21,
  trim = 0xf2c577;
const span = 32;
const lane = 1.18;
const sides = [-1, 1];

function getCableHeight(x: number) {
  const u = x / span;
  return 12 + 3 * u + 4 * u * u;
}

function buildTruss(b: Batch, x: number, height: number) {
  const pointAt = (sx: number, sz: number, level: number) => {
    const half = 3.68 - level * 0.41;
    return new V(x + sx * half, (level * (height + 0.5)) / 5 - 0.58, sz * half);
  };
  for (const [sx, sz] of [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ]) {
    b.beam(pointAt(sx, sz, 0), pointAt(sx, sz, 5), 0.38, timber, false);
    for (let i = 0; i < 5; i++) {
      const foot = pointAt(sx, sz, i);
      b.beam(foot, pointAt(-sx, sz, i + 1), 0.16, plank, false);
      b.beam(foot, pointAt(sx, -sz, i + 1), 0.16, plank, false);
      if (sx > 0) b.beam(foot, pointAt(-sx, sz, i), 0.24, timber, false);
      if (sz > 0) b.beam(foot, pointAt(sx, -sz, i), 0.24, timber, false);
    }
  }
}

function buildStation(b: Batch, x: number) {
  const y = getCableHeight(x);
  buildTruss(b, x, y - 3.1);
  b.box(x, y - 3.14, 0, 6.45, 0.36, 5.67, plank);
  b.box(x, y - 0.22, 0, 1.52, 5.91, 1.1, timber);
  b.piece(
    new T.CylinderGeometry(lane, lane, 0.18, 20),
    new V(x, y, 0),
    new V(1, 1, 1),
    iron,
  );

  for (const s of sides) {
    for (const z of sides)
      b.box(x + s * 2.85, y - 0.62, z * 2.41, 0.26, 5.11, 0.26, timber);
    b.box(x + s * 1.76, y + 2, 0, 3.98, 0.22, 6.19, rust, -s * 0.42);
    b.box(x + s * 1.76, y + 1.93, 3.1, 4, 0.15, 0.18, trim, -s * 0.42);
    b.box(x, y - 2.12, s * 2.45, 6.32, 0.13, 0.12, timber);
    for (let i = -5; i <= 5; i++)
      b.box(x + i * 0.49, y - 2.62, s * 2.45, 0.07, 1.04, 0.08, zinc);
  }
  b.box(x, y + 1.42, 0, 6.44, 0.26, 5.51, plank);
  b.box(x, y + 2.84, 0, 0.23, 0.26, 6.34, zinc);

  for (const s of sides)
    b.box(x + 0.36 * s, (y - 2.8) / 2, 3.08, 0.096, y - 2.8, 0.096, iron);
  for (let i = 0.1; i < y - 3; i += 0.42)
    b.box(x, i, 3.08, 0.86, 0.071, 0.074, iron);
}

function buildOreBin(b: Batch, x: number) {
  const y = getCableHeight(x) - 3;
  const chute = new T.CylinderGeometry(3.21, 1.57, 4.6, 4);
  chute.rotateY(Math.PI / 4);
  b.piece(chute, new V(x, y - 2.48, 0), new V(1, 1, 1), rust);
  b.box(x, y - 5.01, 0, 2.4, 0.35, 2.41, zinc);
  for (const s of sides) {
    b.box(x + s * 1.1, y * 0.5 - 2, 0, 0.12, y - 4.1, 1.25, iron);
    b.box(x + s * 1.42, y - 1.42, 0, 0.097, 0.24, 4.16, trim);
  }
}

function traceCable(t: number) {
  const run = span * 2,
    turn = Math.PI * lane;
  const end = run + turn;
  const sign = t % (2 * end) < end ? 1 : -1;
  const offset = t % end;
  const bend = Math.max(0, offset - run) / lane;
  const x = sign * (Math.min(offset, run) - span + lane * Math.sin(bend));
  return new V(
    x,
    getCableHeight(T.MathUtils.clamp(x, -span, span)),
    sign * lane * Math.cos(bend),
  );
}

function makeBucket() {
  const b = new Batch();
  b.box(0, -0.063, 0, 0.42, 0.193, 0.22, iron);
  b.box(0, -0.52, 0, 0.091, 0.95, 0.117, zinc);
  b.box(0, -0.96, 0, 0.172, 0.168, 1.18, iron);
  for (const s of sides) b.box(0, -1.301, s * 0.51, 0.115, 0.86, 0.103, iron);
  b.box(0, -1.598, 0, 1.31, 0.83, 0.953, 0xb0693a);
  b.box(0, -1.19, 0, 1.44, 0.132, 1.03, zinc);
  b.box(0, -2.02, 0, 1.22, 0.153, 0.89, iron);
  for (let i = -1; i <= 1; i++)
    b.ball(new V(i * 0.392, -1.094, 0), 0.479, 0x56352e);
  const bucket = b.mesh();
  bucket.name = "Ore bucket";
  return bucket;
}

export function createMine(scene: T.Scene, radius: number) {
  const line = new T.Group();
  line.position.copy(point(Math.PI / 2, radius + 8));
  line.rotation.y = -Math.PI / 2;
  scene.add(line);

  const works = new Batch();
  for (const s of sides) {
    buildStation(works, s * span);
    buildOreBin(works, s * span);
  }
  const length = 4 * span + TAU * lane;
  for (let i = 0; i < 96; i++) {
    works.beam(
      traceCable((i * length) / 96),
      traceCable(((i + 1) * length) / 96),
      0.059,
      iron,
    );
  }
  const frame = works.mesh();
  frame.castShadow = frame.receiveShadow = true;

  const prototype = makeBucket();
  const buckets = Array.from({ length: 8 }, () => prototype.clone());
  line.add(frame, ...buckets);

  return (time: number) => {
    for (const [i, car] of buckets.entries()) {
      const travel = (time * 2.63 + (i * length) / buckets.length) % length;
      car.position.copy(traceCable(travel));
      car.rotation.y = T.MathUtils.clamp(
        ((travel % (length / 2)) - 2 * span) / lane,
        0,
        Math.PI,
      );
      car.rotation.z = 0.036 * Math.sin(i + time * 1.39);
    }
  };
}
