import { once } from "node:events";
import { readFileSync, watch } from "node:fs";
import { createServer, type Server, type ServerResponse } from "node:http";
import { join } from "node:path";
import { parseArgs } from "node:util";
import sirv from "sirv";
import { attachLobby, createLobby, setTextHeaders } from "../server/index.mjs";
import { buildGame } from "./build.ts";

function watchGame(root: string, rebuild: () => Promise<void>) {
  let pending = Promise.resolve();
  let timer: ReturnType<typeof setTimeout>;
  function onChange() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      pending = pending.then(rebuild).catch(console.error);
    }, 60);
  }

  const watchers = [
    watch(root, (_, path) => {
      if (path === "index.html") onChange();
    }),
    watch(join(root, "src"), { recursive: true }, onChange),
    watch(join(root, "public"), { recursive: true }, onChange),
  ];
  return () => {
    clearTimeout(timer);
    for (const watcher of watchers) watcher.close();
  };
}

export async function createGameServer(
  mode: "dev" | "preview",
  root = process.cwd(),
) {
  if (mode === "preview") return createLobby(undefined, join(root, "dist"));

  const output = join(root, ".cache/dev");
  const files = sirv(output, { dev: true, setHeaders: setTextHeaders });
  const clients = new Set<ServerResponse>();
  let version = Date.now();
  let page: string;

  async function rebuild() {
    await buildGame(root, output, true);
    const html = readFileSync(join(output, "index.html"), "utf8");
    version++;
    const script = `<script>
      new EventSource("/__reload").onmessage = event => {
        if (event.data !== "${version}") location.reload();
      };
    </script>`;
    page = html.includes("</body>")
      ? html.replace("</body>", script + "</body>")
      : html + script;
    for (const client of clients) client.write(`data: ${version}\n\n`);
  }

  await rebuild();
  const server = createServer((request, response) => {
    const path = request.url?.split("?")[0];
    if (path === "/__reload") {
      response.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-store",
      });
      clients.add(response);
      response.on("close", () => clients.delete(response));
      response.write(`data: ${version}\n\n`);
    } else if (path === "/" || path === "/index.html") {
      response.writeHead(200, {
        "Content-Type": "text/html;charset=utf-8",
        "Cache-Control": "no-store",
      });
      response.end(page);
    } else {
      files(request, response);
    }
  });

  attachLobby(server);
  const stop = watchGame(root, rebuild);
  const close = server.close.bind(server);
  server.close = (callback) => {
    stop();
    for (const client of clients) client.end();
    return close(callback);
  };
  return server;
}

async function listen(server: Server, defaultPort: number) {
  const args = process.argv.slice(3);
  const { values } = parseArgs({
    args: args.map((arg, i) =>
      arg === "--host" && !args[i + 1]?.match(/^[^-]/) ? "--host=0.0.0.0" : arg,
    ),
    options: {
      host: { type: "string" },
      port: { type: "string" },
      strictPort: { type: "boolean" },
    },
  });
  const host = values.host ?? process.env.HOST ?? "127.0.0.1";
  let port = Number(values.port ?? process.env.PORT ?? defaultPort);

  for (;;) {
    try {
      server.listen(port, host);
      await once(server, "listening");
      break;
    } catch (error) {
      const occupied =
        error instanceof Error &&
        "code" in error &&
        error.code === "EADDRINUSE";
      if (values.strictPort || !occupied) throw error;
      port++;
    }
  }

  const address = server.address();
  if (!address || typeof address === "string") throw Error("Missing HTTP port");
  const hostname = host.includes(":") ? `[${host}]` : host;
  process.stdout.write(`http://${hostname}:${address.port}/\n`);
}

if (import.meta.main) {
  const mode = process.argv[2];
  if (mode !== "dev" && mode !== "preview")
    throw Error("Expected dev or preview");

  const server = await createGameServer(mode);
  await listen(server, mode === "dev" ? 5173 : 4173);
}
