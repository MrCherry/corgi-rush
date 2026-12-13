import { contactClose } from "./fangs";
import type { Notice } from "./match";
import {
  attackTakes,
  hurtTakes,
  prepareYelps,
  type BiteVoice,
} from "./audio/bites";
import { clips } from "./audio/clips";
import { dogs } from "./audio/dogs";
import { lines } from "./audio/announcer";
import { Commentary, Rotation, barks, type Call } from "./audio/direction";
import { channel, decode, ease, Score, type Scene } from "./audio/score";

type Cue =
  | "hover"
  | "click"
  | "tick"
  | "go"
  | "jump"
  | "bite"
  | "snap"
  | "hit"
  | "bonk"
  | "dance"
  | "rage"
  | "snack"
  | "bonus"
  | "out"
  | "win"
  | "lose"
  | "storm"
  | "final"
  | "sprint"
  | "hiss"
  | "swipe"
  | "catHit"
  | "warning"
  | "crash"
  | "bark"
  | "pulse";
type Clip = keyof typeof clips;
type Span = readonly [number, number];
type Channel = "music" | "effects" | "voice" | "room" | "dogs" | "air";
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const roll = (low: number, high: number) => low + Math.random() * (high - low);
const pick = (...options: Clip[]) =>
  options[Math.floor(Math.random() * options.length)];
const separation: Partial<Record<Cue, number>> = {
  bark: 0.94,
  sprint: 0.4,
  hiss: 1.2,
  swipe: 0.25,
  warning: 2,
  jump: 0.18,
  hit: 0.12,
  bonk: 0.15,
  snack: 0.32,
  rage: 1.3,
  dance: 1,
  pulse: 0.5,
  out: 0.28,
  hover: 0.11,
  storm: 3,
  final: 2,
};

function setup() {
  const ctx = new AudioContext({
    sampleRate: 48000,
    latencyHint: "interactive",
  });
  const master = ctx.createDynamicsCompressor();
  master.threshold.value = -9;
  master.knee.value = 6;
  master.ratio.value = 12;
  master.attack.value = 0.002;
  master.release.value = 0.2;
  const analyzer = ctx.createAnalyser();
  analyzer.fftSize = 1024;
  const output = channel(ctx, ctx.destination, 0.78);
  master.connect(output);
  output.connect(analyzer);

  const music = channel(ctx, master, 0);
  const soundtrack = channel(ctx, music, 1);
  // Separate gain stages leave the announcer duck, indoor mix and user
  // sliders independent of the momentary dip under a close bite.
  const biteBed = channel(ctx, soundtrack, 1);
  const mood = channel(ctx, biteBed, 1);
  const score = new Score(ctx, mood);
  const voice = channel(ctx, master, 0);
  const effects = channel(ctx, master, 0);
  const air = channel(ctx, effects, 1);
  const room = channel(ctx, master, 0);
  const dogs = channel(ctx, master, 0);
  // A pair of quiet, damped early reflections grounds nearby sounds inside
  // a cabin. UI and commentary stay dry and centered.
  const reflections = ctx.createBiquadFilter();
  reflections.frequency.value = 4150;
  reflections.Q.value = -4;
  const walls = channel(ctx, reflections, 0);
  room.connect(walls);
  dogs.connect(walls);
  for (const side of [-1, 1]) {
    const delay = ctx.createDelay(0.1);
    delay.delayTime.value = side < 0 ? 0.022 : 0.037;
    const pan = ctx.createStereoPanner();
    pan.pan.value = side * 0.77;
    reflections.connect(delay).connect(pan).connect(master);
  }
  const engine = channel(ctx, effects, 0);
  for (const base of [57.1, 58.4]) {
    const side = ctx.createStereoPanner();
    side.pan.value = base < 58 ? -0.42 : 0.42;
    side.connect(engine);
    for (const [multiple, gain] of [
      [1, 0.2],
      [2, 0.077],
      [4, 0.027],
      [7, 0.012],
    ]) {
      const tone = ctx.createOscillator();
      tone.frequency.value = base * multiple;
      tone.connect(channel(ctx, side, gain));
      tone.start();
    }
  }
  return {
    ctx,
    analyzer,
    music,
    effects,
    room,
    dogs,
    engine,
    voice,
    score,
    walls,
    mood,
    soundtrack,
    biteBed,
    air,
    wind: channel(ctx, air, 0),
  };
}

export class Soundtrack {
  private graph?: ReturnType<typeof setup>;
  private scene: Scene = "lobby";
  private levels = { music: 0.56, effects: 0.8, voice: 0.85, dogs: 0.8 };
  private clips?: AudioBuffer;
  private kennel?: AudioBuffer;
  private yelps?: ReturnType<typeof prepareYelps>;
  private bites = new Rotation<keyof typeof dogs>();
  private reactions = new Rotation<(typeof hurtTakes)[number]>();
  private combat = new Set<AudioBufferSourceNode>();
  private biteHold = 0;
  private lastGrip = -1;
  private hiss?: AudioBuffer;
  private booth?: AudioBuffer;
  private voices = new Commentary();
  private calls = new Rotation<keyof typeof dogs>();
  private barkAfter = 0;
  private barkLevel = 0;
  private readyUntil = 0;
  private last = new Map<Cue, { time: number; level: number }>();
  private playing = new Map<AudioBufferSourceNode, GainNode>();
  private footsteps = 0;
  private stride = 0;
  private ambientTime = 1.6;
  private region = 0;
  private wet = false;
  private splashAfter = 0;
  private growlTime = 0;
  private indoors = false;
  private samples = new Float32Array(1024);

  outputLevel() {
    if (!this.graph) return "Off";
    const { ctx, analyzer } = this.graph;
    if (ctx.state !== "running") return ctx.state;
    analyzer.getFloatTimeDomainData(this.samples);
    let peak = 0;
    for (const v of this.samples) peak = Math.max(peak, Math.abs(v));
    return peak < 0.0001
      ? "Silent"
      : Math.round(Math.log10(peak) * 20) + " dBFS";
  }

  unlock() {
    if (!this.graph) {
      if (typeof AudioContext === "undefined") return;
      const graph = (this.graph = setup());
      const { ctx, wind } = graph;
      const warn = (error: unknown) => console.warn("Corgi Rush audio", error);
      void decode(ctx, "hiss.mp3")
        .then((b) => (this.hiss = b))
        .catch(warn);
      void decode(ctx, "dogs.flac")
        .then((b) => {
          this.kennel = b;
          this.yelps = prepareYelps(ctx, b);
        })
        .catch(warn);
      void decode(ctx, "announcer.flac")
        .then((b) => {
          this.booth = b;
          if (this.scene === "countdown" && ctx.currentTime < this.readyUntil)
            this.say("ready", 0.18);
        })
        .catch(warn);
      void decode(ctx, "effects.flac")
        .then((b) => {
          this.clips = b;
          // Offset two independent passages of the same seamless loop.
          // Stereo turbulence leaves a clearer center for the announcer.
          for (const side of [-1, 1]) {
            const bed = ctx.createBufferSource();
            bed.buffer = b;
            bed.loop = true;
            bed.loopStart = clips.breeze[0];
            bed.loopEnd = clips.breeze[0] + clips.breeze[1];
            const pan = ctx.createStereoPanner();
            pan.pan.value = side * 0.71;
            bed.connect(pan).connect(channel(ctx, wind, 0.68));
            bed.start(0, bed.loopStart + (side > 0 ? 4.837 : 0));
          }
          this.ambience();
        })
        .catch(warn);
      this.volume(
        this.levels.music,
        this.levels.effects,
        this.levels.voice,
        this.levels.dogs,
      );
      graph.score.set(this.scene);
    }
    const { ctx } = this.graph;
    if (ctx.state !== "running") void ctx.resume().catch(() => {});
  }

  volume(music: number, effects: number, voice: number, dogs = effects) {
    this.levels = {
      music: clamp(music),
      effects: clamp(effects),
      voice: clamp(voice),
      dogs: clamp(dogs),
    };
    const g = this.graph;
    if (!g) return;
    ease(g.music, this.levels.music);
    ease(g.effects, this.levels.effects);
    ease(g.room, this.levels.effects);
    ease(g.dogs, this.levels.dogs);
    ease(g.voice, this.levels.voice);
    if (!voice) this.releaseMusic();
  }

  private releaseMusic() {
    if (!this.graph) return;
    const { ctx, soundtrack } = this.graph;
    soundtrack.gain.cancelScheduledValues(ctx.currentTime);
    ease(soundtrack, 1, 0.1);
  }

  private duckForBite(gain: number) {
    if (!this.graph || gain < 0.46) return;
    const { ctx, biteBed, air } = this.graph;
    const now = ctx.currentTime;
    const direct = gain >= 0.8;
    // A quieter exchange cannot release the player's dip early.
    if (!direct && now < this.biteHold) return;
    this.biteHold = now + (direct ? 0.16 : 0.105);
    for (const bus of [biteBed, air]) {
      const level = bus.gain;
      level.cancelScheduledValues(now);
      level.setTargetAtTime(direct ? 0.58 : 0.81, now, 0.014);
      level.setTargetAtTime(1, this.biteHold, 0.091);
    }
  }

  private silence(allowLastBite = false) {
    if (!this.graph) return;
    const now = this.graph.ctx.currentTime;
    for (const [source, level] of this.playing) {
      // The final contact and the result screen can share a simulation tick.
      if (allowLastBite && this.combat.has(source)) continue;
      this.playing.delete(source);
      this.combat.delete(source);
      ease(level, 0, 0.006);
      source.stop(now + 0.04);
    }
    this.releaseMusic();
    this.biteHold = 0;
    this.lastGrip = -1;
    for (const bus of [this.graph.biteBed, this.graph.air]) {
      bus.gain.cancelScheduledValues(now);
      ease(bus, 1, 0.05);
    }
    this.barkAfter = 0;
    this.last.clear();
    this.wet = false;
    this.ambientTime = 1.6;
  }
  mode(scene: Scene) {
    const before = this.scene;
    if (scene === before) return;
    this.scene = scene;
    const g = this.graph;
    if (!g) return;
    const fresh = scene === "countdown" && before !== "pause";
    if (
      scene === "pause" ||
      scene === "end" ||
      scene === "lobby" ||
      scene === "countdown"
    ) {
      this.silence(scene === "end");
      this.voices.reset(fresh);
      this.readyUntil = 0;
      this.indoors = false;
      ease(g.walls, 0);
      ease(g.mood, 1, 0.09);
    }
    ease(g.engine, scene === "countdown" ? 0.2 : 0, 0.085);
    if (fresh) {
      g.score.round();
      this.readyUntil = g.ctx.currentTime + 1.35;
      this.say("ready", 0.38);
    }
    this.ambience();
    g.score.set(scene);
  }

  // With the pack down to six, or the second contraction underway, move
  // to the chase cue once. Indoor levels leave space for nearby pawsteps.
  field(late: boolean, inside: boolean) {
    const g = this.graph;
    if (!g) return;
    if (late) g.score.chase(this.scene);
    if (inside === this.indoors) return;
    this.indoors = inside;
    ease(g.walls, inside ? 0.116 : 0, 0.085);
    ease(g.mood, inside ? 0.48 : 1, 0.45);
    this.ambience();
  }

  private ambience() {
    if (!this.graph) return;
    const pause = this.scene === "pause";
    const volume =
      this.scene === "lobby" ? 0.088 : this.region === 3 ? 0.099 : 0.074;
    ease(
      this.graph.wind,
      pause || this.region === 5 ? 0 : volume * (this.indoors ? 0.24 : 1),
      pause ? 0.01 : 0.29,
    );
  }
  air(onDeck: boolean, descending: boolean, vertical: number) {
    if (!this.graph || !descending || this.scene !== "countdown") return;
    const { engine, wind } = this.graph;
    ease(engine, onDeck ? 0.265 : 0, 0.29);
    ease(wind, onDeck ? 0.16 : 0.21 + 0.47 * clamp(-vertical / 18), 0.13);
  }
  takeoff(player: boolean, pan: number) {
    const level = player ? 1 : 0.42 - 0.18 * Math.abs(pan);
    this.sample(
      pick("foot0", "foot1", "foot2"),
      0.33 * level,
      pan,
      roll(0.82, 1),
    );
    this.sample("dash", 0.36 * level, pan, roll(0.9, 1.08), 0.025);
    if (!player && Math.random() < 0.24) this.dog("play", 0.16, pan, 0.09);
  }
  touchdown() {
    this.sample("impact", 0.35, 0, 0.86);
    this.sample("foot0", 0.3, 0.12, 0.92, 0.085);
  }
  deploy() {
    this.sample("dash", 0.46, 0, 0.71);
    this.sample("impact", 0.24, 0, 0.78, 0.23);
    if (Math.random() < 0.54) this.dog("alert", 0.28, 0.08, 0.56);
  }

  private emit(
    buffer: AudioBuffer | undefined,
    span: Span,
    level: number,
    pan: number,
    rate: number,
    delay: number,
    bus: Channel,
    muffled = false,
    combat?: BiteVoice | "jaw" | "rush" | "snap",
  ) {
    if (!this.graph || !buffer || level <= 0.003) return;
    const g = this.graph;
    const { ctx } = g;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const start = ctx.currentTime + delay;
    source.playbackRate.value = rate;
    if (combat === "hurt") {
      // A sharp pitch rise and falling whimper distinguish injury from a woof.
      source.playbackRate.setValueAtTime(rate, start);
      source.playbackRate.linearRampToValueAtTime(rate * 1.35, start + 0.066);
      source.playbackRate.exponentialRampToValueAtTime(
        rate * 1.02,
        start + 0.245,
      );
    }
    const stage = channel(ctx, g[bus], level);
    if (combat === "rush") stage.gain.setTargetAtTime(0, start + 0.032, 0.002);
    if (combat === "snap") {
      stage.gain.value = 0;
      stage.gain.setTargetAtTime(level, start, 0.001);
    }
    let last: AudioNode = source;
    if (muffled) {
      const filter = ctx.createBiquadFilter();
      filter.frequency.value = 1550;
      filter.Q.value = -4;
      last = last.connect(filter);
    }
    if (pan) {
      const position = ctx.createStereoPanner();
      position.pan.value = Math.max(-0.94, Math.min(0.94, pan));
      last = last.connect(position);
    }
    last.connect(stage);
    source.start(start, span[0], span[1]);
    if (combat) this.combat.add(source);
    this.playing.set(source, stage);
    source.onended = () => {
      this.playing.delete(source);
      this.combat.delete(source);
    };
  }
  private sample(
    id: Clip,
    gain: number,
    pan = 0,
    rate = 1,
    delay = 0,
    bus: Channel = "effects",
    muffled = false,
    jaw = false,
  ) {
    this.emit(
      this.clips,
      clips[id],
      gain,
      pan,
      rate,
      delay,
      bus,
      muffled,
      jaw ? "jaw" : undefined,
    );
  }

  private dog(
    kind: keyof typeof barks,
    gain: number,
    pan: number,
    delay = 0,
    muffled = false,
  ) {
    if (!this.graph || !this.kennel || !this.levels.dogs) return;
    const at = this.graph.ctx.currentTime + delay;
    if (at < this.barkAfter && gain <= this.barkLevel * 1.6) return;
    const span = dogs[this.calls.pick(barks[kind])];
    this.barkAfter = at + span[1] + roll(0.25, 0.68);
    this.barkLevel = gain;
    this.emit(this.kennel, span, gain, pan, 1, delay, "dogs", muffled);
  }

  private biteVoice(
    role: BiteVoice,
    id: number,
    gain: number,
    pan: number,
    muffled: boolean,
  ) {
    if (!this.graph || !this.kennel || !this.yelps || !this.levels.dogs) return;
    const hurt = role === "hurt";
    const voice = hurt
      ? this.yelps.get(this.reactions.pick(hurtTakes))!
      : this.kennel;
    const span: Span = hurt
      ? [0, voice.duration]
      : dogs[this.bites.pick(attackTakes)];
    // Give each corgi a stable register, with a little variation per breath.
    const rate = (id ? 0.935 + ((id * 7) % 13) * 0.01 : 1) * roll(0.98, 1.02);
    this.emit(
      voice,
      span,
      gain,
      pan,
      rate,
      hurt ? 0.044 : 0,
      "dogs",
      muffled,
      role,
    );
    // Keep idle growls and dance calls out of this exchange. Combat itself
    // must not be gated by the ambient dog's longer bark cooldown.
    this.barkAfter = Math.max(
      this.barkAfter,
      this.graph.ctx.currentTime + 0.36,
    );
    this.barkLevel = Math.max(this.barkLevel, 0.46);
  }

  private testAfter = 0;
  private previews = new Rotation<keyof typeof lines>();
  preview(option: string) {
    if (!this.graph || this.graph.ctx.currentTime < this.testAfter) return;
    const now = this.graph.ctx.currentTime;
    if (option === "dogs" && this.levels.dogs) {
      this.dog("alert", 0.46, 0, 0.06);
      this.testAfter = now + 0.52;
    } else if (option === "voice" && this.levels.voice && this.booth) {
      const line =
        lines[this.previews.pick(["nice", "whoa", "turbo", "bonus"])];
      this.emit(this.booth, line, 0.74, 0, 1, 0.06, "voice");
      this.testAfter = now + line[1] + 0.15;
    } else if (option === "effects" && this.levels.effects) {
      this.sample("hop", 0.28, 0, 1, 0.06);
      this.testAfter = now + 0.45;
    }
  }

  private say(call: Call, delay = 0) {
    if (
      !this.graph ||
      !this.booth ||
      !this.levels.voice ||
      this.scene === "pause"
    )
      return;
    const { ctx, soundtrack } = this.graph;
    const now = ctx.currentTime;
    const line = this.voices.select(call, now + delay);
    if (!line) return;
    this.emit(this.booth, lines[line.id], 0.74, 0, 1, line.at - now, "voice");
    // Automate both edges on the audio clock so ducking still releases
    // when the game frame loop stops on a result screen.
    const gain = soundtrack.gain;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(0.42, Math.max(now, line.at - 0.085), 0.036);
    gain.setTargetAtTime(1, line.end + 0.035, 0.24);
  }

  play(
    cue: Cue,
    gain = 1,
    pan = 0,
    muffled = false,
    event?: Pick<Notice, "id" | "contact">,
  ) {
    if (!this.graph || gain <= 0.013) return;
    if (this.scene === "pause" && cue !== "click" && cue !== "hover") return;
    const now = this.graph.ctx.currentTime;
    const wound = (cue === "hit" || cue === "bonk") && !!event?.contact;
    const jaw = cue === "bite" || cue === "snap" || wound;
    if (jaw || cue === "catHit") {
      // Cooldowns are already per dog in the match. Preserve simultaneous
      // attacks at their own stereo positions and trim only the crowd.
      if (
        jaw &&
        !muffled &&
        ((this.clips && this.levels.effects) ||
          (cue !== "snap" && this.kennel && this.levels.dogs))
      )
        this.duckForBite(gain);
      // A lunge starts two layers. Each additional bot recedes as other
      // layers overlap, including when dog voices are disabled.
      if (gain < 0.8) gain *= 0.94 / Math.sqrt(1 + this.combat.size * 0.72);
      else if (wound && event?.id) {
        // A rage bite can catch several victims on the same frame.
        if (now - this.lastGrip < 0.075) gain *= 0.38;
        this.lastGrip = now;
      }
      if (cue !== "snap")
        this.biteVoice(
          cue === "bite" ? "attack" : "hurt",
          event?.id ?? 0,
          clamp(gain) * (cue === "bite" ? 1.18 : wound ? 0.93 : 0.48),
          pan,
          muffled,
        );
    } else {
      const previous = this.last.get(cue);
      const interval = (separation[cue] ?? 0.072) * (gain < 0.6 ? 1.9 : 1);
      if (
        previous &&
        now - previous.time < interval &&
        gain <= 1.5 * previous.level
      )
        return;
      this.last.set(cue, { time: now, level: gain });
    }
    const fx = (id: Clip, level: number, rate = 1, delay = 0) => {
      if (this.levels.effects)
        this.sample(
          id,
          level * clamp(gain),
          pan,
          rate,
          delay,
          "room",
          muffled,
          jaw,
        );
    };
    const close = gain >= 0.8;
    const vocal = (kind: keyof typeof barks, level: number, delay = 0) =>
      this.dog(kind, level * clamp(gain), pan, delay, muffled);
    switch (cue) {
      case "hover":
        this.sample("hover", 0.076);
        break;
      case "click":
        this.sample("button", 0.22);
        break;
      case "jump":
        fx("hop", 0.28, roll(0.92, 1.08));
        break;
      case "warning":
        this.sample("alert", 0.35);
        break;
      case "crash":
        fx("impact", 0.62, 0.7);
        break;
      case "hiss":
        // The unmodified recording peaks at -16.7 dBFS.
        if (this.hiss)
          this.emit(
            this.hiss,
            [0, this.hiss.duration],
            2.8 * gain,
            pan,
            roll(0.94, 1.06),
            0,
            "room",
            muffled,
          );
        break;
      case "swipe":
        fx("dash", 0.27, 1.6);
        break;
      case "catHit":
        fx("impact", 0.48, roll(1.08, 1.26));
        break;
      case "sprint":
        fx("dash", 0.36, roll(0.9, 1.08));
        break;
      case "bite":
        // Split the gust from the jaw (51 ms into this take). Only the
        // animation knows how long the dog will pivot before closing.
        if (this.levels.effects)
          this.emit(
            this.clips,
            [clips.bite[0], 0.049],
            0.54 * gain,
            pan,
            1,
            0,
            "room",
            muffled,
            "rush",
          );
        break;
      case "snap":
        fx("tick", 0.3, roll(2.85, 3.35));
        if (this.levels.effects)
          this.emit(
            this.clips,
            [clips.bite[0] + 0.046, clips.bite[1] - 0.046],
            roll(0.46, 0.525) * gain,
            pan,
            roll(0.94, 1.08),
            0,
            "room",
            muffled,
            "snap",
          );
        break;
      case "bark":
        vocal("play", 0.46);
        break;
      case "hit":
      case "bonk":
        if (wound) {
          // Contact arrests the lunge. The jaws finish closing 52 ms
          // later, followed by the grip and a startled yelp.
          fx(
            cue === "hit" ? "impact" : "bonk",
            roll(0.49, 0.59),
            roll(0.9, 1.08),
          );
          fx("tick", 0.295, roll(2.85, 3.35), contactClose);
          fx(
            pick("chomp0", "chomp1"),
            0.32,
            roll(1.05, 1.23),
            contactClose + 0.01,
          );
        } else {
          fx(
            cue === "hit" ? "impact" : "bonk",
            roll(0.39, 0.5),
            roll(0.87, 1.14),
          );
          if (Math.random() < 0.2) vocal("alert", 0.37, 0.07);
        }
        if (close && Math.random() < (cue === "bonk" ? 0.22 : 0.085))
          this.say("hit", 0.31);
        break;
      case "dance":
        fx("disco", 0.19);
        break;
      case "pulse":
        fx("dash", 0.2, 0.72);
        break;
      case "rage":
        fx("rumble", 0.32);
        vocal("growl", 0.52, 0.07);
        if (close) {
          this.growlTime = 2.3;
          this.say("power", 0.56);
        }
        break;
      case "snack":
      case "bonus":
        fx("yum", 0.28, roll(0.97, 1.04));
        if (close && cue === "bonus") this.say("loot", 0.24);
        break;
      case "out":
        fx("pop", 0.28, 0.94);
        if (close) this.say("knockout", 0.19);
        break;
      case "tick":
        this.sample("tick", 0.18);
        break;
      case "go":
        this.sample("bell", 0.32);
        this.say("go", 0.16);
        break;
      case "storm":
        this.sample("alert", 0.24);
        this.say("storm", 0.32);
        break;
      case "final":
        this.sample("bell", 0.26, 0, 0.84);
        this.say("final", 0.18);
        break;
      case "win":
        this.sample("winJingle", 0.55 * gain, 0, 1, 0, "music");
        this.say("win", 0.32);
        vocal("play", 0.38, 2.7);
        break;
      case "lose":
        this.sample("loseJingle", 0.42 * gain, 0, 1, 0, "music");
        this.say("lose", 0.42);
        break;
    }
  }
  private scenery() {
    const pan = roll(-0.84, 0.84);
    this.ambientTime = roll(4.5, 10);
    const air = (id: Clip, gain: number, rate = 1, position = pan) =>
      this.sample(id, gain, position, rate, 0, "air");
    if (this.region === 5) {
      air("orbit", 0.058, Math.random() < 0.5 ? 1 : 1.5);
    } else if (this.region === 1) {
      air("surf", 0.132, roll(0.77, 1.02), pan * 0.59);
      this.ambientTime = roll(3.3, 5.1);
    } else if (this.region === 4 && Math.random() < 0.66) {
      air("chime", 0.064);
    } else {
      air(
        pick("bird0", "bird1", "bird2"),
        this.scene === "lobby" ? 0.048 : 0.022,
        this.region === 3 ? roll(0.78, 0.88) : roll(0.96, 1.04),
      );
    }
  }

  update(dt: number, speed: number, angry: boolean, region = 0, wet = false) {
    if (!this.graph || !this.clips || this.scene === "pause") return;
    if (this.region !== region) {
      this.region = region;
      this.ambience();
    }
    if (this.scene === "countdown" || this.scene === "end") return;
    if (!this.indoors && (this.ambientTime -= dt) <= 0) this.scenery();
    if (this.scene !== "battle" && this.scene !== "dance") return;
    const water = wet && (region === 1 || region === 4);
    if (water && !this.wet && this.graph.ctx.currentTime >= this.splashAfter) {
      this.sample(
        "plunge",
        0.18 + Math.min(speed, 10) * 0.024,
        0,
        roll(0.89, 1.18),
      );
      this.splashAfter = this.graph.ctx.currentTime + 0.38;
    }
    this.wet = water;
    if (speed > 0.45) {
      this.footsteps += dt * (2.5 + Math.min(speed, 9) * 0.79);
      if (this.footsteps >= 1) {
        this.footsteps %= 1;
        const sign = this.stride++ % 2 ? 1 : -1;
        const grit = region === 2 || region === 5 || region === 3;
        const step = water
          ? pick("splash0", "splash1", "splash2")
          : grit
            ? pick("snow0", "snow1", "snow2")
            : pick("foot0", "foot1", "foot2");
        const rate = water
          ? roll(0.97, 1.14)
          : grit && region !== 2
            ? roll(1.12, 1.29)
            : roll(0.92, 1.09);
        this.sample(
          step,
          (0.068 + 0.012 * Math.min(speed, 10)) *
            (water ? 0.87 : grit ? 0.63 : 1),
          sign * 0.15,
          rate,
          0,
          "room",
        );
        this.sample(
          pick("foot0", "foot1", "foot2"),
          0.043 + 0.006 * Math.min(speed, 10),
          -sign * 0.17,
          roll(0.8, 1.09),
          roll(0.032, 0.058),
          "room",
        );
      }
    }
    if (angry && (this.growlTime -= dt) <= 0) {
      this.dog("growl", 0.31, 0);
      this.growlTime = roll(2.7, 4.1);
    }
  }
}
