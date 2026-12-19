import type { Trade } from "./alpine";
import {
  brick,
  cedar,
  paint,
  plank,
  plaster,
  sheet,
  slate,
  stone,
  tile,
} from "./structure";

const districts = [
  [
    [plank, 0x523021, 0xe8c59d, 0xf4d1aa, 0xbc8664, 0xe9a173],
    [brick, 0x444849, 0xf8c9a9, 0xc79983, 0xf1d3b5, 0xf2bc9e],
    [plaster, 0xeee1c8, 0xf8dfb5, 0xffedde, 0xe8e5cb, 0xffceac],
  ],
  [
    [plaster, 0xf8f2d9, 0xffe6bd, 0x9ececc, 0xf0af88, 0xfff9e3],
    [plaster, 0x335668, 0xfff4dd, 0xe7be80, 0xf4d4bc, 0xbacee3],
    [plaster, 0xfdf6dc, 0xc7ddd2, 0xffdba6, 0xfffae7, 0xf4ae91],
  ],
  [
    [plank, 0x422321, 0xe8ba8d, 0xb56550, 0xf7cb99, 0xc3b89e],
    [stone, 0x382e2a, 0xe3ccbe, 0xffeacb, 0x96a6b0, 0xe6b28b],
    [plaster, 0x59311f, 0xa94436, 0xeebc73, 0xf6ede5, 0x6a9694],
  ],
  [
    [plank, 0x4f3121, 0xbaccc0, 0xe7aa77, 0xf5c9a2, 0xcd8357],
    [brick, 0x5a4033, 0xe9bb9e, 0xe4cdb0, 0xb4765a, 0xffdfaa],
    [cedar, 0xf1d9a1, 0x9bb7b5, 0xf7c876, 0xba6b54, 0xc99c6b],
  ],
  [
    [cedar, 0x38211e, 0x9e6650, 0xbe845b, 0x935748, 0xc4916d],
    [plaster, 0x4a2d24, 0xfff3d9, 0xefd6ad, 0xfae8c9, 0xd4b898],
    [plaster, 0x613326, 0xfcf2e7, 0xe5ccbb, 0xffedd7, 0xde9270],
  ],
  [
    [sheet, 0xb2c3d0, 0xaabbcb, 0xe3e9ee, 0x8c9eac, 0xe4ccaa],
    [paint, 0x5c7286, 0xd3dadf, 0xd7e9f4, 0xe0d5c9, 0x91a7bd],
    [sheet, 0x687d8f, 0xffe7c7, 0x9fbad0, 0xd8e3e3, 0xb8c3ce],
  ],
];

export function facadeFinish(region: number, style: number, index: number) {
  const [surface, trim, ...tones] = districts[region][style];
  return { surface, trim, wallTint: tones[index % tones.length] };
}

export function roofCladding(
  region: number,
  style: number,
  index: number,
  trim: number,
  role?: Trade,
) {
  if (region === 1)
    return {
      cover: tile,
      color: [0xffe6c6, 0xe8a68b, 0xf2bc9e, 0xe9c5ab][index % 4],
      timber: 0xf6e3c2,
    };

  if (region === 3)
    return {
      cover: sheet,
      color: [0xb89170, 0x887061, 0x89887a, 0x8c9795][index % 4],
      timber: 0x4f3121,
    };

  if (region === 4)
    return {
      cover: slate,
      color: [0x788897, 0x697f89, 0x667484, 0x9ca5ab][index % 4],
      timber: 0x43241e,
    };

  if (region === 5)
    return {
      cover: sheet,
      color: style === 0 ? 0xb5c3cb : 0xb0bec7,
      timber: 0x30373f,
    };

  const timber = style === 1 ? trim : 0x342820;
  if (region === 2) return { cover: paint, color: 0xf9fcff, timber };
  const cover = [slate, sheet, tile][style];
  if (role === "farm") return { cover, color: 0x9ca9a2, timber };
  if (role === "inn")
    return { cover, color: index % 2 ? 0x80969b : 0x9a8b7b, timber };
  if (role === "villa")
    return { cover, color: index % 2 ? 0xc88267 : 0xf6c999, timber };
  return { cover, color: [0xb5c3cb, 0xb0bec7, 0xedcebd][style], timber };
}
