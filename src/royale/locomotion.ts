import { below } from "./ground";

type Point = { x: number; y: number; z: number };

// Accelerate into the turn and leave enough arc to brake before the
// nose reaches its target. A bite has its own committed pivot timing.
export function steeringStep(
  arc: number,
  previous: number,
  dt: number,
  strength: number,
) {
  const sign = Math.sign(arc);
  // A walk gives the hind legs time to step through a wider arc.
  const pace = Math.min(1, Math.max(0.5, strength / 0.35));
  const target = Math.min(
    10.6 * pace,
    Math.sqrt(2 * 87 * pace * Math.abs(arc)),
  );
  const speed = Math.min(target, Math.max(0, sign * previous + 99 * pace * dt));
  return sign * Math.min(Math.abs(arc), speed * dt);
}

// Fit a plane across the stance instead of rotating the whole dog about
// the slope at its centre. Each paw still resolves its own height in IK.
export function stanceSlope(
  region: number,
  at: Point,
  floor: number,
  sin: number,
  cos: number,
) {
  const front = 0.47,
    side = 0.23;
  function sample(forward: number, right: number) {
    const y = below(
      region,
      at.x + forward * sin + right * cos,
      at.z + forward * cos - right * sin,
      floor + 0.56,
    );
    // Don't pitch into the void at a ledge or up the face of a counter.
    return Math.abs(y - floor) < 0.48 ? y - floor : 0;
  }
  const fl = sample(front, -side),
    fr = sample(front, side),
    bl = sample(-front, -side),
    br = sample(-front, side);
  const along = (fl + fr - bl - br) / (4 * front);
  const across = (fr + br - fl - bl) / (4 * side);
  return {
    dx: along * sin + across * cos,
    dz: along * cos - across * sin,
    pitch: -Math.atan(along),
    roll: Math.atan2(across, Math.hypot(1, along)),
  };
}
