// The first four indices are also used by saved wardrobe selections.
// Linear RGB multipliers preserve the luminance variations in the guard hairs.
// Saddle is the density of black tips, blaze scales the white forehead stripe.
export const coats = [
  { name: "Ginger", swatch: "#d58042", dye: [1, 1, 1], saddle: 0, blaze: 1 },
  {
    name: "Tricolor",
    swatch: "#342d29",
    dye: [1.14, 1.16, 1.12],
    saddle: 1,
    blaze: 1.55,
  },
  {
    name: "Fawn",
    swatch: "#e2b77f",
    dye: [1.37, 1.91, 2.54],
    saddle: 0,
    blaze: 1.98,
  },
  {
    name: "Sable",
    swatch: "#734022",
    dye: [0.92, 0.96, 1.02],
    saddle: 0.92,
    blaze: 0.79,
  },
  {
    name: "Deep red",
    swatch: "#9f4521",
    dye: [0.78, 0.56, 0.47],
    saddle: 0.08,
    blaze: 0.66,
  },
  {
    name: "Honey",
    swatch: "#dd9d46",
    dye: [1.29, 1.55, 1.36],
    saddle: 0.34,
    blaze: 1.29,
  },
] as const;

export function markings(index: number, id: number) {
  const coat = coats[index] ?? coats[0];
  const phase = id * 2.399963;
  const shade = Math.sin(phase);
  return {
    dye: coat.dye.map((v, i) => v * (1 + shade * (0.081 + i * 0.027))),
    saddle: coat.saddle,
    blaze: coat.blaze * (1 + shade * 0.173),
    offset: 0.009 * Math.sin(phase * 2),
    flank: 0.052 * Math.sin(phase * 0.73),
  };
}
