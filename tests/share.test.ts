import { expect, it } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

function launch(path: string) {
  return Bun.spawn([process.execPath, "scripts/share.ts"], {
    env: { ...process.env, PATH: path },
    stdout: "pipe",
    stderr: "pipe",
  });
}

it("explains how to install the tunnel client before building", async () => {
  const child = launch(resolve(".cache/no-executables"));
  expect(await child.exited).not.toBe(0);
  expect(await child.stderr.text()).toContain("brew install cloudflared");
});

async function installTestTunnel(dir: string, file: string) {
  await writeFile(
    join(dir, "cloudflared"),
    `#!${process.execPath}
const origin = process.argv[process.argv.indexOf("--url") + 1];
await Bun.write(${JSON.stringify(file)}, origin);
const page = await fetch(origin);
if (!(await page.text()).includes("Corgi Rush")) process.exit(2);
console.error("https://test-pack.trycloudflare.com");
process.exit(7);
`,
    { mode: 0o755 },
  );
}

it.skipIf(process.platform === "win32")(
  "shares the built game and closes its port when the tunnel stops",
  async () => {
    await mkdir(".cache", { recursive: true });
    const dir = await mkdtemp(resolve(".cache/share-test-"));
    const file = join(dir, "origin");
    await installTestTunnel(dir, file);

    const child = launch(dir);
    try {
      expect(await child.exited).toBe(7);
      expect(await child.stdout.text()).toContain(
        "https://test-pack.trycloudflare.com",
      );
      const origin = await Bun.file(file).text();
      expect(origin).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
      await expect(fetch(origin)).rejects.toThrow();
    } finally {
      child.kill();
      await rm(dir, { recursive: true, force: true });
    }
  },
);
