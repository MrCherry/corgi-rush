import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { gzip } from "node:zlib";

const compress = promisify(gzip);

async function compressFile(file: string, level: number) {
  const data = await readFile(file);
  const bytes = await compress(data, { level });
  await writeFile(file + ".gz", bytes);
}

export async function precompressGame(directory: string) {
  const assets = join(directory, "assets");
  const bundles = (await readdir(assets)).filter((name) =>
    /\.(js|css)$/.test(name),
  );
  await Promise.all([
    compressFile(join(directory, "royale/dog/shortstack.glb"), 2),
    ...bundles.map((name) => compressFile(join(assets, name), 6)),
  ]);
}
