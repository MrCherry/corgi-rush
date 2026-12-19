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
