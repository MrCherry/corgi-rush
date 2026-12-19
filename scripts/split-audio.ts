import { existsSync, mkdirSync, renameSync } from "node:fs";
import { join } from "node:path";
import { lines } from "../src/royale/audio/announcer";
import { clips } from "../src/royale/audio/clips";
import { paws } from "../src/royale/audio/paws";

const audio = "public/royale/audio";
const masters = "assets/royale/audio";
const sampleRate = 48000;

type Cuts = Record<string, readonly [number, number]>;

function runFFmpeg(args: string[], stdin?: Buffer) {
  const cmd = ["ffmpeg", "-v", "error", ...args];
  const result = Bun.spawnSync({ cmd, stdin });
  if (!result.success) throw new Error(result.stderr.toString());
  return result.stdout;
}

function splitMaster(name: string, folder: string, cuts: Cuts, bytes: 2 | 3) {
  const source = join(audio, name + ".flac");
  const cached = join(masters, name + ".flac");
  if (!existsSync(source) && !existsSync(cached)) return false;

  const format = "s" + 8 * bytes + "le";
  const decode = (file: string) => runFFmpeg(["-i", file, "-f", format, "-"]);
  const pcm = decode(existsSync(source) ? source : cached);
  const target = join(audio, folder);
  mkdirSync(target, { recursive: true });

  for (const [id, [at, duration]] of Object.entries(cuts)) {
    const start = bytes * Math.round(at * sampleRate);
    const length = bytes * Math.round(duration * sampleRate);
    const take = pcm.subarray(start, start + length);
    const file = join(target, id + ".flac");
    if (take.length !== length) throw new Error("Truncated recording " + file);

    runFFmpeg(
      [
        "-y",
        "-f",
        format,
        "-ar",
        String(sampleRate),
        "-ac",
        "1",
        "-i",
        "-",
        "-bitexact",
        "-compression_level",
        "8",
        "-metadata_header_padding",
        "0",
        file,
      ],
      take,
    );
    if (!decode(file).equals(take)) throw new Error("PCM mismatch in " + file);
  }

  if (existsSync(source)) renameSync(source, cached);
  return true;
}

const steps: Cuts = {};
for (const [id, takes] of Object.entries(paws)) {
  const start = takes[0][0];
  const [last, duration] = takes.at(-1)!;
  steps[id] = [start, last + duration - start];
}

const saved = [
  splitMaster("effects", "effects", clips, 3),
  splitMaster("announcer", "voice", lines, 2),
  splitMaster("paws", "paws", steps, 3),
];
if (!saved.some(Boolean))
  throw new Error(
    "Rebuild audio masters first. See assets/royale/audio/README.md",
  );
