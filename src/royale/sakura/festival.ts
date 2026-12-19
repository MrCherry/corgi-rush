import * as T from "three";
import { getDistricts } from "../districts";
import { elevationAt } from "../ground";
import { houseWorld, shelters, type Shelter } from "../shelters";
import { Batch, point, TAU } from "../valley/geometry";
import { footpaths } from "../valley/paths";

const V = T.Vector3;
type Random = () => number;
const paper = new T.SphereGeometry(1, 10, 6);
const cap = new T.CylinderGeometry(0.118, 0.118, 0.051, 8);
const wood = 0x321f2a;

function placeLantern(
  hardware: Batch,
  lamps: Batch,
  at: T.Vector3,
  tint: number,
) {
  const p = at.clone();
  p.y -= 0.41;
  hardware.beam(at, p, 0.014, wood);
  lamps.piece(paper, p, new V(0.21, 0.31, 0.21), tint);
  for (const sign of [-1, 1])
    hardware.piece(
      cap,
      p.clone().add(new V(0, 0.27 * sign, 0)),
      new V(1, 1, 1),
      wood,
    );
}

function stretchLanterns(
  hardware: Batch,
  lamps: Batch,
  left: Shelter,
  right: Shelter,
  district: number,
) {
  const anchor = (house: Shelter, sign: number) => {
    const { x, z } = houseWorld(
      house,
      sign * (house.width / 2 - 0.28),
      house.depth / 2,
    );
    const y = house.y + house.height;
    const hook = new V(x, Math.max(house.y + 4.57, y - 0.1), z);
    hardware.beam(new V(x, y - 0.22, z), hook, 0.063, wood);
    return hook;
  };
  const a = anchor(left, 1),
    b = anchor(right, -1);
  const lanterns = Math.ceil(a.distanceTo(b) / 1.52);
  const dye = [
    0xff3322, 0xffbc56, 0xff6d3d, 0xff3948, 0xffb875, 0xff381d, 0xff6e7c,
  ][district % 7];

  let last = a;
  for (let i = 1; i <= lanterns; i++) {
    const t = i / lanterns;
    const p = a.clone().lerp(b, t);
    p.y -= 2.68 * t * (1 - t);
    hardware.beam(last, p, 0.024, wood);
    if (i < lanterns) placeLantern(hardware, lamps, p, i % 3 ? dye : 0xffdd97);
    last = p;
  }
}

export function lightStreets(scene: T.Scene) {
  const houses = shelters(4);
  const hardware = new Batch(),
    lamps = new Batch();
  let first = 0;
  for (const [district, [, , , count]] of getDistricts(4).entries()) {
    for (let i = first; i + 1 < first + count; i += 2)
      stretchLanterns(hardware, lamps, houses[i], houses[i + 1], district);
    first += count;
  }

  const lights = new T.Mesh(
    lamps.geometry(),
    new T.MeshBasicMaterial({
      vertexColors: true,
      color: new T.Color(2.9, 2.1, 1.36),
    }),
  );
  lights.name = "Festival lights";
  scene.add(hardware.mesh(), lights);
}

function growIris() {
  const iris = new Batch();
  const head = new V(0, 0.42, 0);
  iris.beam(new V(0, -0.05, 0), head, 0.008, 0x67963c);
  for (let i = 0; i < 7; i++) {
    const a = 2.4 * i;
    const across = point(a + Math.PI / 2, 0.026);
    const tip = point(a, 0.09 + i * 0.017, 0.36 - i * 0.027);
    const axis = tip.clone().multiplyScalar(0.44);
    iris.face(
      i % 2 ? 0x54833a : 0x75a557,
      new V(0, -0.061, 0),
      axis.clone().sub(across),
      tip,
      axis.add(across),
    );
  }

  for (let i = 0; i < 6; i++) {
    const a = (TAU * i) / 6;
    const edge = (turn: number, d: number, h: number) =>
      head.clone().add(point(a + turn, d, h));
    const droop = i % 2 === 0;
    iris.face(
      droop ? 0x8855ec : 0xe9b6ff,
      head,
      edge(0.57, 0.055, 0.04),
      edge(0.19, droop ? 0.085 : 0.057, droop ? 0.008 : 0.084),
      edge(-0.19, droop ? 0.085 : 0.057, droop ? 0.008 : 0.084),
      edge(-0.57, 0.055, 0.04),
    );
  }
  iris.ball(head.add(new V(0, 0.026, 0)), 0.048, 0xffce65);
  return iris.geometry();
}

function gatherIrises(radius: number, random: Random) {
  const flowers: T.Matrix4[] = [];
  const transform = new T.Object3D();
  const trails = footpaths(4);
  const bed = (x: number, z: number, spread: number) => {
    for (let i = 0; i < 16; i++) {
      const u = x + (random() - 0.5) * spread,
        v = z + (random() - 0.5) * spread;
      if (trails.at(u, v) > 0.19) continue;
      transform.position.set(u, elevationAt(4, u, v), v);
      transform.rotation.y = random() * TAU;
      transform.scale.setScalar(0.66 + random() * 0.72);
      transform.updateMatrix();
      flowers.push(transform.matrix.clone());
    }
  };

  for (const h of shelters(4)) {
    for (const side of [-1, 1]) {
      const { x, z } = houseWorld(
        h,
        side * (h.width * 0.35),
        h.depth / 2 + 1.07,
      );
      bed(x, z, 1.33);
    }
  }
  for (let i = 0; i < 1900; i++) {
    const { x, z } = point(i * 2.4, Math.sqrt(random()) * radius);
    const y = elevationAt(4, x, z);
    if (y > 0.064 && y < 0.19) bed(x, z, 2.23);
  }

  return flowers;
}

function addIrisBeds(scene: T.Scene, flowers: T.Matrix4[]) {
  const mesh = new T.InstancedMesh(
    growIris(),
    new T.MeshLambertMaterial({
      vertexColors: true,
      side: T.DoubleSide,
    }),
    flowers.length,
  );
  mesh.name = "Iris beds";
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(mesh);

  const viewer = { value: new V() };
  const end = 50;
  mesh.material.onBeforeCompile = (shader) => {
    shader.uniforms.viewer = viewer;
    shader.vertexShader =
      "uniform vec3 viewer;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
       transformed *= 1.-smoothstep(31.,${end}.,distance(instanceMatrix[3].xyz,viewer));`,
      );
  };

  const last = new V(Infinity, 0, 0);
  const position = new V();
  const step = 5;
  return (focus: T.Vector3) => {
    viewer.value.copy(focus);
    if (last.distanceToSquared(focus) < step * step) return;
    last.copy(focus);
    mesh.count = 0;
    for (const matrix of flowers) {
      position.setFromMatrixPosition(matrix);
      if (position.distanceToSquared(focus) > (end + step + 1) ** 2) continue;
      mesh.setMatrixAt(mesh.count++, matrix);
    }
    mesh.visible = mesh.count > 0;
    mesh.instanceMatrix.needsUpdate = true;
  };
}

function gatherLilies(radius: number, random: Random) {
  const pads: T.Matrix4[] = [];
  const transform = new T.Object3D();
  for (let i = 0; i < 940; i++) {
    const center = point(TAU * random(), Math.sqrt(random()) * radius);
    if (elevationAt(4, center.x, center.z) > 0.067) continue;
    for (let j = 0; j < 12; j++) {
      const p = point(2.4 * j, 0.49 * Math.sqrt(j)).add(center);
      if (elevationAt(4, p.x, p.z) > 0.061) continue;
      transform.position.set(p.x, 0.094 + random() * 0.004, p.z);
      transform.scale.setScalar(0.11 + random() * 0.17);
      transform.rotation.y = random() * TAU;
      transform.updateMatrix();
      pads.push(transform.matrix.clone());
    }
  }
  return pads;
}

function addLilyFlower(flowers: Batch) {
  const center = new V(0, 0.19, 0);
  for (let j = 0; j < 11; j++) {
    const a = 2.4 * j;
    const petal = (turn: number, r: number, h: number) => point(a + turn, r, h);
    flowers.face(
      j % 2 ? 0xffc7ea : 0xfff0df,
      center,
      petal(0.52, 0.38, 0.27),
      petal(0, 0.68 - j * 0.034, 0.29 + j * 0.046),
      petal(-0.52, 0.38, 0.27),
    );
  }
  flowers.ball(new V(0, 0.31, 0), 0.33, 0xffab29);
}

function floatLilies(scene: T.Scene, radius: number, random: Random) {
  const places = gatherLilies(radius, random);
  const pads = new T.InstancedMesh(
    new T.CircleGeometry(1, 12, 0, TAU - 0.29).rotateX(-Math.PI / 2),
    new T.MeshLambertMaterial(),
    places.length,
  );
  pads.name = "Water lilies";

  const flowers = new Batch();

  for (const [i, matrix] of places.entries()) {
    pads.setMatrixAt(i, matrix);
    pads.setColorAt(
      i,
      new T.Color(0x1e6151).lerp(new T.Color(0x8da146), random()),
    );
    if (i % 6) continue;
    flowers.at(
      new V().setFromMatrixPosition(matrix),
      TAU * random(),
      0.13 + random() * 0.08,
    );
    addLilyFlower(flowers);
  }

  pads.receiveShadow = true;
  const blossoms = flowers.mesh();
  blossoms.receiveShadow = true;
  scene.add(pads, blossoms);
}

export function plantShallows(scene: T.Scene, radius: number, random: Random) {
  floatLilies(scene, radius, random);
  return addIrisBeds(scene, gatherIrises(radius, random));
}
