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
      soundtrack: bus,
      engine: bus,
      score: { set: vi.fn() },
    },
  });
  return { sound, ctx, sources, pans, kennel, fx, yelps };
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
