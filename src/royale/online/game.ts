import { Match, names, scarves, still } from "../match";
import { coats } from "../coats";
import { createSession } from "./sync";
import type { Callbacks, Link, Profile, Round } from "./protocol";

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
  let sentResult = false;
  function broadcast(frame: ArrayBuffer, recipients?: number) {
    if (sentResult) return;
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
  callbacks.packet = session.receive;
  callbacks.departed = session.departed;

  callbacks.closed = () => {
    if (closed || match.done) return;
    // The host can leave after sending the result but before our next frame.
    if (slot !== 0) session.advance(still);
    if (!match.done) lost();
  };
  return {
    match,
    roster: buildRoster(round),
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
