import { MathUtils } from "three";
import {
  type Batch,
  type Finish,
  type Point,
  alloy,
  black,
  paint,
} from "./finish";

const steel = 0xa8b5b6,
  coal = 0x16262c,
  ink = 0x143245;
const canvas: Finish = [0.87, 0.025, 0.086];

export function cargo(b: Batch, s: number, end: number) {
  const sides = [-1, 1];
  const web = 0xc98d36;
  // The aft pair are shallow loads recessed into the side bays. The two
  // full pallets project farther inwards beyond the boardable part of the hold.
  function pallet(
    z: number,
    depth: number,
    high: number,
    face: number,
    type: number,
  ) {
    const span = 1.616 - face;
    const x = s * (face + span * 0.5);
    const top = 0.101 + high;
    const colors = [0x6d7862, 0xa4673f, 0x596a70, 0xb39362];
    b.box(0x26373e, [x, 0.049, z], [span + 0.078, 0.097, depth + 0.041], black);
    b.box(steel, [x, 0.093, z], [span + 0.084, 0.026, depth + 0.049], alloy);
    const rows = high > 1.3 ? 4 : 3;
    const cell = high / rows;
    for (let i = 0; i < rows; i++) {
      const count = (i + type) % 2 ? 2 : 3;
      for (let j = 0; j < count; j++) {
        const w = depth / count,
          at = z + w * (j - (count - 1) * 0.5),
          y = 0.1 + cell * (i + 0.5);
        const hue = colors[(type + i + (i === 2 ? j : 0)) % colors.length];
        b.box(hue, [x, y, at], [span, cell - 0.007, w - 0.009], canvas);
        const X = s * (face - 0.003);
        // Strips of tape and small paper manifests sit under the netting.
        const label = at - w * 0.244;
        b.panel(
          0xefe2be,
          canvas,
          [X, y, label],
          [X, y + 0.092, label],
          [X, y + 0.092, label + 0.145],
          [X, y, label + 0.145],
        );
        b.panel(
          coal,
          black,
          [X - s * 0.002, y + 0.021, label + 0.017],
          [X - s * 0.002, y + 0.051, label + 0.017],
          [X - s * 0.002, y + 0.051, label + 0.105],
          [X - s * 0.002, y + 0.021, label + 0.105],
        );
        b.panel(
          0xbaa573,
          canvas,
          [X, y - cell / 2, at],
          [X, y + cell / 2, at],
          [X, y + cell / 2, at + 0.048],
          [X, y - cell / 2, at + 0.048],
        );
      }
    }
    // Clip the diagonal webbing to each face of the load. The straps stay
    // flush on the two ends of the pallet and continue up over the lid.
    function net(width: number, point: (u: number, v: number) => Point) {
      const spacing = 0.243;
      for (const hand of sides) {
        for (let k = 1; k * spacing < width + high - 0.012; k++) {
          const start = Math.max(0, k * spacing - width),
            end = Math.min(k * spacing, high);
          function corner(v: number, edge: number) {
            const u = MathUtils.clamp(k * spacing - v + edge * 0.009, 0, width);
            return point(hand === 1 ? u : width - u, v);
          }
          b.panel(
            0x292c23,
            canvas,
            corner(start, -1),
            corner(start, 1),
            corner(end, 1),
            corner(end, -1),
          );
        }
      }
    }
    net(depth, (u, v) => [s * (face - 0.009), 0.103 + v, z - depth / 2 + u]);
    for (const hand of sides) {
      const zz = z + hand * (depth / 2 + 0.006);
      net(span, (u, v) => [s * (face + u), 0.103 + v, zz]);
      const at = z + depth * 0.314 * hand;
      b.box(
        web,
        [s * (face - 0.021), top * 0.5, at],
        [0.02, top, 0.056],
        canvas,
      );
      b.box(web, [x, top + 0.006, at], [span + 0.047, 0.019, 0.057], canvas);
      b.box(
        steel,
        [s * (face - 0.037), 0.302, at],
        [0.026, 0.117, 0.077],
        alloy,
      );
      b.box(ink, [s * (face - 0.052), 0.305, at], [0.012, 0.042, 0.049], paint);
      const strapY = 0.103 + high * (hand === 1 ? 0.894 : 0.153);
      b.box(
        web,
        [s * (face - 0.012), strapY, z],
        [0.015, 0.036, depth + 0.051],
        canvas,
      );
      for (const end of sides)
        b.box(
          web,
          [x, strapY, z + end * (depth * 0.5 + 0.016)],
          [span + 0.034, 0.035, 0.017],
          canvas,
        );
    }
  }

  pallet(end + 0.792, 1.437, s > 0 ? 0.941 : 1.165, 1.347, 0);
  pallet(8.926 + s * 0.174, 1.884, s > 0 ? 1.36 : 1.097, 1.352, 2);
  pallet(11.816, 2.395, s > 0 ? 1.817 : 1.562, 0.958, s > 0 ? 3 : 1);
}
