export type Scene =
  "lobby" | "countdown" | "battle" | "dance" | "end" | "pause";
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

export async function decode(
  ctx: AudioContext,
  file: string,
  signal?: AbortSignal,
) {
  const response = await fetch("/royale/audio/" + file, { signal });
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
  private loaded = new Map<Song, AudioBuffer>();
  private pending?: AbortController;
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

  private async loadTrack(id: Song) {
    const cached = this.loaded.get(id);
    if (cached) return cached;

    const controller = new AbortController();
    this.pending = controller;
    try {
      const track = await decode(this.ctx, id + ".mp3", controller.signal);
      if (controller.signal.aborted) return;
      this.loaded.set(id, prepare(id, track));
      return track;
    } catch (error) {
      if (controller.signal.aborted) return;
      this.target = undefined;
      console.warn("Corgi Rush music", error);
    } finally {
      if (this.pending === controller) this.pending = undefined;
    }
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
    const id = this.selectSong(scene);
    if (scene === "end") this.loaded.clear();
    if (this.target === id) return;

    this.pending?.abort();
    this.target = id;
    this.requestedAt = this.ctx.currentTime;
    this.fadeTrack(scene);
    if (!id) return;

    if (id !== "dance") {
      for (const key of this.loaded.keys())
        if (key !== id && key !== "dance") this.loaded.delete(key);
    }
    void this.startTrack(id);
  }

  private selectSong(scene: Scene): Song | undefined {
    if (scene === "countdown") return "flight";
    if (scene === "battle") return this.late ? "chase" : "battle";
    if (scene === "lobby" || scene === "dance") return scene;
  }

  private fadeTrack(scene: Scene) {
    const current = this.active;
    if (!current) return;

    const now = this.ctx.currentTime;
    const rate = current.source.playbackRate.value;
    const span = current.source.loopEnd - current.source.loopStart;
    const nextPhrase = current.id === "dance" && scene !== "pause";
    this.position.set(
      current.id,
      nextPhrase
        ? 8 * danceRate * (++this.phrase % 4)
        : ((now - current.start) * rate) % span,
    );

    const dance = scene === "dance" || current.id === "dance";
    const fadeTime = scene === "pause" ? 0.012 : dance ? 0.057 : 0.32;
    ease(current.fade, 0, fadeTime);
    current.source.stop(now + fadeTime * 7);
    this.active = undefined;
  }

  private async startTrack(id: Song) {
    const buffer = await this.loadTrack(id);
    if (!buffer || this.target !== id || this.active) return;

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
  }
}
