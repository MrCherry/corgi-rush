import { mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";

const source = "public/royale/valley";
const target = "public/royale/title";
const widths = new Map([
  ["alps.webp", 2048],
  ["clouds.webp", 1536],
  ["spruces.webp", 1536],
  ["botanic.webp", 768],
  ["grass.webp", 768],
  ["forest_ground_05-diff.webp", 768],
]);

await mkdir(target, { recursive: true });
for (const file of await readdir(source)) {
  if (!file.endsWith(".webp")) continue;
  const width = String(widths.get(file) ?? 512);
  const encode = Bun.spawn([
    "cwebp",
    "-quiet",
    "-resize",
    width,
    "0",
    "-q",
    "84",
    "-m",
    "6",
    join(source, file),
    "-o",
    join(target, file),
  ]);
  if (await encode.exited) throw new Error("Cannot encode " + file);
}
