export type Scene =
  | "lobby"
  | "countdown"
  | "battle"
  | "dance"
  | "end"
  | "pause";
type Song = "lobby" | "flight" | "battle" | "chase" | "dance";

// Compensate for the measured loudness of the different stereo masters.
// The music slider and the commentary duck are downstream from these trims.
const trim = {
  lobby: 0.96,
  flight: 0.29,
  battle: 0.345,
  chase: 0.315,
  dance: 0.46,
};
const danceRate = 120 / 118;
const danceStart = 0.298;

export function ease(node: GainNode, level: number, seconds = 0.02) {
  node.gain.setTargetAtTime(level, node.context.currentTime, seconds);
}

export function channel(ctx: AudioContext, target: AudioNode, level: number) {
  const node = ctx.createGain();
  node.gain.value = level;
  node.connect(target);
  return node;
}

export async function decode(ctx: AudioContext, file: string) {
  const response = await fetch("/royale/audio/" + file);
  if (!response.ok) throw new Error("Missing audio " + file);
  return ctx.decodeAudioData(await response.arrayBuffer());
}

// Fade the ends in the decoded PCM, keeping the files themselves free of
// an extra generation of lossy compression. Align the dance to 64 beats.
function prepare(song: Song, buffer: AudioBuffer) {
  const dance = song === "dance";
  const first = dance ? Math.round(buffer.sampleRate * danceStart) : 0;
  const last = dance
    ? first + Math.round(32 * danceRate * buffer.sampleRate)
    : buffer.length;
  const fadeIn = Math.round(buffer.sampleRate * (dance ? 0.004 : 0.18));
  const fadeOut = Math.round(buffer.sampleRate * (dance ? 0.005 : 1.65));
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const pcm = buffer.getChannelData(ch);
    for (let i = 0; i < fadeIn; i++) pcm[first + i] *= i / fadeIn;
    for (let i = 0; i < fadeOut; i++) pcm[last - 1 - i] *= i / fadeOut;
  }
  return buffer;
}

export class Score {
  private loaded = new Map<Song, Promise<AudioBuffer>>();
  private target?: Song;
  private active?: {
    id: Song;
    source: AudioBufferSourceNode;
    fade: GainNode;
    start: number;
  };
  private position = new Map<Song, number>();
  private late = false;
  private phrase = 0;
  private requestedAt = 0;

  constructor(
    private ctx: AudioContext,
    private bus: GainNode,
  ) {}

  private buffer(id: Song) {
    let promise = this.loaded.get(id);
    if (!promise) {
      promise = decode(this.ctx, id + ".mp3").then((b) => prepare(id, b));
      this.loaded.set(id, promise);
      promise.catch((error) => {
        if (this.loaded.get(id) === promise) this.loaded.delete(id);
        console.warn("Corgi Rush music", error);
      });
    }
    return promise;
  }

  round() {
    this.late = false;
    this.position.clear();
    this.phrase = 0;
  }

  chase(scene: Scene) {
    if (this.late) return;
    this.late = true;
    if (scene === "battle") this.set(scene);
  }

  set(scene: Scene) {
    const id =
      scene === "countdown"
        ? "flight"
        : scene === "battle"
          ? this.late
            ? "chase"
            : "battle"
          : scene === "lobby" || scene === "dance"
            ? scene
            : undefined;
    if (this.target === id) return;
    const now = this.ctx.currentTime;
    this.target = id;
    this.requestedAt = now;
    if (this.active) {
      const current = this.active;
      const rate = current.source.playbackRate.value;
      const span = current.source.loopEnd - current.source.loopStart;
      this.position.set(
        current.id,
        current.id === "dance" && scene !== "pause"
          ? 8 * danceRate * (++this.phrase % 4)
          : ((now - current.start) * rate) % span,
      );
      const fadeTime =
        scene === "pause"
          ? 0.012
          : id === "dance" || current.id === "dance"
            ? 0.057
            : 0.32;
      ease(current.fade, 0, fadeTime);
      current.source.stop(now + fadeTime * 7);
      this.active = undefined;
    }
    if (!id) {
      if (scene === "end") this.loaded.clear();
      return;
    }
    // Hold only the current long cue and the short dance break. A dance or
    // pause resumes the interrupted performance in place.
    if (id !== "dance") {
      for (const key of this.loaded.keys())
        if (key !== id && key !== "dance") this.loaded.delete(key);
    }
    const play = this.buffer(id);
    if (id === "lobby" || id === "flight") void this.buffer("dance");
    void play.then(
      (buffer) => {
        if (this.target !== id || this.active) return;
        const dance = id === "dance";
        const rate = dance ? danceRate : 1;
        const source = this.ctx.createBufferSource();
        const fade = channel(this.ctx, this.bus, 0);
        source.buffer = buffer;
        source.loop = true;
        source.loopStart = dance ? danceStart : 0;
        source.loopEnd = dance ? danceStart + 32 * rate : buffer.duration;
        source.playbackRate.value = rate;
        source.connect(fade);
        const at = this.ctx.currentTime;
        const from = this.position.get(id) ?? 0;
        const offset =
          (from + (at - this.requestedAt) * rate) %
          (source.loopEnd - source.loopStart);
        source.start(at, source.loopStart + offset);

        ease(fade, trim[id], dance ? 0.009 : id === "flight" ? 0.16 : 0.41);
        this.active = { id, source, fade, start: at - offset / rate };
      },
      () => {},
    );
  }
}
