import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { join, resolve } from "node:path";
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
  await writeFile(join(root, "public", model), Buffer.alloc(65536, 7));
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
