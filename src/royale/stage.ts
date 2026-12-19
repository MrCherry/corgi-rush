import {
  randomAppearance,
  packSize,
  scarves,
  type Appearance,
} from "./appearance";
import type { BattleView } from "./battle-view";
import { coats } from "./coats";
import * as T from "three";
import { loadDogs, type Dog } from "./dog";
import { makeArena, makeBackdrop } from "./arena";
import { below } from "./ground";
import { stanceSlope } from "./locomotion";
import { Graphics } from "./graphics";
import type { Patch } from "./regions";
import { pawShadow } from "./props";
import type { Match, Notice } from "./match";
import { prefs, el } from "./menu";
import { TitleScene, portraitX } from "./title";
import { obstructed } from "./shelters";
import { loadSceneTextures } from "./scene-textures";
import type { Motion } from "./motion";
import { restingPitch, type Controls } from "./input";

const smooth = (a: number, b: number, dt: number, rate = 10) =>
  T.MathUtils.damp(a, b, rate, dt);

type Arena = Awaited<ReturnType<typeof makeArena>>;
type Backdrop = ReturnType<typeof makeBackdrop>;

export class Stage {
  private renderer = new T.WebGLRenderer({
    canvas: el("game") as HTMLCanvasElement,
    antialias: prefs.quality !== 0,
    powerPreference: "high-performance",
  });
  private actors = new T.Group();
  private arenas: Promise<Arena>[] = [];
  private backdrop!: Backdrop;
  private arena!: Arena | Backdrop;
  private battle!: BattleView;
  private preparing?: Promise<void>;
  private active!: Arena;
  private portrait = new T.Vector3(portraitX, 0, 0);
  private requested?: Match;
  get motion() {
    return this.battle.motion;
  }
  private graphics = new Graphics(this.renderer);
  private pools: Patch[] = [];
  private disco = false;
  camera = new T.PerspectiveCamera(54, 1, 0.05, 520);
  private title = new TitleScene();
  private indoors = 0;
  private shoulder = 0;
  private dogs: Dog[] = [];
  get rigs(): readonly Dog[] {
    return this.dogs;
  }
  private focus = new Int16Array(packSize);
  private groundHeight?: (x: number, z: number, y: number) => number;
  private contacts = Array.from({ length: packSize }, () =>
    pawShadow(1.37, 2.24, 0.094),
  );
  private shadows = this.contacts.map((contact) => contact.mesh);
  private cursor = new T.Mesh(
    new T.RingGeometry(0.94, 1, 80).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({
      color: 0xffe445,
      transparent: true,
      opacity: 0.93,
      depthWrite: false,
      side: T.DoubleSide,
      toneMapped: false,
    }),
  );
  private aim = new T.Vector3();
  private paws = new T.Vector3();
  private normal = new T.Vector3();
  private up = new T.Vector3(0, 1, 0);
  private time = 0;
  private shake = 0;
  private dress = false;
  private avatars: string[] = [];
  private face = 0;
  private dancing = false;
  private danceHeading = 0;
  private orbit = 0;
  private elevation = 0;
  private zoom = 1;
  private makeDog!: Awaited<ReturnType<typeof loadDogs>>;

  async init() {
    for (const shadow of this.shadows) shadow.visible = false;
    this.actors.add(this.title.root, ...this.shadows, this.cursor);
    this.makeDog = await loadDogs();
    this.change();
    this.fillPack(3);
    this.resize();
  }
  restorePack() {
    this.change();
    this.fillPack(packSize, 1);
  }
  private fillPack(count: number, from = this.dogs.length) {
    for (let i = from; i < count; i++) {
      this.change(i, {
        ...randomAppearance(),
        bandana: i % scarves.length,
        coat: i % coats.length,
      });
    }
  }
  change(
    seat = 0,
    look: Appearance & { coat: number; bandana: number } = prefs,
  ) {
    const key = [look.coat, look.bandana, look.sex, look.ears].join("-");
    if (this.avatars[seat] === key) return;
    this.avatars[seat] = key;
    const old = this.dogs[seat];
    if (old) {
      this.actors.remove(old.root);
      old.root.traverse((node) => {
        if (node instanceof T.SkinnedMesh) {
          node.skeleton.dispose();
          node.material.dispose();
        }
      });
    }
    const dog = this.makeDog(
      seat,
      scarves[look.bandana] ?? -1,
      look.coat,
      look,
    );
    this.dogs[seat] = dog;
    this.actors.add(dog.root);
  }
  resize() {
    const width = innerWidth,
      height = innerHeight;
    this.graphics.resize(prefs.quality, width, height, devicePixelRatio);
    this.battle?.setReducedEffects(prefs.quality === 0);

    this.camera.clearViewOffset();
    this.camera.aspect = width / height;
    if (this.dress) {
      const portrait = width <= height;
      this.camera.setViewOffset(
        width,
        height,
        portrait ? 0 : -width * 0.215,
        portrait ? height * 0.235 : 0,
        width,
        height,
      );
    }
    this.camera.updateProjectionMatrix();
    if (this.arena) return this.graphics.configure(this.arena, this.pools);
  }
  private async prepareBattle() {
    try {
      const { BattleView } = await import("./battle-view");
      this.battle = await loadSceneTextures(async () => {
        const view = new BattleView();
        await view.coats;
        return view;
      });
      this.actors.add(this.battle);
    } catch (error) {
      this.preparing = undefined;
      throw error;
    }
  }
  prepare(region: number) {
    return (this.arenas[region] ??= this.loadArena(region));
  }
  private async loadArena(region: number) {
    try {
      const [arena] = await Promise.all([
        makeArena(region, this.renderer, this.backdrop),
        (this.preparing ??= this.prepareBattle()),
      ]);
      await loadSceneTextures(() => this.graphics.prepareLighting(arena));
      return arena;
    } catch (error) {
      delete this.arenas[region];
      throw error;
    }
  }
  async start(match?: Match) {
    this.requested = match;
    if (!match) {
      if (this.battle) this.battle.visible = false;
      if (this.active) this.active.interior.visible = false;
      this.arena = this.backdrop;
      return this.resetScene();
    }

    const arena = await this.prepare(match.region);
    if (this.requested !== match) return;
    this.arena = this.active = arena;
    arena.interior.visible = true;
    this.battle.start(match);
    this.fillPack(packSize);
    return this.resetScene(match);
  }

  private resetScene(match?: Match) {
    this.focus.fill(-1);
    this.title.root.visible = false;
    this.camera.up.set(0, 1, 0);
    this.indoors = this.shoulder = 0;
    const region = this.arena.region;
    this.groundHeight = (x, z, y) => below(region, x, z, y);

    this.arena.scene.add(this.actors);
    this.renderer.toneMapping = this.arena.toneMapping;
    this.renderer.toneMappingExposure = this.arena.exposure;
    this.pools = match?.terrain.pools ?? [];
    this.dancing = this.disco = false;
    this.dress = !match;
    this.cursor.visible = !!match;
    this.shake = this.face = this.orbit = this.elevation = 0;
    this.zoom = 1;
    this.camera.fov = 55;

    for (const [i, dog] of this.dogs.entries()) {
      this.shadows[i].visible = dog.root.visible = !!match || !i;
      this.shadows[i].quaternion.identity();
      dog.setVisibility(1);
      dog.root.rotation.set(0, 0, 0, "YXZ");
    }
    return this.resize();
  }
  async loadTitle(progress: (ratio: number) => void) {
    const manager = new T.LoadingManager();
    const done = new Promise<void>((resolve) => {
      manager.onProgress = (_, n, total) => progress(n / total);
      manager.onLoad = resolve;
    });
    this.backdrop = makeBackdrop(this.renderer, manager);
    await Promise.all([done, this.enterTitle()]);
    this.lobby(0.016);
  }
  enterTitle() {
    const ready = this.start();
    this.title.reset();
    return ready;
  }
  lobby(dt: number) {
    this.time += dt;
    this.title.update(this.dogs, this.shadows, this.camera, dt);
    this.render(dt);
  }
  fitting(dt: number, controls: Controls, dance: number) {
    this.time += dt;
    const portrait = innerWidth <= innerHeight;
    const dog = this.dogs[0];
    dog.root.position.set(portraitX, 0, 0);
    this.orbit = smooth(this.orbit, controls.angle, dt, 27);
    this.face = smooth(this.face, dance ? 1 : 0, dt, 6);
    this.zoom = smooth(this.zoom, dance ? 1 : controls.zoom, dt, 10);
    dog.root.rotation.y = -0.52 - this.orbit + 0.2 * this.face;
    const yaw = -dog.root.rotation.y;
    const pointer = controls.attention;
    // Let a passing cursor attract the dog briefly. A stationary cursor
    // loses its novelty, so the gaze drifts back to the camera.
    const interest = pointer
      ? 1 - T.MathUtils.smoothstep(performance.now() - pointer.time, 1050, 2300)
      : 0;
    const look =
      yaw +
      (pointer ? (pointer.x - (portrait ? 0.5 : 0.715)) * 2.46 * interest : 0);
    dog.pose({
      gazeYaw: Math.atan2(Math.sin(look), Math.cos(look)),
      gazePitch: pointer
        ? (pointer.y - (portrait ? 0.265 : 0.5)) * 1.28 * interest
        : 0,
      attentive: !dance && Math.cos(yaw) > 0.42,
      dt,
      time: this.time,
      speed: 0,
      turn: 0,
      bite: 0,
      dance,
      limp: 0,
      airborne: false,
      angry: false,
    });
    this.shadows[0].position.set(portraitX, 0.003, 0);
    this.shadows[0].rotation.y = dog.root.rotation.y;
    const close = (1 - this.zoom) / 0.52;
    this.camera.fov = (portrait ? 54 : 44) * this.zoom;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(
      portraitX,
      1.04,
      (portrait ? 4.8 : 3.54) + 0.22 * this.face,
    );
    // Keep the head in frame when orbiting in a close shot, and pull
    // back for the full-body routine without losing the previous zoom.
    this.camera.lookAt(
      portraitX - 0.71 * Math.sin(yaw) * close,
      0.81 + 0.19 * this.face + 0.155 * close,
      0.71 * Math.cos(yaw) * close,
    );
    this.render(dt);
  }
  event(e: Notice) {
    if (prefs.shake && (!e.id || e.source === 0)) {
      if (e.kind === "bonk" || e.kind === "hit")
        this.shake = e.kind === "bonk" ? 0.145 : 0.08;
      if (e.kind === "rage" || e.kind === "catHit") this.shake = 0.1;
      if (e.kind === "fall")
        this.shake = Math.min(0.15, 0.05 + e.value! * 0.002);
      if (e.kind === "crash") this.shake = 0.18;
    }
    if (prefs.quality !== 0 && (e.contact || e.kind === "snap"))
      this.battle.hits.snap(e, this.motion.dogs[e.source ?? e.id].heading);
    if (e.contact && prefs.blood) this.battle.hits.emit(e.contact);
    this.battle.props.event(e);
  }
  party() {
    const { x, y, z } = this.battle.rig.center;
    this.battle.props.burst(x, y + 0.48, z, 190);
  }
  show(
    match: Match,
    control: Controls,
    dt: number,
    finish = 0,
    alpha = 1,
    preview?: (motion: Motion, dt: number) => void,
  ) {
    const {
      rig,
      biteCamera,
      flight,
      cats,
      props,
      tracks,
      hits,
      motion,
      steer,
      interiorWeight,
    } = this.battle;
    motion.sample(match, alpha);
    preview?.(motion, dt);

    this.time += dt;
    const player = match.viewpoint,
      victory = match.done && match.player.alive;
    const pos = motion.dogs[player.id].at;
    this.orbit = smooth(this.orbit, control.angle, dt, 40);
    this.elevation = smooth(this.elevation, control.pitch, dt, 40);
    this.zoom = smooth(this.zoom, control.zoom, dt);
    const look = this.orbit;
    const speedUp = player.sprinting;
    this.disco = match.event === 1;
    rig.track(player, pos, dt);

    this.shake *= Math.exp(-14 * dt);
    const offset = (f: number) => this.shake * 0.46 * Math.sin(f * this.time);
    const close = victory || player.dancing > 0;
    if (close && !this.dancing) this.danceHeading = look - 0.24;
    this.dancing = close;
    this.face = smooth(this.face, close ? 1 : 0, dt, close ? 5 : 12);
    this.indoors = smooth(
      this.indoors,
      player.descending ? 0 : interiorWeight(match.region, pos),
      dt,
      12,
    );
    // Look past the corgi's ears when an angry cat is directly ahead.
    // Both offsets fade when looking away and sweep against the room.
    const cat = match.cats.residents.find(
      (c) => c.anger && Math.hypot(pos.x - c.x, pos.z - c.z) < 4.8,
    );
    let framing = 0;
    if (
      !close &&
      player.alive &&
      cat?.anger &&
      Math.abs(cat.y + 0.52 - pos.y) <= 1.2
    ) {
      const dx = pos.x - cat.x,
        dz = pos.z - cat.z;
      const d = Math.hypot(dx, dz);
      if (
        d < 4.8 &&
        !obstructed(match.region, pos, { x: cat.x, y: cat.y + 0.6, z: cat.z })
      ) {
        const aligned = (dx * Math.sin(look) + dz * Math.cos(look)) / (d || 1);
        const angle = Math.acos(T.MathUtils.clamp(aligned, -1, 1));
        framing =
          this.indoors *
          (1 - T.MathUtils.smoothstep(d, 2.25, 4.8)) *
          (1 - T.MathUtils.smoothstep(angle, 0, 1.49));
      }
    }

    this.shoulder = smooth(this.shoulder, framing, dt, 5);
    const frame =
      this.shoulder *
      (1 -
        T.MathUtils.smoothstep(
          Math.abs(Math.sin(this.elevation * 0.5)),
          0.04,
          0.22,
        ));
    const canFight = match.player.alive && !player.descending;
    const combat = prefs.shake && !close && canFight;
    if (!combat) biteCamera.reset();
    const overShoulder = combat
      ? biteCamera.update(match, look, this.elevation, dt) * (1 - frame)
      : 0;
    const focus = Math.abs(overShoulder);
    const pitch = restingPitch + this.elevation + 0.2 * frame - 0.125 * focus;

    const portrait = Math.max(0, 1.2 - this.camera.aspect);
    const outside = (5.05 + 0.9 * portrait - 1.3 * this.face) * this.zoom;
    const inside = (2.42 + 0.48 * portrait) * Math.min(1.24, this.zoom);
    const distance = T.MathUtils.lerp(
      outside * (1 - 0.16 * focus),
      inside,
      this.indoors,
    );
    const x = Math.sin(look),
      z = Math.cos(look);
    const rise = Math.sin(pitch),
      reach = Math.cos(pitch);
    this.aim.copy(rig.center).y +=
      0.74 -
      0.28 * this.face -
      0.12 * this.indoors -
      0.22 * frame -
      0.24 * focus;
    // See both faces over the shoulder. This offset is local to the boom,
    // so it can't change steering or accumulate in the mouse orbit.
    const width = Math.min(1, this.camera.aspect);
    const sideView = (frame + 1.055 * overShoulder) * width;
    const slide = 0.35 * frame * width * Math.min(1, this.zoom);
    const forward = (0.73 * frame + 1.05 * focus) * Math.min(1, this.zoom);
    this.aim.x += slide * z - forward * x;
    this.aim.z -= slide * x + forward * z;
    const eyeX = Math.sin(look + 0.87 * sideView);
    const eyeZ = Math.cos(look + 0.87 * sideView);
    this.camera.position.set(
      this.aim.x + eyeX * distance * reach + offset(95),
      this.aim.y + distance * rise + offset(71),
      this.aim.z + eyeZ * distance * reach + offset(79),
    );
    // The local up vector follows the orbit through both poles. A fixed world
    // up axis would snap the view by 180 degrees at the top of each turn.
    this.camera.up.set(-eyeX * rise, reach, -eyeZ * rise);
    const fov =
      55 +
      this.indoors * 15 +
      (speedUp ? 6 : player.fury ? 3 : 0) -
      5 * focus * (1 - this.indoors);
    this.camera.fov = smooth(this.camera.fov, fov, dt);

    flight.update(
      match,
      motion,
      alpha,
      this.camera,
      this.aim,
      look,
      this.elevation,
      this.zoom,
      prefs.shake,
    );
    const seat = match.flight?.player;
    if (
      !player.descending ||
      (seat && !seat.onDeck && (motion.dogs[0].pose.clearance ?? 0) < 30)
    ) {
      rig.resolve(
        match.world,
        match.region,
        this.active.lodges.bounds,
        pos,
        this.aim,
        this.camera.position,
        dt,
      );
    }
    this.camera.lookAt(this.aim);
    this.camera.updateProjectionMatrix();

    const lowQuality = prefs.quality === 0;
    cats.update(
      match.cats,
      match.region,
      this.time,
      this.camera.position,
      lowQuality,
      this.camera.projectionMatrix.elements[5],
    );

    for (const p of match.pups) {
      const i = p.id,
        dog = this.dogs[i],
        s = this.shadows[i],
        view = motion.dogs[i],
        point = view.at;
      const age = p.alive ? 0 : match.time - p.death + finish;
      s.visible = dog.root.visible = age < 1.6;
      if (!s.visible) continue;

      const land = below(match.region, point.x, point.z, point.y - 0.16);
      const dy = point.y - 0.52 - land;
      const contact =
        (1 - T.MathUtils.smoothstep(dy, 0.03, 0.35)) * (1 - view.pose.limp);
      const height = land + Math.max(-0.25, dy) * (dy < 0 ? view.pose.limp : 1);
      dog.root.position.set(point.x, height, point.z);
      if (!i && (close || this.face > 0.001))
        dog.root.rotation.y = steer(
          dog.root.rotation.y,
          close ? this.danceHeading : view.heading,
          dt,
        );
      else dog.root.rotation.y = view.heading;
      const c = Math.cos(dog.root.rotation.y),
        sn = Math.sin(dog.root.rotation.y);
      const { dx, dz, pitch, roll } = stanceSlope(
        match.region,
        point,
        land,
        sn,
        c,
      );
      dog.root.rotation.x = smooth(
        dog.root.rotation.x,
        pitch * contact,
        dt,
        29,
      );
      dog.root.rotation.z = smooth(dog.root.rotation.z, roll * contact, dt, 22);

      const visibility = 1 - T.MathUtils.smoothstep(age, 1.18, 1.6);
      // Shorten the transition from a shoulder view to first person next
      // to walls. Looking up from ground level needs extra room for the tail.
      const clearance = this.camera.position.distanceTo(point);
      const low = T.MathUtils.smoothstep(
        point.y - this.camera.position.y,
        -0.07,
        0.3,
      );
      const nearEye = T.MathUtils.smoothstep(
        clearance,
        0.77 + 0.86 * low,
        0.97 + 0.98 * low,
      );
      dog.setVisibility(visibility * nearEye);
      const room = i ? interiorWeight(match.region, point) : this.indoors;
      // Focal length controls the visible groom in both render passes.
      dog.updateCoat(
        this.camera.projectionMatrix.elements[5] / Math.max(clearance, 0.1),
        room,
        lowQuality,
      );

      view.pose.time = this.time;
      view.pose.dt = dt;
      const seat = match.flight?.seats[i];
      view.pose.suspension = seat?.flying ? seat.canopy : 0;
      flight.pose(match, i, dog, visibility * nearEye);
      if (!i && victory) view.pose.dance = finish;
      view.pose.groundHeight = p.descending ? undefined : this.groundHeight;
      // Keep tracking the same dog through a close pass unless a nearer
      // opponent enters the central field of view.
      let best = 30,
        target = -1;
      if (
        p.alive &&
        !p.descending &&
        !view.pose.dance &&
        !view.pose.bite &&
        view.pose.limp < 0.1
      ) {
        for (const other of match.pups) {
          if (!other.alive || other === p || other.descending) continue;
          const at = motion.dogs[other.id].at;
          const x = at.x - point.x,
            z = at.z - point.z,
            y = at.y - point.y;
          const distance = x * x + z * z;
          if (distance > 32 || distance < 0.04 || Math.abs(y) > 1.65) continue;
          if (obstructed(match.region, point, at)) continue;
          const forward = x * sn + z * c;
          if (forward < 0.39 * Math.sqrt(distance)) continue;
          const score =
            (distance + 2 * y * y) * (other.id === this.focus[i] ? 0.65 : 1);
          if (score >= best) continue;
          target = other.id;
          best = score;
          view.pose.gazeYaw = Math.atan2(x * c - z * sn, forward);
          view.pose.gazePitch = Math.atan2(-y, Math.sqrt(distance));
        }
      }
      this.focus[i] = target;
      view.pose.attentive = target >= 0;

      dog.pose(view.pose);
      if (seat?.flying && seat.canopy < 1)
        flight.attach(seat.id, dog, seat.canopy);
      this.normal.set(-dx, 1, -dz).normalize();
      s.quaternion.setFromUnitVectors(this.up, this.normal);
      if (!i) this.cursor.quaternion.copy(s.quaternion);

      const shade =
        visibility * nearEye * (1 - T.MathUtils.smoothstep(dy, 0.025, 1.05));
      s.visible = shade > 0.001;
      if (s.visible) {
        // The modeled planks, rugs and door mats sit above the physical
        // floor. Project onto their surface instead of underneath it.
        const lift =
          0.004 +
          Math.max(
            0.038 * room,
            0.033 * T.MathUtils.smoothstep(dx * dx + dz * dz, 0, 0.04),
          );
        s.position.set(point.x, land + lift, point.z);
        s.rotateY(dog.root.rotation.y);
        const detail = lowQuality
          ? 0
          : 1 - T.MathUtils.smoothstep(clearance, 13, 23);
        this.contacts[i].update(dog.paws, shade, detail);
      }

      if (p.fury > 0 && Math.random() < dt * 22)
        props.burst(point.x, point.y + 0.22, point.z, 2, [0xff531e, 0xffd020]);
    }

    this.cursor.position.set(
      pos.x,
      below(match.region, pos.x, pos.z, pos.y - 0.16) + 0.107,
      pos.z,
    );
    this.cursor.visible =
      player.alive && (player.fury > 0 || player.dancing > 0);
    this.cursor.material.color.setHex(
      player.fury ? 0xff391e : player.dancing ? 0x49fffe : 0xffea48,
    );

    this.paws.copy(this.dogs[player.id].root.position);
    const hiddenLanding = this.active.lodges.update(
      this.paws,
      this.camera.position,
    );
    this.active.bridge.update(this.paws, this.camera.position, this.time);
    const terrain = match.terrain;
    this.active.pools?.(this.time, terrain.pools);
    this.active.toys.update(
      this.time,
      dt,
      terrain.pads,
      terrain.posts,
      terrain.gifts,
      this.disco,
      hiddenLanding,
      this.camera.position,
    );

    if (!lowQuality) tracks.update(match, this.dogs, this.time);
    hits.update(match, motion, this.time, dt, prefs.blood, lowQuality);
    props.update(match, this.time, dt, motion, this.camera.position, this.dogs);
    this.render(dt);
  }
  private render(dt: number) {
    // Adapt gradually on the way inside and recover faster in sunlight.
    const exposure = this.arena.exposure * (1 + 0.22 * this.indoors);
    const previous = this.renderer.toneMappingExposure;
    this.renderer.toneMappingExposure = smooth(
      previous,
      exposure,
      dt,
      previous < exposure ? 2.8 : 5,
    );

    if (this.dress) {
      const low = prefs.quality === 0;
      for (const [i, dog] of this.dogs.entries()) {
        if (!dog.root.visible) continue;
        const distance = this.camera.position.distanceTo(dog.root.position);
        dog.updateCoat(
          this.camera.projectionMatrix.elements[5] / distance,
          0,
          low,
        );
        this.contacts[i].update(dog.paws, 1, low ? 0 : 1);
      }
    }

    this.arena.landscape.update(
      this.time,
      dt,
      this.dress ? this.portrait : this.paws,
    );
    this.graphics.draw(
      this.arena.scene,
      this.camera,
      this.time,
      this.dress && !this.title.root.visible,
      this.disco,
    );
  }
}
