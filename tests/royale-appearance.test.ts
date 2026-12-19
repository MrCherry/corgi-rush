import { expect, it, vi } from "bun:test";

it("opens a low graphics invite without changing the saved preset until the player chooses one", async () => {
  const url = new URL("https://game.test/?room=abc&quality=low");
  let saved = JSON.stringify({ quality: 2 });
  vi.stubGlobal("location", url);
  vi.stubGlobal("history", {
    replaceState: (_state: unknown, _title: string, next: URL) => {
      url.href = next.href;
    },
  });
  vi.stubGlobal("localStorage", {
    getItem: () => saved,
    setItem: (_key: string, value: string) => (saved = value),
  });

  try {
    vi.resetModules();
    const menu = await import("../src/royale/menu");
    expect(menu.prefs.quality).toBe(0);
    menu.save();
    expect(JSON.parse(saved).quality).toBe(2);

    menu.selectQuality(1);
    menu.save();
    expect(menu.prefs.quality).toBe(1);
    expect(JSON.parse(saved).quality).toBe(1);
    expect(url.search).toBe("?room=abc");
  } finally {
    vi.unstubAllGlobals();
    vi.resetModules();
  }
});

it("keeps saved colours when adding sex and ear choices to an older wardrobe", async () => {
  const saved = new Map([
    ["pinepeak-v2", JSON.stringify({ coat: 5, bandana: 3 })],
  ]);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => saved.get(key),
    setItem: (key: string, value: string) => saved.set(key, value),
  });
  try {
    vi.resetModules();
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
