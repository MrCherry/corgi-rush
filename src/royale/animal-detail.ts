import {
  BufferAttribute,
  BufferGeometry,
  Vector3,
  type SkinnedMesh,
} from "three";

export function shareCoat(geometry: BufferGeometry, indices: BufferAttribute) {
  const mesh = new BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes))
    mesh.setAttribute(name, attribute);
  mesh.setIndex(indices);
  return mesh;
}

function separateHair(geometry: BufferGeometry) {
  const index = geometry.index!;
  const counts = new Uint16Array(geometry.getAttribute("position").count);
  for (const vertex of index.array) counts[vertex]++;

  const skin = new Uint32Array(index.count);
  let end = 0;
  const hairs = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    const b = index.getX(i + 1);
    const c = index.getX(i + 2);
    if (counts[a] === 1 && counts[b] === 1 && counts[c] === 1) {
      hairs.push(i);
      continue;
    }
    skin[end++] = a;
    skin[end++] = b;
    skin[end++] = c;
  }
  return { skin: skin.subarray(0, end), hairs };
}

function groupVertices(
  geometry: BufferGeometry,
  skin: Uint32Array,
  surfaceAt: (i: number) => number,
) {
  const { position, skinIndex } = geometry.attributes;
  const groups = new Uint16Array(position.count);
  for (const i of skin) {
    if (groups[i]) continue;
    groups[i] = 1 + skinIndex.getX(i) + 256 * surfaceAt(i);
  }
  return groups;
}

function clusterVertices(
  geometry: BufferGeometry,
  groups: Uint16Array,
  density: number,
) {
  const { position } = geometry.attributes;
  const cells = new Map<number, number>();
  const vertices = new Uint32Array(position.count);
  const nearest: number[] = [];
  const scores: number[] = [];
  const point = new Vector3();
  const center = new Vector3();

  for (let i = 0; i < position.count; i++) {
    if (!groups[i]) continue;
    point.fromBufferAttribute(position, i).multiplyScalar(density);
    const { x, y, z } = center.copy(point).round();
    const key = ((groups[i] * 512 + x) * 512 + y) * 512 + z;

    const cell = cells.get(key) ?? cells.size;
    const score = point.distanceToSquared(center);
    if (cell === cells.size || score < scores[cell]) {
      cells.set(key, cell);
      nearest[cell] = i;
      scores[cell] = score;
    }
    vertices[i] = cell;
  }
  return { vertices, nearest };
}

function simplifyCoat(
  geometry: BufferGeometry,
  groups: Uint16Array,
  surface: Uint32Array,
  density: number,
) {
  const { vertices, nearest } = clusterVertices(geometry, groups, density);
  const order = [];
  for (let i = 0; i < surface.length; i += 3) {
    const a = nearest[vertices[surface[i]]];
    const b = nearest[vertices[surface[i + 1]]];
    const c = nearest[vertices[surface[i + 2]]];
    if (a !== b && b !== c && c !== a) order.push(a, b, c);
  }
  const index = new BufferAttribute(new Uint32Array(order), 1);
  return shareCoat(geometry, index);
}

export function prepareSkin(
  geometry: BufferGeometry,
  surfaceAt: (i: number) => number,
) {
  const { skin, hairs } = separateHair(geometry);
  const groups = groupVertices(geometry, skin, surfaceAt);
  const levels = [96, 48, 20].map((density) =>
    simplifyCoat(geometry, groups, skin, density),
  );
  return { skin, hairs, levels };
}

function useShadowSilhouette(mesh: SkinnedMesh, silhouette: BufferGeometry) {
  let index: BufferAttribute | undefined;
  let start = 0;
  let count = 0;
  mesh.onBeforeShadow = () => {
    const geometry = mesh.geometry;
    if (geometry.index!.count <= silhouette.index!.count) return;
    index = geometry.index!;
    start = geometry.drawRange.start;
    count = geometry.drawRange.count;
    geometry.setIndex(silhouette.index);
    geometry.setDrawRange(0, silhouette.drawRange.count);
  };
  mesh.onAfterShadow = () => {
    if (!index) return;
    mesh.geometry.setIndex(index);
    mesh.geometry.setDrawRange(start, count);
    index = undefined;
  };
}

function selectDetail(size: number, low: boolean, previous: number) {
  if (size >= (previous > 0 ? 0.17 : 0.155)) return 0;
  const scale = low ? size * 0.55 : size;
  if (scale >= (previous > 1 ? 0.084 : 0.075)) return 1;
  if (scale >= (previous > 2 ? 0.039 : 0.035)) return 2;
  return 3;
}

export function bindSkinDetail(mesh: SkinnedMesh, levels: BufferGeometry[]) {
  useShadowSilhouette(mesh, levels[2]);
  let detail = 0;
  return (size: number, low: boolean) => {
    detail = selectDetail(size, low, detail);
    mesh.geometry = levels[detail];
  };
}
