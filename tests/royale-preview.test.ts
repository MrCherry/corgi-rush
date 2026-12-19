import { afterEach, describe, expect, it, vi } from "bun:test";
import { Controls } from "../src/royale/input";

afterEach(() => vi.unstubAllGlobals());

function preview() {
  const win = new EventTarget();
  const canvas = new EventTarget();
  vi.stubGlobal("window", win);
  vi.stubGlobal(
    "document",
    Object.assign(new EventTarget(), {
      getElementById: () => ({ removeAttribute: vi.fn() }),
    }),
  );
  vi.stubGlobal("innerWidth", 1200);
  vi.stubGlobal("innerHeight", 800);
  let dressing = true;
  const controls = new Controls(
    canvas as HTMLCanvasElement,
    () => !dressing,
    () => dressing,
    vi.fn(),
    () => true,
  );
  return {
    controls,
    hover: (buttons = 0) =>
      canvas.dispatchEvent(
        Object.assign(new Event("pointermove"), {
          clientX: 900,
          clientY: 200,
          pointerType: "mouse",
          buttons,
        }),
      ),
    zoom: (deltaY: number) =>
      canvas.dispatchEvent(
        Object.assign(new Event("wheel", { cancelable: true }), {
          deltaY,
          deltaMode: 0,
        }),
      ),
    reset: () =>
      win.dispatchEvent(Object.assign(new Event("keydown"), { code: "KeyC" })),
    play: () => {
      dressing = false;
      controls.clear(true);
    },
  };
}

describe("My corgi camera", () => {
  it("only follows a hovering mouse and releases attention when a match starts", () => {
    const { controls, hover, play } = preview();
    hover(1);
    expect(controls.attention).toBeUndefined();
    hover();
    expect(controls.attention).toMatchObject({ x: 0.75, y: 0.25 });
    play();
    hover();
    expect(controls.attention).toBeUndefined();
    expect(controls.read().bite).toBe(false);
  });

  it("reframes the face, resets the orbit and keeps the match zoom range", () => {
    const { controls, zoom, reset, play } = preview();
    zoom(200);
    expect(controls.zoom).toBe(1);
    zoom(-900);
    expect(controls.zoom).toBe(0.48);
    controls.angle = 6.1;
    reset();
    expect(controls.zoom).toBe(1);
    expect(controls.angle).toBeCloseTo(2 * Math.PI);
    zoom(-350);
    play();
    expect(controls.zoom).toBe(1);
    zoom(440);
    expect(controls.zoom).toBeGreaterThan(1);
  });
});
