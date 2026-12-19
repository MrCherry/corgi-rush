import { Footsteps } from "./audio/footsteps";
import { setPlayback } from "./audio/activation";
import { paws } from "./audio/paws";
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
  | "hiss"
  | "swipe"
  | "catHit"
  | "fall"
  | "warning"
  | "crash"
  | "bark"
  | "pulse";
type Clip = keyof typeof clips;
type Span = readonly [number, number];
type Sample =
  | "dogs.flac"
  | "hiss.mp3"
  | `voice/${keyof typeof lines}.flac`
  | `effects/${Clip}.flac`
  | `paws/${keyof typeof paws}.flac`;
type Channel = "music" | "effects" | "voice" | "room" | "dogs" | "air";
const warmup: Partial<Record<Scene, Sample[]>> = {
  countdown: [
    "paws/metal.flac",
    "paws/push.flac",
    "paws/tag.flac",
    "effects/bell.flac",
    "effects/dash.flac",
    "effects/impact.flac",
  ],
  battle: [
    "effects/bite.flac",
    "effects/chomp0.flac",
    "effects/chomp1.flac",
    "paws/land.flac",
  ],
};

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const roll = (low: number, high: number) => low + Math.random() * (high - low);
const pick = (...options: Clip[]) =>
  options[Math.floor(Math.random() * options.length)];
const separation: Partial<Record<Cue, number>> = {
  bark: 0.94,
  hiss: 1.2,
  swipe: 0.25,
  warning: 2,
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
  private ownsPlayback = false;
  onPlaybackChange?: () => void;
  private scene: Scene = "lobby";
  private levels = { music: 0.56, effects: 0.8, voice: 0.85, dogs: 0.8 };
  private buffers = new Map<Sample, AudioBuffer>();
  private pending = new Map<Sample, Promise<AudioBuffer | undefined>>();
  private generation = 0;
  private windStarted = false;
  private yelps?: ReturnType<typeof prepareYelps>;
  private bites = new Rotation<keyof typeof dogs>();
  private reactions = new Rotation<(typeof hurtTakes)[number]>();
  private combat = new Set<AudioBufferSourceNode>();
  private biteHold = 0;
  private lastGrip = -1;
  private voices = new Commentary();
  private calls = new Rotation<keyof typeof dogs>();
  private barkAfter = 0;
  private barkLevel = 0;
  private last = new Map<Cue, { time: number; level: number }>();
  private playing = new Map<AudioBufferSourceNode, GainNode>();
  readonly steps = new Footsteps(
    ([start, duration], gain, pan, rate, delay, muffled, voice, group) => {
      if (this.scene === "pause") return;
      const bus = voice ? "dogs" : "room";
      this.useSample(
        `paws/${group}.flac`,
        bus,
        delay,
        (buffer, after) => {
          const offset = start - paws[group][0][0];
          this.emit(
            buffer,
            [offset, duration],
            gain,
            pan,
            rate,
            after,
            bus,
            muffled,
          );
        },
        0.1,
      );
    },
  );
  private ambientTime = 1.6;
  private region = 0;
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

  get running() {
    return this.graph?.ctx.state === "running";
  }

  private get audible() {
    const { music, effects, voice, dogs } = this.levels;
    return music + effects + voice + dogs > 0;
  }

  unlock() {
    if (this.graph) {
      this.resume();
      if (this.levels.music) this.graph.score.set(this.scene);
      return;
    }

    if (typeof AudioContext === "undefined") return;
    if (this.audible) this.ownsPlayback = setPlayback(true);
    try {
      this.graph = setup();
    } catch (error) {
      this.releasePlayback();
      console.warn("Corgi Rush audio", error);
      return;
    }
    this.graph.ctx.onstatechange = () => this.onPlaybackChange?.();
    const { music, effects, voice, dogs } = this.levels;
    this.volume(music, effects, voice, dogs);
    this.onPlaybackChange?.();
  }

  private releasePlayback() {
    if (this.ownsPlayback) this.ownsPlayback = setPlayback(false);
  }

  resume() {
    if (!this.graph || !this.audible) return;
    this.ownsPlayback ||= setPlayback(true);
    const { ctx } = this.graph;
    if (ctx.state === "suspended" || ctx.state === "interrupted")
      void ctx
        .resume()
        .catch((error) => console.warn("Corgi Rush audio", error));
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
    if (this.audible) this.resume();
    else this.releasePlayback();

    ease(g.music, this.levels.music);
    ease(g.effects, this.levels.effects);
    ease(g.room, this.levels.effects);
    ease(g.dogs, this.levels.dogs);
    ease(g.voice, this.levels.voice);
    if (!voice) this.releaseMusic();
    this.prepareScene();
  }

  private isAudible(bus: Channel) {
    return this.levels[bus === "room" || bus === "air" ? "effects" : bus] > 0;
  }

  private loadSample(file: Sample) {
    const pending = this.pending.get(file);
    if (pending) return pending;

    const { ctx } = this.graph!;
    const loading = decode(ctx, file)
      .then((buffer) => {
        if (file === "dogs.flac") this.yelps = prepareYelps(ctx, buffer);
        this.buffers.set(file, buffer);
        return buffer;
      })
      .catch((error) => {
        console.warn("Corgi Rush audio", file, error);
        return undefined;
      })
      .finally(() => this.pending.delete(file));
    this.pending.set(file, loading);
    return loading;
  }

  private useSample(
    file: Sample,
    bus: Channel,
    delay: number,
    play: (buffer: AudioBuffer, delay: number) => void,
    grace = 0.3,
  ) {
    if (!this.graph || !this.isAudible(bus)) return;
    const loaded = this.buffers.get(file);
    if (loaded) return play(loaded, delay);

    const { ctx } = this.graph;
    const generation = this.generation;
    const at = ctx.currentTime + delay;
    void this.loadSample(file).then((buffer) => {
      if (!buffer || generation !== this.generation || !this.isAudible(bus))
        return;
      const remaining = at - ctx.currentTime;
      if (remaining >= -grace) play(buffer, Math.max(0, remaining));
    });
  }

  private prepareScene() {
    const scene =
      this.levels.music || this.scene === "end" ? this.scene : "pause";
    this.graph!.score.set(scene);
    if (this.scene === "pause") return;
    if (this.levels.effects && !this.windStarted) void this.startWind();

    const files = warmup[this.scene];
    if (!files) return;
    if (this.levels.dogs && !this.buffers.has("dogs.flac"))
      void this.loadSample("dogs.flac");

    if (!this.levels.effects) return;
    for (const file of files) {
      if (!this.buffers.has(file)) void this.loadSample(file);
    }
  }

  private async startWind() {
    this.windStarted = true;
    const buffer = await this.loadSample("effects/breeze.flac");
    if (!buffer) {
      this.windStarted = false;
      return;
    }

    const { ctx, wind } = this.graph!;
    for (const side of [-1, 1]) {
      const bed = ctx.createBufferSource();
      bed.buffer = buffer;
      bed.loop = true;
      bed.loopEnd = clips.breeze[1];
      const pan = ctx.createStereoPanner();
      pan.pan.value = side * 0.71;
      bed.connect(pan).connect(channel(ctx, wind, 0.68));
      bed.start(0, side > 0 ? 4.837 : 0);
    }
    this.ambience();
  }

  private releaseMusic() {
    if (!this.graph) return;
    const { ctx, soundtrack } = this.graph;
    soundtrack.gain.cancelScheduledValues(ctx.currentTime);
    ease(soundtrack, 1, 0.1);
  }

  private duckForBite(gain: number) {
    if (!this.graph || gain < 0.46) return;
    const effects =
      this.buffers.has("effects/bite.flac") && this.levels.effects;
    const voice = this.buffers.has("dogs.flac") && this.levels.dogs;
    if (!effects && !voice) return;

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
    this.generation++;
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
    this.steps.reset();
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
      this.indoors = false;
      ease(g.walls, 0);
      ease(g.mood, 1, 0.09);
    }

    ease(g.engine, scene === "countdown" ? 0.2 : 0, 0.085);
    if (fresh) {
      g.score.round();
      this.say("ready", 0.38);
    }
    this.ambience();
    this.prepareScene();
  }

  // With the pack down to six, or the second contraction underway, move
  // to the chase cue once. Indoor levels leave space for nearby pawsteps.
  field(late: boolean, inside: boolean) {
    const g = this.graph;
    if (!g) return;
    if (late) g.score.chase(this.levels.music ? this.scene : "pause");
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
    this.steps.push("metal", level, pan);
    if (!player && Math.random() < 0.24) this.dog("play", 0.16, pan, 0.09);
  }
  deploy() {
    this.sample("dash", 0.46, 0, 0.71);
    this.sample("impact", 0.24, 0, 0.78, 0.23);
    if (Math.random() < 0.54) this.dog("alert", 0.28, 0.08, 0.56);
  }

  private emit(
    buffer: AudioBuffer,
    span: Span,
    level: number,
    pan: number,
    rate: number,
    delay: number,
    bus: Channel,
    muffled = false,
    combat?: BiteVoice | "jaw" | "rush",
  ) {
    if (!this.graph || level <= 0.003) return;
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
    this.useSample(`effects/${id}.flac`, bus, delay, (buffer, after) => {
      this.emit(
        buffer,
        [0, clips[id][1]],
        gain,
        pan,
        rate,
        after,
        bus,
        muffled,
        jaw ? "jaw" : undefined,
      );
    });
  }

  private dog(
    kind: keyof typeof barks,
    gain: number,
    pan: number,
    delay = 0,
    muffled = false,
  ) {
    if (!this.graph || !this.levels.dogs) return;
    const at = this.graph.ctx.currentTime + delay;
    if (at < this.barkAfter && gain <= this.barkLevel * 1.6) return;
    const span = dogs[this.calls.pick(barks[kind])];
    this.barkAfter = at + span[1] + roll(0.25, 0.68);
    this.barkLevel = gain;
    this.useSample("dogs.flac", "dogs", delay, (buffer, after) => {
      this.emit(buffer, span, gain, pan, 1, after, "dogs", muffled);
    });
  }

  private biteVoice(
    role: BiteVoice,
    id: number,
    gain: number,
    pan: number,
    muffled: boolean,
  ) {
    if (!this.graph || !this.levels.dogs) return;
    const hurt = role === "hurt";
    this.useSample("dogs.flac", "dogs", hurt ? 0.044 : 0, (bank, after) => {
      const voice = hurt
        ? this.yelps!.get(this.reactions.pick(hurtTakes))!
        : bank;
      const span: Span = hurt
        ? [0, voice.duration]
        : dogs[this.bites.pick(attackTakes)];
      const rate = (id ? 0.935 + ((id * 7) % 13) * 0.01 : 1) * roll(0.98, 1.02);
      this.emit(voice, span, gain, pan, rate, after, "dogs", muffled, role);
    });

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
    } else if (option === "voice" && this.levels.voice) {
      const id = this.previews.pick(["nice", "whoa", "turbo", "bonus"]);
      this.playLine(id, 0.06, false);
      this.testAfter = now + lines[id][1] + 0.15;
    } else if (option === "effects" && this.levels.effects) {
      this.sample("hop", 0.28, 0, 1, 0.06);
      this.testAfter = now + 0.45;
    }
  }

  private say(call: Call, delay = 0) {
    if (!this.graph || !this.levels.voice || this.scene === "pause") return;
    const now = this.graph.ctx.currentTime;
    const line = this.voices.select(call, now + delay);
    if (line) this.playLine(line.id, line.at - now, true);
  }

  private playLine(id: keyof typeof lines, delay: number, duck: boolean) {
    this.useSample(
      `voice/${id}.flac`,
      "voice",
      delay,
      (buffer, after) => {
        const duration = lines[id][1];
        this.emit(buffer, [0, duration], 0.74, 0, 1, after, "voice");
        if (!duck) return;

        const { ctx, soundtrack } = this.graph!;
        const now = ctx.currentTime;
        const at = now + after;
        const gain = soundtrack.gain;
        gain.cancelScheduledValues(now);
        gain.setTargetAtTime(0.42, Math.max(now, at - 0.085), 0.036);
        gain.setTargetAtTime(1, at + duration + 0.035, 0.24);
      },
      0.9,
    );
  }

  play(
    cue: Cue,
    gain = 1,
    pan = 0,
    muffled = false,
    event?: Pick<Notice, "id" | "contact">,
  ) {
    if (!this.graph || gain <= 0.013 || cue === "snap") return;
    if (this.scene === "pause" && cue !== "click" && cue !== "hover") return;

    const now = this.graph.ctx.currentTime;
    const wound = (cue === "hit" || cue === "bonk") && !!event?.contact;
    const jaw = cue === "bite" || wound;
    if (jaw && !muffled) this.duckForBite(gain);

    if (jaw || cue === "catHit" || cue === "fall") {
      // A lunge starts two layers. Each additional bot recedes as other
      // layers overlap, including when dog voices are disabled.
      if (gain < 0.8) gain *= 0.94 / Math.sqrt(1 + this.combat.size * 0.72);
      else if (wound && event?.id) {
        // A rage bite can catch several victims on the same frame.
        if (now - this.lastGrip < 0.075) gain *= 0.38;
        this.lastGrip = now;
      }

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
      case "warning":
        this.sample("alert", 0.35);
        break;
      case "crash":
        fx("impact", 0.62, 0.7);
        break;
      case "hiss":
        // The unmodified recording peaks at -16.7 dBFS.
        this.useSample("hiss.mp3", "room", 0, (buffer) => {
          this.emit(
            buffer,
            [0, buffer.duration],
            2.8 * gain,
            pan,
            roll(0.94, 1.06),
            0,
            "room",
            muffled,
          );
        });
        break;
      case "swipe":
        fx("dash", 0.27, 1.6);
        break;
      case "catHit":
        fx("impact", 0.48, roll(1.08, 1.26));
        break;
      case "fall":
        // The paw track supplies the surface and the staggered footfalls.
        fx("impact", 0.34, roll(0.78, 0.91));
        break;
      case "bite":
        // The impact baked into this take starts at 51 ms.
        this.useSample("effects/bite.flac", "room", 0, (buffer) => {
          this.emit(
            buffer,
            [0, 0.049],
            0.54 * gain,
            pan,
            1,
            0,
            "room",
            muffled,
            "rush",
          );
        });
        break;
      case "bark":
        vocal("play", 0.46);
        break;
      case "hit":
      case "bonk":
        if (wound) {
          fx(
            pick("chomp0", "chomp1"),
            0.12,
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

  update(dt: number, angry = false, region = 0) {
    if (!this.graph || this.scene === "pause") return;
    if (this.region !== region) {
      this.region = region;
      this.ambience();
    }
    if (this.scene === "countdown" || this.scene === "end") return;
    if (!this.indoors && (this.ambientTime -= dt) <= 0) this.scenery();
    if (this.scene !== "battle" && this.scene !== "dance") return;
    if (angry && (this.growlTime -= dt) <= 0) {
      this.dog("growl", 0.31, 0);
      this.growlTime = roll(2.7, 4.1);
    }
  }
}
