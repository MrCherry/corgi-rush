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
    n = Math.ceil((radius + 1) * 3),
    cells = (n + 8) * 2;
  const coordinate = (i: number) =>
    Math.sign(i) *
    (Math.abs(i) <= n
      ? (Math.abs(i) * (radius + 1)) / n
      : radius + 1 + ((Math.abs(i) - n) * 13) / 8);
  const g = new THREE.PlaneGeometry(cells, cells, cells, cells).rotateX(
    -Math.PI / 2,
  );
  const pos = g.getAttribute("position"),
    uv = g.getAttribute("uv");
  const colors = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
  const craters = Array.from({ length: 106 }, () => ({
    p: point(random() * TAU, radius * Math.sqrt(random())),
    r: 1.32 + random() ** 2 * 6.7,
  }));
  for (let i = 0; i < pos.count; i++) {
    const x = coordinate(pos.getX(i)),
      z = coordinate(pos.getZ(i));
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
  // Only visit samples in a crater's local bounding square. The main
  // lunar lattice is three samples per metre, in both directions.
  const pad = cells / 2;
  for (const { p, r } of craters) {
    const span = r * 1.4;
    const minX = Math.max(0, pad + Math.floor((p.x - span) * 3));
    const maxX = Math.min(cells, pad + Math.ceil((p.x + span) * 3));
    const minZ = Math.max(0, pad + Math.floor((p.z - span) * 3));
    const maxZ = Math.min(cells, pad + Math.ceil((p.z + span) * 3));
    for (let row = minZ; row <= maxZ; row++) {
      for (let col = minX; col <= maxX; col++) {
        const i = row * (cells + 1) + col;
        const t = Math.hypot(pos.getX(i) - p.x, pos.getZ(i) - p.z) / r;
        const value =
          1 -
          0.39 * (1 - THREE.MathUtils.smoothstep(t, 0.53, 1.01)) +
          0.24 * Math.exp(-52 * (t - 1) ** 2);
        colors.setXYZ(
          i,
          colors.getX(i) * value,
          colors.getY(i) * value,
          colors.getZ(i) * value,
        );
      }
    }
  }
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

  // A continuous impact-basin rim, overlapping the edge of the height field.
  const sides = 316,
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
      const radius = width - 4 + 62 * t + 544 * u * (0.21 + 0.79 * u * u);
      const x = Math.sin(a) * radius,
        z = -Math.cos(a) * radius;
      const profile =
        0.5 +
        0.24 * Math.cos(8 * a) +
        0.14 * Math.sin(a * 21) +
        0.16 * Math.sin(a * 31);
      const broad = 1 - 0.71 * Math.exp(-13 * (1 - Math.cos(a + 0.2)));
      const y =
        -0.82 +
        ranges(x, z, width + 58) * 26 +
        Math.sin(t * 2.83) * (4 + 17 * profile) * broad +
        Math.sin(t * Math.PI) *
          (Math.sin(2.6 * x + z) * 1.12 +
            Math.sin(x * 0.31 - z * 0.46) * 1.6 +
            Math.cos(x * 0.8 + z * 0.74) * 0.67);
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
        map: material("rocks"),
        vertexColors: true,
        side: THREE.DoubleSide,
      }),
    ),
  );

  const batch = new Batch(),
    rock = new THREE.IcosahedronGeometry(1, 0);
  for (let i = 0; i < 1380; i++) {
    const far = i < 208;
    const p = point(
      random() * TAU,
      far ? radius + 5.3 + random() * 5 : Math.sqrt(random()) * radius,
    );
    if (footpaths(5).at(p.x, p.z) > 0.3) continue;
    const size = far
      ? 0.21 + random() ** 3 * 1.97
      : 0.016 + random() ** 2 * 0.086;
    p.y = elevationAt(5, p.x, p.z) - size * 0.11;
    batch.piece(
      rock,
      p,
      new THREE.Vector3(size * 1.54, size * 0.88, size),
      i % 2 ? 0x666677 : 0x858591,
    );
  }
  rock.dispose();
  const debris = batch.mesh();
  debris.castShadow = debris.receiveShadow = true;
  scene.add(debris);
}
