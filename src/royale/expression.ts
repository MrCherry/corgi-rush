import type { Appearance } from "./appearance.ts";
import * as THREE from "three";
import { biteDuration, biteRecovery, contactClose } from "./fangs.ts";
import type { DogPose } from "./dog.ts";
const { sin, cos, max } = Math;
const { smoothstep, damp, clamp, lerp } = THREE.MathUtils;
const restingFold = 2.02,
  inwardRoll = 0.47;

export function expression(
  bone: Record<string, THREE.Bone>,
  rest: Record<string, THREE.Vector3>,
  id: number,
  ears: Appearance["ears"],
) {
  const { head, jaw, tongue, tip, ribbon, kerchief } = bone;
  const face = ["L", "R"].map((key, i) => ({
    side: i === 0 ? 1 : -1,
    folded: ears === (i === 0 ? "left" : "right"),
    tension: 0,
    eye: bone["eye" + key],
    ear: bone["ear" + key],
    brow: bone["brow" + key],
    upper: bone["upper" + key],
    lower: bone["lower" + key],
    lip: bone["lip" + key],
    tuft: bone["tuft" + key],
    nostril: bone["nostril" + key],
  }));

  for (const half of face) {
    if (half.folded)
      half.tuft.rotation.set(
        restingFold,
        0.14 * half.side,
        inwardRoll * half.side,
      );
  }

  let neckX = 0,
    neckY = 0,
    lookX = 0,
    lookY = 0,
    exertion = 0,
    respiration = id * 1.9;
  return (
    state: DogPose,
    {
      t,
      run,
      idle,
      snarl,
      anger,
      snap,
      biteTime,
      clampDown,
      hurtAge,
      groove,
      gait,
      shimmy,
      wave,
      phase,
      lean,
      jump,
      limp,
      peek,
      bark,
      dip,
      land,
      upright,
    }: {
      t: number;
      run: number;
      idle: number;
      snarl: number;
      anger: number;
      snap: number;
      biteTime: number;
      clampDown: number;
      hurtAge: number;
      groove: number;
      gait: number;
      shimmy: number;
      wave: number;
      phase: number;
      lean: number;
      jump: number;
      limp: number;
      peek: number;
      bark: number;
      dip: number;
      land: number;
      upright: number;
    },
  ) => {
    const dt = clamp(state.dt, 0, 0.1);
    // Acquire a target with a saccade, then let the neck turn to relieve
    // the eyes. Smooth both stages so a passing opponent cannot snap the head.
    const tracking = (1 - limp) * (1 - groove);
    const orient = (1 - snarl) * tracking;
    const focus = state.attentive
      ? tracking * (1 - 0.39 * anger) * (1 - snap)
      : 0;
    const glance =
      smoothstep(sin(1.37 * t + 0.4 * cos(2 * t)), 0.36, 0.63) * idle * orient;
    const yaw =
      focus * clamp(state.gazeYaw ?? 0, -1, 1) +
      (1 - focus) * glance * 0.13 * cos(t * 2.15);
    const pitch =
      focus * clamp(state.gazePitch ?? 0, -0.55, 0.55) +
      (1 - focus) * glance * 0.052;
    lookX = damp(lookX, yaw, 30, dt);
    lookY = damp(lookY, pitch, 26, dt);
    neckX = damp(neckX, 0.33 * lookX, 6.7, dt);
    neckY = damp(neckY, 0.43 * lookY, 6.2, dt);
    const sniff =
      idle *
      orient *
      smoothstep(sin(t * 1.04 - 1.42 + 0.44 * sin(1.43 * t)), 0.68, 0.98);
    const breath = sniff * (0.5 + 0.5 * sin(t * 29.2));
    head.rotation.y += neckX;
    head.rotation.x += neckY + 0.083 * sniff - 0.022 * breath;
    head.rotation.z += 0.074 * neckX + peek * 0.052 * focus;
    head.position.z += 0.01 * breath;

    // The dog's breathing eases back to rest over several strides. Preserve
    // the oscillator phase when its frequency changes.
    const effort = max(run, groove * 0.76);
    exertion = damp(exertion, effort, effort > exertion ? 2.8 : 0.51, dt);
    respiration += dt * (7.6 + exertion * 8.6 + 0.7 * sin(1.8 * t));
    const pant = sin(respiration);
    const shut =
      max(
        sniff,
        idle *
          smoothstep(sin(0.97 * t - 2.7 + 0.3 * sin(t * 0.71)), 0.54, 0.92),
      ) *
      (1 - exertion);
    const panting =
      -0.086 +
      0.19 * exertion +
      (0.018 + 0.026 * exertion) * (1 - 0.87 * shut) * pant +
      0.318 * bark +
      0.118 * limp -
      0.195 * shut;

    // Close around the retracted tongue first. A low growl leaves just
    // enough space between the teeth for a pulsing exhalation.
    const brace = smoothstep(snarl, 0.19, 0.94) * (1 - limp);
    const exhale = 0.5 + 0.5 * sin(3.92 * t + 0.44 * sin(2.07 * t));
    const flutter = exhale * sin(64 * t + 0.67 * sin(7.7 * t));
    const warning = -0.307 + 0.026 * exhale + 0.004 * flutter;
    // A miss follows the complete downstroke. On contact begin shutting
    // immediately and hold the bite while the shoulders decelerate.
    const lock =
      state.biteContact === undefined
        ? 0
        : smoothstep(state.biteContact, 0, contactClose);
    // Let the open jaw hang briefly, then carry speed into the click.

    // The tongue is already retracted before the lower teeth rise.
    const closeTime = clamp(
      (biteTime - 0.146) / (biteDuration - biteRecovery - 0.146),
      0,
      1,
    );
    const shutJaw = lerp(closeTime, smoothstep(closeTime, 0, 1), 0.18);
    const gape =
      smoothstep(biteTime, 0, 0.14) * (1 - shutJaw) * (1 - lock) * (1 - limp);
    const yelp =
      smoothstep(hurtAge, 0, 0.044) * (1 - smoothstep(hurtAge, 0.077, 0.212));
    const opening = lerp(panting, warning, brace);
    // At impact the lower incisors briefly seat just behind the uppers.
    // Ease back to the growl gap before ordinary breathing resumes.
    const mandible = lerp(lerp(opening, -0.362, clampDown), 0.52, gape);
    jaw.rotation.x = clamp(lerp(mandible, 0.38, yelp), -0.362, 0.52);
    jaw.rotation.z = 0.012 * limp + 0.009 * run * gait * (1 - brace);
    const sealed = shut * (1 - snarl) * (1 - bark);
    jaw.position.z =
      rest.jaw.z -
      0.012 * sealed -
      0.023 * brace * (1 - gape) +
      0.002 * clampDown;
    const withdraw = max(
      smoothstep(snarl, 0, 0.63),
      smoothstep(shut, 0, 0.76),
      0.85 * limp,
      yelp,
    );

    // The tongue is parented to the mandible. Pull its root back along
    // the jaw as it closes so the pink blade stays behind the incisors.
    const tuck = smoothstep(snarl, 0.08, 0.75);
    tongue.position.z = rest.tongue.z - 0.036 * tuck;
    tongue.position.y = rest.tongue.y - 0.011 * tuck;
    tongue.rotation.set(
      0.171 + 0.032 * pant + 0.14 * withdraw + 0.051 * exertion,
      0.146 * run * gait + 0.111 * shimmy + 0.095 * wave,
      0.057 * pant + 0.09 * lean,
    );
    tongue.scale.z =
      (0.858 + 0.166 * exertion + 0.027 * pant) *
      (1 - 0.68 * withdraw - 0.1 * tuck);
    tongue.scale.y = 1 - 0.64 * withdraw;
    tip.rotation.set(
      0.086 * sin(respiration - 0.73) +
        0.21 * run * sin(phase - 0.54) -
        0.36 * withdraw -
        0.13 * bark,
      0.15 * run * sin(phase - 0.84) - 0.108 * wave,
      0.123 * sin(0.54 * respiration) * exertion + 0.173 * shimmy,
    );

    // The ring pivots where it passes through the fabric. Both weighted
    // anchors follow the neck while the medal swings below the eyelet.
    kerchief.rotation.set(
      -0.035 - 0.16 * upright - 0.07 * jump + 0.069 * run * sin(phase - 0.54),
      0.086 * shimmy + 0.038 * lean,
      0.093 * run * gait + 0.18 * shimmy - 0.105 * lean,
    );
    ribbon.quaternion.copy(kerchief.quaternion);

    // The upper lid sweeps across the cornea. The lower lid follows less
    // far. A shorter second blink sometimes follows the first.
    const cycle = (t + 0.34 * id) % 8.73;
    const blinkAt = (at: number) =>
      smoothstep(cycle, at - 0.093, at) *
      (1 - smoothstep(cycle, at + 0.022, at + 0.165));
    const blink = max(
      blinkAt(1.74),
      blinkAt(4.58),
      0.68 * blinkAt(4.95),
      blinkAt(8.13),
    );
    const close = max(
      blink,
      0.143 * snarl + 0.035 * brace * exhale,
      0.9 * limp,
      0.26 * land,
      0.11 * sniff,
      smoothstep(hurtAge, 0, 0.026) * (1 - smoothstep(hurtAge, 0.081, 0.18)),
      0.39 * clampDown,
    );

    for (const half of face) {
      const {
        side: s,
        ear,
        eye,
        brow,
        upper,
        lower,
        lip,
        nostril,
        tuft,
      } = half;
      // One side takes the load first. Let the ear bases follow the lips
      // with a short delay, then soften and return more slowly.
      const lead = s * cos(2.4 * id);
      half.tension = damp(
        half.tension,
        snarl * (1 - limp),
        (snarl > half.tension ? 15 : 8) + 2.8 * lead,
        dt,
      );
      const pin = half.tension * (0.83 + 0.12 * lead + 0.05 * exhale);
      eye.rotation.set(
        clamp((lookY - neckY) * 0.45, -0.11, 0.11),
        clamp((lookX - neckX) * 0.38, -0.109, 0.109) + s * 0.012,
        0,
      );
      upper.rotation.set(0.94 * close, 0, -0.4 * s * close);
      lower.rotation.set(-0.31 * close, 0, 0.136 * s * close);

      const swivel = s * neckX;
      const flit =
        smoothstep(sin(3.71 * t + s * 1.49 + 0.43 * sin(t * 4.5)), 0.88, 1) *
        smoothstep(cos(0.93 * t + s * 0.91), 0.22, 0.71) *
        idle *
        (1 - snarl);
      ear.rotation.set(
        -0.41 * pin -
          0.39 * snap +
          0.31 * clampDown -
          0.26 * yelp -
          0.23 * run +
          0.063 * run * sin(phase - 0.46 * s) +
          0.06 * idle * sin(t * 3 + s) -
          0.5 * jump -
          0.265 * flit -
          0.74 * limp,
        s *
          (0.2 * pin +
            0.136 * snap +
            0.092 * (1 - pin) * sin(t * 6.2) +
            0.32 * flit -
            0.4 * swivel),
        s *
          (-0.17 * pin -
            0.193 * snap +
            0.111 * clampDown -
            0.055 * run * cos(phase * 2) +
            0.052 * idle * sin(t * 5 + s) -
            0.34 * limp -
            0.14 * flit) +
          0.154 * shimmy +
          s * (0.134 * land + 0.19 * dip - 0.163 * bark + 0.093 * wave),
      );

      // The soft tip trails the cartilage when pinned back and rebounds.
      const bend =
        -0.58 * ear.rotation.x -
        0.37 * limp +
        0.116 * run * cos(phase * 2 - 0.45 * s) +
        0.17 * land -
        0.22 * snap +
        0.243 * clampDown;
      const lateral =
        s * (0.08 * run * sin(phase - 0.48 * s) - 0.27 * flit - 0.16 * jump) +
        0.17 * shimmy;
      if (half.folded) {
        ear.rotation.x += 0.58;
        ear.rotation.z -= s * 0.41;
        const swing = 0.22 * run * sin(phase * 2 - 0.85) + 0.18 * land;
        const fold = clamp(
          restingFold + bend + swing - 0.21 * jump,
          1.65,
          2.43,
        );
        tuft.rotation.x = damp(tuft.rotation.x, fold, 14, dt);
        tuft.rotation.z = damp(
          tuft.rotation.z,
          lateral + s * inwardRoll,
          12,
          dt,
        );
      } else {
        tuft.rotation.x = damp(tuft.rotation.x, bend, 19, dt);
        tuft.rotation.z = damp(tuft.rotation.z, lateral, 16, dt);
      }

      brow.position.copy(rest[brow.name]);
      brow.position.y +=
        0.004 * peek - 0.009 * snarl - 0.008 * close + 0.01 * swivel;
      brow.position.z += 0.003 * snarl;
      brow.rotation.z = s * (0.075 * snarl + 0.026 * peek);
      const curl =
        smoothstep(snarl, 0.18 - 0.09 * lead, 1) *
        (0.92 + 0.09 * exhale + 0.04 * lead + 0.017 * flutter) *
        (1 - limp);
      lip.position.copy(rest[lip.name]);
      lip.position.y +=
        (0.052 + 0.018 * snap) * curl + 0.002 * breath - 0.017 * sealed;
      lip.position.z -= (0.017 + 0.007 * snap) * curl;
      lip.position.x += (0.003 * curl + 0.005 * sealed) * s;
      nostril.position.copy(rest[nostril.name]);
      nostril.position.x +=
        s * (0.0028 * breath + 0.0016 * exertion * pant + 0.003 * snarl);
      nostril.position.y += 0.0017 * breath + 0.004 * curl;
    }
  };
}
