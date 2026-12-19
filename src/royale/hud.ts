import { Vector3, type PerspectiveCamera } from "three";
import {
  maxStamina,
  names,
  packSize,
  rageDuration,
  type Match,
  type Notice,
} from "./match";
import type { Motion } from "./motion";
import { events, regions } from "./regions";
import { prizes, giftHeight } from "./loot";
import { badgeIcon, tint } from "./prize-icons";
import { el } from "./menu";
import { icon, mouseKey } from "./icons";
import { landmarks, getArenaChart } from "./atlas";
import { firstTree } from "./groves";
import { doorsOpen } from "./drop";
import { shelters, insideShelter, obstructed, roofAt } from "./shelters";

const point = new Vector3();
const key = (name: string) =>
  document.querySelector<HTMLElement>('[data-key="' + name + '"]')!;
const text = (name: string, value: string) => {
  const node = el(name);
  if (node.textContent !== value) node.textContent = value;
};
export class Hud {
  private players = names;
  private labels = names.map((_, i) => {
    const label = document.createElement("div");
    label.className = "label";
    label.innerHTML = "<span></span><i></i>" + icon("bite");
    if (i) el("tags").appendChild(label);
    return label;
  });
  private radar = document
    .querySelector<HTMLCanvasElement>("#radar canvas")!
    .getContext("2d")!;
  private floats: { point: Vector3; node: HTMLElement; t: number }[] = [];
  private notices: { node: HTMLElement; t: number }[] = [];
  private timer = 0;
  private buttons = {
    bite: key("KeyF"),
    dance: key("KeyE"),
    jump: key("Space"),
    sprint: key("ShiftLeft"),
    rage: key("KeyQ"),
  };
  private perks = prizes
    .filter((p) => p.seconds !== 0)
    .map((prize) => {
      const badge = document.createElement("div");
      badge.style.setProperty("--tint", tint(prize));
      badge.innerHTML =
        badgeIcon(prize) + "<span>" + prize.name + "</span><b></b>";
      badge.hidden = true;
      el("perk").appendChild(badge);
      return { prize, badge, timer: badge.querySelector("b")! };
    });
  private focus = document.createElement("div");
  constructor() {
    this.focus.className = "loot-focus";
    this.focus.hidden = true;
    el("tags").appendChild(this.focus);
  }
  private expanded = false;
  toggleMap(expand = !this.expanded) {
    this.expanded = expand;
    el("radar").setAttribute("aria-pressed", String(expand));
    const size = expand ? 780 : 260;
    this.radar.canvas.width = this.radar.canvas.height = size;
  }
  reset(players = names) {
    this.players = players;
    this.labels.forEach((label, index) => {
      label.firstElementChild!.textContent = players[index];
    });
    this.toggleMap(false);
    for (const entry of [...this.floats, ...this.notices]) entry.node.remove();
    this.notices = [];
    this.floats = [];
    this.timer = 0;
    for (const effect of el("bite-result").getAnimations()) effect.cancel();
    this.focus.hidden = true;
    for (const { badge } of this.perks) badge.hidden = true;
    text("toast", "");
    el("hud").hidden = false;
  }
  toast(value: string, time = 1.5) {
    this.timer = time;
    text("toast", value);
    el("toast").animate([{ scale: "1.2" }, { scale: "1" }], { duration: 160 });
  }
  event(e: Notice) {
    const player = !e.id;
    if (e.kind === "bite" && player) {
      this.buttons.bite.animate(
        [{ scale: ".86" }, { scale: "1.09" }, { scale: "1" }],
        { duration: 280 },
      );
    }
    if (e.kind === "out") {
      const source = e.source ?? -1;
      const node = document.createElement("div");
      node.textContent =
        (source === -4
          ? "Long fall"
          : source === -3
            ? "Hard landing"
            : source === -2
              ? "House cat"
              : source === -1
                ? "Storm"
                : this.players[source]) +
        "  ▸  " +
        this.players[e.id];
      if (player || source === 0) node.className = "special";
      el("feed").prepend(node);
      this.notices.push({ node, t: 3 });
      if (source === 0) this.toast("KO!  " + this.players[e.id]);
    }
    if (e.kind === "event") this.toast(events[e.value!].name + "!");
    if (e.kind === "final") this.toast("Final two!");
    if (e.kind === "storm") this.toast("Ring closing!");
    if (player) {
      if (e.kind === "bonus") {
        const prize = prizes[e.value!];
        this.toast(prize.key === "aid" ? "Full health!" : prize.name + "!");
      }
      if (e.kind === "hiss") this.toast("Cat! Sprint or jump!", 1.15);
      if (e.kind === "spring") this.toast("Boiiing!", 0.7);
      if (e.kind === "ready") this.toast("Rage ready!");
      if (e.kind === "pulse") this.toast("Disco blast!", 0.85);
      if (e.kind === "rage") this.toast("Angry corgi!");
      if (e.kind === "snack") {
        const gains = [
          e.value ? "+" + e.value + " HP" : "",
          e.fuel ? "+" + e.fuel + "% rage" : "",
          e.stamina ? "+" + e.stamina + "% stamina" : "",
        ].filter(Boolean);
        if (gains.length) {
          const node = document.createElement("div");
          node.className = "damage snack-gain";
          node.textContent =
            (e.golden ? "Golden bone · " : "") + gains.join(" · ");
          el("tags").appendChild(node);
          this.floats.push({
            node,
            t: 0.88,
            point: new Vector3(e.x, e.y + 0.94, e.z),
          });
        }
      }
      if (e.kind === "kick") this.toast("Fetch!", 0.75);
    }
    if (
      (e.kind === "hit" ||
        e.kind === "bonk" ||
        e.kind === "catHit" ||
        e.kind === "fall") &&
      (player || e.source === 0)
    ) {
      if (player)
        el("flash").animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 350,
        });
      if (e.contact) {
        const result = el("bite-result");
        result.classList.toggle("incoming", player);
        result.querySelector("span")!.textContent = player
          ? this.players[e.source!] + " bit you"
          : e.kind === "bonk"
            ? "Power bite!"
            : "Bite!";
        result.animate(
          [
            { opacity: 0, scale: "1.3" },
            { opacity: 1, scale: "1", offset: 0.095 },
            { opacity: 1, scale: "1", offset: 0.68 },
            { opacity: 0, scale: ".98" },
          ],
          { duration: player ? 870 : 510 },
        );
      }
      const node = document.createElement("div");
      node.className = "damage" + (player ? " red" : "");
      node.textContent =
        e.kind === "fall"
          ? "Ouch!  −" + e.value + " HP"
          : (e.kind === "bonk" ? "BONK!  " : "") + "−" + e.value;
      el("tags").appendChild(node);
      this.floats.push({
        node,
        t: 0.78,
        point: new Vector3(e.x, e.y + 1.1, e.z),
      });
    }
  }

  update(
    m: Match,
    camera: PerspectiveCamera,
    angle: number,
    dt: number,
    motion: Motion,
  ) {
    const p = m.player,
      pos = p.pos;
    const seat = m.flight?.player;
    const room = !p.descending
      ? shelters(m.region).find((h) => insideShelter(h, pos))
      : undefined;
    const flight = el("flight");
    const ready = m.flight && m.flight.time >= doorsOpen;
    flight.hidden = !p.descending;
    el("hud").classList.toggle("dropping", p.descending);
    const aboard = seat?.aboard;
    const packed = seat && seat.deployed < 0;
    const jumpNow = !!(p.descending && aboard && ready);
    const opening = !!(p.descending && aboard && !ready);
    el("hud").classList.toggle("establish", opening);
    el("hud").classList.toggle("onboard", !!aboard);
    el("establishing").hidden = !opening;
    const prompt = el("leave-plane");
    prompt.hidden = !(jumpNow || seat?.canDeploy);
    const action = seat?.canDeploy ? "Open parachute" : "Jump from plane";
    const promptKey = seat?.canDeploy ? "Deploy" : "Space";
    if (prompt.dataset.key !== promptKey) {
      prompt.dataset.key = promptKey;
      prompt.innerHTML =
        mouseKey(seat?.canDeploy ? "RMB" : "LMB", "Space") +
        "<b>" +
        action +
        "</b>";
    }
    prompt.classList.toggle("urgent", !!seat?.danger);
    flight.classList.toggle("urgent", !!seat?.danger);
    if (opening) text("landmark", regions[m.region].name);
    this.buttons.jump.hidden = p.descending;
    this.buttons.sprint.hidden = !!(p.descending && packed);
    const sprint = p.descending ? "Dive" : "Sprint";
    const button = this.buttons.sprint;
    if (button.getAttribute("aria-label") !== sprint) {
      button.setAttribute("aria-label", sprint);
      button.querySelector("span")!.textContent = sprint;
    }
    if (m.flight && p.descending) {
      const t = m.flight.time;
      const altitude =
        seat && !seat.onDeck
          ? seat.clearance
          : Math.max(0, pos.y - p.floor - 0.52);
      text(
        "flight-title",
        aboard
          ? ready
            ? m.flight.seats.filter((s) => s.aboard).length + " aboard"
            : "Inbound"
          : seat?.onDeck
            ? "Jumping"
            : packed
              ? "Freefall"
              : "Parachute",
      );
      text("altitude", Math.round(altitude) + " m");
      const touch = matchMedia("(pointer: coarse)").matches;
      text(
        "guidance",
        aboard
          ? ready
            ? "Choose your exit  ·  Forced jump in " +
              Math.ceil(m.flight.deadline - t) +
              "s"
            : "Green light in " + Math.ceil(doorsOpen - t) + "s"
          : packed
            ? seat?.danger
              ? "Open now! Fatal impact ahead"
              : "Open above 30 m  ·  No automatic chute"
            : touch
              ? "Steer with stick  ·  Hold Dive"
              : "WASD to steer  ·  Hold Shift to dive",
      );
      flight.style.setProperty(
        "--progress",
        Math.max(
          0,
          Math.min(
            1,
            aboard
              ? (t - doorsOpen) / (m.flight.deadline - doorsOpen)
              : altitude / m.flight.altitude,
          ),
        ) *
          100 +
          "%",
      );
    }
    text(
      "weather",
      p.descending
        ? ""
        : room
          ? room.loft
            ? p.floor > room.y + room.loft.height - 0.15
              ? "Upper floor"
              : "In cover · Stairs ↑"
            : "In cover"
          : !p.inAir &&
              !p.bubble &&
              !p.feather &&
              roofAt(m.region, pos.x, pos.z, pos.y)
            ? "Rooftop · Long drops hurt"
            : m.event >= 0
              ? events[m.event].hint + " · " + Math.ceil(m.eventLeft) + "s"
              : "",
    );
    if (m.viewpoint !== p)
      text("weather", "Spectating · " + this.players[m.viewpoint.id]);
    for (const { prize, badge, timer } of this.perks) {
      const seconds = p[prize.key];
      badge.hidden = !p.alive || !seconds;
      if (badge.hidden) continue;
      const label = Math.ceil(seconds) + "s";
      if (timer.textContent !== label) timer.textContent = label;
      badge.style.setProperty("--left", (seconds / prize.seconds) * 100 + "%");
    }
    this.focus.hidden = true;
    if (!p.descending && p.alive && !this.expanded && !m.done) {
      let nearest = 6.3;
      for (const gift of m.terrain.gifts) {
        if (gift.wait) continue;
        const d = Math.hypot(gift.x - pos.x, gift.z - pos.z);
        if (d > nearest) continue;
        const y = giftHeight(m.region, gift) + 0.62;
        if (
          Math.abs(y - pos.y) > 1.64 ||
          point.set(gift.x, y + 0.62, gift.z).distanceTo(camera.position) <
            3.15 ||
          firstTree(m.region, pos, gift, 0.18) ||
          obstructed(m.region, pos, { x: gift.x, y, z: gift.z })
        )
          continue;
        point.set(gift.x, y + 1.1, gift.z).project(camera);
        if (
          point.z < 0 ||
          point.z >= 1 ||
          Math.abs(point.x) > 0.74 ||
          Math.abs(point.y) > 0.68
        )
          continue;
        nearest = d;
        const prize = prizes[gift.kind];
        const caption = prize.name + " · " + prize.hint;
        if (this.focus.textContent !== caption)
          this.focus.textContent = caption;
        this.focus.style.setProperty("--tint", tint(prize));
        const x = Math.max(
          134,
          Math.min(innerWidth - 134, ((point.x + 1) * innerWidth) / 2),
        );
        this.focus.style.transform =
          "translate(" +
          x +
          "px," +
          ((1 - point.y) * innerHeight) / 2 +
          "px) translate(-50%,-100%)";
        this.focus.hidden = false;
      }
    }
    text("alive", String(m.alive));
    text("kos", String(p.kos));
    text("hp-text", Math.ceil(p.hp) + " / 100");
    text(
      "rage-text",
      p.fury
        ? "Rage  " + p.fury.toFixed(1) + "s"
        : p.charge >= 100
          ? "Rage ready"
          : "Rage " + p.charge + "%",
    );
    el("hp").style.width = p.hp + "%";
    el("rage").style.width =
      (p.fury ? (p.fury / rageDuration) * 100 : p.charge) + "%";
    el("hp").classList.toggle("low", p.hp <= 30);

    const phase = m.nextCircle;
    const wait = phase ? phase.start - m.time : m.delay - m.time;
    text(
      "clock",
      p.descending
        ? regions[m.region].name
        : wait > 0
          ? "Ring closes in " + Math.ceil(wait) + "s"
          : "Ring · " + Math.ceil(m.radius) + " m",
    );
    el("clock").classList.toggle("closing", m.storm && wait <= 0);
    const center = m.center;
    const out =
      !p.descending &&
      (m.radius === 0 ||
        Math.hypot(pos.x - center.x, pos.z - center.z) > m.radius);
    el("outside").hidden = !out;
    el("hud").classList.toggle("danger", out);

    el("hud").classList.toggle("angry", p.fury > 0);
    el("move-hint").hidden = p.descending || m.time > 8;
    if ((this.timer -= dt) <= 0) text("toast", "");
    const buttons = this.buttons;
    const target =
      !p.descending && p.alive && !p.tumble && !m.done
        ? p.bite
          ? p.lockedTarget
          : !p.cooldown
            ? m.biteTarget(p, p.input)?.id
            : undefined
        : undefined;
    buttons.bite.classList.toggle("snapping", p.bite > 0);
    buttons.bite.classList.toggle("aiming", !!target && target > 0);
    buttons.bite.style.setProperty(
      "--wait",
      (Math.max(0, p.cooldown) / 0.54) * 100 + "%",
    );
    const stamina = Math.ceil((100 * p.stamina) / maxStamina);
    el("stamina").style.width = stamina + "%";
    el("stamina").classList.toggle("tired", p.exhausted);
    text(
      "stamina-text",
      p.endless
        ? "Stamina ∞"
        : p.exhausted
          ? stamina >= 30
            ? "Release sprint"
            : "Recovering " + stamina + "%"
          : "Stamina " + stamina + "%",
    );
    buttons.sprint.classList.toggle("running", p.sprinting);
    buttons.sprint.classList.toggle("tired", p.exhausted);
    buttons.jump.style.setProperty("--wait", (p.jumpTimer / 0.67) * 100 + "%");
    buttons.dance.classList.toggle("ready", !!p.dancing);
    buttons.rage.classList.toggle("ready", !!p.fury || p.charge >= 100);
    for (const dog of m.pups) {
      if (!dog.id) continue;
      const label = this.labels[dog.id],
        b = motion.dogs[dog.id].at;
      const d = Math.hypot(b.x - pos.x, b.z - pos.z);
      point.set(b.x, b.y + 1.15, b.z).project(camera);
      label.hidden =
        !m.time ||
        p.descending ||
        dog.descending ||
        !dog.alive ||
        d > 12 ||
        !!firstTree(m.region, pos, b, 0.2) ||
        obstructed(m.region, pos, b) ||
        point.z >= 1 ||
        point.z <= 0 ||
        Math.abs(point.x) > 1 ||
        Math.abs(point.y) > 0.94;
      if (label.hidden) continue;
      label.classList.toggle("marked", dog.id === target);
      label.style.transform = `translate3d(${((point.x + 1) * innerWidth) / 2}px,${((1 - point.y) * innerHeight) / 2}px,0) translate(-50%,-100%) scale(${Math.min(1, 1.3 - d * 0.049)})`;
      label.style.setProperty("--hp", dog.hp + "%");
      label.classList.toggle("hot", dog.fury > 0);
    }
    for (const f of this.floats) {
      f.t -= dt;
      point.copy(f.point);
      point.y += 1.2 - f.t * 1.6;
      point.project(camera);
      f.node.hidden = point.z > 1;
      f.node.style.opacity = String(Math.min(1, f.t * 4));
      f.node.style.transform = `translate(${((point.x + 1) * innerWidth) / 2}px,${((1 - point.y) * innerHeight) / 2}px) translate(-50%,-100%) rotate(-7deg)`;
      if (f.t <= 0) f.node.remove();
    }
    this.floats = this.floats.filter((f) => f.t > 0);
    for (const entry of this.notices) entry.t -= dt;
    while (
      this.notices.length &&
      (this.notices.length > 3 || this.notices[0].t <= 0)
    )
      this.notices.shift()!.node.remove();
    this.map(m, angle);
  }

  private map(m: Match, angle: number) {
    const ctx = this.radar;
    ctx.save();
    if (this.expanded) ctx.scale(3, 3);
    ctx.clearRect(0, 0, 260, 260);
    ctx.translate(130, 130);
    if (!this.expanded) ctx.rotate(angle);
    const scale = 110 / m.size;
    ctx.beginPath();
    const center = m.center;
    ctx.arc(
      center.x * scale,
      center.z * scale,
      m.radius * scale,
      0,
      Math.PI * 2,
    );
    ctx.fillStyle = m.region === 0 ? "#0e3e39" : "#267578";
    ctx.strokeStyle = "#78f5ff";
    ctx.lineWidth = 4;
    ctx.fill();
    ctx.stroke();
    {
      ctx.globalAlpha = 0.44;
      const chart = getArenaChart(m.region);
      ctx.drawImage(chart, -110, -110, 220, 220);
      ctx.globalAlpha = 1;
      ctx.save();
      ctx.clip();
      ctx.drawImage(chart, -110, -110, 220, 220);
      ctx.restore();
    }

    for (const h of shelters(m.region)) {
      ctx.save();
      ctx.translate(h.x * scale, h.z * scale);
      ctx.rotate(-h.yaw);
      ctx.fillStyle = insideShelter(h, m.player.pos) ? "#ffd14d" : "#102c3b";
      ctx.strokeStyle = h.loft ? "#ffcc7b" : "#b0d5c6";
      ctx.lineWidth = 1.6;
      const w = h.width * scale,
        d = h.depth * scale;
      ctx.fillRect(-w / 2, -d / 2, w, d);
      ctx.strokeRect(-w / 2, -d / 2, w, d);
      const entry = Math.max(3, scale * (h.width - 2 * h.walls[1].w));
      ctx.fillStyle = "#fff2af";
      for (const edge of [-0.5, 0.5])
        ctx.fillRect(-entry / 2, d * edge - 1.6, entry, 3.2);
      if (this.expanded && h.loft) {
        ctx.fillStyle = "#ffcc7b";
        for (const s of h.loft.stairs) {
          ctx.fillRect(
            (s.x - s.w / 2) * scale,
            (-s.d * scale) / 2,
            s.w * scale,
            s.d * scale,
          );
        }
      }
      ctx.restore();
    }
    const player = m.player.pos;
    for (const g of m.terrain.gifts) {
      if (g.wait || Math.hypot(g.x - center.x, g.z - center.z) > m.radius)
        continue;
      const reward = prizes[g.kind];
      const med = reward.key === "aid";
      if (
        !this.expanded &&
        !(g.roof && m.player.descending) &&
        (!med || Math.hypot(player.x - g.x, player.z - g.z) > 48)
      )
        continue;
      const x = g.x * scale,
        z = g.z * scale;
      ctx.save();
      ctx.translate(x, z);
      if (!this.expanded) ctx.rotate(-angle);
      ctx.beginPath();
      const r = this.expanded ? (med ? 2.45 : 1.55) : 4.4;
      if (g.roof) {
        // A little pitched roof above the cache leaves the indoor dot visible.
        const w = this.expanded ? 2.8 : 5.2;
        ctx.moveTo(-w, -w * 0.65);
        ctx.lineTo(0, -w * 1.85);
        ctx.lineTo(w, -w * 0.65);
        ctx.closePath();
      } else ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = med ? "#df2853" : tint(reward);
      ctx.strokeStyle = "#102033";
      ctx.lineWidth = this.expanded ? 0.94 : 1.66;
      ctx.fill();
      ctx.stroke();
      if (med) {
        ctx.fillStyle = "#fff";
        ctx.fillRect(-r * 0.69, -r * 0.22, r * 1.38, r * 0.44);
        ctx.fillRect(-r * 0.22, -r * 0.69, r * 0.44, r * 1.38);
      }
      ctx.restore();
    }
    if (this.expanded) landmarks(ctx, scale, m.region);
    if (m.flight?.player.aboard) {
      ctx.beginPath();
      ctx.setLineDash([6, 5]);
      ctx.moveTo(0, 109);
      ctx.lineTo(0, -109);
      ctx.strokeStyle = "#ffe48b";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const next = m.nextCircle;
    if (next) this.drawNextCircle(next, scale);

    for (let i = packSize - 1; i >= 0; i--) {
      const p = m.pups[i];
      if (!p.alive) continue;
      const b = p.pos;
      if (
        i &&
        (m.flight?.seats[i].aboard ||
          (m.player.descending && !p.descending) ||
          (m.flight &&
            !m.player.descending &&
            (p.descending ||
              Math.hypot(m.player.pos.x - b.x, m.player.pos.z - b.z) > 15 ||
              firstTree(m.region, m.player.pos, b, 0.2))) ||
          shelters(m.region).some((h) => insideShelter(h, b)) ||
          (!m.player.descending && obstructed(m.region, m.player.pos, b)))
      )
        continue;
      ctx.beginPath();
      const marker = this.expanded ? (i ? 1.9 : 3.1) : i ? 4.8 : 8;
      ctx.arc(b.x * scale, b.z * scale, marker, 0, Math.PI * 2);
      ctx.fillStyle = i ? "#fff" : "#ffe40d";
      ctx.strokeStyle = "#08152e";
      ctx.lineWidth = this.expanded ? 1.6 : i ? 2 : 4;
      ctx.stroke();
      ctx.fill();
      if (!i && this.expanded) {
        ctx.save();
        ctx.translate(b.x * scale, b.z * scale);
        ctx.rotate(m.flight?.player.aboard ? 0 : -angle);
        ctx.beginPath();
        ctx.moveTo(0, -8);
        ctx.lineTo(-2.7, -4);
        ctx.lineTo(2.7, -4);
        ctx.closePath();
        ctx.stroke();
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  private drawNextCircle(
    next: NonNullable<Match["nextCircle"]>,
    scale: number,
  ) {
    const ctx = this.radar;
    ctx.beginPath();
    if (!next.radius) {
      ctx.arc(next.x * scale, next.z * scale, 2, 0, Math.PI * 2);
      ctx.fillStyle = "#dcfff4";
      ctx.fill();
      return;
    }

    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = "#dcfff4aa";
    ctx.lineWidth = 2;
    ctx.arc(
      next.x * scale,
      next.z * scale,
      next.radius * scale,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
    ctx.setLineDash([]);
  }
}
