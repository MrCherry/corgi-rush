import { expect, it, vi } from "bun:test";
import { mkdtemp, mkdir, readFile, readdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Texture, TextureLoader, type WebGLRenderer } from "three";
import { buildGame } from "../scripts/build";

async function readGameChunks(dir: string) {
  const folder = join(dir, "assets");
  const chunks = new Map<string, string>();
  const entries = await readdir(folder);

  for (const entry of entries) {
    if (!entry.endsWith(".js")) continue;
    chunks.set("/assets/" + entry, await readFile(join(folder, entry), "utf8"));
  }
  return chunks;
}

function readInitialScripts(html: string, chunks: Map<string, string>) {
  const paths = new Set(
    [...html.matchAll(/(?:src|href)="([^"]+\.js)"/g)].map((match) => match[1]),
  );
  const parser = new Bun.Transpiler({ loader: "js" });

  for (const path of paths) {
    const source = chunks.get(path)!;
    for (const dependency of parser.scanImports(source)) {
      if (dependency.kind === "import-statement") paths.add(dependency.path);
    }
  }
  return [...paths].map((path) => chunks.get(path)).join("\n");
}

it("starts the 3D menu without physics, cats or other arenas and delivers each arena separately", async () => {
  await mkdir(".cache", { recursive: true });
  const dir = await mkdtemp(resolve(".cache/arena-delivery-"));
  try {
    await buildGame(process.cwd(), dir);
    const chunks = await readGameChunks(dir);
    const html = await readFile(join(dir, "index.html"), "utf8");
    const initial = readInitialScripts(html, chunks);

    expect(initial.includes("shortstack.glb")).toBe(true);
    expect(initial.includes("rapier_wasm3d_bg.wasm")).toBe(false);
    expect(initial.includes("/royale/cats/")).toBe(false);
    expect(initial.includes("/royale/lodges/")).toBe(false);
    const maps = [
      "coast_sand_04.webp",
      "midnight.webp",
      "sundown.webp",
      "fuji.webp",
      '"/royale/moon/"',
    ];
    const files = maps.map((texture) => {
      expect(initial.includes(texture)).toBe(false);
      return [...chunks].find(([, source]) => source.includes(texture))?.[0];
    });
    expect(files).not.toContain(undefined);
    expect(new Set(files).size).toBe(maps.length);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it("reuses the 3D menu when opening Pinepeak and keeps the preview if a full texture fails", async () => {
  const requests: string[] = [];
  const disposed = new Set<string>();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const load = vi
    .spyOn(TextureLoader.prototype, "load")
    .mockImplementation(function (
      this: TextureLoader,
      file,
      onLoad,
      _,
      onError,
    ) {
      requests.push(this.path + file);
      const texture = new Texture();
      texture.addEventListener("dispose", () => disposed.add(file));
      if (file === "/royale/valley/alps.webp")
        queueMicrotask(() => onError?.(new Error("offline")));
      else queueMicrotask(() => onLoad?.(texture));
      return texture;
    });
  try {
    const { makeBackdrop } = await import("../src/royale/arena");
    const renderer = { shadowMap: {} } as WebGLRenderer;
    const backdrop = makeBackdrop(renderer);
    expect(requests.length).toBeGreaterThan(0);
    expect(requests.every((path) => path.startsWith("/royale/title/"))).toBe(
      true,
    );
    const preview = requests.slice();
    await backdrop.landscape.loadFullSize();
    await backdrop.landscape.loadFullSize();
    expect(warn).toHaveBeenCalledOnce();
    expect(disposed.has("alps.webp")).toBe(false);
    expect(disposed.has("grass.webp")).toBe(true);
    expect(requests.slice(preview.length)).toEqual(
      preview.map((path) => path.replace("/title/", "/valley/")),
    );
  } finally {
    load.mockRestore();
    warn.mockRestore();
  }
});

it("shares downloads and image data for repeated ball materials while keeping independent samplers", async () => {
  const { ball } = await import("../src/royale/props");
  const load = vi
    .spyOn(TextureLoader.prototype, "load")
    .mockImplementation((_, onLoad) => {
      const texture = new Texture();
      queueMicrotask(() => onLoad?.(texture));
      return texture;
    });
  try {
    const { loadSceneTextures } = await import("../src/royale/scene-textures");
    const [first, second] = await loadSceneTextures(() => [
      ball().material.bumpMap!,
      ball().material.bumpMap!,
    ]);
    expect(load).toHaveBeenCalledTimes(1);
    first.repeat.set(3, 5);
    expect(second.repeat.x).toBe(2);
    expect(first.source).toBe(second.source);
    expect(first.version).toBeGreaterThan(0);
  } finally {
    load.mockRestore();
  }
});

it("can finish loading another arena while an abandoned room still has a texture in flight", async () => {
  const { SceneTextures, loadSceneTextures } =
    await import("../src/royale/scene-textures");
  const pending = new Map<string, () => void>();
  const load = vi
    .spyOn(TextureLoader.prototype, "load")
    .mockImplementation((file, onLoad) => {
      const texture = new Texture();
      pending.set(file, () => onLoad?.(texture));
      return texture;
    });

  try {
    const first = loadSceneTextures(() =>
      new SceneTextures().load("first.webp"),
    );
    const next = loadSceneTextures(() => new SceneTextures().load("next.webp"));
    pending.get("next.webp")!();
    expect((await next).version).toBeGreaterThan(0);
    pending.get("first.webp")!();
    expect((await first).version).toBeGreaterThan(0);
  } finally {
    load.mockRestore();
  }
});
