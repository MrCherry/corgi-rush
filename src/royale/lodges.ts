import * as T from "three";
import { lodgeDepth, lodgeEye, lodgeLevel } from "./lodges/detail";
import { facadeFinish } from "./lodges/finishes";
import { fittings, shopfront } from "./lodges/fittings";
import { gallery, cutLoft, landingSection } from "./lodges/gallery";
import { intersects } from "./lofts";
import { skyline } from "./lodges/skyline";
import { porch, bayDetails } from "./lodges/porch";
import { shelters, insideShelter, houseLocal, type Shelter } from "./shelters";
import { interior, windowFrame } from "./lodges/rooms";
import {
  Structure,
  base,
  roof,
  cladding,
  windowGlass,
  flameTime,
  plank,
  cedar,
  stone,
  plaster,
  sheet,
  slate,
  light,
  metal,
} from "./lodges/structure";

type Decorate = typeof import("./beach/architecture").decorateLodge;
const architecture = [
  undefined,
  () => import("./beach/architecture"),
  () => import("./frost/architecture"),
  () => import("./mesa/architecture"),
  () => import("./sakura/architecture"),
  () => import("./moon/architecture"),
];
const charcoal = 0x303134,
  bronze = 0x93603e;
const accents = [
  [0x345545, 0x864531, 0x445667, 0x5c7063],
  [0x317681, 0x3e6681, 0x487768, 0xb05d45],
  [0x883b32, 0x445362, 0x406352, 0x88473e],
  [0x86503b, 0x4c6a67, 0x70342e, 0x4c5654],
  [0x762125, 0x343b44, 0x382e2c, 0x713731],
  [0xb16334, 0x48677a, 0x744436, 0x425469],
];

function lampHeight(h: Shelter) {
  return h.height - (h.loft ? 1.12 : 0.61);
}

function trimStorey(
  b: Structure,
  region: number,
  span: number,
  low: number,
  high: number,
  centers: number[],
  width: number,
  trim: number,
  accent: number,
) {
  const y = (low + high) / 2;
  b.silhouette = true;

  if (region === 4) {
    b.box(
      0,
      low + 0.389,
      0.369,
      span + 0.78,
      0.094,
      1.14,
      0x384051,
      slate,
      0,
      0.24,
    );
    b.box(0, low + 0.224, 0.919, span + 0.83, 0.136, 0.141, trim);
    b.silhouette = false;

    for (const x of centers) {
      for (const side of [-1, 1])
        b.box(
          x + side * (width / 2 + 0.12),
          y,
          0.284,
          0.146,
          high - low,
          0.163,
          trim,
        );
      b.box(x, y - 0.46, 0.335, width + 0.18, 0.064, 0.094, trim);
      b.detail = true;
      for (let i = -4; i <= 4; i++)
        b.box(x + i * width * 0.108, y, 0.301, 0.035, 1.296, 0.051, trim);
      b.detail = false;
    }
  } else if (region === 5) {
    b.box(0, low + 0.24, 0.124, span + 0.16, 0.34, 0.194, accent, metal);
    b.box(0, high - 0.347, 0.114, span, 0.397, 0.24, 0x526576, metal);

    for (let i = -2; i <= 2; i++) {
      const x = (i * (span - 0.29)) / 4;
      b.box(x, y, 0.172, 0.318, high - low, 0.286, 0xd2d8d6, metal);
      b.silhouette = false;
      b.box(x, y, 0.321, 0.159, high - low - 0.41, 0.039, 0x324657, metal);
      b.box(x, y + 0.574, 0.354, 0.084, 0.57, 0.031, 0x83ddff, light);
      b.silhouette = true;
    }
  }
  b.silhouette = false;
}

function addUpperWalls(
  b: Structure,
  h: Shelter,
  tint: number,
  surface: number,
  trim: number,
  accent: number,
  region: number,
) {
  if (!h.loft) return;
  const low = h.loft.height;
  const y = (low + h.height) / 2;
  const width = h.style === 1 ? 1.76 : 1.26;

  for (const side of [-1, 1]) {
    for (const front of [true, false]) {
      const span = front ? h.width : h.depth;
      b.face(
        front ? 0 : (side * h.width) / 2,
        front ? (side * h.depth) / 2 : 0,
        front ? (side > 0 ? 0 : Math.PI) : (side * Math.PI) / 2,
      );
      b.section = front ? (side > 0 ? 3 : 4) : side > 0 ? 1 : 2;
      b.silhouette = true;

      const centers = [-1.5, -0.5, 0.5, 1.5].map((n) => (n * span) / 4);
      b.windows(
        span,
        low,
        h.height,
        centers,
        y,
        width,
        h.style === 1 ? 1.38 : 1.26,
        tint,
        surface,
        true,
      );
      b.box(0, low + 0.09, 0.08, span + 0.27, 0.18, 0.21, trim);
      for (const x of centers)
        windowFrame(b, h.style, x, y, width, trim, accent, region === 5);
      trimStorey(b, region, span, low, h.height, centers, width, trim, accent);
    }
  }
}
function lineHabitat(b: Structure, span: number, accent: number) {
  b.box(0, 0.52, -0.168, span, 1, 0.078, 0x8293a8, sheet);
  b.box(0, 0.11, -0.217, span, 0.17, 0.085, 0x22334b, metal);
  b.box(0, 1.065, -0.2, span, 0.116, 0.08, accent, metal);
  b.detail = true;
  const count = Math.ceil(span / 1.26);
  for (let i = 0; i < count; i++) {
    const width = span / count;
    const x = (i + 0.5) * width - span / 2;
    b.box(x, 0.57, -0.22, width - 0.056, 0.733, 0.036, 0xe0e7e8);
    b.box(x, 0.87, -0.25, width * 0.43, 0.034, 0.029, 0x89e2fa, light);
    if (i % 3 === 0)
      for (let j = 0; j < 4; j++)
        b.box(
          x,
          0.32 + j * 0.098,
          -0.248,
          width * 0.6,
          0.047,
          0.021,
          0x192a3a,
          metal,
        );
  }
  b.detail = false;
}

function build(h: Shelter, region: number, index: number, decorate?: Decorate) {
  const b = new Structure(h.width, h.depth, h.height, region === 5);
  const { height: H, depth: D, width: W, style: kind } = h;
  const japan = region === 4,
    moon = region === 5;
  const accent = accents[region][(index + kind) % 4];
  const { surface, trim, wallTint } = facadeFinish(region, kind, index);
  const door =
    W - h.walls.filter((w) => w.z > 0).reduce((sum, w) => sum + w.w, 0);

  // The cutaway leaves the floor, threshold and baseboards in view.
  const finish = moon ? sheet : kind === 0 ? plank : cedar;
  b.silhouette = true;
  b.box(
    0,
    -0.076,
    0,
    W - 0.22,
    0.188,
    D - 0.18,
    moon ? 0x9ca5ad : kind === 2 ? 0xffe6ca : 0xe7c19a,
    finish,
  );
  b.silhouette = false;

  const border = moon ? 0x4c5a62 : 0x624837;
  for (const sign of [-1, 1]) {
    b.box(
      sign * (W / 2 - 0.37),
      0.026,
      0,
      0.185,
      0.015,
      D - 0.5,
      border,
      finish,
    );
    b.box(
      0,
      0.026,
      sign * (D / 2 - 0.37),
      W - 0.95,
      0.015,
      0.18,
      border,
      finish,
    );
    b.box(
      0,
      -0.037,
      sign * (D / 2 - 0.06),
      door + 0.12,
      0.138,
      0.36,
      moon ? accent : 0xffe9bd,
      moon ? metal : plank,
    );
    // Inlaid corner trim and short woven entry mats.
    const z = sign * (D / 2 - 0.98);
    b.box(0, 0.026, z, door * 0.81, 0.014, 0.96, accent, plaster);
    for (const edge of [-1, 1]) {
      b.box(0, 0.035, z + edge * 0.351, door * 0.746, 0.005, 0.033, 0xe4cba3);
      b.box(
        edge * (door * 0.373 - 0.017),
        0.035,
        z,
        0.034,
        0.005,
        0.682,
        0xe4cba3,
      );
    }
  }

  for (const w of h.walls) {
    const facade = w.w > w.d;
    const sign = Math.sign(facade ? w.z : w.x);
    const len = facade ? w.w : w.d;
    const half = len * 0.5;
    const section = facade ? (sign > 0 ? 3 : 4) : sign > 0 ? 1 : 2;
    b.face(w.x, w.z, facade ? (sign > 0 ? 0 : Math.PI) : (sign * Math.PI) / 2);
    // Keep an actual capped plinth when the wall above it is removed.
    b.section = base;
    b.silhouette = true;
    b.box(
      0,
      -0.52,
      0,
      len,
      2.16,
      0.28,
      moon ? 0x7d8b94 : 0xd9cbc0,
      moon ? sheet : stone,
    );
    b.box(
      0,
      0.605,
      0,
      len,
      0.09,
      0.311,
      moon ? accent : 0xbba48d,
      moon ? metal : plaster,
    );

    b.section = section;
    const lowCeiling = h.loft?.height ?? H;
    const high = kind === 1 ? 1.38 : 1.26;
    const panes = facade
      ? Math.min(kind === 1 ? 1.94 : 1.47, len - (kind === 1 ? 0.84 : 1.16))
      : Math.min(kind === 1 ? 1.84 : 1.66, len * 0.33 - 0.56);
    const sill = h.loft ? 1.9 : 1.86;
    const centres = facade ? [0] : [-len * 0.302, len * 0.302];

    b.windows(
      len,
      0.65,
      lowCeiling,
      centres,
      sill,
      panes,
      high,
      wallTint,
      surface,
    );
    b.box(0, H - 0.104, 0.176, len, 0.208, 0.087, trim);
    b.silhouette = false;
    b.box(0, H - 0.239, 0.184, len, 0.055, 0.12, accent);

    for (const s of [-1, 1]) {
      const x = (half - 0.091) * s;
      b.box(x, (H + 0.65) * 0.5, 0.165, 0.167, H - 0.65, 0.107, trim);
      if (kind === 1 || moon) {
        b.box(x, 1.08, 0.187, 0.178, 0.8, 0.178, accent);
        b.box(x, H - 0.48, 0.224, 0.183, 0.16, 0.098, charcoal, metal);
      } else if (!facade || s === sign * Math.sign(w.x)) {
        b.box(
          x - s * 0.32,
          H - 0.565,
          0.226,
          0.103,
          0.95,
          0.095,
          trim,
          -1,
          -s * 0.76,
        );
      }
    }

    for (const x of centres) {
      windowFrame(b, kind, x, sill, panes, trim, accent, moon);
      if (region <= 2) bayDetails(b, kind, x, sill, panes, accent, moon);
      if (japan) {
        b.box(x, 2.865, 0.25, panes + 0.63, 0.122, 0.27, 0x413731);
        for (let k = -2; k <= 2; k++)
          b.box(x + k * panes * 0.19, 2.08, 0.29, 0.038, 1.34, 0.04, 0x593328);
      }
    }

    if (facade) {
      // Recessed lanterns mark the two usable passages from either direction.
      const hand = Math.sign(w.x) * sign;
      const jamb = -hand * (half - 0.13);
      b.box(jamb, 2.162, 0.228, 0.22, 3.015, 0.103, accent);
      b.box(jamb, 2.57, 0.289, 0.155, 0.505, 0.06, charcoal, metal);
      b.box(
        jamb,
        2.57,
        0.341,
        0.107,
        0.345,
        0.056,
        moon ? 0x5bdeff : 0xffc362,
        light,
      );

      b.detail = true;
      for (let j = 0; j < 3; j++)
        b.box(jamb, 0.82 + 0.158 * j, 0.286, 0.158, 0.066, 0.028, 0xe1bb63);
      if (kind === 2 && !moon) {
        // Narrow louvered vents in the stucco above each window.
        b.box(0, 3.229, 0.156, 0.795, 0.32, 0.073, charcoal);
        for (let i = 0; i < 4; i++)
          b.box(
            0,
            3.133 + 0.078 * i,
            0.202,
            0.825,
            0.048,
            0.095,
            accent,
            -1,
            0,
            0.32,
          );
      }
      b.detail = false;
    } else {
      // Vertical downpipes on the gable ends and patinated retaining straps.
      const down = half - 0.365;
      b.drum(down, 1.32, 0.26, 0.116, 4.52, moon ? 0x818b93 : bronze);
      for (const y of [0.79, 1.93, 3.21])
        b.drum(down, y, 0.26, 0.142, 0.066, charcoal);
      if (kind === 0 && !moon) {
        b.box(0, 2.175, 0.181, 0.166, 2.94, 0.104, trim);
        for (const s of [-1, 1])
          b.box(
            0.413 * s,
            3.29,
            0.223,
            0.126,
            1.052,
            0.101,
            trim,
            -1,
            -s * 0.81,
          );
      }
      if (kind === 1 || moon) {
        b.box(0, 3.31, 0.172, len - 0.3, 0.29, 0.069, accent);
        for (const s of [-1, 1])
          b.box(
            s * len * 0.162,
            (H + 0.65) * 0.5,
            0.176,
            0.112,
            H - 0.65,
            0.11,
            trim,
          );
      }
    }

    if (moon) {
      lineHabitat(b, len, accent);
      continue;
    }
    const stairs = !facade && !!h.loft?.stairs.some((s) => s.x * sign > 0);
    interior(
      b,
      kind,
      section,
      H,
      len,
      accent,
      len * 0.604 - panes - 0.34,
      stairs,
      index,
      region,
    );
  }

  if (region) addUpperWalls(b, h, wallTint, surface, trim, accent, region);
  if (h.loft) gallery(b, h.loft, accent, wallTint, surface);
  fittings(b, h, region, index, accent, lampHeight(h));
  skyline(b, h, region, index, trim, accent);

  b.section = roof;
  for (const s of [-1, 1]) {
    b.face(0, s * D * 0.5, s > 0 ? 0 : Math.PI);
    const beachCanopy = region === 1 && !h.loft && kind !== 0;
    if (region === 0 || region === 2 || beachCanopy)
      porch(
        b,
        kind,
        H,
        door,
        index,
        accent,
        moon,
        region === 0 ? h : undefined,
      );
    if (region === 0) shopfront(b, h, index, s);
  }

  decorate?.(b, h, index, accent);
  return b.build();
}

// Arena scenes are cached for rematches. Share both GPU atlases across maps.
let common: T.MeshStandardMaterial | undefined;
let glazing: T.MeshStandardMaterial | undefined;
export async function makeLodges(scene: T.Scene, region: number) {
  const shared = (common ??= cladding());
  const glass = (glazing ??= windowGlass());
  const style = await architecture[region]?.();
  // One lamp travels between occupied rooms. Keeping the light in the scene
  // outside as well avoids recompiling every lit shader on each threshold.
  const lamp = new T.PointLight(region === 5 ? 0xb9e8ff : 0xffc182, 0, 9, 2);
  scene.add(lamp);
  const houses = shelters(region).map((house, i) => {
    const { geo, cut, bounds, panes } = build(
      house,
      region,
      i,
      style?.decorateLodge,
    );
    const mesh = new T.Mesh(geo, shared);
    mesh.name = ["Timber cabin", "Rescue station", "Courtyard villa"][
      house.style
    ];
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.customDepthMaterial = lodgeDepth;
    mesh.position.set(house.x, house.y, house.z);
    mesh.rotation.y = house.yaw;
    const windows = new T.Mesh(panes, glass);
    windows.name = "Glazing";
    mesh.add(windows);
    scene.add(mesh);
    return { house, cut, bounds, mesh, windows };
  });
  return {
    bounds: houses.map((entry) => entry.bounds),
    update(player: T.Vector3, camera: T.Vector3) {
      flameTime.value = performance.now() * 0.001;
      lodgeEye.value.copy(camera);
      lamp.intensity = 0;
      let hiddenLanding: Shelter | undefined;
      for (const lodge of houses) {
        const h = lodge.house;
        const level = lodgeLevel(camera.distanceTo(lodge.mesh.position));
        let mask = 0;
        if (insideShelter(h, player, 2.4)) {
          const p = { ...houseLocal(h, player), y: player.y - h.y };
          const eye = { ...houseLocal(h, camera), y: camera.y - h.y };
          const reach = Math.min(
            h.width / 2 - Math.abs(p.x),
            h.depth / 2 - Math.abs(p.z),
          );
          const gain =
            T.MathUtils.smoothstep(reach, -2.4, 1.3) *
            T.MathUtils.smoothstep(h.height - p.y, 0, 1.45);
          lamp.position.set(h.x, h.y + lampHeight(h) - 0.25, h.z);
          lamp.intensity = gain * (h.loft ? 25 : 11);
          const door = h.width * 0.5 - h.walls[1].w;
          const threshold =
            Math.abs(p.x) < door + 0.07 && Math.abs(p.z) <= h.depth / 2 + 1.15;
          if (reach >= 0 || threshold) {
            // A view through a doorway sees the complete room. Only cut
            // an actual obstruction in a fallback shot from outside.
            const focus = { ...p, y: p.y + 0.55 };
            if (eye.y >= h.height) mask |= 1 << roof;
            if (!insideShelter(h, camera)) {
              for (const w of h.walls) {
                if (
                  intersects(
                    {
                      ...w,
                      kind: "lintel",
                      top: h.height,
                      thickness: h.height,
                      slope: 0,
                    },
                    focus,
                    eye,
                    0.02,
                  )
                ) {
                  const id = w.d > w.w ? (w.x > 0 ? 1 : 2) : w.z > 0 ? 3 : 4;
                  mask |= 1 << id;
                }
              }
            }
            if (h.loft) {
              mask |= cutLoft(h.loft, p, eye);
              if (mask & (1 << landingSection)) hiddenLanding = h;
            }
          }
        }
        lodge.windows.visible = level > 0 && !(mask & 0x1e);
        lodge.cut(mask, level);
      }
      return hiddenLanding;
    },
  };
}
