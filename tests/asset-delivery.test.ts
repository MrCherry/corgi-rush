import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { SkinnedMesh } from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { buildGame } from "../scripts/build";
import { afterAll, beforeAll, expect, it } from "bun:test";
import { createLobby } from "../server/index.mjs";

const model = "royale/dog/shortstack.glb";
let root: string;
let origin: string;
let server: ReturnType<typeof createLobby>;

beforeAll(async () => {
  await mkdir(".cache", { recursive: true });
  root = await mkdtemp(resolve(".cache/corgi-assets-"));
  await mkdir(join(root, "public/royale/dog"), { recursive: true });
  await copyFile(join("public", model), join(root, "public", model));
  await writeFile(
    join(root, "index.html"),
    '<html><head></head><body><img src="./public/royale/ui/paw.svg"><script type="module" src="./main.js"></script></body></html>',
  );
  await writeFile(
    join(root, "main.js"),
    'import "./game.css"; document.title="Corgi";',
  );
  await writeFile(
    join(root, "game.css"),
    "body{background:url(./public/royale/ui/paw.svg) #071225}",
  );
  await mkdir(join(root, "public/royale/ui"));
  await writeFile(join(root, "public/royale/ui/paw.svg"), "<svg/>");

  await buildGame(root);
  server = createLobby(undefined, join(root, "dist"));
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  origin = "http://127.0.0.1:" + server.address().port;
});

afterAll(async () => {
  server?.close();
  if (root) await rm(root, { recursive: true, force: true });
});

it("serves the code license, asset terms and dependency notices with the game", async () => {
  const response = await fetch(origin + "/licenses.txt");
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
  const text = await response.text();
  for (const file of [
    "ASSET_LICENSE.md",
    "LICENSE",
    "THIRD_PARTY_NOTICES.md",
  ]) {
    const notice = await readFile(file, "utf8");
    expect(text.includes(notice)).toBe(true);
  }
});

it("resolves the browser entry directly with the Bun CLI", async () => {
  const output = join(root, "browser");
  const build = Bun.spawn(
    [process.execPath, "build", "./index.html", "--outdir", output],
    {
      stdout: "ignore",
      stderr: "pipe",
    },
  );
  expect(await build.exited, await build.stderr.text()).toBe(0);
  const html = await readFile(join(output, "index.html"), "utf8");
  expect(html).toMatch(/<script [^>]*src="[^"]+\.js"/);
  expect(html).not.toContain("main.ts");
});

it("bundles the game and serves public references from HTML and CSS", async () => {
  const page = await fetch(origin + "/?quality=low");
  const html = await page.text();
  expect(html).toContain('src="/royale/ui/paw.svg"');
  expect(html).not.toContain("./main.js");
  const scripts = html.match(/src="([^"]+\.js)"/);
  const styles = html.match(/href="([^"]+\.css)"/);
  expect(scripts).toBeTruthy();
  expect(styles).toBeTruthy();

  const js = await fetch(new URL(scripts![1], origin));
  const css = await fetch(new URL(styles![1], origin));
  expect(await js.text()).toContain("Corgi");
  expect(await css.text()).toContain("/royale/ui/paw.svg");
  const icon = await fetch(origin + "/royale/ui/paw.svg");
  expect(await icon.text()).toBe("<svg/>");
});

it.each(["glb", "js", "css"])(
  "serves the same %s bytes with and without gzip",
  async (extension) => {
    const assets = await readdir(join(root, "dist/assets"));
    const entry = assets.find((name) => name.endsWith("." + extension));
    const path = extension === "glb" ? model : "assets/" + entry;
    const expected = await readFile(join(root, "dist", path));
    const url = origin + "/" + path;

    const plain = await fetch(url, {
      headers: { "Accept-Encoding": "identity" },
    });
    expect(plain.headers.has("content-encoding")).toBe(false);
    expect(plain.headers.get("cache-control")).toContain(
      extension === "glb" ? "must-revalidate" : "immutable",
    );
    expect(Buffer.from(await plain.arrayBuffer()).equals(expected)).toBe(true);

    const compressed = await fetch(url, {
      headers: { "Accept-Encoding": "gzip" },
    });
    expect(compressed.headers.get("content-encoding")).toBe("gzip");
    expect(compressed.headers.get("vary")).toContain("Accept-Encoding");
    expect(compressed.headers.get("content-type")).toBe(
      plain.headers.get("content-type"),
    );
    expect(Buffer.from(await compressed.arrayBuffer()).equals(expected)).toBe(
      true,
    );
  },
);

it("revalidates the model without transferring it again", async () => {
  const url = origin + "/" + model;
  const first = await fetch(url);
  await first.arrayBuffer();
  const etag = first.headers.get("etag");
  expect(etag).toBeTruthy();
  const next = await fetch(url, { headers: { "If-None-Match": etag! } });
  expect(next.status).toBe(304);
});

async function loadDog(bytes: ArrayBuffer) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene } = await loader.parseAsync(bytes, "");
  const dog = scene.getObjectByName("Shortstack");
  if (!(dog instanceof SkinnedMesh)) throw new Error("Missing skinned dog");
  return dog;
}

function measureError(
  source: SkinnedMesh,
  built: SkinnedMesh,
  attribute: string,
) {
  const before = source.geometry.getAttribute(attribute);
  const after = built.geometry.getAttribute(attribute);
  expect(after.count).toBe(before.count);
  let error = 0;
  for (let i = 0; i < before.count; i++) {
    error = Math.max(
      error,
      Math.abs(before.getX(i) - after.getX(i)),
      Math.abs(before.getY(i) - after.getY(i)),
      Math.abs(before.getZ(i) - after.getZ(i)),
    );
  }
  return error;
}

function countMovedSkinVertices(source: SkinnedMesh, built: SkinnedMesh) {
  const before = source.geometry.getAttribute("position");
  const after = built.geometry.getAttribute("position");
  const uses = new Uint32Array(before.count);
  for (const index of source.geometry.index!.array) uses[index]++;

  let moved = 0;
  for (let i = 0; i < before.count; i++) {
    if (uses[i] === 1) continue;
    if (
      before.getX(i) !== after.getX(i) ||
      before.getY(i) !== after.getY(i) ||
      before.getZ(i) !== after.getZ(i)
    )
      moved++;
  }
  return moved;
}

it("delivers a compact dog with the authored skeleton, groom and coat controls", async () => {
  const original = await Bun.file(join(root, "public", model)).arrayBuffer();
  const response = await fetch(origin + "/" + model);
  const delivered = await response.arrayBuffer();
  expect(delivered.byteLength).toBeLessThan(original.byteLength / 2);
  expect(Bun.file(join(root, "dist", model + ".gz")).size).toBeLessThan(
    6000000,
  );

  const source = await loadDog(original);
  const built = await loadDog(delivered);
  const listBoneNames = (mesh: SkinnedMesh) =>
    mesh.skeleton.bones.map((bone) => bone.name);
  expect(listBoneNames(built)).toEqual(listBoneNames(source));
  expect(built.skeleton.boneInverses).toEqual(source.skeleton.boneInverses);
  expect(countMovedSkinVertices(source, built)).toBe(0);
  expect(measureError(source, built, "position")).toBeLessThan(0.000016);
  expect(measureError(source, built, "normal")).toBeLessThan(0.001);
  expect(built.geometry.index!.array).toEqual(source.geometry.index!.array);

  for (const name of [
    "skinIndex",
    "skinWeight",
    "color",
    "_look",
    "_projection",
    "_coatmask",
  ]) {
    const before = source.geometry.getAttribute(name);
    const after = built.geometry.getAttribute(name);
    expect(after.normalized).toBe(before.normalized);
    expect(after.array).toEqual(before.array);
  }
});
