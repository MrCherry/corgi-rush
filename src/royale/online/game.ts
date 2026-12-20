import { Match, names, scarves, still } from "../match";
import { coats } from "../coats";
import { createSession } from "./sync";
import type { Callbacks, Link, Profile, Round, Scores } from "./protocol";
import { rankRound } from "./standings";

function buildRoster({ room, slot, seed }: Round) {
  return names.map((_, seat): Profile => {
    const id = seat === 0 ? slot : seat === slot ? 0 : seat;
    const variant = (seed + id * 13) % 10;
    return (
      room.players[id] ?? {
        name: names[id],
        coat: id % coats.length,
        bandana: id % scarves.length,
        sex: variant % 2 ? "male" : "female",
        ears: variant < 6 ? "up" : variant < 8 ? "left" : "right",
      }
    );
  });
}

export function createOnlineRound(
  round: Round,
  link: Link,
  callbacks: Callbacks,
  lost: () => void,
) {
  const { room, slot, seed } = round;
  const match = new Match(seed, room.region);
  const roster = buildRoster(round);
  let scores: Scores | undefined;
  callbacks.onScores = (result) => {
    scores = result;
  };

  let sentResult = false;
  function broadcast(frame: ArrayBuffer, recipients?: number) {
    if (sentResult) return;
    if (match.done) link.report(rankRound(match));
    link.broadcast(frame, match.done, recipients);
    sentResult = match.done;
  }

  const session = createSession(
    match,
    slot,
    room.players.length,
    room.bots,
    link.send,
    broadcast,
    round.version === 2,
    link.getDirectMask,
  );
  match.flyIn();

  let closed = false;
  let countdown: { delay: number; visibleAt: number } | null | undefined;
  callbacks.onIntermission = (delay, animationMs) => {
    countdown =
      delay === null
        ? null
        : { delay, visibleAt: performance.now() + animationMs };
  };
  callbacks.packet = session.receive;
  callbacks.departed = session.departed;

  callbacks.closed = () => {
    if (closed) return;
    closed = true;
    if (match.done) return;
    // The host can leave after sending the result but before our next frame.
    if (slot !== 0) session.advance(still);
    if (!match.done) lost();
  };
  return {
    match,
    roster,
    getScores(): Scores {
      if (scores) return scores;
      const last = rankRound(match).map((row, i) => ({
        ...row,
        name: roster[row.slot].name,
        place: i + 1,
        you: row.slot === 0,
        killer: row.cause === null ? undefined : roster[row.cause]?.name,
      }));
      return { last, session: [], allTime: [] };
    },
    getCountdown() {
      if (closed) return "closed";
      if (countdown === undefined) return "pending";
      if (countdown === null) return "empty";
      const elapsed = Math.max(0, performance.now() - countdown.visibleAt);
      return Math.max(0, Math.ceil((countdown.delay - elapsed) / 1000));
    },
    restart() {
      if (slot !== 0 || !match.done) return;
      if (countdown && !closed) link.restart();
    },
    connection() {
      const { direct, relay } = link.routes();
      return { slot, direct, relay, pingMs: session.ping?.() };
    },
    advance: session.advance,
    submit: session.submit,
    preview: session.preview,
    close() {
      closed = true;
      link.close();
    },
  };
}
