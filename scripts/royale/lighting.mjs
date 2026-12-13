// Bake small linear RGBE light probes. Run from the project root with the
// directory containing the four original Poly Haven 1K .hdr files.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FloatType, MathUtils } from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";

const out = "public/royale/lighting";
mkdirSync(out, { recursive: true });

function probe(name, width, sample) {
  const height = width / 2;
  const pixels = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const rgb = sample(x, y, (x + 0.5) / width, (y + 0.5) / height);
      const offset = (y * width + x) * 4;
      const exponent = Math.floor(Math.log2(Math.max(...rgb))) + 1;
      if (!Number.isFinite(exponent)) continue;
      for (let c = 0; c < 3; c++)
        pixels[offset + c] = Math.round((rgb[c] * 255) / 2 ** exponent);
      pixels[offset + 3] = exponent + 128;
    }
  }
  const header = Buffer.from(
    `#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`,
  );
  writeFileSync(join(out, name + ".hdr"), Buffer.concat([header, pixels]));
}

const loader = new HDRLoader().setDataType(FloatType);
function sky(source, name, ground) {
  const bytes = readFileSync(join(process.argv[2], source + "_1k.hdr"));
  const { data, width, height } = loader.parse(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
  );
  if (width !== 1024 || height !== 512)
    throw Error(source + " needs the 1K panorama");
  probe(name, 512, (x, y, u, v) => {
    const rgb = [0, 0, 0];
    const start = (y * 2 * width + x * 2) * 4;
    for (const i of [
      start,
      start + 4,
      start + width * 4,
      start + width * 4 + 4,
    ]) {
      // The directional light already supplies the solar disc. Compress its
      // peak before filtering so a single hot texel cannot flood the shadows.
      const peak = Math.max(data[i], data[i + 1], data[i + 2]);
      const gain =
        peak > 6 ? (6 + 18 * (1 - Math.exp((6 - peak) / 18))) / peak : 1;
      for (let c = 0; c < 3; c++) rgb[c] += data[i + c] * gain * 0.25;
    }
    // A pure-sky capture has no ground. Supply the bounce colour of each
    // landscape and let the sky continue into the water at the horizon.
    if (ground) {
      const t = MathUtils.smoothstep(v, 0.49, 0.59);
      for (let c = 0; c < 3; c++) rgb[c] = MathUtils.lerp(rgb[c], ground[c], t);
    }
    return rgb;
  });
}
sky("alps_field", "alps");
sky("spiaggia_di_mondello", "mondello");
sky("rogland_moonlit_night", "frost");
sky("industrial_sunset_02_puresky", "mesa", [0.68, 0.34, 0.19]);
sky("industrial_sunset_02_puresky", "sakura", [0.46, 0.28, 0.34]);

// Lunar Landing has no atmosphere. Match the Earth disc in moon/sky.ts
// and the illuminated regolith instead of reflecting a terrestrial sky.
probe("moon", 256, (x, y, u, v) => {
  const az = (u - 0.5) * 2 * Math.PI,
    alt = (0.5 - v) * Math.PI;
  const dx = Math.cos(az) * Math.cos(alt),
    dy = Math.sin(alt),
    dz = Math.sin(az) * Math.cos(alt);
  const earth = (-0.193 * dx + 0.104 * dy - dz) / Math.hypot(0.193, 0.104, 1);
  const glow = MathUtils.smoothstep(earth, 0.976, 0.982);
  const floor = MathUtils.smoothstep(-dy, -0.015, 0.15);
  return [
    0.007 + glow * 0.91 + floor * 0.21,
    0.01 + glow * 1.95 + floor * 0.19,
    0.027 + glow * 3.86 + floor * 0.2,
  ];
});
