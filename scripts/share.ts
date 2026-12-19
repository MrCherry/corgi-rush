import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { createInterface } from "node:readline";
import { createLobby } from "../server/index.mjs";
import { buildGame } from "./build";

function createReporter() {
  let announced = false;
  return (line: string) => {
    const url = line.match(
      /https:\/\/[a-z0-9-]+\.trycloudflare\.com(?=[/\s|]|$)/i,
    )?.[0];
    if (!announced && url) {
      announced = true;
      process.stdout.write(
        "\nOpen this public link and share it with your friends\n" +
          url +
          "\n\n",
      );
    } else if (!line.includes(" INF ")) {
      process.stderr.write(line + "\n");
    }
  };
}

async function runTunnel(executable: string, origin: string) {
  const tunnel = spawn(
    executable,
    ["tunnel", "--no-autoupdate", "--grace-period", "1s", "--url", origin],
    {
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let stopping = false;

  function stop() {
    if (stopping) return;
    stopping = true;
    tunnel.kill("SIGTERM");
    setTimeout(() => tunnel.kill("SIGKILL"), 3000).unref();
  }

  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  try {
    const report = createReporter();
    for (const input of [tunnel.stdout, tunnel.stderr])
      createInterface({ input }).on("line", report);

    const [code] = await once(tunnel, "close");
    if (stopping) return 0;
    console.error(
      "Cloudflare Tunnel closed. Run bun run share to get a new link.",
    );
    return code || 1;
  } finally {
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
  }
}

async function shareGame() {
  const executable = Bun.which("cloudflared");
  if (!executable) {
    console.error(
      "Install cloudflared first. On macOS run brew install cloudflared.\nhttps://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/",
    );
    return 1;
  }

  process.stdout.write(
    "Building Corgi Rush. Anyone with the link can join. Press Ctrl+C to stop sharing.\n",
  );
  await mkdir(".cache", { recursive: true });
  const dir = await mkdtemp(resolve(".cache/share-"));
  try {
    await buildGame(process.cwd(), dir);
    return await serveGame(executable, dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function serveGame(executable: string, dir: string) {
  process.env.STUN_URL ??= "stun:stun.cloudflare.com:3478";
  const server = createLobby(undefined, dir);
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string")
      throw Error("Missing HTTP port");
    return await runTunnel(executable, "http://127.0.0.1:" + address.port);
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

process.exitCode = await shareGame();
