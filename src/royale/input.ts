import type { Command } from "./match";

// Keep the signed, unwrapped angle so the camera never interpolates a whole
// turn backwards when the mouse crosses north.
const nearestTurn = (a: number) => Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
export const restingPitch = 0.26;

export class Controls {
  private held = new Set<string>();
  private pressed = new Set<string>();
  private pointers = new Map<number, string>();
  private look?: { id: number; x: number; y: number };
  private stick?: { id: number; x: number; y: number };
  private axis = { x: 0, z: 0 };
  private locked = false;
  private wantsLock = false;
  private pending = false;
  private edgeX = 0;
  private edgeY = 0;
  onChange?: () => void;
  angle = 0;
  zoom = 1;
  pitch = 0;
  rotating = false;
  attention?: { x: number; y: number; time: number };
  constructor(
    private canvas: HTMLCanvasElement,
    private enabled: () => boolean,
    private dressing: () => boolean,
    private pause: () => void,
    private freeLook: () => boolean,
    private sensitivity: () => number = () => 1,
    private levelHorizon: () => boolean = () => false,
  ) {
    const joystick = document.getElementById("joystick")!;

    window.addEventListener("keydown", (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (this.dressing() && e.code === "KeyC") {
        this.angle = nearestTurn(this.angle);
        this.zoom = 1;
        this.attention = undefined;
      }
      if (!this.enabled()) return;
      if (e.code === "Escape" || e.code === "KeyP") {
        if (!e.repeat) this.pause();
        return;
      }
      if (e.code.startsWith("Arrow") || e.code === "Space") e.preventDefault();
      if (!e.repeat) this.press(e.code);
      else this.held.add(e.code);
    });
    window.addEventListener("keyup", (e) => this.release(e.code));

    document.addEventListener("pointerlockchange", () => {
      const wasLocked = this.locked;
      this.locked = document.pointerLockElement === canvas;
      this.pending = false;
      this.edgeX = this.edgeY = 0;
      if (this.locked) {
        this.look = undefined;
        this.rotating = false;
        if (!this.wantsLock) document.exitPointerLock();
      } else if (wasLocked && this.wantsLock && this.enabled()) this.pause();
    });
    document.addEventListener("pointerlockerror", () => {
      this.pending = false;
    });

    canvas.addEventListener("mousemove", (e) => {
      if (!this.enabled() || this.look) return;
      if (!this.locked && (!this.freeLook() || e.target !== canvas)) return;
      if (!this.locked) this.edges(e);
      this.rotate(e.movementX, e.movementY);
    });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    // Pointer events only report the first button down and last button up.
    // Mouse events keep Rage usable while the player holds Bite.
    canvas.addEventListener("mousedown", (e) => {
      if (!this.enabled()) return;
      e.preventDefault();
      if (e.button !== 0 && e.button !== 2) return;
      this.capture();
      this.press("Mouse" + e.button);
    });
    window.addEventListener("mouseup", (e) => this.release("Mouse" + e.button));

    canvas.addEventListener("pointermove", (e) => {
      if (this.dressing() && !e.buttons && e.pointerType === "mouse")
        this.attention = {
          x: e.clientX / innerWidth,
          y: e.clientY / innerHeight,
          time: performance.now(),
        };
    });
    canvas.addEventListener("pointerleave", (e) => {
      this.attention = undefined;
      // In a window the cursor can cross the viewport in a single event.
      // Keep turning there until it re-enters, but stop over HUD buttons.
      if (
        e.pointerType === "mouse" &&
        !e.relatedTarget &&
        !this.locked &&
        this.enabled() &&
        this.freeLook()
      )
        this.edges(e);
      else this.edgeX = this.edgeY = 0;
    });
    canvas.addEventListener("pointerenter", () => {
      this.edgeX = this.edgeY = 0;
    });

    canvas.addEventListener("wheel", (e) => {
      if (this.dressing()) {
        e.preventDefault();
        const dy =
          e.deltaY *
          (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
        this.zoom = Math.max(0.48, Math.min(1, this.zoom + dy * 0.0012));
        return;
      }
      if (!this.enabled()) return;
      e.preventDefault();
      this.zoom = Math.min(
        1.85,
        Math.max(0.55, this.zoom + e.deltaY * 0.00092),
      );
    });

    window.addEventListener("pointerdown", (e) => {
      const target = e.target as HTMLElement;
      const action = target.closest<HTMLElement>("[data-key]")?.dataset.key;
      if (!this.enabled() && !this.dressing()) return;

      if (this.enabled() && joystick.contains(target)) {
        const box = joystick.getBoundingClientRect();
        this.stick = {
          id: e.pointerId,
          x: box.x + box.width / 2,
          y: box.y + box.height / 2,
        };
        this.dragStick(e, joystick);
      } else if (this.enabled() && action) {
        this.pointers.set(e.pointerId, action);
        this.press(action);
      } else if (target === canvas && !this.locked) {
        if (this.enabled() && e.pointerType === "mouse" && e.button !== 1)
          return;
        // A look gesture must not synthesize a primary click on release.
        if (e.pointerType !== "mouse") e.preventDefault();
        this.attention = undefined;
        canvas.setPointerCapture(e.pointerId);
        this.rotating = true;
        this.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
      }
    });

    window.addEventListener("pointermove", (e) => {
      if (e.pointerId === this.look?.id) {
        this.rotate(e.clientX - this.look.x, e.clientY - this.look.y, 0.005);
        if (e.pointerType === "mouse" && this.enabled()) this.edges(e);
        this.look.x = e.clientX;
        this.look.y = e.clientY;
      }
      if (e.pointerId === this.stick?.id) this.dragStick(e, joystick);
    });

    const release = (e: PointerEvent) => {
      const code = this.pointers.get(e.pointerId);
      if (code) this.release(code);
      this.pointers.delete(e.pointerId);
      if (this.look?.id === e.pointerId) {
        this.look = undefined;
        this.rotating = false;
        this.edgeX = this.edgeY = 0;
      }
      if (this.stick?.id === e.pointerId) this.resetStick(joystick);
    };
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
  }
  private press(code: string) {
    this.held.add(code);
    this.pressed.add(code);
    this.onChange?.();
  }
  private release(code: string) {
    if (this.held.delete(code) && this.enabled()) this.onChange?.();
  }
  // Call synchronously from Play, Resume or a canvas click. Waiting for the
  // match to load can lose the browser's transient user activation.
  capture() {
    if (
      !this.freeLook() ||
      this.locked ||
      this.pending ||
      !this.canvas.requestPointerLock ||
      window.matchMedia?.("(pointer: coarse)").matches
    )
      return;
    this.wantsLock = this.pending = true;
    try {
      this.canvas.focus?.({ preventScroll: true });
      this.canvas.requestPointerLock()?.catch(() => {
        this.pending = false;
      });
    } catch {
      this.pending = false;
    }
  }
  // If capture was denied, a cursor held at the edge still turns the view.
  private edges(e: MouseEvent) {
    const edge = (v: number, size: number) => {
      if (v < 12) return Math.max(-1, v / 12 - 1);
      return Math.max(0, Math.min(1, (v - size + 12) / 12));
    };
    this.edgeX = edge(e.clientX, innerWidth);
    this.edgeY = edge(e.clientY, innerHeight);
  }
  private rotate(dx: number, dy: number, sensitivity = 0.0032) {
    const rate = this.dressing()
      ? sensitivity
      : sensitivity * this.sensitivity();
    this.angle -= dx * rate;
    if (!this.dressing()) {
      const pitch = this.pitch + dy * rate * 0.82;
      this.pitch = this.levelHorizon() ? this.level(pitch) : pitch;
    }
  }
  private level(pitch: number) {
    const base = nearestTurn(this.pitch + restingPitch) - restingPitch;
    return Math.max(base - 1.53, Math.min(base + 1.53, pitch));
  }
  private dragStick(e: PointerEvent, joystick: HTMLElement) {
    const x = e.clientX - this.stick!.x,
      z = e.clientY - this.stick!.y;
    const scale = Math.max(joystick.clientWidth * 0.35, Math.hypot(x, z));
    this.axis = { x: x / scale, z: z / scale };
    joystick.style.setProperty("--dx", 35 * this.axis.x + "%");
    joystick.style.setProperty("--dy", 35 * this.axis.z + "%");
  }
  private resetStick(joystick: HTMLElement) {
    this.stick = undefined;
    this.axis = { x: 0, z: 0 };
    joystick.removeAttribute("style");
  }
  clear(resetCamera = false) {
    this.wantsLock = false;
    this.edgeX = this.edgeY = 0;
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.held.clear();
    this.pressed.clear();
    this.pointers.clear();
    this.look = undefined;
    this.attention = undefined;
    this.rotating = false;
    this.resetStick(document.getElementById("joystick")!);
    if (resetCamera) {
      this.angle = 0;
      this.pitch = 0;
      this.zoom = 1;
    }
  }
  private down = (...keys: string[]) =>
    keys.some((k) => this.held.has(k) || this.pressed.has(k));

  peek(glide = false, onDeck = false): Command {
    const down = this.down;
    const both = (...keys: string[]) => Number(down(...keys));
    const x =
      both("KeyD", "ArrowRight") - both("KeyA", "ArrowLeft") + this.axis.x;
    let z = both("KeyS", "ArrowDown") - both("KeyW", "ArrowUp") + this.axis.z;

    const inverted = Math.cos(this.pitch + restingPitch) < 0;
    if (inverted) z *= -1;
    const c = Math.cos(this.angle),
      s = Math.sin(this.angle);
    const sprint = down("ShiftLeft", "ShiftRight");
    // Match a light touch on the stick, including diagonal movement.
    const scale =
      !glide && !onDeck && !sprint && down("KeyV")
        ? 0.23 / Math.max(1, Math.hypot(x, z))
        : 1;

    return {
      x: (c * x + s * z) * scale,
      z: (c * z - s * x) * scale,
      aim: this.angle + (inverted ? 0 : Math.PI),
      bite: !glide && down("Mouse0", "KeyF"),
      sprint,
      jump: onDeck
        ? this.pressed.has("Mouse0") || this.pressed.has("Space")
        : !glide && this.pressed.has("Space"),
      deploy:
        glide &&
        !onDeck &&
        (this.pressed.has("Mouse2") ||
          this.pressed.has("Space") ||
          this.pressed.has("Deploy")),
      dance: !glide && this.pressed.has("KeyE"),
      rage: !glide && (this.pressed.has("Mouse2") || this.pressed.has("KeyQ")),
    };
  }

  read(glide = false, onDeck = false): Command {
    const down = this.down;
    if (!this.locked && (this.edgeX || this.edgeY))
      this.rotate(this.edgeX * 14, this.edgeY * 14);
    if (down("KeyZ")) this.angle += 0.046;
    if (down("KeyX")) this.angle -= 0.046;
    if (down("KeyC")) {
      this.angle = nearestTurn(this.angle);
      this.pitch = nearestTurn(this.pitch);
      this.zoom = 1;
      this.edgeX = this.edgeY = 0;
    }

    if (this.levelHorizon()) this.pitch = this.level(this.pitch);
    if (onDeck) {
      this.pitch = this.angle = this.edgeX = this.edgeY = 0;
      this.zoom = 1;
    }

    const result = this.peek(glide, onDeck);
    if (glide) {
      // Holding the jump button through touchdown must not start a bite.
      this.held.delete("Mouse0");
      this.held.delete("KeyF");
    }
    this.pressed.clear();
    return result;
  }
}
