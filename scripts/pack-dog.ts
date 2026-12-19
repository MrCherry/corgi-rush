import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { MeshoptEncoder } from "meshoptimizer/meshopt_encoder.module.js";

const meshopt = "EXT_meshopt_compression";
const quantization = "KHR_mesh_quantization";
const modelPath = "royale/dog/shortstack.glb";
const positionScale = 65536;
const signedShort = 5122;

interface Stream {
  bufferView: number;
  count: number;
  componentType: number;
  normalized?: boolean;
  min?: number[];
  max?: number[];
}

interface Primitive {
  attributes: { POSITION: number; NORMAL: number };
  indices: number;
}

interface DogExport {
  meshes: { primitives: Primitive[] }[];
  accessors: Stream[];
  bufferViews: { byteOffset: number; byteLength: number }[];
  buffers: { byteLength: number }[];
}

function readStream(model: DogExport, binary: Buffer, index: number) {
  const { bufferView } = model.accessors[index];
  const { byteOffset, byteLength } = model.bufferViews[bufferView];
  return binary.subarray(byteOffset, byteOffset + byteLength);
}

function quantizeHair(model: DogExport, binary: Buffer) {
  const { attributes, indices } = model.meshes[0].primitives[0];
  const positions = model.accessors[attributes.POSITION];
  const index = readStream(model, binary, indices);
  const vertices = readStream(model, binary, attributes.POSITION);
  const uses = new Uint32Array(positions.count);
  for (const id of new Uint32Array(
    index.buffer,
    index.byteOffset,
    index.byteLength / 4,
  )) {
    uses[id]++;
  }

  const data = new Float32Array(
    vertices.buffer,
    vertices.byteOffset,
    positions.count * 3,
  );
  positions.min = [Infinity, Infinity, Infinity];
  positions.max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < data.length; i++) {
    if (uses[Math.floor(i / 3)] === 1)
      data[i] = Math.round(data[i] * positionScale) / positionScale;
    const axis = i % 3;
    positions.min[axis] = Math.min(positions.min[axis], data[i]);
    positions.max[axis] = Math.max(positions.max[axis], data[i]);
  }
}

function packNormals(bytes: Buffer, stream: Stream) {
  const { count } = stream;
  const normals = new Float32Array(bytes.buffer, bytes.byteOffset, count * 3);
  const padded = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    padded[i * 4] = normals[i * 3];
    padded[i * 4 + 1] = normals[i * 3 + 1];
    padded[i * 4 + 2] = normals[i * 3 + 2];
  }
  stream.componentType = signedShort;
  stream.normalized = true;
  return MeshoptEncoder.encodeFilterOct(padded, count, 8, 13);
}

function writeGlb(document: object, data: Buffer) {
  const json = Buffer.from(JSON.stringify(document));
  const padded = Buffer.alloc((json.length + 3) & ~3, 32);
  json.copy(padded);

  const header = Buffer.alloc(20);
  header.write("glTF");
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + padded.length + data.length, 8);
  header.writeUInt32LE(padded.length, 12);
  header.write("JSON", 16);

  const binary = Buffer.alloc(8);
  binary.writeUInt32LE(data.length);
  binary.write("BIN", 4);
  return Buffer.concat([header, padded, binary, data]);
}

function packStream(
  model: DogExport,
  binary: Buffer,
  index: number,
  offset: number,
) {
  const primitive = model.meshes[0].primitives[0];
  const stream = model.accessors[index];
  const data = readStream(model, binary, index);
  const normal = primitive.attributes.NORMAL === index;
  const bytes = normal ? packNormals(data, stream) : data;

  const mode = primitive.indices === index ? "INDICES" : "ATTRIBUTES";
  const { count } = stream;
  const byteStride = bytes.length / count;
  const packed = MeshoptEncoder.encodeGltfBuffer(
    bytes,
    count,
    byteStride,
    mode,
  );

  const encoded = {
    buffer: 0,
    byteOffset: offset,
    byteLength: packed.length,
    byteStride,
    mode,
    count,
    filter: normal ? "OCTAHEDRAL" : undefined,
  };
  const decoded = {
    buffer: 1,
    byteOffset: model.bufferViews[stream.bufferView].byteOffset,
    byteLength: bytes.length,
    byteStride: normal ? byteStride : undefined,
    extensions: { [meshopt]: encoded },
  };
  return { packed, decoded };
}

async function encodeDog(source: Buffer) {
  await MeshoptEncoder.ready;
  const end = 20 + source.readUInt32LE(12);
  const model: DogExport = JSON.parse(source.toString("utf8", 20, end));
  const binary = source.subarray(end + 8);
  quantizeHair(model, binary);

  const chunks: Uint8Array[] = [];
  let offset = 0;

  for (const [index, stream] of model.accessors.entries()) {
    const { packed, decoded } = packStream(model, binary, index, offset);
    model.bufferViews[stream.bufferView] = decoded;
    const padding = Buffer.alloc(-packed.length & 3);
    chunks.push(packed, padding);
    offset += packed.length + padding.length;
  }

  const extensions = [meshopt, quantization];
  const document = {
    ...model,
    extensionsUsed: extensions,
    extensionsRequired: extensions,
    buffers: [{ byteLength: offset }, ...model.buffers],
  };
  return writeGlb(document, Buffer.concat(chunks));
}

export async function packDog(root: string, staging: string) {
  const target = join(staging, modelPath);
  const source = await readFile(target);
  const version = Bun.hash(await readFile(import.meta.path));
  const directory = join(root, ".cache");
  const cache = join(
    directory,
    `shortstack-${version}-${Bun.hash(source)}.glb`,
  );

  if (!existsSync(cache)) {
    const packed = await encodeDog(source);
    await mkdir(directory, { recursive: true });
    const temporary = cache + "." + crypto.randomUUID();
    await writeFile(temporary, packed);
    await rename(temporary, cache);
  }
  await copyFile(cache, target);
}
