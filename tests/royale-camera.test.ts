import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "bun:test";
import R from "@dimforge/rapier3d-compat";
import { Vector3, Quaternion } from "three";
import { Controls, restingPitch } from "../src/royale/input";
import {
  BiteCamera,
  CameraBounds,
  FollowCamera,
  interiorWeight,
} from "../src/royale/camera";
import { Match } from "../src/royale/match";
import { createWorld } from "../src/royale/physics";
import { groves } from "../src/royale/groves";
import { below, elevationAt, fromLocal } from "../src/royale/ground";
import { houseWorld, shelters, type Shelter } from "../src/royale/shelters";

afterEach(() => vi.unstubAllGlobals());

function pointer(horizon = false) {
  const win = new EventTarget();
  const canvas = Object.assign(new EventTarget(), {
    focus: vi.fn(),
    requestPointerLock: vi.fn(async () => {}),
  });
  const doc = Object.assign(new EventTarget(), {
    pointerLockElement: null as typeof canvas | null,
    exitPointerLock: vi.fn(),
    getElementById: () => ({ removeAttribute: vi.fn(), contains: () => false }),
  });
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", doc);
  vi.stubGlobal("innerWidth", 1280);
  vi.stubGlobal("innerHeight", 900);
  const pause = vi.fn();
  const controls = new Controls(
    canvas as unknown as HTMLCanvasElement,
    () => true,
    () => false,
    pause,
    () => true,
    () => 1,
    () => horizon,
  );
  const lock = (on: boolean) => {
    doc.pointerLockElement = on ? canvas : null;
    doc.dispatchEvent(new Event("pointerlockchange"));
  };
  const move = (movementX: number, movementY: number, clientX = 640) =>
    canvas.dispatchEvent(
      Object.assign(new Event("mousemove"), {
        movementX,
        movementY,
        clientX,
        clientY: 450,
      }),
    );
  const key = (code: string) =>
    win.dispatchEvent(Object.assign(new Event("keydown"), { code }));
  const mouse = (button: number, down = true) =>
    (down ? canvas : win).dispatchEvent(
      Object.assign(
        new Event(down ? "mousedown" : "mouseup", { cancelable: true }),
        { button },
      ),
    );
  return { controls, lock, move, canvas, doc, pause, key, mouse };
}
it("keeps a steady walking pace on diagonals and leaves diving and sprinting free", () => {
  const { controls, key } = pointer();
  controls.angle = 0.72;
  const pace = (glide = false) => {
    const { x, z } = controls.read(glide);
    return Math.hypot(x, z);
  };
  key("KeyW");
  key("KeyV");
  const walk = pace();
  expect(walk).toBeGreaterThan(0.1);
  expect(walk).toBeLessThan(0.3);
  expect(pace(true)).toBeCloseTo(1);
  key("KeyA");
  expect(pace()).toBeCloseTo(walk);
  key("ShiftLeft");
  expect(pace()).toBeGreaterThanOrEqual(1);
  expect(controls.read().sprint).toBe(true);
});
describe("mouse actions", () => {
  it("allows Rage during a held bite and only consumes Rage once", () => {
    const { controls, mouse, key } = pointer();
    mouse(0);
    expect(controls.read()).toMatchObject({ bite: true, rage: false });
    mouse(2);
    expect(controls.read()).toMatchObject({ bite: true, rage: true });
    expect(controls.read()).toMatchObject({ bite: true, rage: false });
    mouse(2, false);
    expect(controls.read().bite).toBe(true);
    mouse(0, false);
    expect(controls.read().bite).toBe(false);
    key("KeyF");
    key("KeyQ");
    expect(controls.read()).toMatchObject({ bite: true, rage: true });
  });
  it("discards camera motion and early clicks on deck, then requires a fresh right click", () => {
    const { controls, mouse, move } = pointer();
    mouse(0);
    mouse(2);
    move(65, 46, 1279);
    expect(controls.read(true, true)).toMatchObject({
      jump: true,
      deploy: false,
      bite: false,
      rage: false,
    });
    expect(controls).toMatchObject({ angle: 0, pitch: 0, zoom: 1 });
    expect(controls.read(true).deploy).toBe(false);
    expect(controls.angle).toBe(0);
    mouse(0, false);
    mouse(0);
    expect(controls.read(true)).toMatchObject({
      jump: false,
      deploy: false,
      bite: false,
    });
    mouse(2, false);
    mouse(2);
    expect(controls.read(true)).toMatchObject({ deploy: true, rage: false });
    expect(controls.read()).toMatchObject({
      bite: false,
      rage: false,
      deploy: false,
    });
  });
  it("holding Space from the ramp never opens the parachute", () => {
    const { controls, key } = pointer();
    key("Space");
    expect(controls.read(true, true).jump).toBe(true);
    expect(controls.read(true).deploy).toBe(false);
    key("Space");
    expect(controls.read(true)).toMatchObject({ jump: false, deploy: true });
  });
});
describe("continuous mouse orbit", () => {
  it("requests capture once on the play gesture and can turn through multiple poles", () => {
    const { controls, lock, move, canvas, pause, key } = pointer();
    controls.capture();
    controls.capture();
    expect(canvas.focus).toHaveBeenCalledOnce();
    expect(canvas.requestPointerLock).toHaveBeenCalledOnce();
    lock(true);
    for (let i = 0; i < 200; i++) move(50, -49);
    expect(controls.angle).toBeCloseTo(-32);
    expect(controls.pitch).toBeLessThan(-Math.PI * 8);
    key("KeyC");
    controls.read();
    expect(Math.cos(controls.angle)).toBeCloseTo(1);
    expect(Math.cos(controls.pitch)).toBeCloseTo(1);
    lock(false);
    expect(pause).toHaveBeenCalledOnce();
  });
  it("does not recursively pause when clearing a captured pointer", () => {
    const { controls, lock, doc, pause } = pointer();
    controls.capture();
    lock(true);
    controls.clear();
    lock(false);
    expect(doc.exitPointerLock).toHaveBeenCalledOnce();
    expect(pause).not.toHaveBeenCalled();
  });
  it("keeps turning at a screen edge after a denial, and stops on returning", () => {
    const { controls, doc, move } = pointer();
    controls.capture();
    doc.dispatchEvent(new Event("pointerlockerror"));
    move(1, 0, 1279);
    for (let i = 0; i < 180; i++) controls.read();
    expect(controls.angle).toBeLessThan(-Math.PI * 2);
    move(0, 0);
    const stop = controls.angle;
    for (let i = 0; i < 30; i++) controls.read();
    expect(controls.angle).toBe(stop);
  });
  it("offers a level horizon without restricting yaw", () => {
    const { controls, lock, move } = pointer(true);
    controls.capture();
    lock(true);
    move(0, 3600);
    expect(controls.pitch + restingPitch).toBeCloseTo(1.53);
    for (let i = 0; i < 160; i++) {
      move(-70, 44);
      controls.read();
    }
    expect(controls.angle).toBeGreaterThan(30);
    expect(controls.pitch + restingPitch).toBeCloseTo(1.53);
    for (let i = 0; i < 160; i++) {
      move(0, -44);
      controls.read();
    }
    expect(controls.pitch + restingPitch).toBeCloseTo(-1.53);
  });
  it("keeps turning vertically across a window boundary until the cursor returns", () => {
    const { controls, canvas } = pointer();
    canvas.dispatchEvent(
      Object.assign(new Event("pointerleave"), {
        pointerType: "mouse",
        clientX: 640,
        clientY: -10,
        relatedTarget: null,
      }),
    );
    for (let i = 0; i < 180; i++) controls.read();
    expect(controls.pitch).toBeLessThan(-2 * Math.PI);
    const pitch = controls.pitch;
    canvas.dispatchEvent(new Event("pointerenter"));
    controls.read();
    expect(controls.pitch).toBe(pitch);
  });
  it("keeps forward aligned with the flipped view and preserves strafe", () => {
    const { controls, move, key } = pointer();
    key("KeyW");
    key("KeyD");
    expect(controls.read()).toMatchObject({ x: 1, z: -1 });
    move(0, 810);
    expect(controls.read()).toMatchObject({ x: 1, z: 1 });
  });
});

describe("physical chase camera", () => {
  let world: R.World;
  const rig = new FollowCamera();
  const homes = shelters(0);
  const at = (h: Shelter, x: number, z: number, y = 0.52) => {
    const p = houseWorld(h, x, z);
    return new Vector3(p.x, h.y + y, p.z);
  };
  beforeAll(async () => {
    await R.init();
    world = createWorld(0);
  });
  afterAll(() => world.free());
  it("frames both muzzles, holds one shoulder through a hit and yields to mouse orbit", () => {
    const m = new Match(77);
    try {
      const [self, other] = m.pups;
      self.body.setTranslation({ x: 0, y: 0.52, z: 20 }, true);
      other.body.setTranslation({ x: 0.13, y: 0.52, z: 22.45 }, true);
      const shot = new BiteCamera();
      const update = (angle = Math.PI, tilt = 0) =>
        shot.update(m, angle, tilt, 1 / 60);
      expect(update(Math.PI, Math.PI)).toBeCloseTo(0);
      for (let i = 0; i < 35; i++) update();
      const ready = update();
      expect(ready).toBeLessThan(-0.55);
      other.body.setTranslation({ x: -0.15, y: 0.52, z: 22.45 }, true);
      self.bite = 0.2;
      self.lockedHeading = 0;
      self.lockedTarget = other.id;
      for (let i = 0; i < 8; i++) update();
      expect(update()).toBeLessThan(ready);
      other.body.setTranslation({ x: 0, y: 0.52, z: 30 }, true);
      self.bite = 0;
      expect(update()).toBeLessThan(-0.8);
      for (let i = 0; i < 25; i++) update(Math.PI + 0.03 * i);
      expect(Math.abs(update(Math.PI))).toBeLessThan(0.02);
      shot.reset();
      expect(update()).toBe(0);
    } finally {
      m.dispose();
    }
  });
  it("leaves the chase view alone for a rival behind a wall or upstairs", () => {
    const m = new Match(77);
    try {
      const shot = new BiteCamera();
      const [self, other] = m.pups;
      const h = homes[0];
      const pos = at(h, h.width / 2 - 1, 0);
      self.body.setTranslation(pos, true);
      for (const location of [
        at(h, h.width / 2 + 1, 0),
        at(h, h.width / 2 - 2, 0, 3.8),
      ]) {
        other.body.setTranslation(location, true);
        const yaw = Math.atan2(pos.x - location.x, pos.z - location.z);
        shot.reset();
        expect(shot.update(m, yaw, 0, 1 / 60)).toBe(0);
      }
    } finally {
      m.dispose();
    }
  });
  function resolve(p: Vector3, aim: Vector3, eye: Vector3, reset = true) {
    if (reset) rig.reset();
    rig.resolve(world, 0, [], p, aim, eye, 1 / 60);
    return eye;
  }
  it("pulls inside through the door, keeps the roof above the eye, and stays outside on rooftops", () => {
    for (const h of homes) {
      const half = h.depth / 2;
      expect(interiorWeight(0, at(h, 0, half + 1))).toBeGreaterThan(0.1);
      expect(interiorWeight(0, at(h, 0, 0))).toBe(1);
      expect(interiorWeight(0, at(h, 0, 0, h.height + 0.8))).toBe(0);
      const p = at(h, 0, 0);
      const eye = resolve(p, at(h, 0, 0, 1.14), at(h, 0, 0, 14));
      expect(eye.y).toBeLessThan(h.y + h.height - 0.24);
      expect(eye.y).toBeGreaterThan(h.y + 1.6);
      const through = resolve(
        at(h, 0, -half + 1),
        at(h, 0, -half + 1, 1.12),
        at(h, 0, -half - 1, 1.54),
      );
      expect(through.distanceTo(at(h, 0, -half - 1, 1.54))).toBeLessThan(0.005);
    }
  });
  it("stops a sweep before a wall, then eases back instead of jumping to full zoom", () => {
    const h = homes[0];
    const pos = at(h, h.width / 2 + 1.3, 0);
    const aim = pos.clone().add(new Vector3(0, 0.64, 0));
    const camera = resolve(pos, aim.clone(), at(h, 0, 0, 1.7));
    expect(camera.distanceTo(aim)).toBeGreaterThan(0.7);
    expect(camera.distanceTo(aim)).toBeLessThan(1.1);
    const outside = at(h, h.width / 2 + 6, 0, 1.55);
    const free = resolve(pos, aim.clone(), outside.clone(), false);
    expect(free.distanceTo(aim)).toBeLessThan(2);
    for (let i = 0; i < 55; i++)
      resolve(pos, aim.clone(), outside.clone(), false);
    expect(
      resolve(pos, aim.clone(), outside.clone(), false).distanceTo(outside),
    ).toBeLessThan(0.01);
  });
  it("resolves solid trunks, irregular boulders and the underside of a bridge", () => {
    for (const kind of ["birch", "pine", "rock"]) {
      const tree = groves(0).find((g) => g.kind === kind && g.height > 1.8)!;
      const y = elevationAt(0, tree.x, tree.z);
      const pos = new Vector3(tree.x + tree.r + 2, y + 0.52, tree.z);
      const aim = new Vector3(pos.x, y + 0.96, pos.z);
      const eye = resolve(pos, aim, new Vector3(tree.x - 3, y + 0.96, tree.z));
      expect(eye.x).toBeGreaterThan(tree.x + tree.r * 0.54);
    }
    const p = fromLocal(0, 0, 0);
    const eye = resolve(
      new Vector3(p.x, 0.52, p.z),
      new Vector3(p.x, 1, p.z),
      new Vector3(p.x, 7, p.z),
    );
    expect(eye.y).toBeGreaterThan(2);
    expect(eye.y).toBeLessThan(2.86);
  });
  it("keeps the eye clear through a full orbit on the staircase and under the gallery", () => {
    const h = homes[0],
      stair = h.loft!.stairs[0];
    const spots = [
      at(h, stair.x, 0, stair.top + 0.52),
      at(h, 0, h.loft!.landing),
      at(h, 0, h.loft!.landing, h.loft!.height + 0.52),
      at(h, 0.5, 0),
    ];
    for (const pos of spots) {
      for (let i = 0; i < 144; i++) {
        const yaw = (i * Math.PI) / 21,
          pitch = (i * Math.PI) / 22;
        const aim = pos.clone().add(new Vector3(0, 0.59, 0));
        const eye = resolve(
          pos,
          aim,
          new Vector3(
            Math.sin(yaw) * Math.cos(pitch),
            Math.sin(pitch),
            Math.cos(yaw) * Math.cos(pitch),
          )
            .multiplyScalar(5)
            .add(aim),
          i === 0,
        );
        const delta = eye.clone().sub(aim);
        const hit = world.castRay(
          new R.Ray(aim, delta),
          1,
          true,
          R.QueryFilterFlags.ONLY_FIXED,
        );
        expect(hit).toBeNull();
        expect(eye.y).toBeGreaterThanOrEqual(
          below(0, eye.x, eye.z, eye.y - 0.15) + 0.09,
        );
      }
    }
  });
  it("protects the lens from a rotated overhanging beam without closing an adjacent gap", () => {
    const h = homes[0];
    const bounds = new CameraBounds();
    bounds.add(
      0,
      2,
      2,
      0.22,
      1,
      1,
      new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 4),
    );
    const start = at(h, 0, 0, 2);
    const dir = at(h, 0, 3, 2).sub(start).normalize();
    expect(bounds.limit(h, start, dir, 4)).toBeLessThan(1.65);
    expect(bounds.limit(h, at(h, 1.1, 0, 2), dir, 4)).toBe(4);
  });
});
