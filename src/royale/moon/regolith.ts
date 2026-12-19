import { addEquipment } from "./surface";
import { groves } from "../groves";
import { scatterEjecta } from "./gravel";
import { basins, measureImpact } from "./basins";
import { shadeDust } from "./dust";
import { lightApproaches } from "./approaches";
import { ranges, tiledFloor } from "../valley/terrain";
import * as THREE from "three";
import { elevationAt } from "../ground";
import { point, TAU } from "../valley/geometry";

type Random = () => number;

export function makeRegolith(
  scene: THREE.Scene,
  loader: THREE.TextureLoader,
  radius: number,
  random: Random,
) {
  const loadMap = (file: string) => {
    const map = loader.load(file + ".webp");
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    return map;
  };
  const dust = loadMap("dust");
  const normal = loader.load("normal.webp");
  normal.wrapS = normal.wrapT = THREE.RepeatWrapping;
  normal.anisotropy = 8;
  const rocks = loadMap("rocks");

  const g = buildSurface(radius, random);
  const viewer = new THREE.Vector3();
  const floor = new THREE.Mesh(g, shadeDust(dust, normal, rocks, viewer));
  floor.receiveShadow = true;
  const levels: ((focus: THREE.Vector3) => void)[] = [];
  scene.add(tiledFloor(floor, 7, levels));

  addRim(scene, radius + 14, rocks);
  addEquipment(scene, groves(5), rocks);
  lightApproaches(scene);
  const scatter = scatterEjecta(scene, radius, random, rocks, viewer);
  return (focus: THREE.Vector3) => {
    viewer.copy(focus);
    for (const update of levels) update(focus);
    scatter();
  };
}

function buildSurface(radius: number, random: Random) {
  const cells = (radius + 14) * 2;
  const g = new THREE.PlaneGeometry(cells, cells, cells, cells).rotateX(
    -Math.PI / 2,
  );
  const pos = g.getAttribute("position");
  const colors = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    const y = elevationAt(5, x, z);
    pos.setXYZ(i, x, y, z);
    const shade = 0.97 + 0.019 * y + 0.14 * (random() - 0.5);
    colors.setXYZ(i, 0.84 * shade, 0.9 * shade, 1.055 * shade);
  }

  for (const [x, z, r] of basins)
    shadeCrater(colors, cells, new THREE.Vector3(x, 0, z), r);
  for (let i = 0; i < radius * 0.73; i++) {
    const spot = point(random() * TAU, radius * Math.sqrt(random()));
    shadeCrater(colors, cells, spot, 1.55 + random() ** 3 * 5.2);
  }

  g.setAttribute("color", colors);
  g.computeVertexNormals();
  return g;
}

function shadeCrater(
  colors: THREE.BufferAttribute,
  cells: number,
  p: THREE.Vector3,
  r: number,
) {
  const pad = cells / 2;
  const span = r * 1.4;
  const minX = Math.max(0, pad + Math.floor(p.x - span));
  const maxX = Math.min(cells, pad + Math.ceil(p.x + span));
  const minZ = Math.max(0, pad + Math.floor(p.z - span));
  const maxZ = Math.min(cells, pad + Math.ceil(p.z + span));

  for (let row = minZ; row <= maxZ; row++) {
    for (let col = minX; col <= maxX; col++) {
      const i = row * (cells + 1) + col;
      const x = col - pad - p.x,
        z = row - pad - p.z;
      const angle = Math.atan2(z, x);
      const t = measureImpact(x, z, r);
      const streaks = 0.26 * Math.sin(angle * 23) + 0.12 * Math.cos(angle * 8);
      const value =
        1 -
        0.33 * (1 - THREE.MathUtils.smoothstep(t, 0.38, 0.94)) +
        (0.37 + streaks) * Math.exp(-45 * (t - 1) ** 2);
      colors.setXYZ(
        i,
        colors.getX(i) * value,
        colors.getY(i) * value,
        colors.getZ(i) * value,
      );
    }
  }
}

function addRim(scene: THREE.Scene, width: number, map: THREE.Texture) {
  const sides = 416,
    bands = 56,
    innerBands = 24;
  const horizon = new THREE.PlaneGeometry(1, 1, sides, bands);
  const v = horizon.getAttribute("position"),
    st = horizon.getAttribute("uv");
  const tint = new THREE.BufferAttribute(new Float32Array(v.count * 3), 3);

  for (let j = 0; j <= bands; j++)
    for (let i = 0; i <= sides; i++) {
      const a = (TAU * (i % sides)) / sides,
        t = Math.min(1, j / innerBands),
        u = Math.max(0, (j - innerBands) / (bands - innerBands)),
        offset = j * (sides + 1) + i;
      const radius = width - 4 + 77 * t + 544 * u * (0.21 + 0.79 * u * u);
      const x = Math.sin(a) * radius,
        z = -Math.cos(a) * radius;
      const y = calculateRimHeight(x, z, a, t, width);
      v.setXYZ(offset, x, y, z);
      const uOffset = 0.39 * Math.sin(0.073 * z + 0.031 * x) + 0.021 * y;
      const vOffset = 0.34 * Math.cos(0.045 * x - 0.056 * z) - 0.013 * y;
      st.setXY(offset, x / 18 + uOffset, z / 18 + vOffset);
      const shade = 1.32 - 0.43 * t;
      tint.setXYZ(offset, shade * 0.74, shade * 0.83, shade * 1.11);
    }

  horizon.setAttribute("color", tint);
  horizon.computeVertexNormals();
  scene.add(
    new THREE.Mesh(
      horizon,
      new THREE.MeshLambertMaterial({
        map,
        vertexColors: true,
        side: THREE.DoubleSide,
      }),
    ),
  );
}

function calculateRimHeight(
  x: number,
  z: number,
  a: number,
  t: number,
  width: number,
) {
  const profile =
    0.52 +
    0.28 * Math.cos(5 * a) +
    0.11 * Math.sin(13 * a) +
    0.13 * Math.sin(21 * a);
  const broad = 1 - 0.64 * Math.exp(-13 * (1 - Math.cos(a + 0.2)));
  const slope = THREE.MathUtils.smoothstep(t, 0.12, 0.95);
  const ledges =
    1.3 * Math.sin(0.28 * x + 0.09 * z) +
    1.2 * Math.sin(0.16 * x - 0.13 * z) +
    0.61 * Math.cos(0.51 * x + 0.22 * z);
  return (
    -1.32 +
    Math.sin(slope * 2.7) * (6 + 21 * profile + ledges) * broad +
    ranges(x * 0.46, z * 0.46, (width + 68) * 0.46) * 36
  );
}
