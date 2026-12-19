import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { build } from "vite";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createLobby } from "../server/index.mjs";

const model = "royale/dog/shortstack.glb";
let root: string;
let origin: string;
let server: ReturnType<typeof createLobby>;

beforeAll(async () => {
  await mkdir(".cache", { recursive: true });
  root = await mkdtemp(resolve(".cache/corgi-assets-"));
  await mkdir(join(root, "public/royale/dog"), { recursive: true });
  await writeFile(join(root, "public", model), Buffer.alloc(65536, 7));
  await writeFile(
    join(root, "index.html"),
    '<script type="module" src="/main.js"></script>',
  );
  await writeFile(
    join(root, "main.js"),
    'import "./game.css"; document.title="Corgi";',
  );
  await writeFile(join(root, "game.css"), "body{background:#071225}");

  await build({
    root,
    configFile: resolve("vite.config.ts"),
    logLevel: "silent",
  });
  server = createLobby(undefined, join(root, "dist"));
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  origin = "http://127.0.0.1:" + server.address().port;
});

afterAll(async () => {
  server?.close();
  if (root) await rm(root, { recursive: true, force: true });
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
