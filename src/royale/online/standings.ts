import type { Match, Pup } from "../match";
import type { RoundSummary, Scores, Standing, Total } from "./protocol";

function compareFinish(a: Pup, b: Pup) {
  if (a.alive !== b.alive) return a.alive ? -1 : 1;
  if (a.survived !== b.survived) return b.survived - a.survived;
  return b.kos - a.kos || b.damage - a.damage || a.place - b.place;
}

export function rankRound(match: Match) {
  return match.pups
    .filter((p) => !p.absent)
    .sort(compareFinish)
    .map((p) => ({
      slot: p.id,
      kos: p.kos,
      damage: Math.round(p.damage),
      survived: Math.round(1000 * (p.alive ? match.elapsed : p.survived)),
      cause: p.eliminatedBy,
      bot: !p.human,
    }));
}

type History = Scores & { room?: string; round?: number };
const historyKey = "rush.standings.v1";

function compareTotals(a: Total, b: Total) {
  const wins = b.wins - a.wins;
  if (wins) return wins;
  return b.kos - a.kos || a.average - b.average || b.damage - a.damage;
}

function updateTotal(
  old: Total | undefined,
  row: Standing,
  key: string,
  you: boolean,
): Total {
  const games = (old?.games ?? 0) + 1;
  const places = (old?.places ?? 0) + row.place;
  return {
    key,
    name: row.name,
    you,
    games,
    places,
    wins: (old?.wins ?? 0) + Number(row.place === 1),
    kos: (old?.kos ?? 0) + row.kos,
    damage: (old?.damage ?? 0) + row.damage,
    average: places / games,
  };
}

function addResults(
  previous: Total[],
  summary: RoundSummary,
  period: "session" | "allTime",
) {
  const totals = new Map(previous.map((t) => [t.key, t]));
  const viewer = summary.last.find((row) => row.you)!;
  const profile = summary.seats[viewer.slot].player;
  const allTime = period === "allTime";

  for (const row of summary.last) {
    if (row.bot) continue;
    const seat = summary.seats[row.slot];
    if (allTime && summary.seats.find((s) => s.player === seat.player) !== seat)
      continue;
    const you = allTime ? seat.player === profile : row.you;
    const key = allTime ? (you ? "self" : seat.player) : String(seat.key);
    totals.set(key, updateTotal(totals.get(key), row, key, you));
  }
  return [...totals.values()].sort(compareTotals);
}

function getStorage() {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

function loadHistory(storage: Storage): History | undefined {
  const json = storage.getItem(historyKey);
  if (!json) return;

  try {
    const data = JSON.parse(json);
    if (
      !Array.isArray(data?.last) ||
      !Array.isArray(data.session) ||
      !Array.isArray(data.allTime)
    )
      return;
    if (!data.last.every((row: Standing) => typeof row?.name === "string"))
      return;
    const isValid = (row: Total) =>
      typeof row?.key === "string" && Number.isFinite(row.average);
    if (data.session.every(isValid) && data.allTime.every(isValid)) return data;
  } catch {
    return undefined;
  }
}

function showOwnSeat(current: History, summary: RoundSummary) {
  const { last, seats } = summary;
  const viewer = last.find((row) => row.you)!;
  const key = String(seats[viewer.slot].key);
  const session = current.session.map((row) => ({
    ...row,
    you: row.key === key,
  }));
  return { last, session, allTime: current.allTime };
}

export function openHistory() {
  let storage = getStorage();
  let current: History = { last: [], session: [], allTime: [] };

  function read(): Scores {
    if (!storage) return current;
    try {
      current = loadHistory(storage) ?? { last: [], session: [], allTime: [] };
    } catch {
      storage = undefined;
    }
    return current;
  }

  function record(summary: RoundSummary): Scores {
    read();
    const { room, round, last } = summary;
    const sameRoom = current.room === room;
    if (sameRoom && current.round === round)
      return showOwnSeat(current, summary);

    const session = addResults(
      sameRoom ? current.session : [],
      summary,
      "session",
    );
    const allTime = addResults(current.allTime, summary, "allTime");
    current = { room, round, last, session, allTime };

    try {
      storage?.setItem(historyKey, JSON.stringify(current));
    } catch {
      storage = undefined;
    }
    return current;
  }

  return { read, record };
}
