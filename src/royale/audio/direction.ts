import { calls, lines } from "./announcer";
import type { dogs } from "./dogs";

type Line = keyof typeof lines;
export type Call = keyof typeof calls;

// Shuffle each set again after using all the takes. Keep the last recording
// out of the first draw so the two cycles cannot meet on a repeat.
export class Rotation<T extends string> {
  private history = new Map<T, number>();
  private turn = 0;
  pick(pool: readonly T[]): T {
    const age = (id: T) => this.history.get(id) ?? 0;
    let choices = pool.filter((id) => !this.history.has(id));
    if (!choices.length) {
      const last = Math.max(...pool.map(age));
      choices = pool.filter((id) => pool.length === 1 || age(id) !== last);
      for (const id of pool) this.history.delete(id);
    }
    const id = choices[Math.floor(Math.random() * choices.length)];
    this.history.set(id, ++this.turn);
    return id;
  }
}

export const barks = {
  alert: ["alert1", "alert2", "alert3", "alert4"],
  play: ["play1", "play2", "play3", "play4"],
  snarl: ["snarl1", "snarl2", "snarl3", "snarl4"],
  growl: ["growl1", "growl2", "growl3"],
} as const satisfies Record<string, (keyof typeof dogs)[]>;

// Some short reactions are cut from longer lines. Exclude both edits once
// either has played, even when they are triggered by different events.
const sharedTakes: Line[][] = [
  ["go", "goGo"],
  ["takedown", "niceTakedown"],
  ["nice", "niceThings", "niceTakedown"],
  ["whoa", "gottaHurt", "whoaVictory"],
];

export class Commentary {
  private heard = new Set<Line>();
  private takes = new Rotation<Line>();
  private ends = 0;
  private next = 0;
  private recent = new Map<Call, number>();

  // Pausing silences the announcer but keeps his memory of this round.
  reset(newRound: boolean) {
    this.ends = 0;
    if (newRound) {
      this.heard.clear();
      this.recent.clear();
      this.next = 0;
    }
  }

  select(cue: Call, time: number) {
    const urgent =
      cue === "go" ||
      cue === "final" ||
      cue === "storm" ||
      cue === "win" ||
      cue === "lose" ||
      cue === "ready";
    const since = time - (this.recent.get(cue) ?? -Infinity);
    if (!urgent && (time < this.next || since < (cue === "knockout" ? 14 : 23)))
      return;
    const pool = calls[cue].filter((id) => !this.heard.has(id));
    // When the small pool is exhausted, let the action speak for itself.
    if (!pool.length) return;
    const id = this.takes.pick(pool);
    const at = this.ends > time ? this.ends + 0.21 : time;
    this.heard.add(id);
    for (const group of sharedTakes)
      if (group.includes(id)) for (const take of group) this.heard.add(take);
    this.recent.set(cue, at);
    this.ends = at + lines[id][1];
    this.next = this.ends + 7.5 + 4 * Math.random();
    return { id, at, end: this.ends };
  }
}
