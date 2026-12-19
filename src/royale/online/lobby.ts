import countdowns from "../../../server/countdowns.json";
import { coats } from "../coats";
import { scarves } from "../appearance";
import { regions } from "../regions";
import type {
  Callbacks,
  Latency,
  Link,
  Profile,
  Room,
  Round,
} from "./protocol";
import "./lobby.css";

const nameKey = "corgi-rush-name";
const capacity = 16;
const responseTimeout = 15000;
const firstRetry = 1000;
const maxRetry = 30000;

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text = "",
) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function makeButton(label: string, onClick: () => void, style = "") {
  const control = make("button", style, label);
  control.onclick = onClick;
  return control;
}

function buildPreview(region: number) {
  const art = make("div", "pack-art");
  art.style.backgroundImage =
    'url("/royale/ui/arenas' + (region < 3 ? "" : "2") + '.webp")';
  art.style.backgroundPosition = "center " + (region % 3) * 50 + "%";
  return art;
}

function buildPortrait(player: Profile) {
  const face = make("span", "pack-face " + player.ears);
  face.style.backgroundColor = coats[player.coat]?.swatch ?? coats[0].swatch;
  const scarf = scarves[player.bandana];
  if (scarf !== undefined)
    face.style.borderBottomColor = "#" + scarf.toString(16).padStart(6, "0");
  return face;
}

function buildCountdown() {
  const delay = make("select");
  delay.setAttribute("aria-label", "Countdown");
  for (const seconds of countdowns) {
    const label = seconds < 60 ? seconds + " sec" : seconds / 60 + " min";
    const option = make("option", "", "Countdown · " + label);
    option.value = String(seconds);
    delay.append(option);
  }
  delay.value = String(countdowns[0]);
  return delay;
}

function buildCreator(
  create: (region: number, bots: boolean, seconds: number) => void,
) {
  const delay = buildCountdown();
  const panel = make("div", "pack-panel");
  const art = make("div", "pack-banner");
  const map = make("select");
  map.setAttribute("aria-label", "Arena");
  ["Random arena", ...regions.map((region) => region.name)].forEach(
    (label, index) => {
      const option = make("option", "", label);
      option.value = String(index - 1);
      map.append(option);
    },
  );

  const updatePreview = () => {
    const id = Number(map.value);
    art.replaceChildren(
      ...(id < 0
        ? [buildPreview(0), buildPreview(3), buildPreview(4)]
        : [buildPreview(id)]),
    );
  };
  map.value = "-1";
  map.onchange = updatePreview;
  updatePreview();

  const fill = make("label", "pack-fill");
  const bots = make("input");
  bots.type = "checkbox";
  fill.append(bots, make("span", "", "Fill empty slots with bots"));
  const hint = make("p", "pack-muted");
  const updateHint = () =>
    (hint.textContent = bots.checked
      ? "Countdown starts when you create the room."
      : "Countdown starts when a second player joins.");
  bots.onchange = updateHint;
  updateHint();
  const host = makeButton(
    "Create room",
    () => create(Number(map.value), bots.checked, Number(delay.value)),
    "pack-gold",
  );
  panel.append(
    make("strong", "", "Host a match"),
    art,
    map,
    delay,
    fill,
    hint,
    host,
  );
  return { panel, host };
}

function buildRoomRow(room: Room, join: (id: string) => void, invited = false) {
  const row = make("div", "pack-row");
  const info = make("div", "pack-info");
  info.append(
    make("b", "", regions[room.region].name),
    make("div", "pack-muted", room.players[0]?.name),
  );
  const count = room.players.length;
  const enter = makeButton(
    count >= capacity ? "Full" : invited ? "Join invite" : "Join",
    () => join(room.id),
  );
  enter.disabled = count >= capacity;
  row.append(
    buildPreview(room.region),
    info,
    make("span", "", count + "/" + capacity),
    enter,
  );
  if (room.bots) info.append(make("small", "", "With bots"));
  return row;
}

function buildInvite(id: string) {
  const url = new URL(location.href);
  url.search = "";
  url.hash = "";
  url.searchParams.set("room", id);
  const field = make("input");
  field.readOnly = true;
  field.value = url.href;
  field.setAttribute("aria-label", "Invite link");
  field.onclick = () => field.select();

  const copy = makeButton(
    "Copy invite",
    async () => {
      try {
        await navigator.clipboard.writeText(field.value);
        copy.textContent = "Copied!";
      } catch {
        field.select();
        copy.textContent = "Copy manually";
      }
    },
    "pack-gold",
  );

  const invite = make("div", "pack-invite");
  invite.append(field, copy);
  return invite;
}

function renderPlayers(room: Room, slot: number, labels: HTMLElement[]) {
  const team = make("div", "pack-team");
  room.players.forEach((player, index) => {
    const row = make("div", "pack-row");
    const role = [index === 0 ? "Host" : "", slot === index ? "You" : ""]
      .filter(Boolean)
      .join(" · ");
    const info = make("div", "pack-info");
    const label = make(
      "div",
      "pack-muted",
      index ? "Measuring…" : "Local · 0 ms",
    );
    labels.push(label);
    info.append(make("b", "", player.name), label);
    row.append(buildPortrait(player), info, make("small", "", role));
    team.append(row);
  });
  return team;
}

function buildWaitingRoom(leave: () => void) {
  const panel = make("div", "pack-panel");
  panel.hidden = true;
  const clock = make("strong");
  const exit = makeButton("Leave room", leave);
  const labels: HTMLElement[] = [];
  let current: Room | null = null;
  let invite: HTMLElement;
  function tick() {
    if (!current) return;
    const remaining = Math.ceil((current.startsAt - Date.now()) / 1000);
    if (!current.startsAt) clock.textContent = "Waiting for a second player";
    else
      clock.textContent =
        remaining > 0 ? "Starting in " + remaining + "s" : "Starting…";
  }

  function show(room: Room | null, slot: number) {
    panel.hidden = !room;
    if (room && current?.id !== room.id) invite = buildInvite(room.id);
    labels.length = 0;
    current = room;
    if (!room) return;

    const banner = make("div", "pack-banner");
    banner.append(
      buildPreview(room.region),
      make("strong", "", regions[room.region].name),
    );
    const mode = room.bots ? "Bot fill on" : "Players only";
    const slots = `${room.players.length}/${capacity} players · ${mode} · Ping to host`;
    panel.replaceChildren(
      banner,
      clock,
      invite,
      make("span", "pack-muted", slots),
      renderPlayers(room, slot, labels),
      exit,
    );
    tick();
  }
  function latency(rows: Latency[]) {
    labels.forEach((node, index) => {
      if (!index) return;
      const row = rows[index];
      node.textContent = row
        ? (row.direct ? "WebRTC" : "WebSocket") + " · " + row.ms + " ms"
        : "Measuring…";
    });
  }
  return { panel, tick, show, exit, latency };
}

function buildLobby(profile: Profile, back: () => void, retry: () => void) {
  const dialog = make("dialog", "pack");
  dialog.setAttribute("aria-label", "Multiplayer");
  dialog.oncancel = back;
  const top = make("div", "pack-top");
  const status = make("span", "pack-muted");
  top.append(
    makeButton("‹ Back", back),
    make("strong", "", "Multiplayer"),
    status,
  );
  const notice = make("div", "pack-notice");
  notice.setAttribute("role", "status");
  const message = make("span");
  const reconnect = makeButton("Reconnect", retry);
  notice.append(message, reconnect);

  const identity = make("div", "pack-identity");
  const name = make("input");
  name.setAttribute("aria-label", "Display name");
  name.maxLength = 40;
  name.placeholder = "Display name";
  name.value = profile.name || "Corgi";
  let remembered = false;
  try {
    const saved = localStorage.getItem(nameKey);
    remembered = !!saved;
    if (saved) name.value = saved;
  } catch {
    message.textContent = "Name storage unavailable";
  }
  name.oninput = () => {
    try {
      localStorage.setItem(nameKey, name.value.trim());
    } catch {
      message.textContent = "Name storage unavailable";
    }
  };

  identity.append(
    buildPortrait(profile),
    make("span", "", "Display name"),
    name,
  );
  dialog.append(top, notice, identity);
  return { dialog, status, message, reconnect, identity, name, remembered };
}

export function openLobby(
  profile: Profile,
  connect: (profile: Profile, callbacks: Callbacks) => Link,
  launch: (round: Round, link: Link) => void,
  cancel: () => void,
  dress?: () => void,
  prepare?: (region: number) => void,
) {
  const url = new URL(location.href);
  const invitation = url.searchParams.get("room");
  let link: Link | undefined;
  let connectedName = "";
  let ready = false;
  let busy = false;
  let leaving = false;
  let prepared: number | undefined;
  let timeout: ReturnType<typeof setTimeout>;
  let retryDelay = firstRetry;

  const view = buildLobby(
    profile,
    () => {
      close();
      cancel();
    },
    reconnect,
  );

  const joinInvite =
    invitation && view.remembered
      ? (connection: Link) => connection.join(invitation)
      : undefined;
  let pending = joinInvite;

  if (dress)
    view.identity.append(
      makeButton("My corgi", () => {
        if (busy) return;
        close(true);
        dress();
      }),
    );

  const waiting = buildWaitingRoom(() =>
    request((connection) => {
      leaving = true;
      connection.leave();
    }),
  );
  const creator = buildCreator((region, bots, seconds) =>
    request((connection) => connection.create(region, bots, seconds)),
  );

  const browser = make("div", "pack-browser");
  const rooms = make("div", "pack-panel");
  const list = make("div", "pack-list");
  rooms.append(make("strong", "", "Live rooms"), list);
  browser.append(rooms, creator.panel);
  view.dialog.append(browser, waiting.panel);
  document.body.append(view.dialog);
  view.dialog.showModal();
  const timer = setInterval(waiting.tick, 200);

  function forgetInvite() {
    if (!url.searchParams.has("room")) return;
    url.searchParams.delete("room");
    history.replaceState(history.state, "", url);
  }

  function closeConnection() {
    const active = link;
    link = undefined;
    ready = false;
    clearTimeout(timeout);
    active?.close();
  }

  function close(keepInvite = false) {
    closeConnection();
    clearInterval(timer);
    window.removeEventListener("offline", onOffline);
    window.removeEventListener("online", onOnline);
    view.dialog.remove();
    if (!keepInvite) forgetInvite();
  }

  function updateControls() {
    browser.inert = busy || !ready;
    view.name.disabled = busy || (!!link && !!pending);
    waiting.exit.disabled = busy;
    creator.host.disabled = !ready || busy;
    view.status.textContent = busy
      ? "Updating…"
      : ready
        ? "● Online"
        : link
          ? "Connecting…"
          : "Offline";
  }

  function request(action: (connection: Link) => void) {
    if (!link || !ready || busy) return;
    const name = view.name.value.trim();
    if (!name) {
      view.message.textContent = "Enter a display name to play.";
      view.name.focus();
      return;
    }
    view.message.textContent = "";
    if (name !== connectedName) {
      pending = action;
      reconnect();
      return;
    }
    busy = true;
    updateControls();
    timeout = setTimeout(onTimeout, responseTimeout);
    action(link);
  }

  function showRoom(room: Room | null, slot: number) {
    const removedByHost = !waiting.panel.hidden && !leaving && ready;
    if (!room && removedByHost)
      view.message.textContent = "The host closed the room.";
    leaving = false;
    clearTimeout(timeout);
    busy = false;
    browser.hidden = view.identity.hidden = !!room;
    waiting.show(room, slot);
    if (room?.startsAt && prepared !== room.region) {
      prepared = room.region;
      prepare?.(room.region);
    }
    updateControls();
  }

  function renderRooms(available: Room[]) {
    const ordered = [...available].sort(
      (a, b) => Number(b.id === invitation) - Number(a.id === invitation),
    );
    const rows = ordered.map((room) =>
      buildRoomRow(
        room,
        (id) => request((connection) => connection.join(id)),
        room.id === invitation,
      ),
    );

    if (
      invitation &&
      !pending &&
      !available.some((room) => room.id === invitation)
    )
      view.message.textContent =
        "This invitation has expired. Choose another room.";

    list.replaceChildren(...rows);
    if (!rows.length)
      list.append(
        make(
          "p",
          "pack-empty",
          "No rooms yet. Create one and invite your pack!",
        ),
      );
  }

  function showRooms(available: Room[]) {
    if (!ready) clearTimeout(timeout);
    ready = true;
    retryDelay = firstRetry;
    renderRooms(available);

    const action = pending;
    pending = undefined;
    updateControls();
    if (action) request(action);
  }

  function onTimeout() {
    disconnect("The lobby took too long to respond.");
  }

  function onOffline() {
    disconnect("You're offline. We'll reconnect when you're back.", false);
  }

  function onOnline() {
    if (!link) reconnect();
  }

  function disconnect(message: string, retry = true) {
    closeConnection();
    if (pending !== joinInvite) pending = undefined;
    showRoom(null, -1);

    view.reconnect.hidden = false;
    view.message.textContent = message;
    const status = retry ? "Retrying automatically…" : "Offline";
    list.replaceChildren(make("p", "pack-empty", status));
    if (!retry) return;

    timeout = setTimeout(reconnect, retryDelay);
    retryDelay = Math.min(maxRetry, retryDelay * 2);
  }

  function reconnect() {
    closeConnection();
    view.reconnect.hidden = true;
    view.message.textContent = "";
    list.replaceChildren(make("p", "pack-empty", "Looking for rooms…"));

    connectedName = view.name.value.trim() || profile.name;
    try {
      link = openConnection();
    } catch {
      disconnect(
        "Check that your browser allows WebSockets, then reconnect.",
        false,
      );
      return;
    }
    updateControls();
    timeout = setTimeout(onTimeout, responseTimeout);
  }

  function onConnectionClosed() {
    if (navigator.onLine === false) return onOffline();
    disconnect(
      ready
        ? "Lost connection to the lobby."
        : "Can't reach the lobby. Check that the game server is running.",
    );
  }

  function openConnection() {
    const connection = connect(
      { ...profile, name: connectedName },
      {
        rooms(available) {
          if (link === connection) showRooms(available);
        },
        latency(rows) {
          if (link === connection) waiting.latency(rows);
        },
        room(room, slot) {
          if (link === connection) showRoom(room, slot);
        },
        start(round) {
          if (link !== connection) return;
          link = undefined;
          close();
          launch(round, connection);
        },
        closed() {
          if (link === connection) onConnectionClosed();
        },
        error(message) {
          if (link !== connection) return;
          if (!ready) return disconnect(message, false);
          clearTimeout(timeout);
          busy = false;
          view.message.textContent = message;
          updateControls();
        },
        packet() {},
        departed() {},
      },
    );
    return connection;
  }

  window.addEventListener("offline", onOffline);
  window.addEventListener("online", onOnline);
  reconnect();
  return { close };
}
