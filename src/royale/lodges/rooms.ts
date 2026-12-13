import { firstPrint } from "./prints";
import {
  Structure,
  hearth,
  stone,
  cedar,
  light,
  metal,
  plank,
  plaster,
} from "./structure";

const iron = 0x323339,
  cream = 0xf7deac,
  copper = 0xc5813f;
const cloth = [0xa45134, 0x768466, 0xbd9545, 0xaec5bd, 0x874c46];

// A shallow stone hearth behind a wrought iron grate. The chamber is
// recessed into the panel, so even the mantel stays within the wall margin.
function fireplace(b: Structure, span: number, index: number) {
  const width = Math.min(2.4, span);
  b.box(0, 0.841, -0.252, width, 1.682, 0.085, 0xd1b7a3, stone);
  b.box(0, 0.81, -0.302, width * 0.75, 1.23, 0.035, 0x211815);
  b.box(0, 0.79, -0.329, width * 0.714, 1.106, 0.013, 0x150f0e, hearth);
  b.box(0, 1.632, -0.298, width + 0.163, 0.114, 0.217, 0xae6c42, cedar);
  b.box(0, 0.133, -0.301, width + 0.07, 0.159, 0.178, 0xbfb5ac, stone);
  for (const s of [-1, 1]) {
    b.box(s * width * 0.42, 0.797, -0.286, 0.18, 1.26, 0.127, 0xe6caac, stone);
    b.box(s * width * 0.287, 0.512, -0.362, 0.045, 0.597, 0.049, iron, metal);
    b.drum(s * width * 0.287, 0.814, -0.362, 0.069, 0.083, copper);
    b.box(
      s * 0.053,
      0.348,
      -0.354,
      width * 0.47,
      0.103,
      0.057,
      0x402526,
      plank,
      s * 0.135,
    );
  }
  for (const y of [0.293, 0.489])
    b.box(0, y, -0.379, width * 0.673, 0.052, 0.045, iron, metal);
  b.box(0, 2.214, -0.208, width * 0.84, 0.996, 0.112, 0x5c3623, cedar);
  b.box(
    0,
    2.214,
    -0.286,
    width * 0.775,
    0.85,
    0.047,
    0xffffff,
    firstPrint - (index % 4),
  );
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * width * 0.36;
    const rise = 0.185 + 0.065 * ((index + i) % 3);
    b.drum(x, 1.688 + rise / 2, -0.328, 0.115, rise, cream, -1);
    b.drum(x, 1.719 + rise, -0.328, 0.031, 0.061, 0xffbd53, light);
  }
}

// Furniture is wall mounted and fits inside the runner's collision margin.
// Keep open sight lines between the two doorways and the ground undisturbed.
export function interior(
  b: Structure,
  kind: number,
  wall: number,
  height: number,
  len: number,
  accent: number,
  clear: number,
  stairs: boolean,
  index: number,
  region: number,
) {
  b.detail = true;
  const half = len * 0.5;
  // Raised panels sit between the skirting and the window stools.
  b.box(
    0,
    0.587,
    -0.16,
    len,
    1.034,
    0.055,
    kind === 1 ? 0x755541 : 0xb48461,
    plank,
  );
  b.box(0, 0.096, -0.202, len, 0.155, 0.091, 0x5d402c, cedar);
  const bays = Math.round(len / 1.05);
  for (let i = 1; i < bays; i++)
    b.box(
      (i / bays - 0.5) * len,
      0.581,
      -0.199,
      0.055,
      0.929,
      0.049,
      0x805032,
      cedar,
    );

  b.box(0, 1.04, -0.163, len, 0.056, 0.084, 0x925c38, cedar);
  b.box(0, 1.12, -0.184, len, 0.105, 0.086, accent);
  for (const s of [-1, 1]) {
    b.box(
      s * (half - 0.13),
      height * 0.5,
      -0.166,
      0.15,
      height,
      0.084,
      0x634231,
      plank,
    );
  }
  if (wall > 2) {
    // A pot of geraniums on a deep sill, kept away from the passage.
    if (len > 3.5 && wall === 3) {
      const x = index % 2 ? 0.387 : -0.387;
      b.drum(x, 1.348, -0.212, 0.163, 0.188, 0xc27b50, -1);
      b.drum(x, 1.428, -0.212, 0.181, 0.045, 0xe1b688, -1);
      for (let j = -2; j <= 2; j++) {
        b.oval(
          x + j * 0.043,
          1.516,
          -0.217,
          0.081,
          0.224,
          0.103,
          j % 2 ? 0x49602e : 0x70863d,
          -j * 0.57,
        );
        b.oval(
          x + j * 0.036,
          1.608 - 0.023 * Math.abs(j),
          -0.256,
          0.072,
          0.077,
          0.082,
          j % 2 ? 0xbb4739 : 0xefad66,
        );
      }
    }
    b.detail = false;
    return;
  }
  const span = Math.min(clear, 5.45);
  // A pantry, a rescue station and a tea house have different contents.
  if (stairs) {
    const y = 3.325;
    b.box(0, y, -0.211, 1.784, 1.012, 0.107, 0x503421, cedar);
    b.box(0, y, -0.272, 1.668, 0.893, 0.04, cream);
    b.box(
      0,
      y,
      -0.302,
      1.57,
      0.797,
      0.033,
      0xffffff,
      firstPrint - ((index + wall) % 4),
    );
    for (const s of [-1, 1]) {
      b.box(s * 0.521, y + 0.524, -0.305, 0.047, 0.058, 0.275, copper, metal);
    }
    b.box(0, y + 0.524, -0.441, 1.277, 0.081, 0.116, copper, metal);
    b.box(0, y + 0.479, -0.421, 1.191, 0.02, 0.071, 0xffcd83, light);
  } else if (
    kind === 0 &&
    (region === 0 || region === 2) &&
    (wall === 2 || height > 5)
  ) {
    fireplace(b, span, index);
  } else if (wall === 1 || height > 5) {
    const stack = kind === 1 ? 3 : 2;
    for (let i = 0; i < stack; i++) {
      const level = 1.38 + i * 0.54;
      b.box(0, level, -0.258, span, 0.086, 0.222, 0xc88958, plank);
      for (const s of [-1, 1]) {
        b.box(
          s * span * 0.4,
          level - 0.14,
          -0.193,
          0.062,
          0.29,
          0.07,
          iron,
          metal,
        );
        b.box(
          s * span * 0.4,
          level - 0.106,
          -0.246,
          0.052,
          0.23,
          0.053,
          iron,
          metal,
          0,
          -0.68,
        );
      }
      for (let j = 0; j < 11; j++) {
        const x = (j - 5) * 0.436;
        if (Math.abs(x) > span / 2 - 0.2 || (j + 2 * i) % 6 === 1) continue;
        const tint = cloth[(j + 3 * i + kind) % 5];
        const rise = 0.193 + 0.102 * Math.cos(2.5 * j + i) ** 2;
        if (kind === 1 || j % 4 === 0) {
          b.box(x, level + 0.05 + rise * 0.5, -0.249, 0.37, rise, 0.185, tint);
          b.box(x, level + 0.052 + rise, -0.251, 0.38, 0.04, 0.196, iron);
          b.box(
            x,
            level + 0.041 + rise * 0.54,
            -0.347,
            0.13,
            0.07,
            0.015,
            cream,
          );
        } else if (j % 3 === 0) {
          for (let k = 0; k < 4; k++) {
            const h = rise + 0.034 * k;
            b.box(
              x + 0.083 * k - 0.12,
              level + 0.048 + h * 0.5,
              -0.247,
              0.079,
              h,
              0.18,
              cloth[k],
            );
            b.box(
              x + 0.083 * k - 0.12,
              level + 0.069 + h * 0.2,
              -0.34,
              0.067,
              0.017,
              0.016,
              cream,
            );
          }
        } else {
          b.drum(x, level + 0.05 + rise * 0.5, -0.261, 0.184, rise, tint, -1);
          b.drum(
            x,
            level + 0.061 + rise,
            -0.261,
            0.147,
            0.05,
            kind === 2 ? iron : copper,
          );
          b.drum(
            x,
            level + 0.05 + rise * 0.45,
            -0.261,
            0.188,
            0.064,
            cream,
            -1,
          );
        }
      }
    }
  } else if (kind === 1) {
    // A brass-rimmed hose reel in a recessed equipment cupboard.
    const radius = Math.min(0.715, span * 0.36);
    b.box(
      0,
      1.957,
      -0.218,
      radius * 2 + 0.172,
      radius * 2 + 0.17,
      0.128,
      iron,
      metal,
    );
    for (let i = 0; i < 4; i++)
      b.ring(
        0,
        1.957,
        -0.326,
        radius * (1.9 - i * 0.394),
        i === 3 ? copper : 0xb34a29,
      );
    for (const s of [-1, 1])
      b.box(
        s * (radius + 0.058),
        1.957,
        -0.315,
        0.065,
        radius * 2 + 0.17,
        0.072,
        copper,
        metal,
      );
  } else {
    const w = Math.min(span, 2.447);
    b.box(0, 2.047, -0.206, w + 0.08, w * 0.5 + 0.08, 0.087, iron, cedar);
    b.box(
      0,
      2.047,
      -0.261,
      w,
      w * 0.5,
      0.035,
      0xffffff,
      firstPrint - ((index + wall) % 4),
    );
    b.box(0, 1.301, -0.238, w + 0.135, 0.111, 0.193, 0xca955c, plank);
    for (const s of [-1, 1]) {
      const x = s * w * 0.42;
      b.drum(x, 1.447, -0.255, 0.097, 0.192, cream, -1);
      b.drum(x, 1.571, -0.255, 0.036, 0.061, 0xffb05b, light);
    }
  }
  // Sconces and their warm ceramic back plates.
  for (const side of [-1, 1]) {
    const x = side * (half - 0.57);
    b.box(x, 2.31, -0.201, 0.33, 0.68, 0.083, cream, plaster);
    b.box(x, 2.32, -0.28, 0.197, 0.47, 0.105, 0xffbc57, light);
    for (const end of [-1, 1])
      b.box(x, 2.32 + 0.25 * end, -0.287, 0.244, 0.065, 0.165, iron, metal);
  }
  b.detail = false;
}

export function windowFrame(
  b: Structure,
  kind: number,
  x: number,
  y: number,
  width: number,
  trim: number,
  accent: number,
  moon: boolean,
) {
  b.silhouette = true;
  const high = kind === 1 ? 1.38 : 1.26;
  const narrow = kind === 1 || moon;
  for (const s of [-1, 1]) {
    b.box(x + (s * width) / 2, y, 0.015, 0.089, high + 0.169, 0.436, trim);
    b.box(x, y + (s * high) / 2, 0.016, width + 0.212, 0.101, 0.452, trim);
  }
  b.silhouette = false;
  b.box(
    x,
    y - high / 2 - 0.022,
    -0.209,
    width + 0.251,
    0.093,
    0.181,
    0xecc595,
    cedar,
  );
  if (!narrow) {
    b.silhouette = true;
    for (const edge of [-1, 1])
      b.box(
        x + edge * (width / 2 + 0.24),
        y,
        0.206,
        0.32,
        high + 0.09,
        0.103,
        accent,
      );
    b.silhouette = false;
  }
  b.box(
    x,
    y - high / 2 - 0.088,
    0.245,
    width + 0.277,
    0.097,
    0.241,
    0x9a8b76,
    plaster,
  );
  b.detail = true;
  b.box(x, y + 0.12, 0.184, width, 0.038, 0.058, trim);
  const bars = kind === 1 ? 5 : 3;
  for (let i = 1; i < bars; i++)
    b.box(
      x - width / 2 + (i * width) / bars,
      y,
      0.182,
      0.032,
      high,
      0.044,
      trim,
    );
  if (!narrow) {
    for (const side of [-1, 1]) {
      const at = x + side * (width / 2 + 0.24);
      for (let i = 0; i < 7; i++)
        b.box(
          at,
          y + (i - 3) * 0.153,
          0.266,
          0.275,
          0.04,
          0.049,
          trim,
          -1,
          0,
          -0.54,
        );
      for (const edge of [-1, 1])
        b.box(at, y + edge * 0.524, 0.277, 0.25, 0.056, 0.032, iron, metal);
    }
  }
  if (kind === 2 && !moon) {
    b.box(x, y - 0.838, 0.247, width + 0.04, 0.211, 0.216, 0x995333);
    for (let i = 0; i < 9; i++) {
      const at = x - width * 0.425 + i * width * 0.106;
      b.oval(
        at,
        y - 0.678,
        0.286,
        0.167,
        0.224,
        0.15,
        i % 2 ? 0x376f33 : 0x4e6636,
        Math.cos(i) * 0.65,
      );
      b.oval(
        at,
        y - 0.593,
        0.315,
        0.11,
        0.095,
        0.086,
        i % 3 ? 0xb53f42 : 0xffe6c1,
      );
    }
  }
  b.detail = false;
}
