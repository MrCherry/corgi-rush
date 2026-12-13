"""Model and groom a Welsh Pembroke in an isolated Blender scene.
Run with blender -b --python scripts/royale/dog/pembroke.py or via Blender MCP.
All design coordinates use Y up, Z forward. The Blender mesh is Z up.
"""

import itertools
import json
import random
import struct
from math import cos, exp, pi, sin, sqrt, tau
from pathlib import Path

import bpy
from mathutils import Euler
from mathutils import Vector as V

base = Path(__file__).resolve().parents[3]
source = base / "assets/royale/dog"
target = base / "public/royale/dog"
rng = random.Random(30509)
rand = rng.uniform
pos, faces, weights, color, look, strand_normal = [], [], [], [], [], {}
rig = {}
zone = ""
sections = []
pinna_uv = {}


def joint(name, point, parent=None):
    rig[name] = V(point), parent


joint("body", (0, 0.52, 0))
joint("hip", (0, 0.52, -0.30), "body")
# The tail is drawn directly in the adult skeleton's contact frame.
tail_y, tail_z, segment = 0.625, -0.729, 0.108
for i in range(7):
    joint(f"tail{i}", (0, tail_y, tail_z - segment * i), f"tail{i - 1}" if i else "hip")
joint("head", (0, 0.87, 0.65), "body")
joint("jaw", (0, 0.743, 0.753), "head")
joint("tongue", (0, 0.658, 0.94), "jaw")
joint("tip", (0, 0.665, 1.008), "tongue")
for s, side in [(1, "L"), (-1, "R")]:
    joint("lip" + side, (0.115 * s, 0.77, 0.898), "head")
    joint("nostril" + side, (0.047 * s, 0.849, 1.075), "head")
    joint("ear" + side, (0.198 * s, 1.033, 0.546), "head")
    joint("tuft" + side, (0.272 * s, 1.205, 0.528), "ear" + side)
    joint("eye" + side, (0.119 * s, 0.929, 0.756), "head")
    joint("brow" + side, (0.16 * s, 0.986, 0.792), "head")
    joint("tooth" + side, (0.126 * s, 0.754, 0.933), "head")
    for f, axis in [(1, "F"), (-1, "B")]:
        k = axis + side
        # Forelimbs bend through the elbow and carpus. On the hind limbs
        # the stifle faces forward and the hock sits behind the ankle.
        joint("leg" + k, (0.201 * s, 0.522, f * 0.475), "body" if f == 1 else "hip")
        joint("bend" + k, (0.22 * s, 0.332, f * 0.34), "leg" + k)
        joint("hock" + k, (0.228 * s, 0.175, f * 0.46 - 0.037), "bend" + k)
        joint("paw" + k, (0.235 * s, 0.099, f * 0.463), "hock" + k)


def sat(x):
    return min(1, max(0, x))


def ramp(a, b, x):
    r = sat((x - a) / (b - a))
    return r * r * (3 - 2 * r)


def mix(a, b, t):
    return a + (b - a) * t


def rgb(code):
    return V(tuple((v / 255.0) ** 2.2 for v in bytes.fromhex(code)))


def scale(c, s):
    return tuple(min(1, v * s) for v in c)


ivory = rgb("fff7ed")
tan = rgb("99542c")
saddle = rgb("7b391e")
honey = rgb("d99555")
black = rgb("180e14")
knit = rgb("bc2635")
fur = (0.91, 0.0, 0.0, 0.0)
satin = (0.72, 0.0, 1.0, 0.0)
wet = (0.16, 0.0, 0.0, 0.0)
shine = (0.12, 0.0, 0.0, 0.73)
tooth = (0.36, 0.0, 0.0, 0.0)
matte = (0.86, 0.0, 0.0, 0.0)


# Auxiliary attributes store perceptual roughness, coat variation mask,
# scarf tint mask, and optical surface (claw, catchlight, pad, eye or nose).
def add(p, w, c, m):
    idx = len(pos)
    pos.append(V(p))
    sections.append(zone)
    weights.append({w: 1} if isinstance(w, str) else w)
    color.append(c)
    look.append(m)
    return idx


def blend(a, b, t):
    return {a: 1 - t, b: t}


def grid(rows, segments, fn, w, c, m=matte, flip=False):
    first = len(pos)
    for i in range(rows):
        for j in range(segments):
            theta = tau * j / segments
            p = fn(i, theta)
            weight = w(*p) if callable(w) else w
            col = c(*p) if callable(c) else c
            surface = m(*p) if callable(m) else m
            add(p, weight, col, surface)
            if i:
                a = first + (i - 1) * segments + j
                b = first + (i - 1) * segments + (j + 1) % segments
                face = (a, b, b + segments, a + segments)
                faces.append(face[::-1] if flip else face)


def egg(center, r, w, c, m=matte, rot=(0, 0, 0), n=14, v=8, deform=None):
    R = Euler(rot).to_matrix()

    def vertex(i, t):
        u = (i / v - 0.5) * (pi - 0.002)
        p = V((r[0] * cos(u) * cos(t), r[1] * sin(u), r[2] * cos(u) * sin(t)))
        return R @ (deform(*p) if deform else p) + V(center)

    grid(v + 1, n, vertex, w, c, m, True)


def loft(rows, w, c, m=matte, n=24, forward=False):
    # Rows are station, width, depth, horizontal shift, vertical/depth shift.
    def vertex(i, t):
        h, a, b, x, z = rows[i]
        if forward:
            return (x + a * cos(t), z + b * sin(t), h)
        return (x + a * cos(t), h, z + b * sin(t))

    grid(len(rows), n, vertex, w, c, m, not forward)


def tube(points, radii, w, c, m=matte, n=6):
    pts = [V(p) for p in points]
    rings = []
    a = None
    for i, point in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        a = d.orthogonal().normalized() if a is None else (a - d * d.dot(a)).normalized()
        b = d.cross(a)
        rings.append((a, b))

    def vertex(i, t):
        a, b = rings[i]
        return pts[i] + (a * cos(t) + b * sin(t)) * radii[i]

    grid(len(points), n, vertex, w, c, m)


def uneven(x, y, z):
    return 0.008 * sin(41 * x + 13 * y + 16 * z) * sin(67 * x - 54 * y + 99 * z) + 0.002 * cos(
        146 * x + 137 * z
    )


def socket(x, y, z):
    return sqrt(((abs(x) - 0.131) / 0.052) ** 2 + ((y - 0.923) / 0.043) ** 2 + max(0, 0.68 - z) ** 2 * 1000)


def coat(x, y, z, area):
    u = abs(x)
    w = uneven(x, y, z)
    if area == "face":
        blaze = (
            0.018
            + 0.054 * ramp(0.969, 0.832, y)
            + 0.009 * ramp(0.935, 1.10, y)
            + 0.047 * ramp(0.86, 1.016, z)
        )
        cheek = (
            0.869
            - 0.046 * ramp(0.115, 0.315, u)
            + 0.018 * ramp(0.70, 0.837, z)
            + 0.009 * sin(14 * x) * ramp(0.81, 0.51, z)
        )
        cream = max(
            ramp(blaze + 0.009, blaze - 0.009, u + 1.5 * w + 0.009 * sin(25 * y) + 0.006 * sin(32 * z))
            * ramp(0.42, 0.70, z),
            ramp(0.01, -0.015, y - cheek + w),
        )
        cocoa = ramp(0.78, 1.10, y)
        cap = ramp(0.95, 1.18, y) * ramp(0.7, 0.47, z)
        base = mix(mix(honey, tan, cocoa), saddle, 0.46 * cap)
        base = mix(base, ivory, 0.27 * exp(-((y - 0.82) ** 2 / 0.0025 + (u - 0.24) ** 2 / 0.012)))
        mask = 0.78 * ramp(0.75, 0.92, y) + 0.22
    elif area == "suit":
        collar = 0.245 - 0.102 * ramp(0.5, 0.84, y) + 0.16 * ramp(0.49, 0.24, y)
        bib = ramp(collar - 0.035, collar + 0.034, z + w + u * 0.026)
        belly = ramp(0.42, 0.34, y + u * 0.146)
        heart = ramp(0.573, 0.52, y + 0.058 * cos(20 * x) + u * 0.28 + w) * ramp(-0.52, -0.67, z)
        cream = max(bib, belly, heart)
        cocoa = ramp(0.49, 0.88, y)
        spinal = ramp(0.182, 0.027, u) * ramp(0.59, 0.82, y)
        base = mix(honey, mix(tan, saddle, 0.47), cocoa)
        base = mix(base, rgb("59230f"), 0.45 * spinal)
        base = mix(base, rgb("ffc27a"), 0.24 * exp(-((y - 0.437) ** 2 / 0.004 + (z + 0.16) ** 2 / 0.14)))
        mask = ramp(0.373, 0.61, y)
    else:
        cream = ramp(0.357, 0.214, y + 2.6 * w + 0.018 * cos(38 * z))
        if z > 0:
            # Front stockings run up into the white ruff.
            cream = max(cream, ramp(0.209, 0.375, z + w * 2 + 0.014 * sin(28 * y)))
        base = mix(honey, tan, ramp(0.47, 0.79, y))
        mask = 0.37 * ramp(0.36, 0.52, y)
    ao = 0.72 + 0.28 * ramp(0.04, 0.77, y)
    ao *= 0.97 + 0.026 * sin(31 * y + 10 * z) * sin(23 * x + 8 * y) + 0.037 * cos(x * 25 - z * 18)
    if area == "face":
        dist = socket(x, y, z)
        shadow = 0.65 * ramp(1.33, 0.73, dist + w * 4)
        brow = exp(-((u - 0.136) ** 2 / 0.0028 + (y - 1.003 + 0.146 * (u - 0.129)) ** 2 / 0.00101)) * ramp(
            0.68, 0.76, z
        )
        base = mix(base, ivory, 0.179 * brow)
        base = mix(base, rgb("402016"), shadow)
        mask *= 1 - brow
        ao *= 1 - 0.37 * shadow
    return mix(base, ivory, cream) * ao, (0.93, mask * (1 - cream), 0, 0)


def palette(area):
    return [lambda x, y, z: coat(x, y, z, area)[0], lambda x, y, z: coat(x, y, z, area)[1]]


def groom(first, density, length, flow, skip=lambda x, y, z: False):
    # Distribute tapered locks by area. Normals follow the underlying skin
    # instead of the card face, so backlighting reads as soft undercoat.
    for face in faces[first:]:
        if len(face) != 4:
            continue
        p, q, r, h = [pos[i] for i in face]
        normal = (r - p).cross(h - q) * 0.5
        count = int(normal.length * 1.53 * density + rng.random())
        normal.normalize()
        for _ in range(count):
            u, v = rng.random(), rng.random()
            t = ((1 - u) * (1 - v), u * (1 - v), u * v, (1 - u) * v)
            point = sum((pos[i] * a for i, a in zip(face, t)), V((0, 0, 0)))
            if skip(*point):
                continue
            root = sum((V(color[i]) * a for i, a in zip(face, t)), V((0, 0, 0)))
            m = sum((V(look[i]) * a for i, a in zip(face, t)), V((0, 0, 0, 0)))
            w = {}
            for i, a in zip(face, t):
                for name, influence in weights[i].items():
                    w[name] = w.get(name, 0) + influence * a
            direction = V(flow(*point)) + V((rand(-0.16, 0.16), rand(-0.115, 0.115), rand(-0.16, 0.16)))
            direction = (direction - normal * normal.dot(direction)).normalized()
            if zone == "tail":
                # Avoid a spray of rigid bristles where the surface folds
                # inward toward the white tip. Long guards follow the spine.
                tuck = ramp(-1.19, -1.444, point.z)
                direction = mix(
                    direction, V((rand(-0.15, 0.15), rand(-0.22, 0.08), -1)), 0.68 * tuck
                ).normalized()
            side = normal.cross(direction)
            guard = rng.random() < 0.14
            size = length * (rand(0.92, 1.4) if guard else rand(0.42, 1.01))
            width = size * (rand(0.009, 0.02) if guard else rand(0.021, 0.055))
            if zone == "tail":
                width *= 0.75
                size *= 1 - 0.35 * tuck
            point -= normal * 0.001
            tip = point + size * (direction + normal * rand(0.094, 0.286))
            root *= rand(0.57, 1.045)
            a = add(point - side * width, w, root, m)
            b = add(point + side * width, w, root, m)
            end = tail_weights(*tip) if zone == "tail" else w
            c = add(tip, end, root * rand(1.14, 1.60), m)
            if zone == "pinna":
                uv = tuple(sum(pinna_uv[j][dim] * fac for j, fac in zip(face, t)) for dim in range(3))
                pinna_uv[a] = pinna_uv[b] = pinna_uv[c] = uv
            faces.append((b, a, c))
            strand_normal[a] = strand_normal[b] = normal.copy()
            strand_normal[c] = (normal + direction * 0.10).normalized()


def body_weights(x, y, z):
    # The skin over the scapula and haunch moves with the upper limb.
    base = (
        blend("body", "hip", ramp(0, -0.41, z))
        if z < 0
        else blend("body", "head", 0.63 * ramp(0.52, 0.94, y) * ramp(0.19, 0.47, z))
    )
    follow = 0.45 * ramp(0.12, 0.28, abs(x)) * ramp(0.61, 0.34, y) * ramp(0.19, 0.38, abs(z))
    if follow > 0:
        base = {joint: w * (1 - follow) for joint, w in base.items()}
        base["leg" + ("F" if z > 0 else "B") + ("L" if x > 0 else "R")] = follow
    return base


# Long oval rib cage with a deep brisket, a gently tucked loin and a level topline.
zone = "torso"
first = len(faces)
stations = [
    (-0.771, 0.005, 0.006, 0.531),
    (-0.761, 0.085, 0.081, 0.526),
    (-0.738, 0.147, 0.147, 0.521),
    (-0.706, 0.191, 0.192, 0.520),
    (-0.661, 0.235, 0.234, 0.520),
    (-0.60, 0.273, 0.266, 0.522),
    (-0.53, 0.298, 0.284, 0.524),
    (-0.455, 0.304, 0.290, 0.525),
    (-0.388, 0.296, 0.285, 0.527),
    (-0.313, 0.277, 0.271, 0.537),
    (-0.25, 0.269, 0.263, 0.544),
    (-0.19, 0.270, 0.265, 0.541),
    (-0.113, 0.277, 0.273, 0.533),
    (-0.04, 0.289, 0.284, 0.522),
    (0.045, 0.303, 0.295, 0.515),
    (0.136, 0.313, 0.309, 0.511),
    (0.218, 0.318, 0.323, 0.514),
    (0.287, 0.32, 0.334, 0.523),
    (0.35, 0.314, 0.345, 0.535),
    (0.407, 0.305, 0.352, 0.552),
    (0.471, 0.288, 0.343, 0.561),
    (0.531, 0.262, 0.315, 0.571),
    (0.588, 0.221, 0.275, 0.581),
    (0.641, 0.164, 0.218, 0.589),
    (0.672, 0.109, 0.154, 0.594),
    (0.693, 0.055, 0.086, 0.601),
    (0.70, 0.005, 0.008, 0.607),
]


def trunk(i, t):
    z, w, h, mid = stations[i]
    x = w * cos(t) * (1 + 0.095 * sin(t))
    y = mid + h * sin(t)
    # Subtle lumbar furrow and the part between the feathered breeches.
    y -= 0.006 * ramp(0.69, 0.80, y) * exp(-((x / 0.06) ** 2))
    z += 0.038 * ramp(-0.55, -0.75, z) * ramp(0.64, 0.38, y) * exp(-((x / 0.077) ** 2))
    return x, y, z


grid(len(stations), 48, trunk, body_weights, *palette("suit"))
groom(
    first,
    4860,
    0.058,
    lambda x, y, z: (
        x,
        -0.46 - ramp(-0.34, -0.7, z) - 0.66 * ramp(0.11, 0.4, z),
        -1 + 1.23 * ramp(0.21, 0.56, z),
    ),
    lambda x, y, z: y < 0.201,
)

# Isolate the brush from the original groom stream. The stockings, brows
# and whiskers keep their exact authored placements when this density changes.
for _ in range(12285):
    rng.random()
coat_state = rng.getstate()
rng.seed(7024)
zone = "tail"


def tail_weights(x, y, z):
    # A quadratic B-spline over adjacent links keeps the skin sliding across
    # the hinge when the tip bends. The buried root belongs to the pelvis.
    distance = (tail_z - z) / segment
    center = int(max(0, distance))
    u = sat(distance - center)
    if distance <= 0:
        return blend("hip", "tail0", 0.5 * ramp(-0.72, 0, distance))
    result = {}
    for j, w in [(center - 1, 0.5 * (1 - u) ** 2), (center, 0.5 + u * (1 - u)), (center + 1, 0.5 * u**2)]:
        key = "hip" if j < 0 else f"tail{min(6, j)}"
        result[key] = result.get(key, 0) + w
    return result


# The top coat is close to the spine. Longer feathering hangs in a soft
# keel underneath, tapering into a white flag with an irregular boundary.
def brush(i, angle):
    u = (i - 4) / 36
    r = 0.062 + 0.031 * sin(pi * sat(u)) + 0.014 * exp(-(((u - 0.12) / 0.135) ** 2))
    r *= 1 - 0.988 * ramp(0.71, 1, u) ** 1.48
    r *= max(0.002, ramp(-0.111, 0.016, u))
    r *= 1 + 0.019 * sin(11 * angle + 4 * u) + 0.011 * cos(17 * angle + 7 * u)
    x, y = cos(angle), sin(angle)
    return (
        x * r * (1 + 0.134 * y),
        tail_y + y * r * (1 - 0.57 * min(0, y) * ramp(0.012, 0.36, u)),
        tail_z - 7 * segment * u,
    )


def brush_coat(x, y, z):
    u = (tail_z - z) / (7 * segment)
    w = uneven(x, y, z)
    fringe = ramp(-0.035, -0.113, y - tail_y + w - 0.3 * abs(x))
    flag = ramp(0.67, 0.79, u + 2.7 * w - 0.38 * (y - tail_y) + 0.023 * sin(61 * x))
    cream = max(0.9 * fringe, flag)
    guard = ramp(-0.073, 0.073, y - tail_y + w)
    shade = mix(rgb("efb475"), rgb("be642b"), guard)
    shade = mix(shade, rgb("893b1e"), 0.42 * guard * ramp(0.1, 0.55, u))
    return mix(shade, ivory, cream) * (0.97 + 5.3 * w), (0.92, (1 - cream) * (0.56 + 0.44 * guard), 0, 0)


first = len(faces)
grid(41, 32, brush, tail_weights, lambda *p: brush_coat(*p)[0], lambda *p: brush_coat(*p)[1], True)
groom(first, 7860, 0.072, lambda x, y, z: (0.32 * x, -0.16 - 0.21 * ramp(0.64, 0.53, y), -1))
groom(first, 5240, 0.100, lambda x, y, z: (-0.46 * x, -0.61, -1), lambda x, y, z: y > tail_y or z > -0.831)
rng.setstate(coat_state)

# Horizontal rings through the sole, the bridge of the paw and the wrist.
# y, half width, heel, widest station, central tip, outer setback, cleft depth.
# All fore/aft distances are relative to the paw joint.
instep = [
    (0.013, 0.001, 0.028, 0.029, 0.030, 0.000, 0.000),
    (0.012, 0.042, -0.019, 0.029, 0.071, 0.000, 0.000),
    (0.011, 0.066, -0.033, 0.034, 0.099, 0.019, 0.003),
    (0.011, 0.078, -0.045, 0.039, 0.121, 0.024, 0.012),
    (0.013, 0.085, -0.053, 0.041, 0.134, 0.026, 0.021),
    (0.018, 0.089, -0.060, 0.044, 0.141, 0.027, 0.025),
    (0.026, 0.092, -0.065, 0.045, 0.144, 0.028, 0.026),
    (0.038, 0.094, -0.070, 0.045, 0.145, 0.028, 0.027),
    (0.052, 0.095, -0.077, 0.043, 0.144, 0.028, 0.024),
    (0.065, 0.094, -0.085, 0.038, 0.139, 0.029, 0.022),
    (0.077, 0.091, -0.091, 0.031, 0.130, 0.030, 0.021),
    (0.087, 0.086, -0.096, 0.020, 0.117, 0.031, 0.021),
    (0.095, 0.082, -0.100, 0.009, 0.100, 0.026, 0.019),
    (0.104, 0.078, -0.103, -0.004, 0.082, 0.020, 0.014),
    (0.115, 0.075, -0.106, -0.017, 0.064, 0.015, 0.007),
    (0.128, 0.073, -0.109, -0.028, 0.052, 0.010, 0.003),
    (0.146, 0.072, -0.114, -0.035, 0.044, 0.000, 0.000),
    (0.163, 0.071, -0.119, -0.041, 0.038, 0.000, 0.000),
]


def foot_section(row, angle, side, front):
    y, width, heel, station, tip, setback, gap = row
    a, b = cos(angle), sin(angle)
    x, z = a, station + (station - heel if b < 0 else tip - station) * b
    occlusion = 0
    # Trace the rounded outside toe, the web, then the two sides of the
    # longer middle digit. The web tapers out over the metacarpals.
    if b > 0 and gap:
        outer = tip - setback
        trace = [
            (1, station, 0),
            (0.995, mix(station, outer, 0.29), 0),
            (0.975, mix(station, outer, 0.55), 0),
            (0.937, mix(station, outer, 0.77), 0),
            (0.88, mix(station, outer, 0.91), 0),
            (0.803, outer - 0.05 * gap, 0),
            (0.72, outer, 0.02),
            (0.62, outer - 0.14 * gap, 0.12),
            (0.55, outer - 0.43 * gap, 0.42),
            (0.505, outer - 0.82 * gap, 1),
            (0.47, outer + 0.08 * gap, 0.49),
            (0.43, tip - 0.41 * gap, 0.16),
            (0.36, tip - 0.10 * gap, 0.06),
            (0.265, tip, 0),
            (0.15, tip - 0.06 * gap, 0.08),
            (0.06, tip - 0.37 * gap, 0.38),
            (0, tip - gap, 1),
        ]
        j = round(angle * 32 / pi)
        u, v, depth = trace[min(j, 32 - j)]
        arc = ramp(0.117, 0.072, y)
        x = mix(a, u if a > 0 else -u, arc)
        z = mix(z, v, arc)
        occlusion = depth * arc * ramp(0.002, 0.022, gap)
    # Hind feet are a little narrower and sweep back into the hock.
    slim = 1 if front else 0.91
    wrist = ramp(0.085, 0.18, y)
    px = side * (0.235 - 0.007 * wrist) + x * width * mix(slim, 1, wrist)
    pz = (0.463 if front else -0.463) + z * mix(slim, 1, wrist)
    return (px, y, pz), occlusion


def pad(paw, x, z, width, depth, turn=0, palm=False):
    # The broad heel pad has three proximal lobes and a shallow distal notch.
    # Roll the sidewalls into a small level contact patch under each toe.
    rings = [
        (0.005, 0.002),
        (0.005, 0.47),
        (0.006, 0.74),
        (0.010, 0.93),
        (0.016, 1),
        (0.024, 0.92),
        (0.031, 0.33),
    ]

    def shape(i, t):
        y, radius = rings[i]
        u, v = cos(t), sin(t)
        if palm:
            u *= 1 - 0.29 * v
            v *= 1 + (-0.08 if v > 0 else 0.12) * cos(6 * t)
        else:
            u *= 1 - 0.14 * v
        dx, dz = width * radius * u, depth * radius * v
        return x + dx * cos(turn) + dz * sin(turn), y, z + dz * cos(turn) - dx * sin(turn)

    def skin(px, y, pz):
        grain = 0.065 * sin(px * 810 + pz * 380) + 0.058 * cos(pz * 536)
        return mix(rgb("54413e"), rgb("281e22"), ramp(0.006, 0.020, y)) * (1 + grain)

    grid(len(rings), 48 if palm else 24, shape, paw, skin, (0.65, 0, 0, 0.375), True)


def claw(paw, x, z, size, drift, tip):
    # Short, curved keratin. Turn the section with the tip so the
    # underside rolls away from the top instead of folding through it.
    nail = [
        (-0.017, 0.045, 0.0080, 0.0090),
        (-0.006, 0.038, 0.0075, 0.0082),
        (0.000, 0.034, 0.0068, 0.0071),
        (0.004, 0.029, 0.0056, 0.0055),
        (0.006, 0.025, 0.0042, 0.0044),
        (0.006, 0.023, 0.0027, 0.0030),
        (0.006, 0.022, 0.0004, 0.0004),
    ]

    def horn(i, t):
        dz, y, w, h = nail[i]
        return (
            x + size * (drift * dz + w * cos(t)),
            y + h * sin(t) * cos(0.22 * i),
            z + size * (dz + h * sin(t) * sin(0.22 * i)),
        )

    def tint(px, y, pz):
        return mix(rgb("c8b7a3"), tip, ramp(0.041, 0.022, y))

    grid(len(nail), 12, horn, paw, tint, (0.32, 0, 0, 0.125))


def sole(k, s, front):
    paw = "paw" + k
    origin = 0.463 if front else -0.463
    size = 1 if front else 0.91
    for side in (-1, 1):
        for outer in (False, True):
            x = s * 0.235 + side * size * (0.064 if outer else 0.023)
            z = origin + size * (0.116 if outer else 0.145)
            pad(
                paw,
                x - side * 0.002,
                z - size * 0.036,
                (0.018 if outer else 0.020) * size,
                0.026 * size,
                side * (0.39 if outer else 0.18),
            )
            drift = side * (0.25 if outer else 0.055)
            tip = rgb("76665b" if side == s else "978474")
            claw(paw, x, z, size, drift, tip)
    pad(paw, s * 0.235, origin + 0.005, 0.053 * size, 0.041 * size, palm=True)


foreleg = [
    (0.181, 0.071, 0.077, 0.227, 0.418),
    (0.217, 0.074, 0.085, 0.225, 0.407),
    (0.259, 0.081, 0.098, 0.222, 0.397),
    (0.302, 0.091, 0.115, 0.218, 0.388),
    (0.345, 0.103, 0.130, 0.21, 0.389),
    (0.392, 0.12, 0.143, 0.203, 0.398),
    (0.443, 0.137, 0.16, 0.191, 0.41),
    (0.494, 0.15, 0.17, 0.179, 0.415),
    (0.547, 0.155, 0.172, 0.17, 0.396),
    (0.59, 0.152, 0.162, 0.164, 0.373),
    (0.636, 0.138, 0.152, 0.158, 0.345),
    (0.684, 0.105, 0.116, 0.147, 0.322),
    (0.731, 0.043, 0.058, 0.134, 0.314),
    (0.746, 0.004, 0.006, 0.12, 0.31),
]
hindleg = [
    (0.202, 0.077, 0.092, 0.225, -0.509),
    (0.232, 0.087, 0.108, 0.223, -0.498),
    (0.266, 0.099, 0.136, 0.218, -0.468),
    (0.302, 0.114, 0.166, 0.212, -0.446),
    (0.34, 0.132, 0.188, 0.204, -0.435),
    (0.38, 0.147, 0.207, 0.194, -0.436),
    (0.425, 0.161, 0.219, 0.183, -0.449),
    (0.48, 0.165, 0.225, 0.174, -0.458),
    (0.532, 0.16, 0.224, 0.17, -0.46),
    (0.58, 0.149, 0.207, 0.166, -0.454),
    (0.63, 0.134, 0.185, 0.16, -0.44),
    (0.681, 0.109, 0.142, 0.149, -0.431),
    (0.723, 0.048, 0.077, 0.134, -0.43),
    (0.743, 0.002, 0.006, 0.119, -0.43),
]


def build_leg(s, f, k):
    def leg_weights(x, y, z):
        if y > 0.396:
            return blend("leg" + k, "body" if f == 1 else "hip", ramp(0.396, 0.611, y))
        if y > 0.252:
            return blend("bend" + k, "leg" + k, ramp(0.252, 0.396, y))
        if y > 0.145:
            return blend("hock" + k, "bend" + k, ramp(0.145, 0.245, y))
        # Keep the forward arch with the toes through wrist flexion.
        bridge = ramp(-0.02, 0.08, z - f * 0.463)
        return blend("paw" + k, "hock" + k, ramp(0.070 + 0.041 * bridge, 0.145, y))

    first = len(faces)
    profile = foreleg if f == 1 else hindleg

    shades = []

    def limb(i, t):
        if i < len(instep):
            point, cleft = foot_section(instep[i], t, s, f == 1)
            shades.append((0.51 + 0.49 * ramp(0.010, 0.051, point[1])) * (1 - 0.45 * cleft))
            return point
        y, a, b, x, z = profile[i - len(instep)]
        return s * x + a * cos(t), y, z + b * sin(t)

    # A continuous skin from the sole through the wrist to the shoulder.
    start = len(pos)
    grid(len(instep) + len(profile), 64, limb, leg_weights, *palette("legs"), True)
    for i, shade in enumerate(shades, start):
        color[i] *= shade

    groom(
        first,
        4130,
        0.051,
        lambda x, y, z: (-0.19 * x, -1, -0.28),
        lambda x, y, z: y < 0.127 or y > 0.61 or abs(x) < 0.108 and y > 0.309,
    )
    if f == -1:
        groom(
            first,
            4570,
            0.081,
            lambda x, y, z: (-0.56 * x, -1, -0.55),
            lambda x, y, z: z > -0.525 or y < 0.241 or y > 0.582 or abs(x) < 0.09,
        )
    groom(
        first,
        19700,
        0.017,
        lambda x, y, z: (1.75 * (x - 0.235 * s), -1, 0.84 * ramp(-0.05, 0.077, z - f * 0.463)),
        lambda x, y, z: y < 0.031 or y > 0.148,
    )
    # A finer fringe follows each digit down over the nail bed.
    groom(
        first,
        31200,
        0.012,
        lambda x, y, z: (0.064 * sin(132 * (x - 0.235 * s)), -1, 0.41),
        lambda x, y, z: y < 0.024 or y > 0.072 or z - f * 0.463 < 0.072,
    )
    sole(k, s, f == 1)


for s, side in [(1, "L"), (-1, "R")]:
    for f, axis in [(1, "F"), (-1, "B")]:
        k = axis + side

        zone = "fore" if f == 1 else "hind"
        build_leg(s, f, k)

# The ruff flows over the shoulders, with the throat following head rotation.
zone = "ruff"
first = len(faces)
neck = [
    (0.387, 0.132, 0.146, 0, 0.47),
    (0.453, 0.186, 0.206, 0, 0.47),
    (0.515, 0.232, 0.247, 0, 0.463),
    (0.581, 0.271, 0.281, 0, 0.457),
    (0.632, 0.294, 0.297, 0, 0.448),
    (0.687, 0.309, 0.304, 0, 0.442),
    (0.741, 0.313, 0.303, 0, 0.439),
    (0.79, 0.306, 0.298, 0, 0.443),
    (0.836, 0.292, 0.29, 0, 0.451),
    (0.881, 0.274, 0.271, 0, 0.469),
    (0.923, 0.255, 0.248, 0, 0.489),
    (0.967, 0.235, 0.218, 0, 0.514),
    (1.013, 0.216, 0.188, 0, 0.537),
    (1.058, 0.188, 0.158, 0, 0.559),
    (1.095, 0.148, 0.118, 0, 0.578),
    (1.125, 0.077, 0.064, 0, 0.591),
    (1.138, 0.005, 0.005, 0, 0.599),
]


def neck_weights(x, y, z):
    return blend("body", "head", ramp(0.605, 1.016, y) * (0.58 + 0.42 * ramp(0.204, 0.53, z)))


loft(
    neck,
    neck_weights,
    lambda x, y, z: (
        mix(ivory, honey, ramp(0.921, 1.014, y + uneven(x, y, z))) * (0.92 + 0.054 * cos(z * 24 + x * 9))
    ),
    fur,
    n=44,
)
groom(
    first,
    5200,
    0.063,
    lambda x, y, z: (
        0.68 * x + 0.21 * sin(23 * y + 19 * x) + 0.13 * cos(37 * z - 17 * x),
        -1,
        -0.59 + 0.81 * ramp(0.44, 0.72, z),
    ),
    lambda x, y, z: y < 0.476,
)
groom(
    first,
    3800,
    0.075,
    lambda x, y, z: (0.46 * x + 0.23 * sin(21 * x + 16 * y), -1, 0.03),
    lambda x, y, z: z < 0.55 or y > 0.753 or y < 0.437,
)

first = len(faces)
zone = "face"
head_start = len(pos)
# The cheek, stop, nasal bridge and upper lips are one continuous surface.
# Each station gives its forward coordinate, width, dorsal plane, height of
# the widest point and the underside at the centre.
cranial = [
    (0.304, 0.002, 0.889, 0.884, 0.876),
    (0.326, 0.109, 0.987, 0.872, 0.753),
    (0.372, 0.196, 1.072, 0.874, 0.693),
    (0.433, 0.264, 1.131, 0.881, 0.653),
    (0.484, 0.301, 1.158, 0.883, 0.631),
    (0.538, 0.302, 1.173, 0.895, 0.624),
    (0.594, 0.301, 1.171, 0.886, 0.621),
    (0.646, 0.293, 1.164, 0.878, 0.627),
    (0.688, 0.273, 1.137, 0.864, 0.643),
    (0.724, 0.248, 1.106, 0.853, 0.663),
    (0.751, 0.225, 1.070, 0.85, 0.681),
    (0.773, 0.207, 1.037, 0.848, 0.699),
    (0.791, 0.184, 1.007, 0.843, 0.717),
    (0.806, 0.167, 0.976, 0.837, 0.729),
    (0.819, 0.157, 0.950, 0.834, 0.742),
    (0.836, 0.149, 0.929, 0.828, 0.744),
    (0.854, 0.142, 0.917, 0.824, 0.734),
    (0.879, 0.135, 0.909, 0.815, 0.712),
    (0.908, 0.129, 0.903, 0.803, 0.696),
    (0.931, 0.126, 0.898, 0.794, 0.689),
    (0.952, 0.124, 0.892, 0.786, 0.686),
    (0.971, 0.122, 0.886, 0.782, 0.685),
    (0.989, 0.118, 0.880, 0.781, 0.689),
    (1.007, 0.111, 0.872, 0.779, 0.694),
    (1.025, 0.098, 0.863, 0.776, 0.697),
    (1.042, 0.086, 0.854, 0.775, 0.703),
    (1.056, 0.068, 0.844, 0.774, 0.709),
    (1.067, 0.046, 0.831, 0.774, 0.717),
    (1.074, 0.030, 0.818, 0.775, 0.729),
    (1.079, 0.016, 0.799, 0.778, 0.751),
    (1.082, 0.002, 0.782, 0.780, 0.777),
]


def interpolate(rows, samples=3):
    """Catmull-Rom sections preserve the lip crease and the planes of the stop."""
    result = []
    for i in range(len(rows) - 1):
        controls = [rows[max(0, min(len(rows) - 1, i + j))] for j in (-1, 0, 1, 2)]
        for step in range(samples):
            t = step / samples
            result.append(
                tuple(
                    b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
                    for a, b, c, d in zip(*controls)
                )
            )
    return [*result, rows[-1]]


def jowl(x, y, z):
    # Blend across the midline, leaving the skin just under the nose
    # attached. Both lips meet the lower jaw together during a sniff.
    base = ramp(0.859, 0.738, y) * ramp(0.759, 0.879, z)
    side = ramp(0.0, 0.087, abs(x))
    centre = ramp(0.769, 0.718, y) * ramp(1.085, 1.029, z)
    lift = base * mix(0.69 * centre, ramp(1.071, 0.988, z), side)
    left = ramp(-0.027, 0.027, x)
    return {"head": 1 - lift, "lipL": lift * left, "lipR": lift * (1 - left)}


stations = interpolate(cranial)


def cranial_ring(i, t):
    z, width, top, level, bottom = stations[i]
    vertical = sin(t)
    cheek = ramp(0.684, 0.804, z) * ramp(0.891, 0.82, z)
    snout = ramp(0.756, 0.851, z)
    # A shallow cheekbone, recessed stop and softly flattened nasal bridge.
    # Roll the lip under the muzzle, with its lowest point off the centreline.
    x = width * cos(t)
    x *= 1 - 0.097 * snout * vertical + 0.013 * cheek * exp(-((vertical + 0.24) ** 2 / 0.105))
    y = level + vertical * (top - level if vertical > 0 else level - bottom)
    if vertical > 0:
        y += 0.016 * snout * vertical * (cos(t) ** 2) * ramp(1.075, 1.009, z)
    else:
        fold = ramp(-0.1, -0.83, vertical) * snout
        x *= 1 + 0.092 * fold
        y -= 0.016 * fold * ramp(0.023, 0.086, abs(x)) * ramp(1.047, 0.985, z)
        y += 0.002 * fold * exp(-((x / 0.015) ** 2))
    x *= 1 - 0.048 * cheek * exp(-((y - 0.914) ** 2 / 0.00245))
    orbit = exp(-(((abs(x) - 0.133) / 0.051) ** 2 + ((y - 0.923) / 0.043) ** 2)) * ramp(0.705, 0.784, z)
    z -= 0.009 * orbit
    z += 0.011 * exp(-(((abs(x) - 0.162) / 0.089) ** 2 + ((y - 0.983) / 0.039) ** 2)) * cheek
    x *= 1 - 0.049 * ramp(0.835, 0.762, y) * cheek
    z -= 0.004 * exp(-((x / 0.006) ** 2)) * ramp(1.04, 1.072, z) * ramp(0.799, 0.758, y)
    return (x, y, z)


# Carry pigment and the rolled wet edge on the actual lip. The inside of
# this surface is also the palate when viewed from below during a bite.
sides = 128
grid(len(stations), sides, cranial_ring, jowl, *palette("face"))
for k in range(head_start, len(pos)):
    x, y, z = pos[k]
    v = -sin(tau * ((k - head_start) % sides) / sides)
    edge = 0.77 + 0.136 * ramp(0.978, 1.05, z)
    cutoff = mix(1, ramp(0.729, 0.706, y), ramp(0.989, 1.056, z))
    lip = ramp(0.795, 0.849, z) * ramp(edge - 0.079, edge + 0.04, v) * cutoff
    shade = ramp(0.761, 0.83, z) * ramp(edge - 0.26, edge + 0.12, v) * mix(1, cutoff, 0.65)
    root = ramp(0.974, 1.058, z) * ramp(0.91, 0.853, y) * ramp(0.724, 0.777, y) * ramp(0.099, 0.042, abs(x))
    seam = exp(-((x / 0.009) ** 2)) * ramp(1.036, 1.069, z) * ramp(0.816, 0.772, y)
    # Fine peppering at the roots and cooler, shorter hairs over the nose.
    grain = 0.079 * sin(323 * x + 201 * z) * cos(173 * y - 241 * z)
    flews = ramp(0.926, 0.986, z) * ramp(0.842, 0.76, y) * ramp(0.696, 0.734, y)
    pepper = 0.80 + 0.16 * sin(581 * y + 231 * z) * cos(347 * x + 591 * z) + 0.055 * sin(414 * z + 99 * x)
    color[k] *= mix(1, pepper, flews)
    color[k] *= 1 + grain
    color[k] *= (1 - 0.62 * shade) * (1 - 0.79 * root) * (1 - 0.74 * seam)
    color[k] = mix(color[k], mix(rgb("392524"), black, ramp(0.72, 0.91, v)), lip)
    look[k] = (0.93 - 0.44 * lip, look[k][1] * (1 - lip), 0, 0)


def flow_face(x, y, z):
    under = ramp(0.948, 0.83, y)
    return (x * 3.34, -0.46 * under + 0.46 * (1 - under), -1)


groom(
    first,
    37100,
    0.017,
    lambda x, y, z: (3.4 * x, -0.51 + 0.23 * sin(19 * x), -0.58),
    lambda x, y, z: z < 0.902 or y < 0.697 or y > 0.853,
)
groom(first, 8500, 0.031, flow_face, lambda x, y, z: socket(x, y, z) < 1.17 or z > 0.81)
groom(first, 15800, 0.016, flow_face, lambda x, y, z: socket(x, y, z) < 1.10 or z < 0.665 or y < 0.722)
groom(
    first,
    11200,
    0.057,
    lambda x, y, z: (0.98 * x, -0.74 - 0.38 * ramp(0.86, 0.64, y), -1.11),
    lambda x, y, z: abs(x) < 0.153 or y > 0.883 or z > 0.78,
)
head_end = len(pos)
for s, side in [(1, "L"), (-1, "R")]:
    zone = "pinna"
    ear = "ear" + side
    first = len(faces)
    # Travelling sections form a cupped pinna with a rolled black-edged rim.
    levels = [
        (0.934, 0.184, 0.023, 0.042),
        (0.966, 0.204, 0.107, 0.078),
        (1.004, 0.225, 0.143, 0.087),
        (1.047, 0.243, 0.168, 0.085),
        (1.091, 0.252, 0.165, 0.074),
        (1.133, 0.261, 0.154, 0.067),
        (1.179, 0.27, 0.138, 0.056),
        (1.224, 0.279, 0.119, 0.046),
        (1.264, 0.287, 0.098, 0.038),
        (1.300, 0.309, 0.081, 0.031),
        (1.329, 0.321, 0.062, 0.026),
        (1.351, 0.329, 0.036, 0.016),
        (1.361, 0.332, 0.002, 0.001),
    ]
    for i, (y, x, a, b) in enumerate(levels):
        for j in range(32):
            t = tau * j / 32
            hollow = ramp(0.985, 1.127, y) * ramp(1.331, 1.23, y) * ramp(0.385, 0.95, sin(t))
            point = (
                x * s + a * cos(t),
                y,
                0.557
                + b * sin(t)
                - s * 0.38 * a * cos(t)
                - 0.082 * hollow
                - 0.128 * (y - 1.1)
                + 0.014
                * exp(-((cos(t) * s + 0.58) ** 2 / 0.033))
                * ramp(0.3, 0.74, sin(t))
                * ramp(1.305, 1.061, y),
            )
            rim = ramp(0.31, 0.83, sin(t))
            pink = ramp(0.53, 0.76, sin(t)) * ramp(1.31, 1.243, y) * ramp(1.025, 1.136, y)
            outer = mix(tan, rgb("752c14"), ramp(1.19, 1.354, y) * 0.88)
            lining = mix(rgb("51251b"), rgb("c47267"), ramp(1.074, 1.25, y))
            col = mix(mix(outer, ivory, rim), lining, pink)
            col *= 0.8 + 0.2 * sin(t) * sin(t) + 0.043 * sin(17 * t + y * 142)
            w = (
                blend("head", ear, ramp(0.952, 1.088, y))
                if y < 1.15
                else blend(ear, "tuft" + side, ramp(1.151, 1.329, y))
            )
            idx = add(point, w, col, (0.91, 0.94 * (1 - rim), 0, 0))
            # Map widths by the stacked anatomical sections of this ear.
            widths = [28, 56, 82, 99, 110, 111, 102, 94, 79, 61, 44, 25, 2]
            centers = [173, 188, 198, 215, 230, 241, 257, 268, 283, 293, 301, 302, 302]
            pinna_uv[idx] = (
                447 + s * centers[i] + cos(t) * widths[i],
                407 - 859 * (y - 0.934),
                ramp(-0.26, 0.28, sin(t)),
            )
            if i:
                b2 = idx + 1 if j < 31 else idx - 31
                faces.append((idx - 32, idx, b2, b2 - 32))
    groom(
        first,
        3700,
        0.034,
        lambda x, y, z, s=s: (0.51 * s, 1, -0.28),
        lambda x, y, z: z > 0.56 and y > 1.089,
    )
    groom(
        first,
        7100,
        0.029,
        lambda x, y, z, s=s: (-0.35 * s, 0.97, 0.62),
        lambda x, y, z: y < 1.049 or z < 0.50,
    )
    # Short flyaway hairs on the rim and curved down at the base of the ear.
    zone = "furnishings"
    for j in range(268):
        i = rng.randrange(3, 10)
        y, x, a, b = levels[i]
        t = rand(0.57, 1.08)
        if j % 2:
            t = pi - t
        start = V(
            (
                x * s + a * cos(t),
                y + rand(-0.013, 0.018),
                0.554 + b * sin(t) - s * 0.38 * a * cos(t) - 0.128 * (y - 1.1) - 0.027,
            )
        )
        w = blend(ear, "tuft" + side, ramp(1.151, 1.329, y))
        length = rand(0.014, 0.064)
        end = start + V((-cos(t) * length, rand(0.002, 0.038), rand(-0.013, 0.009)))
        mid = start.lerp(end, 0.53) + V((0.001, 0.003, 0.004))
        # Pigmented roots and fine, pale tips in the ear fold.
        index = len(pos)
        tube(
            (start, mid, end), (0.00044, 0.00025, 0.00001), w, mix(ivory, honey, rand(0.19, 0.72)), fur, n=3
        )
        for k in range(index, index + 6):
            color[k] = mix(color[k], tan, 0.72 if k < index + 3 else 0.36)
    # Inset eyeball and independently skinned lids share the same orbital frame.
    zone = "eyes"
    eye = "eye" + side
    center = rig[eye][0]
    joint("upper" + side, center, "head")
    joint("lower" + side, center, "head")
    normal = V((0.282 * s, 0.064, 0.956)).normalized()
    right = V((normal.z, 0, -normal.x)).normalized()
    up = normal.cross(right)

    def orbital(a, b, d, center=center, right=right, up=up, normal=normal):
        return center + d * (right * sin(a) + cos(a) * (normal * cos(b) + up * sin(b)))

    count = 80
    for i, radius in enumerate(
        [
            0.0001,
            0.128,
            0.239,
            0.327,
            0.384,
            0.407,
            0.424,
            0.445,
            0.475,
            0.502,
            0.536,
            0.589,
            0.642,
            0.688,
            0.729,
            0.762,
            0.803,
            0.842,
            0.91,
            1.01,
            1.13,
            1.29,
            1.46,
        ]
    ):
        for j in range(count):
            angle = tau * j / count
            ray = right * cos(angle) + up * sin(angle)
            # The iris sits under the upper lid in the shade of the brow.
            # Fibres begin at the pupillary frill and end at a dark limbus.
            shadow = ramp(-0.97, 0.41, sin(angle))
            stroma = mix(rgb("80573c"), rgb("3d281e"), shadow)
            fibres = (
                0.14 * cos(34 * angle + radius * 2.7)
                + 0.094 * sin(19 * angle)
                + 0.078 * cos(11 * angle + sin(7 * radius))
            )
            stroma *= 0.89 + fibres + 0.105 * exp(-(((radius - 0.502) / 0.048) ** 2))
            pupil = rgb("100f11") * (0.68 + 0.26 * shadow)
            dye = mix(pupil, stroma, ramp(0.372, 0.429, radius + 0.007 * sin(19 * angle)))
            dye = mix(dye, rgb("181213"), ramp(0.694, 0.801, radius))
            dye = mix(dye, rgb("2d211b"), ramp(0.904, 1.269, radius))
            depth = 0.0518 + 0.00115 * ramp(0.847, 0.29, radius)
            point = center + depth * (normal * cos(radius) + ray * sin(radius))
            rough = 0.229 + 0.102 * ramp(0.546, 0.931, radius) + 0.024 * shadow
            idx = add(point, eye, dye, (rough, 0, 0, 0.5))
            if i:
                nxt = idx + 1 if j < count - 1 else idx - count + 1
                faces.append((idx - count, idx, nxt, nxt - count))

    # A single soft glint in the tear film stays partially anchored as
    # the iris turns. The wider, moving reflection comes from the environment.
    egg(
        orbital(-0.139, 0.209, 0.05324),
        (0.00273, 0.00166, 0.00056),
        blend("head", eye, 0.31),
        rgb("e4e6e2"),
        (0.367, 0, 0, 0.25),
        rot=(-0.26, 0.33 * s - 0.155, 0.18),
        n=10,
        v=5,
    )

    # The upper margin folds over the lower one in a blink. The amount
    # of travel falls to zero at both canthi, keeping the corners closed.
    def lid(u, d, sign, s=s, right=right, up=up, normal=normal, side=side):
        lateral = u * s
        arch = max(0, 1 - u * u) ** 0.772
        opening = (0.542 - 0.036 * lateral) if sign == 1 else (-0.402 - 0.054 * lateral)
        line = 0.093 * lateral - 0.04 * lateral**2
        inner = ramp(-0.13, -0.914, lateral)
        a = u * (0.87 + 0.34 * ramp(0.024, 0.843, d) - 0.21 * inner)
        b = line + arch * opening + sign * (d if d > 0 else d * arch)
        # Allow for chordal shrinkage from the partial bone rotation.
        common = ramp(0.60, 0.963, abs(u))
        # The two margins share a radius at each corner and turn under,
        # seating the waterline against the globe instead of a cut edge.
        r = mix(0.061 if sign == 1 else 0.0538, 0.0559, common)
        r += 0.00158 * exp(-(((d - 0.38) / 0.263) ** 2)) * arch
        r -= (r - 0.049) * ramp(0.007, -0.048, d)
        r -= 0.015 * ramp(0.54, 1.16, d)
        r -= 0.0017 * ramp(0.89, 1.14, abs(u))
        p = orbital(a, b, r)
        # Feather the fixed outer edge into the eyebrow and cheek planes.
        roll = ramp(0.079, 1.04, d)
        p += roll * (right * (0.031 * u) + up * (0.026 * sign) + normal * 0.013)
        p += normal * common * (0.0028 + 0.005 * inner - 0.032 * ramp(0.033, 0.535, d))
        if sign < 0:
            p += normal * inner * (1 - common) * 0.009 * (1 - ramp(0.01, 0.385, d))
        p -= normal * ramp(0.956, 1.185, abs(u)) * 0.021
        p -= normal * ramp(0.419, 0.963, d) * 0.017
        influence = arch * (0.759 if sign == 1 else 0.953) * (1 - ramp(0.059, 0.819, d))
        return p, blend("head", ("upper" if sign == 1 else "lower") + side, influence)

    for sign in [1, -1]:
        rows = [
            -0.056,
            -0.037,
            -0.016,
            0,
            0.022,
            0.049,
            0.078,
            0.099,
            0.134,
            0.171,
            0.217,
            0.268,
            0.321,
            0.394,
            0.477,
            0.581,
            0.742,
            0.889,
            1.07,
            1.23,
        ]
        across = 54
        for i, distance in enumerate(rows):
            # Keep the moving skin free of the photographed eye. Only
            # sample the fur texture at the fixed periphery of the socket.
            zone = "lids"
            for j in range(across + 1):
                u = (j - across / 2) / 22
                p, weight = lid(u, distance, sign)
                margin = ramp(-0.024, 0.071, distance)
                stipple = 0.014 * sin(29 * u + 3 * distance) + 0.011 * sin(47 * u)
                fade = ramp(0.147, 0.501, distance + stipple + 0.041 * ramp(0.68, 1.12, abs(u)))
                pigment = mix(rgb("281b19"), rgb("191415"), margin)
                pigment = mix(pigment, rgb("5b3829"), ramp(0.068, 0.206, distance))
                # Keep the tear duct continuous with the rolled edge as it
                # moves. Its slight colour change tapers into the wet margin.
                duct = ramp(-0.53, -0.85, u * s) * (1 - ramp(0.035, 0.159, distance))
                pigment = mix(pigment, rgb("442321"), 0.71 * duct)
                fleece, mask = coat(*p, "face")
                fleece = mix(fleece, rgb("c0865b"), 0.71)
                pigment = mix(pigment, fleece, fade)
                rough = 0.579 + 0.091 * margin + 0.173 * fade
                idx = add(p, weight, pigment, (rough, mask[1] * fade, 0, 0))
                # Extend five columns past each corner into the fur. Only
                # the central aperture has an inward-facing waterline.
                if i and j and (distance > 0 or 5 < j <= across - 5):
                    q = idx - across - 1
                    face = (q - 1, q, idx, idx - 1)
                    faces.append(face if sign == 1 else face[::-1])
        zone = "eyes"
        # Short fine hair breaks the silhouette of the lid fold.
        for j in range(220):
            u = rand(-0.76, 0.76)
            d = rand(0.201, 0.702)
            root, w = lid(u, d, sign)
            end, _ = lid(u + s * rand(0.02, 0.165), d + rand(0.012, 0.062), sign)
            end += normal * rand(0.001, 0.0035)
            hue, mask = coat(*root, "face")
            shade = mix(hue, rgb("bc8257"), rand(0.22, 0.67)) * ramp(0.03, 0.424, d)
            a = add(root - right * 0.00029, w, shade, (0.849, mask[1], 0, 0))
            b = add(root + right * 0.00029, w, shade, (0.849, mask[1], 0, 0))
            c = add(end, w, shade * 1.22, (0.849, mask[1], 0, 0))
            faces.append((a, b, c) if sign == 1 else (a, c, b))
            strand_normal[a] = strand_normal[b] = strand_normal[c] = (root - center).normalized()
        if sign > 0:
            # Fine dark lashes turn towards the outer corner.
            for j in range(27):
                u = s * rand(-0.704, 0.91)
                root, w = lid(u, 0.051, sign)
                length = rand(0.0034, 0.0068)
                tip = root + length * (normal * 0.57 + right * (0.38 * s + 0.36 * u) + up * 0.405)
                tube([root, tip], [0.00033, 0.000034], w, rgb("271b16"), (0.713, 0, 0, 0), n=3)
    # The brow moves the surrounding coat as a subtle fold.
    brow = "brow" + side
    for i in range(head_start, head_end):
        x, y, z = pos[i]
        if x * s > 0 and z > 0.67 and 0.95 < y < 1.09:
            influence = (
                0.65
                * exp(-((x * s - 0.135) ** 2 / 0.006 + (y - 0.993) ** 2 / 0.00094))
                * ramp(0.68, 0.77, z)
            )
            weights[i] = blend("head", brow, influence)
zone = "mouth"
# From the hinge to the symphysis. The last three heights describe the
# lip ridge, line of maximum width and underside of the chin.
mandible = interpolate(
    [
        (0.642, 0.003, 0.685, 0.68, 0.677),
        (0.695, 0.097, 0.724, 0.673, 0.619),
        (0.738, 0.112, 0.736, 0.675, 0.608),
        (0.774, 0.128, 0.744, 0.674, 0.604),
        (0.804, 0.137, 0.728, 0.661, 0.591),
        (0.827, 0.134, 0.698, 0.657, 0.582),
        (0.849, 0.126, 0.686, 0.647, 0.578),
        (0.879, 0.112, 0.664, 0.636, 0.575),
        (0.914, 0.099, 0.651, 0.629, 0.571),
        (0.951, 0.092, 0.641, 0.620, 0.567),
        (0.979, 0.085, 0.636, 0.614, 0.567),
        (1.004, 0.073, 0.63, 0.610, 0.570),
        (1.023, 0.054, 0.627, 0.605, 0.578),
        (1.033, 0.030, 0.618, 0.603, 0.588),
        (1.037, 0.002, 0.605, 0.602, 0.601),
    ]
)


def chin(i, t):
    z, width, top, mid, bottom = mandible[i]
    v = sin(t)
    h = mid + v * (top - mid if v > 0 else mid - bottom)
    # A thin, turned-out lower lip and a shallow trough inside the teeth.
    h -= 0.020 * ramp(0.52, 0.94, v) * ramp(0.725, 0.83, z) * ramp(1.038, 1.005, z)
    cheek = ramp(0.871, 0.766, z)
    return (width * cos(t) * (1 + 0.108 * v - 0.096 * cheek), h + 0.009 * cheek, z)


def hinge(x, y, z):
    return blend("head", "jaw", ramp(0.709, 0.835, z))


first = len(faces)
start = len(pos)
grid(len(mandible), 72, chin, hinge, ivory, fur)
for k in range(start, len(pos)):
    x, y, z = pos[k]
    v = sin(tau * ((k - start) % 72) / 72)
    edge = -0.25 + 0.79 * ramp(0.864, 0.795, z) - 0.28 * ramp(0.98, 1.04, z)
    wetness = ramp(edge - 0.09, edge + 0.086, v)
    fleck = 0.90 + uneven(x, y, z) * 7
    hair = mix(rgb("efdbc2"), rgb("645043"), ramp(edge - 0.62, edge + 0.05, v)) * fleck
    gum = mix(rgb("25191a"), rgb("4c2225"), ramp(0.15, 0.82, v))
    color[k] = mix(hair, gum, wetness) * (0.74 + 0.26 * ramp(0.81, 0.974, z))
    look[k] = (0.93 - 0.47 * wetness, 0, 0, 0)
    corner = ramp(0.858, 0.793, z) * ramp(0.612, 0.689, y)
    color[k] = mix(color[k], rgb("decaaf") * 0.64, corner * (1 - wetness))
    if corner > 0 and wetness < 0.64:
        n = V((x * 7.9, v, 0.35)).normalized()
        target_normal = V((1 if x > 0 else -1, -0.21, 0.29)).normalized()
        strand_normal[k] = mix(n, target_normal, corner * (1 - wetness)).normalized()
groom(
    first,
    12100,
    0.026,
    lambda x, y, z: (1.42 * x, -0.63, -0.98),
    lambda x, y, z: y > 0.61 + 0.068 * ramp(0.853, 0.818, z) or z < 0.75,
)

# Join the upper cheek to the rotating mandible with a skinned buccal
# surface that returns into the throat. Keep the roots of the teeth inside.
for s, side in [(1, "L"), (-1, "R")]:
    first_web = len(faces)
    contour = interpolate(
        [
            (0.737, 0.153, 0.779, 0.097, 0.635),
            (0.773, 0.156, 0.775, 0.126, 0.642),
            (0.798, 0.15, 0.778, 0.133, 0.641),
            (0.818, 0.139, 0.771, 0.134, 0.647),
            (0.833, 0.128, 0.77, 0.126, 0.655),
            (0.850, 0.120, 0.760, 0.115, 0.658),
            (0.872, 0.106, 0.746, 0.098, 0.645),
            (0.900, 0.081, 0.732, 0.078, 0.63),
            (0.927, 0.063, 0.717, 0.058, 0.626),
            (0.946, 0.027, 0.717, 0.023, 0.613),
            (0.949, 0, 0.719, 0, 0.613),
        ],
        samples=6,
    )
    for i, (z, x1, y1, x2, y2) in enumerate(contour):
        for j in range(25):
            t = j / 24
            roundness = sin(pi * t)
            x = mix(x1, x2, t) - 0.012 * roundness * ramp(0.837, 0.898, z) * ramp(0.946, 0.885, z)
            y = mix(y1, y2, t)
            # Pull the fold into a soft crescent and carry upper and lower
            # edges with their respective lip bones.
            corner = 0.842 - 0.025 * roundness + 0.002 * t + 0.011 * (t**4)
            fold = exp(-((z - corner) ** 2 / 0.000090))
            x += (0.001 - 0.004 * fold) * ramp(0.874, 0.819, z)
            x -= 0.025 * (1 - roundness) * ramp(0.894, 0.825, z) + 0.013 * ramp(0.818, 0.765, z)
            depth = z - 0.007 * roundness * ramp(0.88, 0.811, z)
            jaw = ramp(0.028, 0.96, t) * ramp(0.705, 0.837, z)
            upper = (1 - jaw) * ramp(0.795, 0.874, z) * ramp(0.931, 0.865, z)
            w = {"head": 1 - jaw - upper, "jaw": jaw, "lip" + side: upper}
            tissue = mix(rgb("241a17"), rgb("160e13"), ramp(0.819, 0.909, z))
            tissue *= 1 - 0.52 * roundness + 0.053 * cos(4 * pi * t)
            # Outside the mouth the web is covered by the same white fur
            # as the cheek and chin that slide over it when the jaw opens.
            fringe = ramp(corner + 0.006, corner - 0.021, z)
            cheek, _ = coat(s * x, y, depth, "face")
            tissue = mix(tissue, mix(rgb("dec9b2"), cheek, 0.17) * (0.697 + 0.033 * t), fringe)
            k = add((s * x, y, depth), w, tissue, (0.861 + 0.068 * fringe, 0, 0, 0))
            if fringe > 0.013:
                strand_normal[k] = V((s, -0.244 + 0.084 * t, 0.291)).normalized()
            if i and j:
                face = (k - 26, k - 1, k, k - 25)
                faces.append(face if s > 0 else face[::-1])

    groom(first_web, 33400, 0.021, lambda x, y, z: (1.52 * x, -0.39, -0.75), lambda x, y, z: z > 0.808)

    # Stagger the whisker follicles in three rows. Fine, tapered vibrissae
    # curve outward first, then turn down and back along the cheek.
    for i in range(12):
        whisker_row = i // 4
        t = -0.52 + 0.246 * whisker_row + rand(-0.078, 0.078)
        station = 60 + (i % 4) * 5 + (whisker_row % 2) * 2 + rng.choice((-1, 0, 1))
        x, y, z = cranial_ring(station, t)
        x *= s
        span = rand(0.068, 0.152) * (1.0 - 0.063 * (i % 4))
        drop = rand(0.024, 0.058)
        lift = rand(-0.006, 0.029) + (whisker_row - 1) * 0.012
        sweep = rand(0.25, 0.82)
        tone = mix(rgb("776355"), rgb("eddbc2"), rand(0.12, 0.94))
        egg((x, y, z), (0.0013, 0.0012, 0.0016), jowl, mix(tone, ivory, 0.19), n=5, v=4)
        tube(
            [
                (
                    x + s * span * (u - 0.22 * u * u),
                    y + lift * u - drop * u * u,
                    z + span * (0.16 * u - sweep * u * u),
                )
                for u in (0, 0.17, 0.34, 0.51, 0.68, 0.84, 1)
            ],
            [0.00027, 0.00021, 0.00017, 0.00012, 0.00008, 0.00006, 0.00001],
            jowl(x, y, z),
            tone,
            n=3,
        )

    # Fixed gumline behind the movable lip. The teeth stay socketed in
    # the maxilla when the outer skin rolls up in a snarl.
    dental = interpolate(
        [
            (0.838, 0.10, 0.006, 0.761),
            (0.866, 0.099, 0.016, 0.752),
            (0.890, 0.094, 0.017, 0.744),
            (0.912, 0.089, 0.017, 0.737),
            (0.934, 0.081, 0.018, 0.734),
            (0.950, 0.083, 0.017, 0.728),
            (0.975, 0.072, 0.017, 0.726),
            (0.994, 0.055, 0.016, 0.724),
            (1.011, 0.036, 0.014, 0.723),
            (1.018, 0.017, 0.014, 0.722),
            (1.019, -0.002, 0.013, 0.722),
        ]
    )
    tube(
        [(s * x, y, z) for z, x, r, y in dental],
        [r for z, x, r, y in dental],
        "head",
        lambda x, y, z: mix(rgb("502229"), rgb("221417"), ramp(0.7, 0.746, y)),
        (0.53, 0, 0, 0),
        n=14,
    )

    # Maxillary canine, small incisors and premolars under the upper lip.
    loft(
        interpolate(
            [
                (0.689, 0.001, 0.001, 0.081 * s, 0.937),
                (0.694, 0.005, 0.005, 0.081 * s, 0.945),
                (0.704, 0.0105, 0.0105, 0.081 * s, 0.951),
                (0.716, 0.014, 0.016, 0.082 * s, 0.951),
                (0.734, 0.016, 0.017, 0.083 * s, 0.946),
                (0.743, 0.003, 0.004, 0.082 * s, 0.941),
            ]
        ),
        "tooth" + side,
        lambda x, y, z: mix(rgb("d9cdb5"), rgb("b99a72"), ramp(0.677, 0.721, y)),
        tooth,
        n=16,
    )
    for i in range(3):
        egg(
            (s * (0.011 + i * 0.021), 0.712, 1.016 - 0.005 * i * i),
            (0.012, 0.014, 0.009),
            "head",
            rgb("ded2b7"),
            tooth,
            n=10,
            v=6,
        )
        egg(
            (s * (0.089 + i * 0.005), 0.726 + 0.009 * i, 0.914 - 0.020 * i),
            (0.006, 0.013, 0.009),
            "head",
            rgb("b59777"),
            tooth,
            n=9,
            v=5,
        )
    loft(
        [
            (0.604, 0.01, 0.01, 0.067 * s, 0.97),
            (0.614, 0.009, 0.010, 0.067 * s, 0.974),
            (0.623, 0.005, 0.005, 0.069 * s, 0.975),
            (0.628, 0.001, 0.001, 0.072 * s, 0.973),
        ],
        "jaw",
        rgb("d6c6af"),
        tooth,
        n=12,
    )
    for i in range(3):
        egg(
            (s * (0.009 + i * 0.019), 0.606, 0.992 - 0.005 * i * i),
            (0.010, 0.012, 0.008),
            "jaw",
            rgb("d6c3a9"),
            tooth,
            n=8,
            v=5,
        )


# Cut two recessed nares into the nasal planum. Each row runs from the
# aperture over the rolled lip, across the cushion and back to the muzzle.
# Follow the medial wall up and over the alar fold, around its lateral slit,
# then along the floor to the septum. Control points are in thousandths.
zone = "nose"
nasal_profile = [
    ((21, 818, 1101), (18, 818, 1106), (9, 818, 1108), (0, 818, 1106)),
    ((22, 826, 1102), (19, 829, 1106), (10, 833, 1109), (0, 837, 1108)),
    ((26, 832, 1102), (24, 837, 1106), (13, 854, 1108), (0, 853, 1105)),
    ((33, 834, 1102), (32, 841, 1106), (22, 871, 1099), (0, 872, 1093)),
    ((39, 833, 1101), (42, 840, 1105), (35, 882, 1084), (0, 886, 1054)),
    ((44, 830, 1100), (48, 836, 1103), (49, 882, 1072), (0, 861, 1003)),
    ((45, 826, 1099), (51, 830, 1102), (63, 879, 1064), (19, 858, 993)),
    ((44, 821, 1097), (51, 824, 1101), (71, 871, 1064), (38, 846, 996)),
    ((47, 816, 1096), (53, 819, 1100), (77, 860, 1064), (54, 839, 1002)),
    ((54, 814, 1094), (58, 817, 1098), (80, 853, 1063), (63, 828, 1008)),
    ((62, 815, 1090), (66, 819, 1093), (81, 846, 1061), (67, 822, 1018)),
    ((68, 818, 1082), (72, 822, 1084), (81, 842, 1055), (69, 812, 1024)),
    ((71, 823, 1071), (74, 828, 1070), (80, 838, 1045), (68, 804, 1031)),
    ((71, 828, 1060), (74, 831, 1054), (77, 827, 1036), (62, 796, 1033)),
    ((71, 824, 1064), (74, 819, 1062), (76, 813, 1045), (57, 784, 1030)),
    ((68, 816, 1076), (73, 812, 1074), (73, 801, 1055), (47, 771, 1029)),
    ((62, 811, 1085), (67, 806, 1087), (64, 795, 1071), (32, 765, 1031)),
    ((54, 808, 1091), (58, 801, 1092), (48, 788, 1082), (15, 765, 1042)),
    ((44, 806, 1095), (45, 799, 1097), (33, 781, 1084), (0, 764, 1060)),
    ((34, 806, 1097), (32, 799, 1100), (19, 778, 1091), (0, 772, 1082)),
    ((26, 808, 1099), (22, 803, 1103), (9, 789, 1100), (0, 787, 1094)),
    ((22, 812, 1100), (18, 810, 1105), (8, 804, 1105), (0, 805, 1099)),
]


def nasal_curve(a, b, c, d, t):
    # Uniform cubic B-spline. Staying within each control hull keeps the
    # wings from crossing the midline as the nostrils dilate.
    return (
        a * (1 - t) ** 3
        + b * (4 - 6 * t * t + 3 * t**3)
        + c * (1 + 3 * t + 3 * t * t - 3 * t**3)
        + d * t**3
    ) / 6


def rhinarium():
    skin = rgb("302e30")
    grain = random.Random(201)
    seam = {}
    count = len(nasal_profile)
    around = count * 5
    for side, bone in [(1, "nostrilL"), (-1, "nostrilR")]:
        strips = []
        for j in range(around):
            index, step = divmod(j, 5)
            knots = [nasal_profile[(index + k) % count] for k in (-1, 0, 1, 2)]
            lip, roll, pad, root = [nasal_curve(*map(V, col), step / 5) for col in zip(*knots)]
            # The passage recedes inward as well as back. On the outer
            # wall it turns sideways under the projecting wing.
            outward = ramp(45, 73, lip.x)
            wall = lip - V((2 + 13 * outward, 0, 13 - 7 * outward))
            floor = mix(wall, V((33, 818, 1078)), 0.62)
            controls = [floor, floor, wall, lip, roll, pad, root, root]
            strip = []
            for k, divisions in enumerate((1, 2, 4, 8, 10)):
                for h in range(divisions):
                    u = h / divisions
                    p = nasal_curve(*controls[k : k + 4], u)
                    strip.append((p, k + u))
            strip.append((root, 5))
            strips.append(strip)

        inside = add((0.032 * side, 0.818, 1.077), "head", rgb("050406"), matte)
        indices = []
        for j, strip in enumerate(strips):
            row = []
            for p, depth in strip:
                x, y, z = p
                if x < 0.0001 and j in seam:
                    row.append(seam[j])
                    continue
                fade = ramp(1.01, 2.58, depth)
                # The centre furrow widens toward the lower edge. The two
                # mobile alae leave the central septum and lip anchored.
                groove = exp(-((x / 2.95) ** 2)) * ramp(819, 801, y) * ramp(1066, 1091, z)
                shade = (0.055 + fade * (0.61 + 0.38 * ramp(790, 853, y))) * (1 - 0.74 * groove)
                pore = grain.uniform(-1, 1) * ramp(1016, 1069, z) * ramp(2.2, 3.46, depth)
                # Reduce relief as the rings converge on their common seam.
                pore *= 0.19 + 0.81 * ramp(0, 21, x)
                z += 0.49 * pore - 2.8 * groove
                y += 0.38 * pore * ramp(834, 868, y)
                x += 0.26 * pore * ramp(54, 74, x)
                w = ramp(13, 58, x) * ramp(780, 824, y) * ramp(1004, 1057, z)
                point = (side * x / 1000, y / 1000, z / 1000)
                surface = (0.72 - 0.33 * fade, 0, 0, 0.75)
                v = add(point, blend("head", bone, w), skin * shade * (1 + 0.43 * pore), surface)
                row.append(v)
                if x < 0.0001:
                    seam[j] = v
            indices.append(row)
        for j, a in enumerate(indices):
            b = indices[(j + 1) % around]
            for i in range(len(a)):
                face = (inside, b[i], a[i]) if not i else (a[i - 1], b[i - 1], b[i], a[i])
                faces.append(face if side > 0 else face[::-1])


rhinarium()
# The philtrum sits between the whisker pads and meets the black upper lip.
tube(
    [
        (0, 0.793, 1.093),
        (0, 0.777, 1.084),
        (0, 0.760, 1.079),
        (0, 0.744, 1.074),
        (0, 0.734, 1.069),
        (0, 0.724, 1.064),
    ],
    [0.002, 0.0023, 0.002, 0.0019, 0.0016, 0.0014],
    "head",
    rgb("1b1515"),
    (0.62, 0, 0, 0),
    n=8,
)


zone = "mouth"


def tongue_weights(x, y, z):
    # Finish the first transition near the fulcrum. A late transition
    # would buckle the root when the dog retracts its tongue to bite.
    if z < 0.977:
        return blend("jaw", "tongue", ramp(0.887, 0.967, z))
    return blend("tongue", "tip", ramp(0.977, 1.072, z))


def sculpt_tongue():
    rings, sides = 38, 48
    throat, rose, blush = rgb("712333"), rgb("b4495a"), rgb("e57986")
    for i in range(rings + 1):
        z = mix(0.862, 1.136, (1 - cos(pi * i / rings)) / 2)
        # Keep the tongue narrow between the canines. Beyond the lips
        # the blade broadens, turns down and curls back at the rim.
        free = ramp(0.984, 1.075, z)
        cap = sqrt(1 - sat((0.914 - z) / 0.052) ** 2 - sat((z - 1.093) / 0.043) ** 2)
        radius = cap * mix(0.059, 0.062, free)
        thick = cap**0.72 * (0.032 - 0.013 * ramp(0.932, 1.002, z) - 0.0062 * free)
        # Seat the muscular root in the trough behind the lower incisors.
        seat = sat((z - 0.862) / 0.09)
        lift = sat((z - 0.952) / 0.054)
        bend = sat((z - 1.006) / 0.151)
        curl = sat((z - 1.105) / 0.031)
        y = 0.679 - 0.029 * ramp(0, 1, seat) + 0.006 * ramp(0, 1, lift)
        y += 0.005 * ramp(0, 1, curl) - 0.098 * ramp(0, 1, bend)
        # Shift the section along the curve normal to retain its thickness.
        slope = 6 * (
            0.027 / 0.09 * seat * (1 - seat)
            - 0.006 / 0.054 * lift * (1 - lift)
            + 0.088 / 0.151 * bend * (1 - bend)
            - 0.005 / 0.031 * curl * (1 - curl)
        )
        normal = 1 / sqrt(1 + slope * slope)
        tint = mix(mix(throat, rose, ramp(0.936, 1.031, z)), blush, ramp(0.99, 1.127, z))
        center = 0.007 * free + 0.0014 * sin(38 * z) * cap
        if i == 0:
            start = add((center, y, z), "jaw", throat, (0.36, 0, 0, 0))
            continue
        if i == rings:
            row = len(pos) - sides
            end = add((center, y, z), "tip", blush, (0.432, 0, 0, 0))
            for j in range(sides):
                faces.append((end, row + j, row + (j + 1) % sides))
            break
        row = len(pos)
        for j in range(sides):
            # Put more vertices around the median sulcus.
            t = tau * j / sides
            t += 0.239 * sin(2 * t)
            u, v = cos(t), sin(t)
            dx = radius * u * (1 + 0.019 * sin(104 * z + 2.8 * u) * free)
            x = dx + center
            dorsal = ramp(0.06, 0.73, v)
            seam = dx + 0.0016 * sin(71 * z)
            groove = dorsal * exp(-((seam / 0.0092) ** 2)) * ramp(1.136, 1.107, z)
            rim = ramp(0.63, 1, abs(u)) * cap
            fold = sin(153 * z + 24 * dx + 0.7 * sin(59 * z)) * rim
            grain = sin(481 * dx + 98 * z) * cos(345 * z - 148 * dx)
            d = thick * (v * (1 + 0.23 * u * u) - 0.49 * groove)
            d -= 0.012 * cap * ramp(0, -0.89, v) * ramp(0.995, 0.958, z)
            d += free * (dx * 0.096 + 0.0047 * rim + 0.0018 * fold)
            ridge = exp(-(((abs(dx) - 0.044 + 0.003 * sin(75 * z)) / 0.011) ** 2))
            d += dorsal * cap * (0.00038 * grain - 0.0019 * ridge)
            p = (x, y + normal * d, z + slope * normal * d)
            # Pale moist margins, a darker underside and interrupted
            # pigmentation along the folds share one continuous surface.
            c = mix(tint, rose, 0.49 * ramp(-0.2, -0.88, v))
            c = mix(c, blush, 0.19 * rim * free)
            c *= 0.96 + 0.078 * grain + 0.065 * fold - 0.265 * groove - 0.087 * ridge
            roughness = 0.36 + 0.097 * (1 - free) - 0.097 * rim - 0.017 * groove + 0.047 * grain
            add(p, tongue_weights(*p), c, (roughness, 0, 0, 0))
            a, b = row + j, row + (j + 1) % sides
            if i == 1:
                faces.append((start, b, a))
            else:
                faces.append((a - sides, b - sides, b, a))


sculpt_tongue()


# Adult Pembroke proportions. Taper gently through the stop, flatten the
# crown, lift the skull clear of the withers and preserve the muzzle reach.
def skull(p):
    x, y, z = p
    width = 0.823 - 0.018 * ramp(0.836, 1.03, z) + 0.061 * ramp(0.99, 1.259, y)
    width -= 0.020 * ramp(0.824, 0.99, y) * ramp(1.151, 1.044, y)
    width -= 0.105 * ramp(0.927, 0.643, y) * ramp(0.876, 0.72, z)
    nasal = ramp(0.819, 1.067, z)
    return V(
        (
            x * width,
            1.001
            + (y - 0.87) * 0.837
            + 0.039 * ramp(1.159, 1.359, y)
            - 0.011 * nasal * ramp(0.59, 0.86, y)
            - 0.008 * ramp(1.025, 1.098, z) * ramp(0.74, 0.84, y),
            0.707 + (z - 0.65) * 0.909 - 0.041 * ramp(0.792, 1.033, z),
        )
    )


for i in range(head_start, len(pos)):
    pos[i] = skull(pos[i])
for part, (pivot, parent) in list(rig.items()):
    if part == "head" or parent in ("head", "jaw", "earL", "earR", "tongue"):
        rig[part] = skull(pivot), parent

# The band follows the same elliptical sections as the neck underneath.
# t=0 is the nape, t=pi the sternum. Separate the weave from the skin by
# one undercoat thickness and let a few longer guard hairs overlap the hem.
zone = "collar"
gold = rgb("c08132")
thread = rgb("edc599")


def band(t, f, seam=0):
    point = max(0, 1 - abs(t - pi) / 0.83) ** 1.53
    y = 0.855 + 0.092 * cos(t) - f * (0.055 + 0.068 * point)
    a, b = next((a, b) for a, b in itertools.pairwise(neck) if a[0] <= y <= b[0])
    h = (y - a[0]) / (b[0] - a[0])
    rx, rz, _, center = [mix(v, w, h) for v, w in zip(a[1:], b[1:])]
    piping = 0.0026 * (exp(-(((f - 0.09) / 0.07) ** 2)) + exp(-(((f - 0.91) / 0.07) ** 2)))
    clearance = 0.013 + seam + piping + 0.0016 * sin(t * 13 + f * 4) + 0.003 * point
    return ((rx + clearance) * sin(t), y, center - (rz + clearance) * cos(t))


grid(
    15,
    132,
    lambda i, t: band(t, i / 14),
    neck_weights,
    lambda x, y, z: knit * (0.864 + 0.12 * cos(127 * y + 8 * x + 7 * z)),
    satin,
)
for edge in (0, 1):
    grid(
        5,
        132,
        lambda i, t, edge=edge: band(t, edge + (1 - 2 * edge) * i * 0.002, -0.0036 * i),
        neck_weights,
        knit * 0.68,
        satin,
        flip=bool(edge),
    )
for v in (0.091, 0.909):
    tube([band(tau * i / 132, v, 0.0007) for i in range(133)], [0.0011] * 133, neck_weights, thread, n=4)
# Folded end is stitched onto the side of the band rather than tied in air.
grid(
    9,
    14,
    lambda i, t: band(0.79 + 0.089 * cos(t), i / 8, 0.003 + 0.0027 * sin(t)),
    neck_weights,
    knit,
    satin,
)
for angle in (0.744, 0.836):
    tube([band(angle, i / 8, 0.006) for i in range(9)], [0.0011] * 9, neck_weights, thread, n=4)
# Animate the tag about one attachment. Both halves of the skin transform
# share the same pivot so the ring follows the bib even on a deep bow.
hook = V(band(pi, 0.878, 0.0037))
joint("kerchief", hook, "body")
joint("ribbon", hook, "head")
hang = neck_weights(*hook)
clasp = {"kerchief": hang["body"], "ribbon": hang["head"]}
tube(
    [
        hook
        + V((0.011 * cos(tau * i / 24), -0.015 + 0.016 * sin(tau * i / 24), -0.003 * cos(tau * i / 24)))
        for i in range(25)
    ],
    [0.0024] * 25,
    clasp,
    gold,
    (0.31, 0, 0, 0),
)
egg(hook, (0.006, 0.006, 0.0045), neck_weights, gold, (0.32, 0, 0, 0), n=10, v=6)
tag = hook + V((0, -0.05, -0.002))
egg(tag, (0.026, 0.026, 0.004), clasp, gold, (0.34, 0, 0, 0), n=18)
egg(tag + V((0, 0, 0.0025)), (0.022, 0.022, 0.003), clasp, rgb("573b2c"), (0.43, 0, 0, 0), n=16)
egg(tag + V((0, -0.004, 0.005)), (0.0105, 0.0075, 0.0017), clasp, thread, n=10)
for s in (-1, 1):
    for d in (0.5, 1.5):
        egg(
            tag + V((s * d * 0.008, 0.014 - 0.005 * d, 0.005)),
            (0.003, 0.0037, 0.0014),
            clasp,
            thread,
            n=7,
            v=5,
        )


def texture_coords(i):
    # Two independent projections in bind space. Keep the nose, the open
    # mouth, the cornea and any parts of the studio backdrop out of the fur.
    x, y, z = pos[i]
    region = sections[i]
    u = abs(x)
    a, b = 450, 285
    c, d = 1200, 480
    front = profile = body = 0.0
    if region in ("face", "bridge", "lids"):
        # The eyes and the blaze are registered in front view. Transition to
        # the longitudinal projection outside the orbit and beneath the ear.
        slope = ramp(0.84, 1.037, z)
        a = (
            455
            + x * (973 - 126 * slope + 99 * exp(-(((y - 1.046) / 0.081) ** 2) - ((u - 0.086) / 0.142) ** 2))
            + 7 * slope
        )
        b = 413 - (y - 1.046) * 1010
        b = max(229 + 890 * x * x, min(702, b))
        c = min(1651, max(1048, 1441 + (z - 0.849) * 945))
        d = max(274 + max(0.0, c - 1360) * 0.62, min(679, 424 - (y - 1.046) * 985))
        lateral = ramp(0.17, 0.254, u) * ramp(0.82, 0.655, z)
        lateral = max(lateral, ramp(0.635, 0.51, z))
        fade = ramp(0.386, 0.58, z)
        # Keep front eye pigment off moving parts of the orbital rim.
        orbit = sqrt(((u - 0.102) / 0.042) ** 2 + ((y - 1.046) / 0.032) ** 2)
        if region == "lids":
            fade = ramp(0.568, 0.9, look[i][0]) * 0.67
            b += (1 if b >= 413 else -1) * max(0, 40 - abs(b - 413)) * 0.89
        else:
            fade *= mix(0.47, 1.0, ramp(0.73, 1.20, orbit))
        # The photograph ends at the stop. Use the actual white undercoat
        # on the bridge rather than stretching one scanline over the snout.
        fade *= 1 - 0.73 * ramp(0.864, 0.999, z)
        fade *= mix(1, ramp(0.755, 0.894, y), ramp(0.783, 0.888, z))
        fade *= ramp(0.86, 0.92, look[i][0]) if region == "face" else 1
        if region == "face":
            fade *= mix(0.48, 1.0, ramp(0.90, 1.48, orbit))
            fade *= 1 - 0.28 * ramp(0.99, 0.919, y) * ramp(0.09, 0.181, u)
        if region == "face":
            fade *= 1 - 0.81 * ramp(0.68, 0.53, z) * ramp(0.99, 0.878, y)
        if z < 0.73 and y > 1.035:
            fade *= 1 - ramp(1.05, 1.239, y) * ramp(0.73, 0.515, z)
        front = 0.92 * fade * (1 - lateral)
        profile = 0.95 * fade * lateral
    elif region == "pinna":
        # The ear has its own unrolled coordinates. The outer pinna has
        # chestnut guard hairs while the cupped inner face has pale fringes.
        a, b, inside = pinna_uv[i]
        c = 1028 + u * 234 + 19 * sin(15 * y + 3 * x)
        d = 398 + (1.29 - y) * 452 + 58 * u + 16 * sin(18 * x + 2 * y)
        front = 0.76 * inside
        profile = 0.42 * (1 - inside)
    elif region in ("torso", "fore", "hind", "tail", "ruff") and look[i][0] > 0.87:
        c = 690 + z * 843
        d = 936 - y * 655
        if region == "torso":
            # Use a transverse curve over the back to avoid a mirror seam.
            c = 687 + z * 777 + 18 * sin(9 * x + 7 * z)
            d = 929 - y * 658 + 178 * x * x + 22 * x
            d = max(
                402 + 39 * ramp(-0.244, 0.258, x) + 9 * sin(c * 0.012), min(674 + 62 * ramp(480, 829, c), d)
            )
            d += 12 * sin(14 * x + 6 * z) + 34 * x
            c += 152 * x * ramp(0.62, 0.81, y)
            c = min(1301, max(168, c))
            rear = ramp(-0.53, -0.695, z)
            chest = ramp(0.422, 0.633, z)
            c = mix(c, 162 + u * 380, rear)
            d = mix(d, 477 + (0.641 - y) * 469 + 136 * u, rear)
            a = 450 + x * 878 - 23 * sin(12 * y + 6 * x)
            b = 697 + (0.61 - y) * 345
            front = 0.76 * chest
            body = 0.9 * (1 - chest) * (1 - 0.39 * rear)
        elif region == "tail":
            # Sample coat grain along the brush and return to the vertex
            # colours through the cream feathering and the white tip.
            c = 192 + (tail_z - z) * 801
            d = 452 + (tail_y - y) * 470 + 122 * x * x
            body = 0.56 * ramp(0.538, 0.625, y) * ramp(-1.311, -1.161, z)
        elif region in ("fore", "hind"):
            f = region == "fore"
            c = (1110 if f else 235) + (z - (0.47 if f else -0.46)) * 598
            c = mix(c, (1118 if f else 215) + (z - (0.47 if f else -0.46)) * 375, ramp(0.385, 0.165, y))
            c += 58 * (u - 0.2)
            d = 921 - y * 627 + 18 * sin(22 * z + 9 * y) + 13 * sin(21 * x - 7 * y)
            body = (0.94 if f else 0.83) * ramp(0.096, 0.205, y) * (1 - 0.77 * ramp(0.47, 0.586, z))
        else:
            a = 454 + x * 972 - 14 * sin(y * 12 + x * 11)
            b = 690 + (0.817 - y) * 368 + 10 * sin(16 * x + 4 * y)
            c = 984 + (z - 0.15) * 711 + 183 * (u - 0.14) + 18 * sin(y * 19 - z * 18)
            d = max(365 - 0.44 * (c - 1060), 927 - y * 590)
            front = 0.92 * ramp(0.463, 0.712, z)
            body = 0.9 * (1 - front) * ramp(1.085, 0.887, y)
        a = min(715, max(166, a))
        b = min(868, max(668, b))
        c = min(1348, max(151, c))
        d = min(891, max(345, d))
    w, h = (1644, 957) if body > 0 or region in ("torso", "tail", "fore", "hind", "ruff") else (1774, 887)
    return (
        (sat(a / 1774), sat(1 - b / 887), sat(c / w), sat(1 - d / h)),
        (sat(front), sat(profile), sat(body), 0.0 if region == "collar" else 1.0),
    )


mapping, coverage = zip(*(texture_coords(i) for i in range(len(pos))))


# Set the adult height and back length after unwrapping. Keep the carpi
# and paws in their measured contact frame. The Rapier torso pivot stays
# at the runner centre of mass, independent of the rib cage outline.
def proportion(point, region):
    x, y, z = point
    if region in ("face", "mouth", "eyes", "lids", "pinna", "nose", "furnishings"):
        return V((x * 0.986, 0.957 + (y - 1.001) * 0.929, 0.767 + (z - 0.707) * 0.92))
    if region in ("ruff", "collar"):
        return V((x * 0.949, y - 0.055, 0.508 + (z - 0.45) * 0.998))
    if region in ("fore", "hind"):
        shoulder = ramp(0.105, 0.47, y)
        return V(
            (
                x * (1 - 0.056 * shoulder),
                y - 0.047 * shoulder,
                z + 0.059 * shoulder * (1 if region == "fore" else -1),
            )
        )
    if region == "tail":
        return V(point)
    # Flat topline with a slight tuck behind the ribcage.
    return V((x * 0.949, y - 0.058 + 0.014 * ramp(0.69, 0.48, y), z * 1.12))


for i, section in enumerate(sections):
    pos[i] = proportion(pos[i], section)
for name, (pivot, parent) in list(rig.items()):
    if name == "body":
        continue
    section = "face"
    if name.startswith("tail"):
        section = "tail"
    if name in ("kerchief", "ribbon"):
        section = "collar"
    if name == "hip":
        section = "torso"
    if name.startswith(("paw", "leg", "bend", "hock")):
        section = "fore" if name[-2] == "F" else "hind"
    rig[name] = proportion(pivot, section), parent


def zup(p):
    return p[0], -p[2], p[1]


def yup(p):
    return p[0], p[2], -p[1]


def binary_model(mesh):
    """Emit a single indexed primitive. Retain the groom's custom normals
    without splitting vertices and pack custom masks into normalized bytes.
    """
    binary = bytearray()
    accessors = []
    views = []

    def stream(items, fmt, typ, component, normalized=False, bounds=False):
        items = list(items)
        offset = len(binary)
        pack = struct.Struct("<" + fmt).pack
        for item in items:
            binary.extend(pack(*item))
        views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(binary) - offset})
        while len(binary) % 4:
            binary.append(0)
        a = {"bufferView": len(views) - 1, "componentType": component, "count": len(items), "type": typ}
        if normalized:
            a["normalized"] = True
        if bounds:
            a["min"] = list(map(min, zip(*items)))
            a["max"] = list(map(max, zip(*items)))
        accessors.append(a)
        return len(accessors) - 1

    names = list(rig)
    nodes = [{"name": "Shortstack", "mesh": 0, "skin": 0}]
    inverses = []
    for name, (origin, parent) in rig.items():
        local = origin - rig[parent][0] if parent else origin
        node = {"name": name, "translation": list(local)}
        children = [names.index(other) + 1 for other, (_, p) in rig.items() if p == name]
        if children:
            node["children"] = children
        nodes.append(node)
        inverses.append((1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -origin.x, -origin.y, -origin.z, 1))
    joints = []
    influences = []
    for w in weights:
        pairs = sorted(((v, names.index(b)) for b, v in w.items()), reverse=True)[:4]
        pairs += [(0, 0)] * (4 - len(pairs))
        joints.append([i for v, i in pairs])
        ws = [round(v * 255) for v, i in pairs]
        ws[0] += 255 - sum(ws)
        influences.append(ws)

    def packed(values):
        return [round(255 * sat(x)) for x in values]

    attr = {
        "POSITION": stream([yup(v.co) for v in mesh.vertices], "3f", "VEC3", 5126, bounds=True),
        "NORMAL": stream(
            [strand_normal.get(i, yup(v.normal)) for i, v in enumerate(mesh.vertices)], "3f", "VEC3", 5126
        ),
        "COLOR_0": stream([packed((*col, 1.0)) for col in color], "4B", "VEC4", 5121, True),
        "_PROJECTION": stream([[round(v * 65535) for v in m] for m in mapping], "4H", "VEC4", 5123, True),
        "_COATMASK": stream([packed(m) for m in coverage], "4B", "VEC4", 5121, True),
        "_LOOK": stream([packed(m) for m in look], "4B", "VEC4", 5121, True),
        "JOINTS_0": stream(joints, "4B", "VEC4", 5121),
        "WEIGHTS_0": stream(influences, "4B", "VEC4", 5121, True),
    }
    indices = stream([(i,) for f in mesh.loop_triangles for i in f.vertices], "I", "SCALAR", 5125)
    skin = {
        "inverseBindMatrices": stream(inverses, "16f", "MAT4", 5126),
        "joints": list(range(1, len(nodes))),
        "skeleton": 1,
    }
    gltf = {
        "asset": {"version": "2.0", "generator": "Blender / Corgi Rush"},
        "scene": 0,
        "scenes": [{"nodes": [0, 1]}],
        "nodes": nodes,
        "meshes": [{"primitives": [{"attributes": attr, "indices": indices, "material": 0}]}],
        "materials": [
            {
                "name": "Coat",
                "doubleSided": True,
                "pbrMetallicRoughness": {"metallicFactor": 0, "roughnessFactor": 0.83},
            }
        ],
        "skins": [skin],
        "accessors": accessors,
        "bufferViews": views,
        "buffers": [{"byteLength": len(binary)}],
    }
    data = json.dumps(gltf, separators=(",", ":")).encode()
    data += b" " * (-len(data) % 4)
    header = struct.pack("<4sIII4s", b"glTF", 2, len(data) + len(binary) + 28, len(data), b"JSON")
    (target / "shortstack.glb").write_bytes(
        header + data + struct.pack("<I4s", len(binary), b"BIN\0") + binary
    )
    print(len(mesh.vertices), "vertices,", len(mesh.loop_triangles), "triangles,", len(nodes) - 1, "joints")


def make_model():
    scene = bpy.data.scenes.new("Shortstack")
    mesh = bpy.data.meshes.new("Pembroke")
    obj = bpy.data.objects.new("Pembroke", mesh)
    scene.collection.objects.link(obj)
    mesh.from_pydata([zup(p) for p in pos], [], faces, shade_flat=False)
    mesh.update()
    mesh.normals_split_custom_set_from_vertices(
        [zup(strand_normal[i]) if i in strand_normal else (0, 0, 0) for i in range(len(pos))]
    )
    binary_model(mesh)
    for name, colors in [("Fleece", color), ("Look", look)]:
        layer = mesh.color_attributes.new(name=name, type="FLOAT_COLOR", domain="POINT")
        layer.data.foreach_set("color", [x for c in colors for x in (tuple(c) + (1,))[:4]])
    mat = bpy.data.materials.new("Fleece")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    surface = next(node for node in nodes if node.type == "BSDF_PRINCIPLED")
    pigment = nodes.new("ShaderNodeVertexColor")
    pigment.layer_name = "Fleece"
    pigment.location = (-800, 520)

    mask = nodes.new("ShaderNodeVertexColor")
    mask.layer_name = "Look"
    mask.location = (-852, 32)
    split = nodes.new("ShaderNodeSeparateColor")
    split.location = (-572, 32)
    mat.node_tree.links.new(mask.outputs[0], split.inputs[0])
    mat.node_tree.links.new(split.outputs[0], surface.inputs["Roughness"])

    # Store a rest-pose groom field, so the undercoat follows the skin.
    def comb(x, y, z, rough):
        if rough < 0.86:
            return x * 350, y * 350, z * 350
        if z < -0.884:
            return (x + 0.005 * sin(z * 31 + y * 22)) * 162, (y - 0.19 * z) * 149, z * 21
        limb = ramp(0.47, 0.28, y)
        crown = ramp(0.735, 0.8, y) * ramp(0.71, 0.91, z)
        along = mix((y - 0.51 * z) * 142, y * 31, limb)
        across = mix((x + 0.009 * sin(18 * z + 8 * x)) * 167, x * 42, crown)
        chest = ramp(0.21, 0.614, z) * ramp(0.93, 0.72, y)
        muzzle = ramp(0.883, 1.02, z)
        face = (x + 0.005 * sin(21 * y + 7 * x) + 0.006 * cos(42 * z + 12 * y)) * 184
        return (
            mix(across, face, muzzle),
            mix(mix(along, y * 41, chest), (y - 0.26 * z) * 163, muzzle),
            z * (29 + 130 * max(limb, chest) + 34 * muzzle),
        )

    coords = mesh.attributes.new("Groom", "FLOAT_VECTOR", "POINT")
    coords.data.foreach_set("vector", [n for p, m in zip(pos, look) for n in comb(*p, m[0])])
    field = nodes.new("ShaderNodeAttribute")
    field.attribute_name = "Groom"
    field.location = (-1420, -290)
    noise = nodes.new("ShaderNodeTexNoise")
    noise.location = (-1190, -290)
    noise.inputs["Scale"].default_value = 1
    noise.inputs["Detail"].default_value = 2.8
    noise.inputs["Roughness"].default_value = 0.59
    links = mat.node_tree.links
    links.new(field.outputs["Vector"], noise.inputs["Vector"])
    highpass = nodes.new("ShaderNodeMapRange")
    highpass.location = (-910, -290)
    highpass.inputs["From Min"].default_value = 0.18
    highpass.inputs["From Max"].default_value = 0.82
    highpass.inputs["To Min"].default_value = 0.59
    highpass.inputs["To Max"].default_value = 1.39
    links.new(noise.outputs["Fac"], highpass.inputs["Value"])
    strength = nodes.new("ShaderNodeMapRange")
    strength.location = (-335, -148)
    strength.inputs["From Min"].default_value = 0.23
    strength.inputs["From Max"].default_value = 0.89
    links.new(split.outputs[0], strength.inputs["Value"])
    blend_node = nodes.new("ShaderNodeMixRGB")
    blend_node.location = (-252, 475)
    blend_node.blend_type = "MULTIPLY"
    links.new(strength.outputs[0], blend_node.inputs[0])
    # Match the in-game projections in the editable material, with both
    # generated fur maps packed into the blend for portability.
    for name, pairs in [
        ("PlaneA", [(u, v, 0) for u, v, _, _ in mapping]),
        ("PlaneB", [(u, v, 0) for _, _, u, v in mapping]),
        ("Coverage", [m[:3] for m in coverage]),
    ]:
        attr = mesh.attributes.new(name=name, type="FLOAT_VECTOR", domain="POINT")
        attr.data.foreach_set("vector", [v for p in pairs for v in p])
    inputs = []
    for idx, name in enumerate(("PlaneA", "PlaneB", "Coverage")):
        attr = nodes.new("ShaderNodeAttribute")
        attr.attribute_name = name
        attr.location = (-2040, 1450 - 285 * idx)
        inputs.append(attr.outputs["Vector"])
    parts = nodes.new("ShaderNodeSeparateXYZ")
    parts.location = (-1850, 820)
    links.new(inputs[2], parts.inputs[0])
    photos = []
    for name in ("ruff", "coat"):
        pic = bpy.data.images.load(str(target / (name + ".png")), check_existing=False)
        pic.pack()
        photos.append(pic)
    tint = pigment.outputs[0]
    for j in range(3):
        sample = nodes.new("ShaderNodeTexImage")
        sample.location = (-1690, 1650 - j * 373)
        sample.image = photos[int(j == 2)]
        links.new(inputs[int(j > 0)], sample.inputs[0])
        layer = nodes.new("ShaderNodeMixRGB")
        layer.location = (-1210 + j * 222, 1482 - j * 212)
        links.new(parts.outputs[j], layer.inputs[0])
        links.new(tint, layer.inputs[1])
        links.new(sample.outputs[0], layer.inputs[2])
        tint = layer.outputs[0]
    grade = nodes.new("ShaderNodeMixRGB")
    grade.blend_type = "MULTIPLY"
    grade.location = (-480, 722)
    grade.inputs[0].default_value = 1
    links.new(tint, grade.inputs[1])
    grade.inputs[2].default_value = (0.83, 0.79, 0.74, 1)
    links.new(grade.outputs[0], blend_node.inputs[1])

    links.new(highpass.outputs[0], blend_node.inputs[2])
    links.new(blend_node.outputs[0], surface.inputs["Base Color"])
    bump = nodes.new("ShaderNodeBump")
    bump.location = (-297, -445)
    bump.inputs["Distance"].default_value = 0.00061
    links.new(strength.outputs[0], bump.inputs["Strength"])
    surface.inputs["Specular IOR Level"].default_value = 0.31
    links.new(noise.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], surface.inputs["Normal"])
    mesh.materials.append(mat)
    if not bpy.app.background:
        # The GLB is complete. Restrict all edit-mode operations needed for
        # the optional native .blend rig to the isolated background process.
        return scene
    armature = bpy.data.armatures.new("Corgi")
    skeleton = bpy.data.objects.new("Corgi", armature)
    scene.collection.objects.link(skeleton)
    view = scene.view_layers[0]
    view.objects.active = skeleton
    with bpy.context.temp_override(scene=scene, view_layer=view, object=skeleton, active_object=skeleton):
        bpy.ops.object.mode_set(mode="EDIT")
        try:
            for name, (origin, parent) in rig.items():
                bone = armature.edit_bones.new(name)
                bone.head = zup(origin)
                end = V((0, 0, -segment)) if name.startswith("tail") else V((0, 0.062, 0))
                bone.tail = zup(origin + end)
                if parent:
                    bone.parent = armature.edit_bones[parent]
        finally:
            bpy.ops.object.mode_set(mode="OBJECT")
    skin = obj.modifiers.new("Skin", "ARMATURE")
    skin.object = skeleton
    groups = {name: obj.vertex_groups.new(name=name) for name in rig}
    for i, w in enumerate(weights):
        for name, value in w.items():
            if value > 0.00001:
                groups[name].add([i], value, "REPLACE")
    # The setup opens in the natural coat option. Disable the mask in
    # Blender to see the same coloured neckwear selectable in the game.
    group = obj.vertex_groups.new(name="Scarf")
    group.add([i for i, name in enumerate(sections) if name == "collar"], 1.0, "REPLACE")
    hide = obj.modifiers.new("Natural coat", "MASK")
    hide.vertex_group = group.name
    hide.invert_vertex_group = True
    if bpy.app.background:
        bpy.context.window.scene = scene
        for scn in list(bpy.data.scenes):
            if scn != scene:
                bpy.data.scenes.remove(scn)
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=str(source / "shortstack.blend"), compress=True)
    return scene


if bpy.app.background:
    scene = make_model()
else:
    # Live MCP runs leave the user's original scene and data intact.
    pools = [
        bpy.data.scenes,
        bpy.data.objects,
        bpy.data.armatures,
        bpy.data.meshes,
        bpy.data.materials,
        bpy.data.images,
    ]
    existing = {item for pool in pools for item in pool}
    try:
        make_model()
    finally:
        bpy.data.batch_remove([item for pool in pools for item in pool if item not in existing])
