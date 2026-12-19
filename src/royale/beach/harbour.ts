import * as T from "three";
import { measureBeach } from "./ocean";
import { Batch, point, TAU } from "../valley/geometry";

const V = T.Vector3;
const limestone = 0xfff0d7;
const iron = 0x223337;
const red = 0xc13e29;
const timber = 0xad7e53;
const copper = 0x43746e;
const bearing = 0.123;
const pierLength = 32;

function buildJetty(b: Batch, span: number) {
  for (let i = 0; i < 5; i++) {
    const height = 0.15 * (i + 1);
    const z = 1.53 - 0.34 * i;
    b.box(0, height * 0.5, z, 3.54, height, 0.337, timber);
    b.box(0, height - 0.024, z + 0.156, 3.56, 0.058, 0.044, limestone);
  }

  const count = Math.round(span / 0.335);
  for (let i = 0; i < count; i++) {
    const x = 0.043 * Math.cos(i * 13.8);
    const tint = i % 3 ? timber : 0xb48b62;
    b.box(
      x,
      0.83,
      (-(i + 0.5) * span) / count,
      3.8,
      0.18,
      span / count - 0.011,
      tint,
    );
  }

  for (const sign of [-1, 1]) {
    const x = sign * 1.74;
    b.box(x, 0.58, -span / 2, 0.27, 0.39, span, timber);
    for (let i = 0; i <= span; i += 4) {
      b.beam(new V(x, -1.23, -i), new V(x, 1.56, -i), 0.185, 0x605347);
      b.beam(new V(x, 1.37, -i), new V(x, 1.6, -i), 0.199, limestone);
      if (!i) continue;
      const dip = new V(x, 1.023, -i + 2);
      for (const end of [-1, 1])
        b.beam(dip, new V(x, 1.34, dip.z + 2 * end), 0.042, 0x9a8569);
    }
  }
}

function addGallery(b: Batch) {
  const posts = 20;
  for (let i = 0; i < posts; i++) {
    const angle = (TAU * i) / posts;
    const next = (TAU * (i + 1)) / posts;
    b.beam(point(angle, 3.05, 17.33), point(angle, 3.05, 18.62), 0.063, iron);
    for (const y of [17.71, 18.57])
      b.beam(point(angle, 3.05, y), point(next, 3.05, y), 0.049, iron);
    if (i % 2) continue;
    b.beam(point(angle, 1.713, 17.54), point(angle, 1.713, 20.72), 0.117, iron);
    b.beam(
      point(angle, 1.941, 15.95),
      point(angle, 2.994, 17.35),
      0.146,
      limestone,
    );
  }
}

function buildBeacon(b: Batch) {
  const addBand = (
    bottom: number,
    top: number,
    base: number,
    cap: number,
    tint: number,
  ) => {
    const part = new T.CylinderGeometry(cap, base, top - bottom, 24);
    b.piece(part, new V(0, (bottom + top) / 2, 0), new V(1, 1, 1), tint);
    part.dispose();
  };

  addBand(-2, 1.03, 6.32, 5.51, 0x978e81);
  addBand(1, 1.26, 5.53, 5.68, 0xdbcab1);
  addBand(1.25, 2.38, 3.91, 3.18, iron);
  for (let i = 0; i < 5; i++) {
    const r = 3.18 - 0.25 * i;
    const y = 2.38 + i * 3;
    addBand(y, y + 3, r, r - 0.25, i % 2 ? red : limestone);
    for (const sign of [-1, 1])
      b.box(0, y + 1.5, sign * (r - 0.135), 0.51, 0.94, 0.13, iron);
  }

  addBand(17.16, 17.55, 3.12, 3.29, iron);
  addGallery(b);
  addBand(17.54, 18.38, 1.88, 1.83, red);
  addBand(20.46, 20.75, 2.16, 2.1, iron);
  addBand(20.73, 22.64, 2.08, 0.24, copper);
  b.ball(new V(0, 22.62, 0), 0.694, 0xbc8c36);
  b.beam(new V(0, 22.5, 0), new V(0, 24.26, 0), 0.064, iron);
}

function buildPromenade(b: Batch, tint: number) {
  const span = 18;
  b.box(0, 0.797, -20, span, 0.317, 6.44, 0xb7a990);
  for (const side of [-1, 1]) {
    for (let x = -8; x <= 8; x += 4) {
      const z = -20 + side * 2.88;
      b.beam(new V(x, -2, z), new V(x, 4.46, z), 0.154, limestone);
      for (const sign of [-1, 1])
        b.beam(new V(x, 3.3, z), new V(x + sign * 0.94, 4.38, z), 0.074, tint);
    }

    b.box(0, 4.373, -20 + side * 2.86, span, 0.3, 0.28, tint);
    for (let i = -16; i <= 16; i++) {
      const dye = i % 2 ? limestone : tint;
      b.face(
        dye,
        new V(i * 0.55, 5.93, -20),
        new V(i * 0.55, 4.13, -20 + side * 3.47),
        new V((i + 1) * 0.55, 4.13, -20 + side * 3.47),
        new V((i + 1) * 0.55, 5.93, -20),
      );
    }
  }
  b.box(0.27, 5.94, -20, 18.43, 0.175, 0.2, limestone);
}

function mountLens(scene: T.Scene, origin: T.Vector3) {
  const housing = new Batch();
  const drum = new T.CylinderGeometry(1.395, 1.395, 2.12, 20);
  housing.piece(drum, new V(), new V(1, 1, 1), 0x52666e);
  drum.dispose();
  const lens = housing.mesh();
  lens.name = "Harbour lens";
  lens.position.copy(origin);
  lens.position.y = 19.42;

  const light = new T.Mesh(
    new T.SphereGeometry(0.658, 16, 8),
    new T.MeshBasicMaterial({ color: new T.Color(3.2, 2.5, 1.6) }),
  );
  light.position.z = 1.336;
  light.scale.z = 0.337;
  lens.add(light);
  scene.add(lens);
  return lens;
}

export function buildHarbour(scene: T.Scene, radius: number) {
  const origin = point(bearing, radius + 4 + pierLength);
  const pier = new Batch();
  pier.at(point(bearing, radius + 4), -bearing);
  buildJetty(pier, pierLength);
  pier.at(origin, -bearing);
  buildBeacon(pier);
  for (const [angle, dye] of [
    [2.248, copper],
    [5.116, red],
  ]) {
    const start = point(angle, radius + 4);
    const span = 4 * Math.ceil((measureBeach(start.x, start.z) + 8) / 4);
    pier.at(start, -angle);
    buildJetty(pier, span);
    pier.at(point(angle, radius + 4 + span - 17), -angle);
    buildPromenade(pier, dye);
  }

  const landing = pier.mesh();
  landing.name = "Harbour pier";
  landing.castShadow = landing.receiveShadow = true;
  scene.add(landing);
  const lens = mountLens(scene, origin);
  return (time: number) => {
    lens.rotation.y = -bearing + 0.65 * time;
  };
}
