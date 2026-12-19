export type Appearance = {
  sex: "male" | "female";
  ears: "up" | "left" | "right";
};

export const defaultAppearance: Appearance = { sex: "male", ears: "up" };

export function randomAppearance(): Appearance {
  const roll = Math.random();
  return {
    sex: Math.random() < 0.5 ? "male" : "female",
    ears: roll < 0.6 ? "up" : roll < 0.8 ? "left" : "right",
  };
}

export const names = [
  "You",
  "Pancake",
  "Waffles",
  "Cheddar",
  "Pogo",
  "Beans",
  "Churro",
  "Pickle",
  "Loaf",
  "Tater Tot",
  "Biscuit",
  "Sir Borks",
  "Noodle",
  "Crouton",
  "Mochi",
  "Chonk",
];
export const scarves = [
  0xe31d33, 0x1d7aff, 0xf5ba00, 0x17c795, 0xbf49ff, 0xff51a8, 0x0c2348,
  0xff7125,
];
export const packSize = names.length;
