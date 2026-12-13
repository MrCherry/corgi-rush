import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  Sphere,
  DirectionalLight,
  FogExp2,
  MathUtils,
  PlaneGeometry,
  Vector3,
} from "three";

// The near lattice lines up with the Rapier heightfield. Extend the terrain
// beyond the camera's far plane using progressively broader samples. Keep
// texture coordinates in the original metric so the ground stays in focus.
export function terrainGrid(radius: number, halfSize: number, extend = true) {
  const inner = radius + 1,
    close = Math.ceil(2 * inner);
  const mid = Math.ceil((halfSize - inner) / 1.85);
  const far = extend ? 32 : 0;
  const half = close + mid + far,
    count = 2 * half;
  const samples = new Float32Array(count + 1);
  for (let i = 0; i <= half; i++) {
    const t = (i - close) / mid;
    const u = far ? (i - close - mid) / far : 0;
    const x =
      i <= close
        ? (inner * i) / close
        : i <= close + mid
          ? inner + (halfSize - inner) * (0.33 * t + 0.67 * t * t)
          : halfSize + (680 - halfSize) * (0.147 * u + 0.853 * u * u * u);
    samples[half + i] = x;
    samples[half - i] = -x;
  }
  const g = new PlaneGeometry(halfSize * 2, halfSize * 2, count, count);
  const { position, uv } = g.attributes;
  for (let row = 0; row <= count; row++) {
    for (let col = 0; col <= count; col++) {
      const i = row * (count + 1) + col;
      const x = samples[col],
        z = samples[row];
      position.setXYZ(i, x, 0, z);
      uv.setXY(i, 0.5 + x / (2 * halfSize), 0.5 - z / (2 * halfSize));
    }
  }
  return g;
}

// Fractured ranges in the distance keep the horizon three-dimensional
// from the jump plane. The inland edge is smooth under the near scenery.
export function ranges(x: number, z: number, edge: number) {
  const u = MathUtils.smoothstep(Math.hypot(x, z) - edge, 0, 96);
  if (!u) return 0;
  const ridge =
    Math.sin(0.051 * x + 0.026 * z + Math.sin(0.067 * z)) * 0.51 +
    Math.cos(0.039 * z - 0.022 * x) * 0.45 +
    Math.cos(0.123 * z + 0.113 * x) * 0.16;
  const crest = Math.max(0, 1.08 - Math.abs(ridge));
  return (
    u *
    (0.21 +
      crest * crest +
      0.14 * Math.sin(0.163 * x - 0.136 * z) +
      0.08 * Math.sin(0.471 * z + 0.147 * x))
  );
}

// Quantize the focus in the light's image plane. This holds a shadow
// texel still between frames, including during lateral camera travel.
// Above the treetops the orthographic view opens to cover the drop zone.
export function landscapeLight(
  key: DirectionalLight,
  radius: number,
  fog: FogExp2,
  thinning = 0.22,
) {
  const direction = key.position.clone().normalize();
  const across = new Vector3(direction.z, 0, -direction.x).normalize();
  const up = new Vector3().crossVectors(direction, across);
  const target = new Vector3();
  const camera = key.shadow.camera;
  const groundDensity = fog.density;
  const distance = radius + 116;
  key.position.copy(direction).multiplyScalar(distance);
  key.shadow.bias = -0.000065;
  key.shadow.normalBias = 0.021;
  camera.near = 1;
  camera.far = distance + radius + 26;
  const follow = (focus: Vector3) => {
    const altitude = MathUtils.smoothstep(focus.y, 9, 38);
    const half = MathUtils.lerp(32, radius + 42, altitude);
    fog.density = groundDensity * (1 - thinning * altitude);
    const texel = (2 * half) / key.shadow.mapSize.x;
    target.set(focus.x, 0, focus.z).multiplyScalar(1 - altitude);
    // Only the orthographic bounds move. Keep the world-space direction
    // fixed for atmosphere, reflections and screen-space light shafts.
    const x = texel * Math.round(target.dot(across) / texel);
    const y = texel * Math.round(target.dot(up) / texel);
    if (
      camera.right === x + half &&
      camera.top === y + half &&
      camera.left === x - half
    )
      return;
    camera.left = x - half;
    camera.right = x + half;
    camera.bottom = y - half;
    camera.top = y + half;
    camera.updateProjectionMatrix();
  };
  follow(new Vector3());
  return follow;
}

// Alternate indices for the distant valley. Leave every boundary vertex in
// place, even where an adjacent tile is still using the one-metre grid.
function distantIndices(
  stride: number,
  left: number,
  right: number,
  top: number,
  bottom: number,
) {
  const out: number[] = [];
  const id = (x: number, y: number) => x + y * stride;
  for (let y = top; y < bottom; ) {
    const y1 = y + Math.min(3, bottom - y === 4 ? 2 : bottom - y);
    for (let x = left; x < right; ) {
      const x1 = x + Math.min(3, right - x === 4 ? 2 : right - x);
      const a = id(x, y),
        b = id(x, y1),
        c = id(x1, y1),
        d = id(x1, y);
      if (x !== left && x1 !== right && y !== top && y1 !== bottom) {
        out.push(a, b, d, b, c, d);
      } else {
        const center = id(x + 1, y + 1);
        const fan = (from: number, to: number, step: number) => {
          for (let k = from; k !== to; k += step) out.push(center, k, k + step);
        };
        fan(a, b, x === left ? stride : b - a);
        fan(b, c, y1 === bottom ? 1 : c - b);
        fan(c, d, x1 === right ? -stride : d - c);
        fan(d, a, y === top ? -1 : a - d);
      }
      x = x1;
    }
    y = y1;
  }
  return out;
}

// Cull the near grid by tile. All tiles share the same position, normal,
// colour and UV buffers, including their boundary vertices, so there is no
// crack between visible tiles even at glancing camera angles.
export function tiledFloor(
  surface: Mesh<PlaneGeometry>,
  tiles = 4,
  levels?: ((focus: Vector3) => void)[],
) {
  const g = surface.geometry;
  const n = g.parameters.widthSegments;
  const source = g.index!.array;
  const pos = g.attributes.position;
  const result = new Group();
  const point = new Vector3();
  for (let row = 0; row < tiles; row++) {
    const top = Math.floor((row * n) / tiles),
      bottom = Math.floor(((row + 1) * n) / tiles);
    for (let col = 0; col < tiles; col++) {
      const lo = Math.floor((col * n) / tiles),
        hi = Math.floor(((col + 1) * n) / tiles);
      const indices = new Uint32Array(6 * (bottom - top) * (hi - lo));
      const bounds = new Box3();
      for (let j = top; j <= bottom; j++) {
        if (j < bottom)
          indices.set(
            source.subarray(6 * (j * n + lo), 6 * (j * n + hi)),
            6 * (j - top) * (hi - lo),
          );
        for (let i = lo; i <= hi; i++)
          bounds.expandByPoint(point.fromBufferAttribute(pos, j * (n + 1) + i));
      }
      const tile = new BufferGeometry();
      for (const name in g.attributes)
        tile.setAttribute(name, g.attributes[name]);
      if (levels && hi - lo >= 2 && bottom - top >= 2) {
        const coarse = distantIndices(n + 1, lo, hi, top, bottom);
        const both = new Uint32Array(indices.length + coarse.length);
        both.set(indices);
        both.set(coarse, indices.length);
        tile.setIndex(new BufferAttribute(both, 1));
        tile.setDrawRange(0, indices.length);
        let close = true;
        levels.push((focus) => {
          const next = bounds.distanceToPoint(focus) < (close ? 76 : 65);
          if (next === close) return;
          close = next;
          tile.setDrawRange(
            next ? 0 : indices.length,
            next ? indices.length : coarse.length,
          );
        });
      } else tile.setIndex(new BufferAttribute(indices, 1));
      tile.boundingBox = bounds;
      tile.boundingSphere = bounds.getBoundingSphere(new Sphere());
      const patch = new Mesh(tile, surface.material);
      patch.receiveShadow = surface.receiveShadow;
      result.add(patch);
    }
  }
  return result;
}
