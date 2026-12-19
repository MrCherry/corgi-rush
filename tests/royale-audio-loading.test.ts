import { afterEach, expect, it, vi } from "bun:test";
import { Soundtrack } from "../src/royale/audio";
import { listenForAudio } from "../src/royale/audio/activation";
import { calls } from "../src/royale/audio/announcer";

const originalFetch = globalThis.fetch;
const originalContext = globalThis.AudioContext;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  globalThis.fetch = originalFetch;
  if (originalContext) globalThis.AudioContext = originalContext;
  else Reflect.deleteProperty(globalThis, "AudioContext");
});

function makeBuffer(file: string, duration = 10) {
  const pcm = new Float32Array(Math.round(duration * 48000));
  return { file, duration, sampleRate: 48000, getChannelData: () => pcm };
}

function openMixer() {
  const clock = { time: 0, state: "running", resumes: 0, blocked: false };
  const requests: string[] = [];
  const played: string[] = [];
  const cancelled: string[] = [];
  const failed = new Set<string>();
  globalThis.fetch = (async (path: string, options?: RequestInit) => {
    const file = path.replace("/royale/audio/", "");
    requests.push(file);
    if (failed.delete(file)) return new Response(null, { status: 503 });
    options?.signal?.addEventListener("abort", () => cancelled.push(file));
    return new Response(file);
  }) as typeof fetch;

  class Context {
    get currentTime() {
      return clock.time;
    }
    get state() {
      return clock.state;
    }
    async resume() {
      clock.resumes++;
      if (clock.blocked) return;
      clock.state = "running";
    }
    decodeAudioData = async (data: ArrayBuffer) =>
      makeBuffer(new TextDecoder().decode(data));
    createBuffer = (_channels: number, count: number, hz: number) =>
      makeBuffer("yelp", count / hz);
    createGain() {
      return {
        context: this,
        gain: { value: 0, setTargetAtTime() {}, cancelScheduledValues() {} },
        connect: (node: AudioNode) => node,
      };
    }
    createBufferSource() {
      return {
        ...this.createGain(),
        buffer: { file: "" },
        playbackRate: {},
        start() {
          played.push(this.buffer.file);
        },
        stop() {},
      };
    }
    createDynamicsCompressor = () => ({
      ...this.createGain(),
      threshold: {},
      knee: {},
      ratio: {},
      attack: {},
      release: {},
    });
    createAnalyser = () => ({});
    createStereoPanner = () => ({ ...this.createGain(), pan: {} });
    createBiquadFilter = () => ({ ...this.createGain(), frequency: {}, Q: {} });
    createDelay = () => ({ ...this.createGain(), delayTime: {} });
    createOscillator = () => ({
      ...this.createGain(),
      frequency: {},
      start() {},
    });
  }

  globalThis.AudioContext = Context as unknown as typeof AudioContext;
  return {
    sound: new Soundtrack(),
    requests,
    played,
    cancelled,
    clock,
    failed,
  };
}

it.each(["pointerup", "touchend"])(
  "starts music on a finger release (%s) and retries a blocked gesture without duplicating playback",
  async (release) => {
    const { sound, clock, requests, played } = openMixer();
    const page = new EventTarget();
    const touch = (type: string) =>
      page.dispatchEvent(
        Object.assign(new Event(type), { pointerType: "touch" }),
      );
    clock.state = "suspended";
    clock.blocked = true;
    listenForAudio(page, () => sound.unlock());

    touch("pointerdown");
    expect(requests).toEqual([]);
    touch(release);
    expect(clock.resumes).toBe(1);
    clock.blocked = false;
    touch(release);
    touch(release);
    expect(clock.resumes).toBe(2);
    expect(clock.state).toBe("running");
    await Bun.sleep(0);
    expect(played.filter((file) => file === "lobby.mp3")).toHaveLength(1);
  },
);

it("keeps mouse audio on press and leaves an existing media session alone", async () => {
  const { sound, played } = openMixer();
  const page = new EventTarget();
  const audioSession = { type: "play-and-record" };
  vi.stubGlobal("navigator", { audioSession, maxTouchPoints: 5 });
  listenForAudio(page, () => sound.unlock());
  page.dispatchEvent(
    Object.assign(new Event("pointerdown"), { pointerType: "mouse" }),
  );
  await Bun.sleep(0);
  expect(played).toContain("lobby.mp3");
  expect(audioSession.type).toBe("play-and-record");
  sound.volume(0, 0, 0);
  expect(audioSession.type).toBe("play-and-record");
});

it("restores interrupted playback only after activation and only when audible", async () => {
  const { sound, clock, requests } = openMixer();
  const audioSession = { type: "auto" };
  vi.stubGlobal("navigator", { audioSession, maxTouchPoints: 5 });
  sound.resume();
  expect(requests).toEqual([]);
  sound.unlock();
  expect(audioSession.type).toBe("playback");
  await Bun.sleep(0);

  sound.volume(0, 0, 0);
  clock.state = "interrupted";
  sound.resume();
  expect(clock.resumes).toBe(0);
  expect(audioSession.type).toBe("auto");
  sound.volume(0.5, 0.8, 0.8);
  sound.resume();
  expect(clock.resumes).toBe(1);
  expect(audioSession.type).toBe("playback");
  expect(requests.filter((file) => file === "lobby.mp3")).toHaveLength(1);
});

it("retries lobby music after the first download fails", async () => {
  const { sound, failed, played, requests } = openMixer();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  failed.add("lobby.mp3");
  sound.unlock();
  await Bun.sleep(0);
  expect(warn).toHaveBeenCalledOnce();
  expect(played).not.toContain("lobby.mp3");
  sound.unlock();
  await Bun.sleep(0);
  expect(played).toContain("lobby.mp3");
  expect(
    requests.filter((file) => file === "effects/breeze.flac"),
  ).toHaveLength(1);
});

it("keeps all audio off the network while muted, even when starting a match", async () => {
  const { sound, requests, played } = openMixer();
  sound.volume(0, 0, 0);
  sound.unlock();
  sound.mode("countdown");
  sound.play("go");
  sound.mode("battle");
  sound.play("bite");
  sound.play("hiss");
  sound.mode("dance");
  await Bun.sleep(0);

  expect(requests).toEqual([]);
  sound.volume(1, 0, 0, 0);
  await Bun.sleep(0);
  expect(requests).toEqual(["dance.mp3"]);
  expect(played).toEqual(requests);
});

it("plays only the lobby mix on unlock and cancels abandoned music downloads", async () => {
  const { sound, requests, played, cancelled } = openMixer();
  sound.unlock();
  sound.unlock();
  sound.play("click");
  expect(requests.toSorted()).toEqual([
    "effects/breeze.flac",
    "effects/button.flac",
    "lobby.mp3",
  ]);

  sound.mode("countdown");
  await Bun.sleep(0);
  expect(cancelled).toContain("lobby.mp3");
  expect(played).not.toContain("lobby.mp3");
  expect(played).toContain("flight.mp3");
  expect(requests).not.toContain("dance.mp3");
  const lines = played.filter((file) => file.startsWith("voice/"));
  expect(lines).toHaveLength(1);
  expect(calls.ready.map((id) => "voice/" + id + ".flac")).toContain(lines[0]);
});

it("plays the first bark and a voice preview once their selected files arrive", async () => {
  const { sound, requests, played } = openMixer();
  sound.volume(0, 0, 1, 1);
  sound.unlock();
  sound.play("bark");
  sound.preview("voice");
  await Bun.sleep(0);

  expect(requests).toHaveLength(2);
  expect(played).toContain("dogs.flac");
  expect(played).toContainEqual(expect.stringMatching(/^voice\//));
  sound.play("bite");
  expect(played.filter((file) => file === "dogs.flac")).toHaveLength(2);
  expect(requests).toHaveLength(2);
});

it("shares pending samples and plays only the surface and ambience in use", async () => {
  const { sound, requests, played } = openMixer();
  sound.volume(0, 1, 0, 0);
  sound.unlock();
  sound.update(2, false, 1);
  sound.steps.push("dirt", 1, 0);
  await Bun.sleep(0);

  expect(requests.toSorted()).toEqual([
    "effects/breeze.flac",
    "effects/surf.flac",
    "paws/dirt.flac",
    "paws/push.flac",
    "paws/tag.flac",
  ]);
  expect(played.filter((file) => file === "paws/dirt.flac")).toHaveLength(2);
  expect(played).toContain("effects/surf.flac");
  sound.play("hiss");
  sound.mode("pause");
  await Bun.sleep(0);
  expect(requests).toContain("hiss.mp3");
  expect(played).not.toContain("hiss.mp3");
});

it("reuses the current music after a dance and suppresses a muted chase", async () => {
  const { sound, requests, played } = openMixer();
  sound.volume(1, 0, 0, 0);
  sound.mode("battle");
  sound.unlock();
  await Bun.sleep(0);

  sound.mode("dance");
  await Bun.sleep(0);
  sound.mode("battle");
  await Bun.sleep(0);

  expect(played).toEqual(["battle.mp3", "dance.mp3", "battle.mp3"]);
  expect(requests).toEqual(["battle.mp3", "dance.mp3"]);

  sound.volume(0, 0, 0);
  sound.field(true, false);
  await Bun.sleep(0);
  expect(requests).not.toContain("chase.mp3");
  sound.volume(1, 0, 0, 0);
  await Bun.sleep(0);
  expect(played.at(-1)).toBe("chase.mp3");
});

it("drops a stale first footfall but keeps its decoded recording for the next step", async () => {
  const { sound, requests, played, clock } = openMixer();
  sound.volume(0, 1, 0, 0);
  sound.unlock();
  sound.steps.push("snow", 1, 0);
  clock.time = 1;
  await Bun.sleep(0);

  expect(played).not.toContain("paws/snow.flac");
  sound.steps.push("snow", 1, 0);
  expect(played.filter((file) => file === "paws/snow.flac")).toHaveLength(2);
  expect(requests.filter((file) => file === "paws/snow.flac")).toHaveLength(1);
});
