import { expect, it, vi } from "vitest";

it("keeps saved colours when adding sex and ear choices to an older wardrobe", async () => {
  const saved = new Map([
    ["pinepeak-v2", JSON.stringify({ coat: 5, bandana: 3 })],
  ]);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => saved.get(key),
    setItem: (key: string, value: string) => saved.set(key, value),
  });
  try {
    const menu = await import("../src/royale/menu");
    expect(menu.prefs).toMatchObject({ sex: "male", ears: "up" });
    menu.selectLook("sex-female");
    menu.selectLook("ears-right");
    menu.save();

    vi.resetModules();
    const restored = await import("../src/royale/menu");
    expect(restored.prefs).toMatchObject({
      sex: "female",
      ears: "right",
      coat: 5,
      bandana: 3,
    });
  } finally {
    vi.unstubAllGlobals();
    vi.resetModules();
  }
});
