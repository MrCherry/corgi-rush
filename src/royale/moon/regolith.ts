import { paintPaths, footpaths } from "../valley/paths";
import { ranges, tiledFloor } from "../valley/terrain";
import * as THREE from "three";
import { elevationAt } from "../ground";
import { Batch, point, TAU } from "../valley/geometry";

type Random = () => number;

export function makeRegolith(
  scene: THREE.Scene,
  loader: THREE.TextureLoader,
  radius: number,
  random: Random,
) {
  const material = (file: string) => {
    const map = loader.load(file + ".webp");
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    return map;
  };
  const dust = material("dust");
  const normal = loader.load("normal.webp");
  normal.wrapS = normal.wrapT = THREE.RepeatWrapping;
  normal.anisotropy = 8;
  const width = radius + 14,
    cells = width * 2;
  const g = new THREE.PlaneGeometry(cells, cells, cells, cells).rotateX(
    -Math.PI / 2,
  );
  const pos = g.getAttribute("position"),
    uv = g.getAttribute("uv");
  const colors = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
  const craters = Array.from({ length: Math.round(radius * 1.35) }, () => ({
    p: point(random() * TAU, radius * Math.sqrt(random())),
    r: 2.3 + random() ** 3 * 14.8,
  }));
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    const y = elevationAt(5, x, z);
    pos.setXYZ(i, x, y, z);
    uv.setXY(i, x / 4.32, -z / 4.32);
    const shade =
      0.94 +
      0.085 * Math.sin(0.63 * x - 0.44 * z) +
      0.045 * Math.cos(0.26 * x + 0.11 * z) +
      random() * 0.075;
    colors.setXYZ(i, 0.69 * shade, 0.832 * shade, shade * 1.094);
  }
  for (const { p, r } of craters) shadeCrater(colors, cells, p, r);
  g.setAttribute("color", colors);
  paintPaths(5, pos, colors);
  g.computeVertexNormals();
  const floor = new THREE.Mesh(
    g,
    new THREE.MeshStandardMaterial({
      map: dust,
      normalMap: normal,
      normalScale: new THREE.Vector2(0.6, 0.6),
      vertexColors: true,
      roughness: 0.89,
    }),
  );
  floor.receiveShadow = true;
  scene.add(tiledFloor(floor, 7));

  addRim(scene, width, material("rocks"));
  return scatterEjecta(scene, radius, random);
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
      const t =
        Math.hypot(x, z) / r +
        0.035 * Math.sin(angle * 7 + r) +
        0.025 * Math.cos(angle * 13);
      const value =
        1 -
        0.39 * (1 - THREE.MathUtils.smoothstep(t, 0.53, 1.01)) +
        (0.35 + 0.12 * Math.sin(angle * 23)) * Math.exp(-42 * (t - 1) ** 2);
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
      st.setXY(offset, x / 12, z / 12);
      const shade = 0.48 + 0.35 * t;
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

function scatterEjecta(scene: THREE.Scene, radius: number, random: Random) {
  const paths = footpaths(5);
  const rock = new THREE.IcosahedronGeometry(1, 0);
  const tiles = new Map<string, Batch>();
  const spin = new THREE.Quaternion();
  for (let i = 0; i < radius * 32; i++) {
    const p = point(random() * TAU, Math.sqrt(random()) * radius);
    if (paths.at(p.x, p.z) > 0.3) continue;
    const key = Math.floor(p.x / 48) + "," + Math.floor(p.z / 48);
    const batch = tiles.get(key) ?? new Batch();
    tiles.set(key, batch);
    const size = 0.024 + random() ** 3 * 0.132;
    p.y = elevationAt(5, p.x, p.z) - size * 0.12;
    spin.setFromEuler(new THREE.Euler(random() * 0.4, random() * TAU, 0.12));
    batch.piece(
      rock,
      p,
      new THREE.Vector3(size * 1.54, size * 0.76, size),
      i % 3 ? 0x555566 : 0xa8a4ab,
      spin,
    );
  }
  rock.dispose();
  const debris = Array.from(tiles.values(), (batch) => {
    const mesh = batch.mesh();
    mesh.receiveShadow = true;
    mesh.geometry.computeBoundingSphere();
    scene.add(mesh);
    return mesh;
  });
  return (focus: THREE.Vector3) => {
    for (const mesh of debris) {
      const bounds = mesh.geometry.boundingSphere!;
      mesh.visible =
        bounds.center.distanceToSquared(focus) < (bounds.radius + 55) ** 2;
    }
  };
}

function calculateRimHeight(
  x: number,
  z: number,
  a: number,
  t: number,
  width: number,
) {
  const profile =
    0.5 +
    0.24 * Math.cos(8 * a) +
    0.14 * Math.sin(a * 21) +
    0.16 * Math.sin(a * 31);
  const broad = 1 - 0.71 * Math.exp(-13 * (1 - Math.cos(a + 0.2)));
  return (
    -0.82 +
    ranges(x, z, width + 68) * 42 +
    Math.sin(t * 2.83) * (7 + 29 * profile) * broad +
    Math.sin(t * Math.PI) *
      (Math.sin(2.6 * x + z) * 1.12 +
        Math.sin(x * 0.31 - z * 0.46) * 1.6 +
        Math.cos(x * 0.8 + z * 0.74) * 0.67)
  );
}
