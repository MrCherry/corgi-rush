import { expect, it } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

function launch(path: string) {
  return Bun.spawn([process.execPath, "scripts/share.ts"], {
    env: { ...process.env, PATH: path, STUN_URL: undefined },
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
const page = await fetch(origin);
if (!(await page.text()).includes("Corgi Rush")) process.exit(2);
const socket = new WebSocket(origin.replace("http:", "ws:") + "/lobby");
const profile = { name: "Scout", coat: 0, bandana: 0, sex: "male", ears: "up" };
socket.onopen = () => {
  socket.send(JSON.stringify({ type: "hello", version: 2, id: "a".repeat(32), profile }));
  socket.send(JSON.stringify({ type: "create", region: 0, bots: false }));
};
const endpoint = await new Promise(resolve => {
  const timeout = setTimeout(() => process.exit(3), 3000);
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.type !== "room") return;
    clearTimeout(timeout);
    resolve(message.stunUrl);
  };
});
await Bun.write(${JSON.stringify(file)}, JSON.stringify({origin, endpoint}));
await Bun.write(Bun.stderr, "https://test-pack.trycloudflare.com\\n");
socket.close();
process.exitCode = 7;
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
      const [code, output, errors] = await Promise.all([
        child.exited,
        child.stdout.text(),
        child.stderr.text(),
      ]);
      expect(code, errors).toBe(7);
      expect(output, errors).toContain("https://test-pack.trycloudflare.com");
      const { origin, endpoint } = await Bun.file(file).json();
      expect(endpoint).toBe("stun:stun.cloudflare.com:3478");
      expect(origin).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
      await expect(fetch(origin)).rejects.toThrow();
    } finally {
      child.kill();
      await rm(dir, { recursive: true, force: true });
    }
  },
);
