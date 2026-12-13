import { describe, expect, it, vi } from "vitest";
import { Soundtrack } from "../src/royale/audio";
import {
  attackTakes,
  hurtTakes,
  prepareYelps,
} from "../src/royale/audio/bites";
import { dogs } from "../src/royale/audio/dogs";
import { clips } from "../src/royale/audio/clips";

const contact = { x: 0, y: 0.6, z: 0, dx: 1, dz: 0 };
function buffer(seconds: number) {
  const pcm = new Float32Array(Math.round(seconds * 48000));
  return {
    sampleRate: 48000,
    duration: seconds,
    getChannelData: () => pcm,
  } as AudioBuffer;
}
function sampleNode() {
  return {
    buffer: undefined as AudioBuffer | undefined,
    connect: vi.fn((to: { gain: AudioParam }) => to),
    playbackRate: {
      value: 1,
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
    },
    start: vi.fn(),
    stop: vi.fn(),
  };
}
function fixture() {
  const sources: ReturnType<typeof sampleNode>[] = [];
  const pans: { pan: { value: number } }[] = [];
  const ctx = {
    currentTime: 1,
    createBuffer: (_channels: number, count: number, hz: number) =>
      buffer(count / hz),
    createBufferSource: () => {
      const s = sampleNode();
      sources.push(s);
      return s;
    },
    createStereoPanner: () => {
      const p = { pan: { value: 0 }, connect: vi.fn() };
      pans.push(p);
      return p;
    },
    createBiquadFilter: () => ({
      frequency: {},
      Q: {},
      connect: (to: unknown) => to,
    }),
    createGain: () => ({
      context: ctx,
      gain: {
        value: 0,
        setTargetAtTime: vi.fn(),
        cancelScheduledValues: vi.fn(),
      },
      connect: vi.fn(),
    }),
  };
  const bus = ctx.createGain();
  const kennel = buffer(9.43),
    fx = buffer(0.01);
  const yelps = prepareYelps(ctx as unknown as AudioContext, kennel);
  const sound = new Soundtrack();
  const biteBed = ctx.createGain(),
    air = ctx.createGain(),
    voice = ctx.createGain(),
    soundtrack = ctx.createGain();
  Object.assign(sound, {
    kennel,
    yelps,
    clips: fx,
    scene: "battle",
    graph: {
      ctx,
      dogs: bus,
      room: bus,
      wind: bus,
      mood: bus,
      walls: bus,
      soundtrack,
      biteBed,
      air,
      voice,
      music: bus,
      effects: bus,
      engine: bus,
      score: { set: vi.fn() },
    },
  });
  return {
    sound,
    ctx,
    sources,
    pans,
    kennel,
    fx,
    yelps,
    biteBed,
    air,
    voice,
    soundtrack,
  };
}

describe("canine combat voices", () => {
  it("plays each dog's directional bark and jaw even during another dog's cooldown", () => {
    const { sound, sources, pans, kennel, fx } = fixture();
    sound.play("bark");
    for (const [id, gain, pan] of [
      [2, 0.5, -0.7],
      [1, 0.25, 0.6],
      [0, 1, 0],
    ])
      sound.play("bite", gain, pan, false, { id });
    const attackers = sources.filter((s) => s.buffer === kennel).slice(1);
    expect(attackers).toHaveLength(3);
    const offsets = attackers.map((a) => a.start.mock.calls[0][1]);
    expect(new Set(offsets).size).toBe(3);
    for (const at of offsets)
      expect(attackTakes.map((id) => dogs[id][0])).toContain(at);
    expect(
      sources.filter(
        (s) => s.buffer === fx && s.start.mock.calls[0][1] === clips.bite[0],
      ),
    ).toHaveLength(3);
    expect(pans.map((p) => p.pan.value)).toEqual([-0.7, -0.7, 0.6, 0.6]);
    const playerGain = attackers[2].connect.mock.calls[0][0].gain.value;
    expect(playerGain).toBeGreaterThan(0.5);
    sound.play("bite", 0, 0, false, { id: 5 });
    expect(sources.filter((s) => s.buffer === kennel)).toHaveLength(4);
  });

  it("answers actual tooth contacts with individual rising yelps and lets the last one ring", () => {
    const { sound, sources, yelps } = fixture();
    const reactions = () =>
      sources.filter((s) => [...yelps.values()].some((b) => b === s.buffer));
    sound.play("bonk", 1, 0, false, { id: 1 });
    sound.play("hit", 1, 0, false, { id: 2 });
    expect(reactions()).toHaveLength(0);
    sound.play("bite", 1, 0, false, { id: 0 });
    for (const [id, cue] of (["hit", "bonk", "bonk"] as const).entries()) {
      sound.play(cue, 1, 0, false, { id, contact });
    }
    const hurt = reactions();
    expect(hurt).toHaveLength(3);
    expect(new Set(hurt.map((s) => s.buffer)).size).toBe(hurtTakes.length);
    for (const { playbackRate: r } of hurt) {
      expect(r.linearRampToValueAtTime.mock.calls[0][0]).toBeGreaterThan(
        r.value * 1.25,
      );
      expect(r.exponentialRampToValueAtTime.mock.calls[0][0]).toBeLessThan(
        r.value * 1.05,
      );
    }
    sound.mode("end");
    expect(hurt.every((s) => s.stop.mock.calls.length === 0)).toBe(true);
    sound.mode("pause");
    expect(hurt.every((s) => s.stop.mock.calls.length === 1)).toBe(true);
  });

  it("times the snap from the dog animation, including a long pivot before a miss", () => {
    const { ctx, sound, sources, kennel, fx } = fixture();
    sound.play("bite", 1, 0, false, { id: 0 });
    expect(sources.map((node) => node.buffer)).toEqual([kennel, fx]);
    expect(sources[1].start.mock.calls[0][2]).toBeLessThan(0.051);
    ctx.currentTime += 0.393;
    sound.play("snap", 1, 0, false, { id: 0 });
    expect(sources.filter((node) => node.buffer === kennel)).toHaveLength(1);
    expect(sources[2].start).toHaveBeenCalledWith(
      ctx.currentTime,
      ...clips.tick,
    );
    expect(sources[3].start.mock.calls[0][1]).toBeGreaterThan(
      clips.bite[0] + 0.04,
    );
  });

  it("layers body, tooth and grip at contact, preserves direct voices over a crowd", () => {
    const { ctx, sound, sources, kennel, fx } = fixture();
    for (let id = 1; id < 9; id++) sound.play("bite", 0.6, 0, false, { id });
    sound.play("bite", 1, 0, false, { id: 0 });
    const levels = sources
      .filter((node) => node.buffer === kennel)
      .map((node) => node.connect.mock.calls[0][0].gain.value);
    expect(levels[7]).toBeLessThan(levels[0] * 0.4);
    expect(levels[8]).toBeCloseTo(1.18);
    ctx.currentTime += 0.116;
    sound.play("hit", 1, 0, false, { id: 1, contact });
    const [hurt, impact, click, grip] = sources.slice(-4);
    expect(hurt.connect.mock.calls[0][0].gain.value).toBeCloseTo(0.93);
    expect(impact.start).toHaveBeenCalledWith(ctx.currentTime, ...clips.impact);
    expect(click.start).toHaveBeenCalledWith(
      ctx.currentTime + 0.052,
      ...clips.tick,
    );
    expect(grip.buffer).toBe(fx);
    expect(grip.start.mock.calls[0][0]).toBeCloseTo(ctx.currentTime + 0.062);
    expect([clips.chomp0[0], clips.chomp1[0]]).toContain(
      grip.start.mock.calls[0][1],
    );
    sound.mode("end");
    expect(click.stop).not.toHaveBeenCalled();
    expect(grip.stop).not.toHaveBeenCalled();
  });

  it("ducks music and air only for a nearby audible bite and leaves the announcer alone", () => {
    const { sound, ctx, biteBed, air, voice, soundtrack } = fixture();
    sound.play("bite", 0.23);
    sound.play("bite", 0.51, 0.3, true);
    expect(air.gain.setTargetAtTime).not.toHaveBeenCalled();
    sound.play("bite", 1);
    sound.play("bite", 0.55);
    for (const node of [biteBed, air]) {
      expect(node.gain.setTargetAtTime.mock.calls).toEqual([
        [0.58, ctx.currentTime, 0.014],
        [1, ctx.currentTime + 0.16, 0.091],
      ]);
    }
    expect(voice.gain.setTargetAtTime).not.toHaveBeenCalled();
    expect(soundtrack.gain.setTargetAtTime).not.toHaveBeenCalled();
    sound.mode("pause");
    expect(air.gain.setTargetAtTime).toHaveBeenLastCalledWith(
      1,
      ctx.currentTime,
      0.05,
    );
  });

  it("keeps the foley and dog sliders independent and never ducks for muted layers", () => {
    const { sound, sources, kennel, fx, air } = fixture();
    sound.volume(1, 0, 1, 0);
    sound.play("bite");
    sound.play("snap");
    sound.play("bonk", 1, 0, false, { id: 0, contact });
    expect(sources).toHaveLength(0);
    expect(air.gain.setTargetAtTime).not.toHaveBeenCalled();
    sound.volume(1, 0, 1, 1);
    sound.play("bite");
    expect(sources.map((node) => node.buffer)).toEqual([kennel]);
    sound.volume(1, 1, 1, 0);
    sound.play("bite");
    expect(sources.map((node) => node.buffer)).toEqual([kennel, fx]);
  });

  it("isolates play4's quiet whine from the following bark and fades every response", () => {
    const { ctx, kennel } = fixture();
    const pcm = kennel.getChannelData(0);
    const at = Math.round(dogs.play4[0] * 48000);
    pcm.fill(0.04, at + 4800, at + 7200);
    pcm.fill(0.9, at + Math.round(0.28 * 48000), at + 48000);
    for (const buffer of prepareYelps(
      ctx as unknown as AudioContext,
      kennel,
    ).values()) {
      const y = buffer.getChannelData(0);
      expect(y[0]).toBe(0);
      expect(y.at(-1)).toBe(0);
      expect(Math.max(...y)).toBeCloseTo(0.098);
    }
  });
});
