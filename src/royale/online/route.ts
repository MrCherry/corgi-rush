import type { Latency } from "./protocol";

const marginMs = 5;
const windowSize = 3;

class Samples {
  private values: number[] = [];
  private latest = 0;

  record(seq: number, ms: number) {
    if (seq <= this.latest) return;
    this.latest = seq;
    this.values.push(ms);
    if (this.values.length > windowSize) this.values.shift();
  }

  median(seq: number) {
    if (!this.latest || seq - this.latest >= windowSize) {
      this.values = [];
      return;
    }
    const sorted = [...this.values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  }

  get ready() {
    return this.values.length === windowSize;
  }
}

export class Route {
  readonly rtc = new Samples();
  readonly ws = new Samples();
  direct = true;

  choose(seq: number, open: boolean): Latency {
    const rtc = this.rtc.median(seq);
    const ws = this.ws.median(seq);
    if (!open || rtc === undefined) this.direct = false;
    else if (ws === undefined || rtc + marginMs < ws) this.direct = true;
    else if (this.rtc.ready && this.ws.ready && ws + marginMs < rtc)
      this.direct = false;

    const ms = this.direct ? rtc : ws;
    return ms === undefined
      ? null
      : { direct: this.direct, ms: Math.round(ms) };
  }
}
