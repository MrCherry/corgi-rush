import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";

const assetName = "assets/[name]-[hash].[ext]";

function resolveGamePaths(root: string): Bun.BunPlugin {
  return {
    name: "game-paths",
    setup(builder) {
      builder.onResolve({ filter: /./ }, ({ importer, kind, path }) => {
        if (!isAbsolute(path)) return;
        const fromHtml = importer.endsWith(".html");
        const file = fromHtml ? relative(process.cwd(), path) : path;
        if (kind === "url-token" && existsSync(join(root, "public", file)))
          return { path, external: true };
        if (fromHtml) return { path: join(root, file) };
      });
    },
  };
}

async function bundleGame(root: string, development: boolean) {
  const index = resolve(root, "index.html");
  const result = await Bun.build({
    root,
    entrypoints: [index, "three", "@dimforge/rapier3d-compat"],
    target: "browser",
    cssTarget: ["chrome107", "edge107", "firefox104", "safari16"],
    splitting: true,
    minify: !development,
    publicPath: "/",
    naming: { chunk: assetName, asset: assetName },
    plugins: [resolveGamePaths(root)],
  });

  return result.outputs.filter(
    (file) => file.path === "./index.html" || file.path.startsWith("./assets/"),
  );
}

async function replaceBuild(staging: string, outdir: string) {
  const previous = staging + ".old";
  const replace = existsSync(outdir);
  if (replace) await rename(outdir, previous);

  try {
    await rename(staging, outdir);
  } catch (error) {
    if (replace) await rename(previous, outdir);
    throw error;
  }
  if (replace) await rm(previous, { recursive: true });
}

export async function buildGame(
  root: string,
  outdir = join(root, "dist"),
  development = false,
) {
  const files = await bundleGame(root, development);
  const parent = dirname(outdir);
  await mkdir(parent, { recursive: true });
  const staging = await mkdtemp(join(parent, ".build-"));

  try {
    await cp(join(root, "public"), staging, { recursive: true });
    for (const file of files) await Bun.write(join(staging, file.path), file);
    await replaceBuild(staging, outdir);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

if (import.meta.main) await buildGame(process.cwd());
