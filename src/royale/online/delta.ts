export const cadence = 3;
export const receiptBytes = 6;
const historySize = 16;
const deltaFlag = 0x80000000;
const headerSize = 7;
export type Broadcast = (frame: ArrayBuffer, recipients?: number) => void;

function countGuests(mask: number) {
  let count = 0;
  for (; mask; mask &= mask - 1) count++;
  return count;
}

export function readTick(data: ArrayBuffer) {
  return new DataView(data).getUint32(0) & ~deltaFlag;
}

// Each 64-byte block has a mask of changed groups, each group a mask of changed bytes.
function writeChanges(frame: Uint8Array, base: Uint8Array, out: Uint8Array) {
  let offset = headerSize;
  let groups = 0;
  for (let start = 4; start < frame.length; start += 8) {
    const group = ((start - 4) / 8) % 8;
    if (!group) groups = offset++;
    if (offset >= frame.length) return frame.length;
    const changes = offset++;
    for (let j = 0; j < 8 && start + j < frame.length; j++) {
      const value = frame[start + j];
      if (value === base[start + j]) continue;
      if (offset >= frame.length) return frame.length;
      out[changes] |= 1 << j;
      out[offset++] = value;
    }
    if (out[changes]) out[groups] |= 1 << group;
    else offset--;
  }
  return offset;
}

function packFrame(frame: ArrayBuffer, base: ArrayBuffer, age: number) {
  if (frame.byteLength > 65535) return frame;
  const out = new Uint8Array(frame.byteLength);
  const size = writeChanges(new Uint8Array(frame), new Uint8Array(base), out);
  if (size >= frame.byteLength) return frame;

  const header = new DataView(out.buffer);
  header.setUint32(0, readTick(frame) | deltaFlag);
  header.setUint8(4, age);
  header.setUint16(5, frame.byteLength);
  return out.buffer.slice(0, size);
}

function unpackFrame(tick: number, packet: DataView, base: ArrayBuffer) {
  const size = packet.getUint16(5);
  const frame = new Uint8Array(size);
  frame.set(new Uint8Array(base, 0, Math.min(base.byteLength, size)));
  new DataView(frame.buffer).setUint32(0, tick);

  let offset = headerSize;
  let groups = 0;
  for (let start = 4; start < size; start += 8) {
    const group = ((start - 4) / 8) % 8;
    if (!group) groups = packet.getUint8(offset++);
    if (!(groups & (1 << group))) continue;
    const changes = packet.getUint8(offset++);
    for (let j = 0; j < 8; j++) {
      if (!(changes & (1 << j))) continue;
      if (start + j >= size) throw new RangeError("Invalid change offset");
      frame[start + j] = packet.getUint8(offset++);
    }
  }

  if (offset !== packet.byteLength)
    throw new RangeError("Invalid update length");
  return frame.buffer;
}

export class HostHistory {
  private frames = new Map<number, { data: ArrayBuffer; confirmed: number }>();
  private guests: number;
  constructor(humans: number) {
    this.guests = (1 << humans) - 2;
  }
  remove(slot: number) {
    this.guests &= ~(1 << slot);
  }

  confirm(slot: number, input: DataView) {
    const latest = input.getUint32(input.byteLength - receiptBytes);
    const mask = input.getUint16(input.byteLength - 2);
    for (let i = 0; i < historySize && mask >> i !== 0; i++) {
      if (!(mask & (1 << i))) continue;
      const frame = this.frames.get(latest - i * cadence);
      if (frame) frame.confirmed |= 1 << slot;
    }
  }

  publish(
    tick: number,
    data: ArrayBuffer,
    broadcast: Broadcast,
    getDirectMask?: () => number,
  ) {
    this.frames.set(tick, { data, confirmed: 0 });
    this.frames.delete(tick - historySize * cadence);

    for (let age = 1; age < historySize; age++) {
      const frame = this.frames.get(tick - age * cadence);
      if (frame && (frame.confirmed & this.guests) === this.guests)
        return broadcast(packFrame(data, frame.data, age));
    }

    const direct = getDirectMask?.();
    if (!direct || this.frames.size < historySize) return broadcast(data);
    const base = this.findSharedBase(tick, direct);
    if (!base) return broadcast(data);

    const delta = packFrame(data, base.data, base.age);
    if (delta === data) return broadcast(data);
    broadcast(delta, this.guests & ~base.missing);
    // Every snapshot repeats the previous notices, so alternate full frames retain all events.
    if (tick % (2 * cadence) === 0) broadcast(data, base.missing);
  }

  private findSharedBase(tick: number, direct: number) {
    let best: { data: ArrayBuffer; age: number; missing: number } | undefined;
    let limit = countGuests(this.guests) / 2;
    for (let age = 1; age < historySize; age++) {
      const frame = this.frames.get(tick - age * cadence);
      if (!frame) continue;

      const missing = this.guests & ~frame.confirmed;
      if (missing & ~direct) continue;
      const count = countGuests(missing);
      if (count >= limit) continue;

      best = { data: frame.data, age, missing };
      limit = count;
    }
    return best;
  }
}

export class GuestHistory {
  private frames = new Map<number, ArrayBuffer>();
  private latest = 0;
  private mask = 0;

  writeReceipt(input: DataView) {
    input.setUint32(input.byteLength - receiptBytes, this.latest);
    input.setUint16(input.byteLength - 2, this.mask);
  }

  decode(tick: number, data: ArrayBuffer) {
    const packet = new DataView(data);
    if (!(packet.getUint32(0) & deltaFlag)) return data;
    const age = packet.getUint8(4);
    const base = this.frames.get(tick - age * cadence);
    if (!base || !age || age >= historySize) return;
    return unpackFrame(tick, packet, base);
  }

  remember(tick: number, data: ArrayBuffer) {
    const gap = (tick - this.latest) / cadence;
    this.mask = gap >= historySize ? 1 : (this.mask << gap) | 1;
    this.latest = tick;
    this.frames.set(tick, data);
    for (const key of this.frames.keys()) {
      if (key > tick - historySize * cadence) break;
      this.frames.delete(key);
    }
  }
}
