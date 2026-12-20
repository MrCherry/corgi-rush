import { createHash } from "node:crypto";

function inRange(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

function readResult(game, row, place) {
  if (!row || !inRange(row.slot, 0, game.capacity - 1)) return;
  const { slot, cause, damage, kos, survived, bot } = row;
  if (!inRange(kos, 0, game.capacity - 1)) return;
  if (!inRange(damage, 0, 100000) || !inRange(survived, 0, 3600000)) return;
  if (place === 1 ? cause !== null : !inRange(cause, -4, game.capacity - 1))
    return;
  if (cause === slot || typeof bot !== "boolean") return;
  if (bot && (!game.room.bots || game.members[slot])) return;
  if (!bot && !game.seats[slot]) return;

  const players = game.room.players;
  const name = players[slot]?.name ?? "";
  const killer =
    cause !== null && cause >= 0 ? players[cause]?.name : undefined;
  return { slot, name, place, bot, survived, damage, kos, cause, killer };
}

export function readReport(game, rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > game.capacity)
    return;
  const slots = new Set();
  const results = [];
  for (const [index, row] of rows.entries()) {
    const result = readResult(game, row, index + 1);
    if (!result || slots.has(result.slot)) return;
    if (index && result.survived > results[index - 1].survived) return;
    slots.add(result.slot);
    results.push(result);
  }
  if (game.room.bots && rows.length !== game.capacity) return;
  if (game.members.some((member, slot) => member && !slots.has(slot))) return;
  return results;
}

export function getResults(game, viewer) {
  const seats = game.seats.map(({ id, key }) => ({
    key,
    player: createHash("sha256").update(viewer.id).update(id).digest("hex"),
  }));
  const last = game.report.map((row) => ({
    ...row,
    you: row.slot === viewer.slot,
  }));
  return { type: "scores", room: game.room.id, round: game.round, last, seats };
}
