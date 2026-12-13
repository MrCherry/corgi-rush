import { dogs } from "./dogs";

// Only single calls with a quick onset. No answering dog or long intake.
// The lower pitched barks and the brighter startled calls never share a take.
export const attackTakes = [
  "alert1",
  "alert3",
  "alert4",
  "snarl1",
  "snarl2",
] as const;
export const hurtTakes = ["play1", "play2", "alert2"] as const;
export type BiteVoice = "attack" | "hurt";

// Reuse the short, quiet whimper before the first bark in play4. Layer its
// decay over each different yip, stopping before the next bark at 290 ms.
// Do this once at decode time so an entire pack needs no extra audio nodes.
export function prepareYelps(ctx: AudioContext, bank: AudioBuffer) {
  const hz = bank.sampleRate;
  const source = bank.getChannelData(0);
  const responses = new Map<(typeof hurtTakes)[number], AudioBuffer>();
  for (const [i, id] of hurtTakes.entries()) {
    const [at, duration] = dogs[id];
    const start = Math.round(at * hz);
    const length = Math.round((0.34 + i * 0.012) * hz);
    const buffer = ctx.createBuffer(1, length, hz);
    const out = buffer.getChannelData(0);
    out.set(
      source.subarray(
        start,
        start + Math.min(length, Math.round(duration * hz)),
      ),
    );
    const whine = Math.round((dogs.play4[0] + 0.08) * hz);
    const join = Math.round((0.129 + i * 0.012) * hz);
    const count = Math.round(0.19 * hz);
    for (let n = 0; n < count; n++) {
      const fade = Math.min(1, n / (0.012 * hz), (count - n - 1) / (0.04 * hz));
      out[join + n] += source[whine + n] * fade * 2.45;
    }
    const release = Math.round(0.037 * hz);
    for (let n = 0; n < release; n++) out[length - 1 - n] *= n / release;
    responses.set(id, buffer);
  }
  return responses;
}
