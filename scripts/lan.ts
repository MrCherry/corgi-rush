import { once } from "node:events";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { isIPv4, type Socket } from "node:net";
import { networkInterfaces } from "node:os";
import { resolve } from "node:path";
import { createLobby } from "../server/index.mjs";
import { buildGame } from "./build";

type Interfaces = Record<
  string,
  { address: string; internal: boolean }[] | undefined
>;
const virtual =
  /^(utun|tun|tap|tailscale|docker|veth|br-|vmnet|vboxnet|wg|zt|bridge|vEthernet)/i;
const privateIPv4 = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

export function selectAddress(interfaces: Interfaces, host?: string) {
  const entries = Object.entries(interfaces);
  if (host)
    return entries.some(([, addresses]) =>
      addresses?.some((entry) => entry.address === host && isIPv4(host)),
    )
      ? host
      : undefined;

  for (const [name, addresses] of entries) {
    if (virtual.test(name)) continue;
    const match = addresses?.find(
      ({ address, internal }) =>
        !internal && isIPv4(address) && privateIPv4.test(address),
    );
    if (match) return match.address;
  }
}

async function serve(host: string, dir: string) {
  const server = createLobby(undefined, dir);
  const connections = new Set<Socket>();
  server.on("connection", (socket) => {
    connections.add(socket);
    socket.once("close", () => connections.delete(socket));
  });

  server.listen(Number(process.env.PORT ?? 0), host);
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw Error("Missing HTTP port");
  process.stdout.write(
    `Open http://${host}:${address.port}/ on every device. Press Ctrl+C to stop.\n`,
  );

  function stop() {
    server.close();
    for (const socket of connections) socket.destroy();
  }
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  await once(server, "close");
}

async function runLan() {
  const host = selectAddress(networkInterfaces(), process.env.HOST);
  if (!host)
    throw Error(
      "Connect to Wi-Fi or Ethernet and set HOST to your computer's LAN IPv4 address.",
    );
  await mkdir(".cache", { recursive: true });
  const dir = await mkdtemp(resolve(".cache/lan-"));
  try {
    await buildGame(process.cwd(), dir);
    await serve(host, dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

if (import.meta.main) await runLan();
