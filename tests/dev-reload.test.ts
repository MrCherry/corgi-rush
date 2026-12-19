import { expect, it } from "bun:test";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createGameServer } from "../scripts/serve";

it("notifies the running game after rebuilding scripts, public files and HTML", async () => {
  const root = await mkdtemp(join(tmpdir(), "corgi-dev-"));
  const entry = '<script type="module" src="./src/game/main.ts"></script>';
  await mkdir(join(root, "src/game"), { recursive: true });
  await mkdir(join(root, "public/royale/dog"), { recursive: true });
  const rig = "public/royale/dog/shortstack.glb";
  await copyFile(rig, join(root, rig));
  await writeFile(join(root, "index.html"), entry);
  await writeFile(join(root, "src/game/main.ts"), 'document.title = "Old";');
  await writeFile(join(root, "public/info.txt"), "Old");

  const server = await createGameServer("dev", root);
  try {
    await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
    const address = server.address();
    if (!address || typeof address === "string")
      throw Error("Missing HTTP port");
    const origin = "http://127.0.0.1:" + address.port;
    const read = async (path: string) => (await fetch(origin + path)).text();
    const html = await read("/?room=abc");
    expect(html).toContain('new EventSource("/__reload")');
    expect(html).toContain("location.reload()");

    const events = await fetch(origin + "/__reload", {
      signal: AbortSignal.timeout(8000),
    });
    expect(events.headers.get("content-type")).toContain("text/event-stream");
    const messages = events
      .body!.pipeThrough(new TextDecoderStream())
      .getReader();
    async function readVersion() {
      const { value } = await messages.read();
      expect(value).toMatch(/^data: \d+\n\n$/);
      return Number(value!.slice(6));
    }

    const initial = await readVersion();
    const main = join(root, "src/game/main.ts");
    await writeFile(main, 'document.title = "Intermediate";');
    await writeFile(main, 'document.title = "Updated";');
    const changed = await readVersion();
    expect(changed).toBeGreaterThan(initial);

    const script = (await read("/")).match(/src="([^"]+\.js)"/)![1];
    expect(await read(script)).toContain("Updated");

    await writeFile(join(root, "public/info.txt"), "New information");
    const published = await readVersion();
    expect(published).toBeGreaterThan(changed);
    expect(await read("/info.txt")).toBe("New information");

    await writeFile(
      join(root, "index.html"),
      "<title>New title</title>" + entry,
    );
    expect(await readVersion()).toBeGreaterThan(published);
    expect(await read("/index.html")).toContain("New title");
  } finally {
    await new Promise<void>((done) => server.close(() => done()));
    await rm(root, { force: true, recursive: true });
  }
});
