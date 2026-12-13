import "./menu.css";
import "./hud.css";
import R from "@dimforge/rapier3d-compat";
import { pawSurface } from "./audio/surface";
import { Soundtrack } from "./audio";
import { Controls } from "./input";
import { Match, names, type Notice } from "./match";
import { regions } from "./regions";
import { step } from "./physics";
import { Stage } from "./stage";
import { doorsOpen } from "./drop";
import { rampWidth } from "./air/layout";
import { insideShelter, obstructed, shelters } from "./shelters";
import { Hud } from "./hud";
import * as ui from "./menu";
import { el, prefs, save } from "./menu";

ui.mount();
const sound = new Soundtrack();
const hud = new Hud();
const modal = el("modal") as HTMLDialogElement;
type Screen =
  | "home"
  | "loading"
  | "wardrobe"
  | "battle"
  | "finish"
  | "result"
  | "error";
let screen: Screen = "loading";
let stage: Stage;
let match: Match | undefined;
let pause = false,
  boogie = 0,
  finish = 0,
  acc = 0;
let reason = "";
let prevRegion = -1;
let bag: number[] = [];
function chooseRegion() {
  if (prefs.region >= 0 && prefs.region < regions.length) return prefs.region;
  if (!bag.length) bag = regions.map((_, i) => i);
  const next =
    prevRegion === -1 ? 0 : bag[Math.floor(Math.random() * bag.length)];
  const pick =
    next === prevRegion && bag.length > 1
      ? bag[(bag.indexOf(next) + 1) % bag.length]
      : next;
  bag.splice(bag.indexOf(pick), 1);
  return pick;
}
const playing = () => screen === "battle";
const controls = new Controls(
  el("game") as HTMLCanvasElement,
  () => !pause && playing(),
  () => screen === "wardrobe",
  suspend,
  () => prefs.mouse,
  () => prefs.sensitivity / 100,
  () => prefs.levelHorizon,
);

function mix() {
  if (prefs.muted || document.hidden) sound.volume(0, 0, 0);
  else
    sound.volume(
      prefs.music / 100,
      prefs.effects / 100,
      prefs.voice / 100,
      prefs.dogs / 100,
    );
}
mix();
function suspend() {
  if (pause || !playing()) return;
  pause = true;
  controls.clear();
  sound.mode("pause");
  ui.paused();
}
function resume() {
  pause = false;
  ui.closeModal();
  controls.clear();
  controls.capture();
  sound.mode(
    match?.player.descending
      ? "countdown"
      : match?.player.dancing || match?.event === 1
        ? "dance"
        : "battle",
  );
}
function home() {
  ui.closeModal();
  screen = "home";
  match?.dispose();
  match = undefined;
  el("wardrobe").hidden = el("hud").hidden = true;
  stage.enterTitle();
  stage.lobby(0.016);
  el("lobby").hidden = false;
  pause = false;
  controls.clear(true);
  sound.mode("lobby");
}
function fail(error: unknown) {
  console.error(error);
  screen = "error";
  controls.clear();
  sound.mode("pause");
  ui.errorDialog();
}
async function start(dressing: boolean) {
  if (screen === "loading") return;
  ui.closeModal();
  pause = false;
  controls.clear(true);
  el("waiting").hidden = false;
  screen = "loading";
  if (!dressing) controls.capture();
  match?.dispose();
  match = undefined;
  try {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
    if (dressing) {
      el("game").setAttribute("aria-label", "Corgi preview");
      stage.start();
      ui.dress();
      screen = "wardrobe";
      boogie = 0;
      el("rotate-hint").hidden = false;
      el("wardrobe").querySelector('[data-action="boogie"] span')!.textContent =
        "Dance";
      stage.fitting(0.08, controls, 0);
      sound.mode("lobby");
      sound.play("bark");
    } else {
      const region = chooseRegion();
      match = new Match(undefined, region);
      match.flyIn();
      prevRegion = region;
      el("game").setAttribute("aria-label", regions[region].name);
      await stage.start(match);
      stage.motion.capture(match, true);
      hud.reset();
      acc = finish = 0;
      screen = "battle";
      stage.show(match, controls, 0.05);
      hud.update(match, stage.camera, 0, 0, stage.motion);
      sound.mode("countdown");
      sound.play("tick");
      if (document.hidden) suspend();
    }
    el("wardrobe").hidden = !dressing;
    el("waiting").hidden = el("lobby").hidden = true;
  } catch (error) {
    fail(error);
  }
}
function close() {
  if (pause) ui.paused();
  else if (screen !== "error" && screen !== "result") ui.closeModal();
}

document.addEventListener("pointerdown", () => sound.unlock(), { once: true });
el("radar").addEventListener("click", () => hud.toggleMap());
document.addEventListener("pointerover", (e) => {
  if ((e.target as Element).matches("button[data-action]")) sound.play("hover");
});
document.addEventListener("click", (e) => {
  const button = (e.target as Element).closest<HTMLButtonElement>(
    "[data-action]",
  );
  if (!button) return;
  const action = button.dataset.action!;
  sound.unlock();
  sound.play("click");
  if (action.startsWith("region-")) {
    prefs.region = Number(action.slice(7));
    ui.selectMap();
    save();
    ui.closeModal();
    return;
  }
  if (action.startsWith("coat-") || action.startsWith("color-")) {
    const [option, index] = action.split("-");
    prefs[option === "coat" ? "coat" : "bandana"] = Number(index);
    save();
    ui.dress();
    stage.change();
    return;
  }
  switch (action) {
    case "reload":
      location.reload();
      break;
    case "pause":
      suspend();
      break;
    case "resume":
      resume();
      break;
    case "home":
      home();
      break;
    case "close":
      close();
      break;
    case "help":
      ui.help();
      break;
    case "arenas":
      ui.arenas();
      break;
    case "settings":
      ui.settings();
      break;
    case "play":
      void start(false);
      break;
    case "wardrobe":
      void start(true);
      break;
    case "boogie":
      boogie = boogie ? 0 : 0.001;
      el("rotate-hint").hidden = !!boogie;
      button.querySelector("span")!.textContent = boogie ? "Stop" : "Dance";
      sound.mode(boogie ? "dance" : "lobby");
      if (boogie) sound.play("dance");
      break;
    case "fullscreen":
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen().catch(() => {});
      break;
    case "mute":
      prefs.muted = !prefs.muted;
      save();
      ui.audioIcon();
      mix();
      break;
  }
});
modal.addEventListener("input", (e) => {
  const input = e.target as HTMLInputElement;
  const option = input.dataset.option;
  if (
    option === "shake" ||
    option === "meter" ||
    option === "mouse" ||
    option === "levelHorizon" ||
    option === "blood"
  ) {
    prefs[option] = input.checked;
    ui.moveHint();
  } else if (option === "sensitivity") {
    prefs.sensitivity = Number(input.value);
    input.nextElementSibling!.textContent = input.value + "%";
  } else if (option === "quality") {
    prefs.quality = Number(input.value);
    stage?.resize();
  } else if (
    option === "music" ||
    option === "voice" ||
    option === "dogs" ||
    option === "effects"
  ) {
    prefs[option] = Number(input.value);
    input.nextElementSibling!.textContent = input.value;
    if (prefs.muted) {
      prefs.muted = false;
      ui.audioIcon();
    }
    mix();
  }
  save();
});
modal.addEventListener("change", (e) => {
  const input = e.target as HTMLInputElement;
  if (
    input.type === "range" &&
    input.dataset.option &&
    input.dataset.option !== "sensitivity"
  )
    sound.preview(input.dataset.option);
});
modal.addEventListener("cancel", (e) => e.preventDefault());
window.addEventListener(
  "keydown",
  (e) => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (
      e.code === "KeyM" &&
      !pause &&
      playing() &&
      !el("hud").classList.contains("establish")
    ) {
      hud.toggleMap();
      return;
    }
    if (e.code === "Escape") {
      if (!modal.open && screen === "wardrobe") home();
      else if (modal.open) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (pause && modal.querySelector("[data-action=resume]")) resume();
        else close();
      }
    } else if (
      !modal.open &&
      screen === "home" &&
      e.code === "Enter" &&
      !(e.target instanceof HTMLButtonElement)
    ) {
      sound.unlock();
      void start(false);
    }
  },
  true,
);
window.addEventListener("blur", suspend);
document.addEventListener("visibilitychange", () => {
  mix();
  if (document.hidden) suspend();
});
window.addEventListener("resize", () => stage?.resize());

function respond(m: Match, e: Notice) {
  hud.event(e);
  stage.event(e);
  // Sprint changes the cadence of the animated paws.
  if (e.kind === "sprint") return;
  const pos = m.player.pos,
    dx = e.x - pos.x,
    dz = e.z - pos.z;
  const direct = e.source === 0 || e.id === 0;
  const distance = Math.hypot(dx, dz, e.y - pos.y);
  const reach = m.region === 0 ? 25 : 14;
  const muffled = !direct && distance < reach && obstructed(m.region, pos, e);
  const gain = direct
    ? 1
    : 0.68 * Math.max(0, 1 - distance / reach) * (muffled ? 0.34 : 1);
  const pan =
    (dx * Math.cos(controls.angle) - dz * Math.sin(controls.angle)) /
    Math.max(4, distance);
  // The physics impulse distinguishes a real push-off from a steep ramp.
  if (e.kind === "jump" || e.kind === "spring") {
    if (gain > 0.03)
      sound.steps.push(
        pawSurface(m.region, e.x, e.y - 0.52, e.z, m.terrain.pools),
        gain,
        pan,
        muffled,
      );
    return;
  }
  const cue =
    e.kind === "kick" || e.kind === "bump"
      ? "bonk"
      : e.kind === "event"
        ? "pulse"
        : e.kind;
  if (cue !== "ready" && !(cue === "crash" && !e.id))
    sound.play(cue, gain, pan, muffled, e);
  if (e.kind === "out" && !e.id)
    reason =
      e.source === -4
        ? "Fell too far · Look for a lower ledge"
        : e.source === -3
          ? m.flight!.player.deployed < 0
            ? "Chute stayed closed · Open it in freefall"
            : "Hard landing · Open your chute above 30 m"
          : e.source === -2
            ? "Clawed by a house cat"
            : e.source === -1
              ? "Caught in the storm"
              : "Chomped by " + names[e.source!];
}
function finished(m: Match) {
  screen = "finish";
  sound.mode("end");
  if (m.flight?.player.crashed) sound.play("crash");
  sound.play(m.player.alive ? "win" : "lose");
  if (m.player.alive) {
    stage.party();
    prefs.wins++;
  }
  prefs.games++;
  prefs.kos += m.player.kos;
  prefs.best = Math.min(prefs.best || Infinity, m.player.place || 1);
  save();
  controls.clear();
}
function barkOnBeat(before: number, after: number) {
  for (const beat of [2, 7.5]) {
    if (
      before < after &&
      Math.floor((before - beat) / 8) !== Math.floor((after - beat) / 8) &&
      Math.random() < (beat === 2 ? 0.72 : 0.34)
    )
      sound.play("bark", 0.8);
  }
}
function playFrame(m: Match, dt: number) {
  if (screen === "battle") {
    acc += dt;
    while (acc >= step) {
      const flight = m.flight!;
      const command = controls.read(m.player.descending, flight.player.onDeck);
      if (
        !m.player.descending &&
        command.rage &&
        m.player.charge < 100 &&
        !m.player.fury
      )
        hud.toast(
          "Rage " + Math.floor(m.player.charge) + "% · Dance [E] to charge",
          1.15,
        );
      const dancing = m.player.dancing;
      const danger = flight.player.danger,
        onDeck = flight.player.onDeck,
        packed = flight.player.deployed < 0,
        airborne = m.player.descending;
      const turn = flight.player.turnAt(flight.time);
      const opening = flight.time < doorsOpen;
      m.advance(command);
      if (opening && flight.time >= doorsOpen) sound.play("go");
      controls.angle += flight.player.turnAt(flight.time) - turn;
      if (onDeck) {
        // Lift is stamped on the simulation tick when the hind paws leave.
        // Each lane stays on its side of the centre aisle in the ramp shot.
        for (const seat of flight.seats)
          if (seat.lifted === flight.time)
            sound.takeoff(
              seat === flight.player,
              (2 * seat.station.x) / rampWidth,
            );
      }
      if (packed && flight.player.deployed >= 0) sound.deploy();
      if (!danger && flight.player.danger) sound.play("warning");
      if (airborne && !m.player.descending && !flight.player.crashed) {
        sound.mode("battle");
      }
      barkOnBeat(dancing, m.player.dancing);
      stage.motion.capture(m);
      for (const event of m.events) respond(m, event);
      m.events.length = 0;
      acc -= step;
      if (m.done || !m.player.alive) {
        finished(m);
        break;
      }
    }
    if (screen === "battle" && !m.player.descending)
      sound.mode(m.player.dancing || m.event === 1 ? "dance" : "battle");
  } else if (screen === "finish") {
    finish += dt;
    acc += dt * 0.78;
    while (acc >= step) {
      m.settle();
      stage.motion.capture(m);
      acc -= step;
    }
    if (finish > 1.8) {
      screen = "result";
      el("hud").hidden = true;
      ui.result(m.player.place || 1, m.player.kos, m.time, reason);
    }
  }
  const p = m.player,
    v = p.velocity;
  if (screen === "battle" && !p.descending) {
    const pos = p.pos;
    sound.field(
      m.alive <= 6 || m.radius <= m.size * 0.69,
      shelters(m.region).some((h) => insideShelter(h, pos)),
    );
  }
  sound.update(dt, p.fury > 0 && screen === "battle", m.region);
  sound.air(m.flight!.player.onDeck, m.player.descending, v.y);
  stage.show(m, controls, dt, finish, acc / step);
  if (screen === "battle")
    sound.steps.update(
      m,
      stage.motion,
      stage.rigs,
      stage.camera.matrixWorld,
      dt,
    );
  hud.update(m, stage.camera, controls.angle, dt, stage.motion);
}

const stats = el("performance");
let sampleStart = 0;
const frames: number[] = [];
function measure(now: number, elapsed: number) {
  stats.hidden = !prefs.meter;
  if (!prefs.meter || document.hidden || pause || screen === "loading") {
    sampleStart = 0;
    return;
  }
  if (!sampleStart) {
    sampleStart = now;
    frames.length = 0;
    return;
  }
  frames.push(elapsed);
  if (now - sampleStart < 1500) return;
  frames.sort((a, b) => a - b);
  const p95 = frames[Math.floor(frames.length * 0.95)];
  const fps = (1000 * frames.length) / (now - sampleStart);
  stats.textContent =
    Math.round(fps) +
    " FPS · p95 " +
    p95.toFixed(1) +
    " ms · " +
    sound.outputLevel();
  sampleStart = 0;
}
let prev = performance.now();
function frame(now: number) {
  const dt = Math.min(0.09, Math.max(0, (now - prev) / 1000));
  measure(now, now - prev);
  prev = now;
  if (!pause && !document.hidden) {
    try {
      if (screen === "home") {
        stage.lobby(dt);
        sound.update(dt);
      } else if (screen === "wardrobe") {
        if (boogie) {
          barkOnBeat(boogie, boogie + dt);
          boogie += dt;
        }
        stage.fitting(dt, controls, boogie);
        sound.update(dt);
      } else if (match && (playing() || screen === "finish"))
        playFrame(match, dt);
      else sound.update(dt);
    } catch (error) {
      fail(error);
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

async function boot() {
  const launch = el("launch");
  const progress = el("progress");
  try {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
    stage = new Stage();
    progress.style.width = "26%";
    await Promise.all([R.init(), stage.init()]);
    el("load-text").textContent = "Exploring Pinepeak Park…";
    progress.style.width = "54%";
    await stage.loadTitle((f) => (progress.style.width = 54 + 41 * f + "%"));
    progress.style.width = "100%";
    el("load-text").textContent = "Ready for takeoff";
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
    el("lobby").hidden = false;
    screen = "home";
    launch.style.opacity = "0";
    launch.style.pointerEvents = "none";
    launch.addEventListener("transitionend", (e) => {
      if (e.target === launch) launch.remove();
    });
  } catch (error) {
    launch.remove();
    fail(error);
  }
}
void boot();
