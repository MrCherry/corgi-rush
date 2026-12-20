import { defaultAppearance, scarves } from "./appearance";
import { coats } from "./coats";
import { icon, mouseKey, type Icon } from "./icons";
import type { Standing } from "./online/game";
import { regions } from "./regions";

const sexes = ["male", "female"] as const;
const ears = ["up", "left", "right"] as const;

const defaults = {
  ...defaultAppearance,
  coat: 0,
  bandana: scarves.length,
  music: 56,
  effects: 80,
  dogs: 80,
  voice: 85,
  muted: false,
  meter: false,
  mouse: true,
  sensitivity: 100,
  levelHorizon: false,
  blood: true,
  shake: true,
  quality: 1,
  wins: 0,
  kos: 0,
  best: 0,
  games: 0,
};
export const prefs = { ...defaults };
try {
  const loaded = JSON.parse(localStorage.getItem("pinepeak-v2") || "{}");
  if (!sexes.includes(loaded.sex)) delete loaded.sex;
  if (!ears.includes(loaded.ears)) delete loaded.ears;
  if (loaded.dogs === undefined) loaded.dogs = loaded.effects;
  for (const [key, value] of Object.entries(defaults))
    if (typeof loaded[key] === typeof value)
      Object.assign(prefs, { [key]: loaded[key] });
} catch {
  /* Local storage may be disabled. */
}

let previousQuality: number | undefined;
if (new URLSearchParams(globalThis.location?.search).get("quality") === "low") {
  previousQuality = prefs.quality;
  prefs.quality = 0;
}

export function selectQuality(quality: number) {
  prefs.quality = quality;
  if (previousQuality === undefined) return;

  previousQuality = undefined;
  const url = new URL(location.href);
  url.searchParams.delete("quality");
  history.replaceState(history.state, "", url);
}

export function save() {
  try {
    const quality = previousQuality ?? prefs.quality;
    localStorage.setItem("pinepeak-v2", JSON.stringify({ ...prefs, quality }));
  } catch {
    /* Keep the session playable. */
  }
}
export const el = (id: string) => document.getElementById(id)!;
const small = (action: string, image: Icon, label: string) =>
  `<button class="round" data-action="${action}" title="${label}" aria-label="${label}">${icon(image)}</button>`;
const button = (action: string, image: Icon, label: string, primary = false) =>
  `<button data-action="${action}" class="btn ${primary ? "gold" : ""}">${icon(image)}<span>${label}</span></button>`;
function audioButton(running: boolean) {
  if (prefs.muted) return small("mute", "muted", "Sound on");
  if (!running && navigator.maxTouchPoints > 0) {
    return `<button data-action="enable-audio" class="round">${icon("sound")}<span>Tap for sound</span></button>${small("mute", "muted", "Mute")}`;
  }
  return small("mute", "sound", "Mute");
}
export function mount() {
  el("app").innerHTML = `
  <main id="lobby" hidden>
    <div id="cover"></div>

    <div id="main-menu">
      <h1><img draggable="false" alt="Corgi Rush" src="/royale/ui/wordmark.webp"><span class="ribbon">${icon("star")} Battle Royale ${icon("star")}</span></h1>
      <nav>
        ${button("play", "play", "Play solo", true)}
        ${button("online", "paw", "Play online")}
        <div class="row">${button("wardrobe", "shirt", "My corgi")}${button("help", "pad", "How to play")}</div>
      </nav>
    </div>
    <header><span id="audio-button">${audioButton(false)}</span>${small("settings", "gear", "Settings")}${document.fullscreenEnabled ? small("fullscreen", "full", "Fullscreen") : ""}</header>
  </main>
  <div id="wardrobe" hidden>
    <div class="sheet">
      <h2>My corgi</h2>
      <div id="records"></div>
      <div class="traits">
        <div><h3>Sex</h3>
          <div class="choices" id="sex"><button data-action="sex-male">Male</button><button data-action="sex-female">Female</button></div>
        </div>
        <div><h3>Ears</h3>
          <div class="choices" id="ears"><button data-action="ears-up">Both up</button><button data-action="ears-left">Left flop</button><button data-action="ears-right">Right flop</button></div>
        </div>
      </div>
      <h3>Coat</h3>
      <div class="choices" id="coats">${coats.map(({ name, swatch }, i) => `<button data-action="coat-${i}"><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="${swatch}"/><path d="M3 18 Q12 16 19 3.5 A11 11 0 0 1 3 18" fill="#efb069"/><path d="M5 20 Q17 17 22 8 A11 11 0 0 1 5 20" fill="#fff3da"/><circle cx="12" cy="12" r="11" fill="none" stroke="#fff6"/></svg>${name}</button>`).join("")}</div>
      <h3>Bandana</h3>
      <div class="choices" id="colors">${scarves.map((color, i) => `<button data-action="color-${i}" aria-label="${["Red", "Blue", "Gold", "Green", "Purple", "Pink", "Navy", "Orange"][i]}" style="--dye:#${color.toString(16).padStart(6, "0")}">${icon("check")}</button>`).join("")}<button data-action="color-${scarves.length}" aria-label="No bandana" title="No bandana" class="natural">${icon("check")}</button></div>
      <div class="row">${button("boogie", "music", "Dance")}${button("home", "check", "Done", true)}</div>
    </div>
    <div id="rotate-hint">Drag to rotate<span> · Scroll to zoom</span></div>
  </div>
  <div id="hud" hidden>
    <div id="tags"></div>
    <div id="bite-result" role="status">${icon("bite")}<span></span></div>
    <div id="status"><div>${icon("paw")}<span id="alive"></span> left</div><div>${icon("crown")}<span id="kos"></span> KOs</div></div>
    <div id="clock"></div><div id="weather"></div><div id="perk"></div>
    <button id="radar" aria-label="Toggle map" aria-pressed="false"><canvas width="260" height="260"></canvas><span>M</span></button>
    <div id="pause">${small("pause", "pause", "Pause")}</div>
    <div id="feed"></div>
    <div id="toast" role="status"></div><div id="outside">Get inside the ring!</div>
    <div id="controls">
      <div id="meters"><div>${icon("heart")}<div class="bar"><i id="hp"></i><b id="hp-text"></b></div></div><div>${icon("bolt")}<div class="bar"><i id="rage"></i><b id="rage-text"></b></div></div><div>${icon("sprint")}<div class="bar"><i id="stamina"></i><b id="stamina-text"></b></div></div></div>
      <div id="joystick"></div>
      <div id="abilities">${(
        [
          ["ShiftLeft", "Shift", "sprint", "Sprint"],
          ["Space", "Space", "jump", "Jump"],
          ["KeyE", "E", "music", "Dance"],
          ["KeyF", "F", "bite", "Bite"],
          ["KeyQ", "Q", "bolt", "Rage"],
        ] as const
      )
        .map(
          ([key, caption, image, name]) =>
            `<button data-key="${key}" aria-label="${name}">${icon(image)}<span>${name}</span>${key === "KeyF" ? mouseKey("LMB", caption) : key === "KeyQ" ? mouseKey("RMB", caption) : `<kbd>${caption}</kbd>`}</button>`,
        )
        .join("")}</div>
      <div id="move-hint"><kbd>WASD</kbd> Move <kbd>V</kbd> Walk <span id="look-help"></span></div>
    </div>
    <div id="establishing" hidden><span>Drop zone</span><strong id="landmark"></strong></div>
    <button id="leave-plane" data-key="Space" hidden>${mouseKey("LMB", "Space")}<b>Jump from plane</b></button>
    <div id="flight" hidden>
      <div id="flight-data"><b id="flight-title"></b><span id="altitude"></span></div>
      <div class="flight-track"><i></i></div>
      <div id="guidance"></div>
    </div><div id="flash"></div>
  </div>
  <div id="waiting" hidden><span>${icon("paw")} Rounding up corgis…</span></div>
  <div id="performance" hidden></div><dialog id="modal"></dialog>`;
  moveHint();
}
export function moveHint() {
  el("look-help").innerHTML = prefs.mouse
    ? "<kbd>Mouse</kbd> Look  <kbd>Wheel</kbd> Zoom"
    : "<kbd>MMB</kbd> Drag to look";
}
export const randomArena = -1;

export function createArenaPicker(random = Math.random) {
  let previous = randomArena;
  let remaining: number[] = [];
  return (choice: number) => {
    if (choice !== randomArena) {
      remaining = [];
      previous = choice;
      return choice;
    }

    if (!remaining.length) remaining = regions.map((_, i) => i);
    const candidates = remaining.filter((i) => i !== previous);
    previous = candidates[Math.floor(random() * candidates.length)];
    remaining.splice(remaining.indexOf(previous), 1);
    return previous;
  };
}

export function showArenas() {
  const cards = regions.map(
    ({ name, feature }, i) => `
    <button class="arena" style="--art:url(/royale/ui/arenas${i < 3 ? "" : "2"}.webp);--row:${(i % 3) * 50}%" data-action="region-${i}">
      <strong>${name}</strong><span>${feature}</span>
    </button>`,
  );
  dialog(
    "Choose arena",
    `<div id="locations">
      ${button(`region-${randomArena}`, "play", "Random", true)}
      ${cards.join("")}
    </div>`,
  );
  el("locations").querySelector("button")!.focus();
}
export function audioIcon(running: boolean) {
  el("audio-button").innerHTML = audioButton(running);
}
export function selectLook(action: string) {
  const [option, value] = action.split("-");
  if (option === "coat") prefs.coat = Number(value);
  else if (option === "color") prefs.bandana = Number(value);
  else if (option === "sex")
    prefs.sex = sexes.find((sex) => sex === value) ?? prefs.sex;
  else if (option === "ears")
    prefs.ears = ears.find((style) => style === value) ?? prefs.ears;
  else return false;
  return true;
}

export function dress() {
  el("records").innerHTML =
    `${icon("trophy")} ${prefs.wins} wins <span>·</span> ${prefs.kos} KOs <span>·</span> Best ${prefs.best ? "#" + prefs.best : "—"}`;
  for (const [section, value] of [
    ["sex", sexes.indexOf(prefs.sex)],
    ["ears", ears.indexOf(prefs.ears)],
    ["colors", prefs.bandana],
    ["coats", prefs.coat],
  ] as const) {
    Array.from(el(section).children).forEach((child, i) =>
      child.setAttribute("aria-pressed", String(i === value)),
    );
  }
}
export function closeModal() {
  (el("modal") as HTMLDialogElement).close();
}
function dialog(title: string, html: string, closable = true) {
  const node = el("modal") as HTMLDialogElement;
  node.innerHTML = `${closable ? small("close", "close", "Close") : ""}<h2>${title}</h2>${html}`;
  if (!node.open) node.showModal();
  node.scrollTop = 0;
}
export function help() {
  dialog(
    "How to play",
    `
    <p>Outlast the other corgis. Stay inside the shrinking ring and grab bone treats for health, rage and stamina.</p>
    <p>Play solo against 15 bots or host a room for up to 16 players. Online matches continue when paused. Keep the host tab open.</p>
    <p>When the light turns green, left-click to jump. <strong>Right-click in freefall to open your parachute above 30 m.</strong> It never opens automatically. You can also tap the prompts or press Space separately for each action. Steer with WASD and hold Shift to dive.</p>
    <p>Press M or tap the radar to see the full map. The dashed circle shows the next safe area. On the ground, only nearby opponents in the open show on radar.</p>
    <p>Triangles mark rooftop chests. Long drops hurt your paws and cost HP. A feather gives you 16 seconds of low gravity for higher jumps and softer landings.</p>
    <p>Houses have two entrances and supplies inside. Walls block sight and bites. Get under a roof to disappear from enemy radar. Check the doorway and stairs for cats. They pounce and can knock you out in two swipes. Get outside to escape. Sprint for the exit or jump when a paw goes up. You cannot hurt them.</p>
    <div class="keys">
      <div>${mouseKey("LMB", "F")} <strong>Bite</strong></div><div>${mouseKey("RMB", "Q")} <strong>Rage</strong></div>
      <div><kbd>WASD</kbd> Move</div><div><kbd>Space</kbd> Jump</div>
      <div><kbd>Shift</kbd> Hold to sprint</div><div><kbd>E</kbd> Dance</div>
      <div><kbd>V</kbd> Hold to walk</div><div><kbd>M</kbd> Map</div>
      <div><kbd>Wheel</kbd> Zoom</div><div><kbd>Esc</kbd> Pause</div>
    </div>
    <p>${prefs.mouse ? "Click the game to capture the mouse for continuous turns and vertical orbits. If your cursor stays visible, hold it at an edge to keep turning. Esc releases the mouse and pauses. Enable Keep horizon level in Settings to avoid flipping over." : "Drag with the middle mouse button to look around."} Press C to reset the camera.</p>
    <p>Look for the gold fangs above a nearby rival. Hold the left mouse button to keep biting. Sprint into a bite for a bigger hit, or launch a tennis ball at them.</p>
    <p>Sprint for five seconds on a full bar. Release Shift to recover. Bones refill stamina. Some cases give 15 seconds of unlimited sprint.</p>
    <p>Dance for two seconds to send a shockwave and build rage. At full charge, unleash seven seconds of angry chomps!</p>
    <p>Look for golden treats and bone broth indoors. A white cross on a case means full health. Other cases grant speed, full rage, a shield, a bone magnet, stronger bites or higher jumps. Shields last 14 seconds and cannot stop the storm.</p>
    <p class="touch-help">Use the stick to move and swipe the field to look around.</p>
    ${button("close", "check", "Got it", true)}`,
  );
}
export function settings() {
  dialog(
    "Settings",
    `
   <section id="options">${(["music", "effects", "dogs", "voice"] as const).map((k) => `<label>${k === "dogs" ? "Barks" : k === "voice" ? "Announcer" : k}<input type="range" min="0" max="100" step="1" data-option="${k}" value="${prefs[k]}"><output>${prefs[k]}</output></label>`).join("")}
   <label>Graphics<select data-option="quality">${["Low · Fast", "High", "Ultra"].map((name, i) => `<option value="${i}" ${prefs.quality === i ? "selected" : ""}>${name}</option>`).join("")}</select></label>
   <label>Mouse look<input type="checkbox" data-option="mouse" ${prefs.mouse ? "checked" : ""}></label>
   <label>Look speed<input type="range" min="30" max="200" step="5" data-option="sensitivity" value="${prefs.sensitivity}"><output>${prefs.sensitivity}%</output></label>
   <label>Keep horizon level<input type="checkbox" data-option="levelHorizon" ${prefs.levelHorizon ? "checked" : ""}></label>
   <label>Blood effects<input type="checkbox" data-option="blood" ${prefs.blood ? "checked" : ""}></label>
   <label>Intro, combat camera & shake<input type="checkbox" data-option="shake" ${prefs.shake ? "checked" : ""}></label>
   <label>Performance stats<input type="checkbox" data-option="meter" ${prefs.meter ? "checked" : ""}></label></section>
   <p class="credits">
     <a href="/licenses.txt" target="_blank" rel="noopener">Licenses</a> ·
     <a href="/royale/audio/credits.txt" target="_blank" rel="noopener">Music &amp; sound credits</a> ·
     Moon textures by <a href="/royale/moon/credits.md" target="_blank" rel="noopener">Solar System Scope · CC BY 4.0</a>
   </p>
   ${button("close", "check", "Done", true)}`,
  );
}
export function disconnected() {
  dialog(
    "Match disconnected",
    `<p>The host left or the connection was interrupted.</p>${button("online", "paw", "Find a room", true)}`,
  );
}
export function paused(network?: {
  slot: number;
  direct: number;
  relay: number;
  pingMs?: number;
}) {
  const slot = network?.slot;
  const ping =
    network?.pingMs === undefined
      ? ""
      : " · Ping " + Math.round(network.pingMs) + " ms";
  const route = network
    ? `<p>${slot === 0 ? "Hosting" : "Connected"} · ${network.direct} direct · ${network.relay} via server${ping}</p>`
    : "";
  const leave =
    slot === undefined
      ? "Main menu"
      : slot === 0
        ? "Leave & end match"
        : "Leave match";
  dialog(
    slot === undefined ? "Paused" : "Match continues",
    `${route}<div class="stack">${button("resume", "play", "Resume", true)}${button("help", "pad", "How to play")}${button("settings", "gear", "Settings")}${button("home", "home", leave)}</div>`,
    false,
  );
}
export function result(
  place: number,
  kos: number,
  time: number,
  reason: string,
) {
  const win = place === 1;
  dialog(
    win ? "Top dog!" : "Finished #" + place,
    `
    <div id="summary">${win ? icon("crown") : '<span id="reason"></span>'}
    <div><b>${kos}</b> KOs <b>${Math.floor(time)}s</b> Survived <b>#${prefs.best}</b> Best</div></div>
    <div class="stack">${button("rematch", "play", "Play again", true)}${button("home", "home", "Main menu")}</div>`,
    false,
  );
  if (!win) el("reason").textContent = reason;
}

function renderStanding(row: Standing) {
  const tr = document.createElement("tr");
  if (row.you) tr.className = "my-place";
  const place = tr.insertCell();
  place.textContent = String(row.place);
  const player = tr.insertCell();
  const name = document.createElement("bdi");
  name.textContent = row.name;
  player.append(name);
  if (row.bot || row.you) {
    const tag = document.createElement("small");
    tag.textContent = row.you ? "You" : "Bot";
    player.append(tag);
  }
  tr.insertCell().textContent = String(row.kos);
  return tr;
}

export function showStandings(rows: Standing[], host: boolean) {
  const place = rows.find((row) => row.you)?.place;
  const title =
    place === 1 ? "Top dog!" : place ? "Finished #" + place : "Round over";
  const start = host ? button("restart", "play", "Start now", true) : "";
  dialog(
    title,
    `
    <div id="standings">
      <div class="standings-scroll">
        <table aria-label="Round standings">
          <thead><tr><th>Place</th><th>Player</th><th>KOs</th></tr></thead>
          <tbody id="positions"></tbody>
        </table>
      </div>
      <div id="next-round" role="timer"></div>
      <div class="round-actions">
        ${start}
        ${button("rematch", "paw", "Find a room")}
        ${button("home", "home", host ? "End room" : "Leave room")}
      </div>
    </div>`,
    false,
  );
  el("positions").append(...rows.map(renderStanding));
}

const roundStatus = {
  pending: "Waiting for the host…",
  closed: "Room closed",
  empty: "No opponents left",
};

export function updateCountdown(next: number | keyof typeof roundStatus) {
  const timer = el("next-round");
  const label =
    typeof next === "string"
      ? roundStatus[next]
      : next > 0
        ? "Next round in " + next + "s"
        : "Starting…";
  if (timer.textContent === label) return;
  timer.textContent = label;
  const start = el("standings").querySelector<HTMLButtonElement>(
    '[data-action="restart"]',
  );
  if (start) start.hidden = typeof next !== "number";
}

export function errorDialog() {
  dialog(
    "Couldn’t load the park",
    `<p>Check that WebGL 2 is enabled and all game files are available, then reload to try again.</p>${button("reload", "play", "Reload", true)}`,
    false,
  );
}
