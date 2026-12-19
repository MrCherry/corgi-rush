import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, rename, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { precompressGame } from "./precompress";
import { packDog } from "./pack-dog";

const assetName = "assets/[name]-[hash].[ext]";

const publicStyles: Bun.BunPlugin = {
  name: "public-styles",
  setup(builder) {
    builder.onResolve(
      { filter: /public\/royale\// },
      ({ importer, kind, path }) => {
        if (kind !== "url-token" || !importer.endsWith(".css")) return;
        return { path: path.slice(path.indexOf("/royale/")), external: true };
      },
    );
  },
};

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
    naming: { chunk: assetName, asset: "royale/ui/[name].[ext]" },
    plugins: [publicStyles],
  });

  return result.outputs.filter(
    (file) => file.path === "./index.html" || file.path.startsWith("./assets/"),
  );
}

async function writeLicenses(staging: string) {
  const files = ["ASSET_LICENSE.md", "LICENSE", "THIRD_PARTY_NOTICES.md"];
  const notices = await Promise.all(
    files.map((name) => readFile(join(import.meta.dir, "..", name), "utf8")),
  );
  await Bun.write(join(staging, "licenses.txt"), notices.join("\n"));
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
    await writeLicenses(staging);
    await packDog(root, staging);
    for (const file of files) await Bun.write(join(staging, file.path), file);
    if (!development) await precompressGame(staging);
    await replaceBuild(staging, outdir);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

if (import.meta.main) await buildGame(process.cwd());
