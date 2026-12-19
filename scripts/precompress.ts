import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import type { Plugin } from "vite";

const compress = promisify(gzip);
const model = "royale/dog/shortstack.glb";

export function precompressGame(): Plugin {
  let publicDir: string;
  return {
    name: "corgi-precompress",
    apply: "build",
    enforce: "post",
    configResolved(config) {
      publicDir = config.publicDir;
    },
    async generateBundle(_, bundle) {
      const inputs = new Map<string, Promise<Uint8Array>>();
      const source = readFile(join(publicDir, model));
      inputs.set(
        model,
        source.then((data) => compress(data, { level: 2 })),
      );
      for (const file of Object.values(bundle)) {
        if (!/\.(js|css)$/.test(file.fileName)) continue;
        const content = file.type === "chunk" ? file.code : file.source;
        inputs.set(file.fileName, compress(content));
      }

      await Promise.all(
        Array.from(inputs, async ([name, data]) => {
          this.emitFile({
            type: "asset",
            fileName: name + ".gz",
            source: await data,
          });
        }),
      );
    },
  };
}
