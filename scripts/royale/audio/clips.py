"""Render the lossless 48 kHz effects bank and sample-accurate cue sheet."""

import subprocess
import sys
import tempfile
from hashlib import sha256
from io import BytesIO
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal

ROOT = Path(__file__).resolve().parents[3]
SR = 48000
TAU = np.pi * 2
RNG = np.random.default_rng(90731)
# Skipping these takes during synthesis would shift the random sequence and later samples.
MASTER_ONLY = {"plunge"} | {
    f"{surface}{take}" for surface in ("foot", "snow", "splash") for take in range(3)
}
ARCHIVES = {
    "ezwa-water_splash.7z": "6187fa510cb7b5e8c3ac7c79f294ddc0e44d07472758bf6ecf2628a372ae9a26",
    "qubodup-snow_steps_dry_0.7z": "44b2ead054a341bfa80842fdee85d2fc8a2da1ee202daf4ef114ca7a944fd329",
}


def recordings(folder):
    folder.mkdir(exist_ok=True, parents=True)
    # 160/147 rational conversion with a long, linear-phase antialias filter.
    kernel = signal.firwin(10241, 1 / 160, window=("kaiser", 11.7))
    sounds = {}
    for name, digest in ARCHIVES.items():
        dest = folder / name
        url = "https://opengameart.org/sites/default/files/" + name
        if not dest.exists():
            subprocess.run(["curl", "-fsSL", "--retry", "2", url, "-o", str(dest)], check=True)
        if sha256(dest.read_bytes()).hexdigest() != digest:
            raise ValueError(f"{name} changed. Check its source and license before rebuilding.")
        members = subprocess.check_output(["bsdtar", "-tf", str(dest)], text=True).splitlines()
        for file in members:
            if not file.endswith(".flac"):
                continue
            raw = subprocess.check_output(["bsdtar", "-xOf", str(dest), file])
            x, rate = sf.read(BytesIO(raw), always_2d=True)
            assert rate == 44100
            x = signal.resample_poly(x.mean(axis=1), 160, 147, window=kernel)
            # Preserve the water transients but tame syringe hiss before layering.
            x = band(x, 68, 4560 if "water" in file else 14900)
            key = "water" if "water" in file else "snow"
            take = int(Path(file).stem.rsplit("-", 1)[-1])
            sounds[f"{key}{take}"] = x
    return sounds


def time(length):
    return np.arange(round(length * SR)) / SR


def rms(x):
    return np.sqrt(np.mean(x * x))


def peak(x):
    return np.max(np.abs(x))


def unit(x):
    return x / peak(x)


def mix(*events):
    x = np.zeros(max(round(at * SR) + len(data) for at, data in events))
    for at, data in events:
        start = round(at * SR)
        x[start : start + len(data)] += data
    return x


def tail(x, seconds):
    n = min(len(x), round(SR * seconds))
    x[-n:] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 2
    return x


def band(x, lo, hi):
    return signal.sosfilt(signal.butter(3, (lo, hi), btype="bandpass", fs=SR, output="sos"), x)


def noise(t, lo, hi):
    x = band(RNG.normal(size=len(t)), lo, hi)
    return x / rms(x)


def strike(t, rise, decay):
    return (1 - np.exp(-t / rise)) * np.exp(-t / decay)


def modes(hz, decay, ratios=(1, 1.57, 2.56, 4.49, 6.1), levels=(1, 0.61, 0.32, 0.19, 0.092), attack=0.001):
    """Damped coupled modes. Higher resonances lose energy more rapidly."""
    t = time(decay * 5 + attack * 6)
    x = np.zeros_like(t)
    for partial, level in zip(ratios, levels):
        frequency = hz * partial * RNG.uniform(0.9989, 1.0011)
        if frequency >= 16500:
            continue
        x += (
            level
            * np.sin(TAU * frequency * t + RNG.uniform(-0.28, 0.28))
            * strike(t, attack, decay / partial**0.59)
        )
    return unit(x)


def air(length, lo, hi, rise, decay):
    t = time(length)
    return unit(noise(t, lo, hi) * strike(t, rise, decay))


def early(x, level=0.16, spread=0.14):
    """Small, sparse first reflections followed by a diffuse, rolled-off tail."""
    t = time(spread)
    response = RNG.normal(size=len(t)) * np.exp(-6 * t / spread)
    response[t < 0.019] = 0
    response = band(response, 203, 4300)
    response /= np.linalg.norm(response)
    for delay, weight in [(0.0087, 0.82), (0.0131, -0.51), (0.0217, 0.39), (0.0361, -0.23)]:
        response[round(SR * delay)] += weight
    response[0] = 1 / level
    return signal.fftconvolve(x, response * level)


def contact(size=1, decay=0.043):
    """A compliant contact combines initial compression, weight and a yielding surface."""
    t = time(5 * decay)
    dent = np.exp(-t / (decay * 0.39))
    pressure = np.sin(TAU * np.cumsum((91 + 83 * dent) / size) / SR) * strike(t, 0.0022, decay * 0.77)
    body = noise(t, 69 / size, 248 / size) * strike(t, 0.0013, decay)
    edge = noise(t, 301, 1031) * strike(t, 0.0009, decay * 0.38)
    return unit(0.57 * pressure + 0.51 * body + 0.168 * edge)


def grains(length, count, lo, hi, decay=0.002):
    """Asynchronous, damped microfractures in leaves, crust or cloth."""
    x = np.zeros(round(length * SR))
    for _ in range(count):
        at = int(RNG.beta(1.45, 3.8) * len(x))
        freq = np.exp(RNG.uniform(np.log(lo), np.log(hi)))
        d = decay * RNG.uniform(0.32, 1.3)
        t = time(5 * d)[: len(x) - at]
        pulse = np.sin(TAU * freq * t) * strike(t, 0.00018, d)
        x[at : at + len(t)] += pulse * RNG.uniform(0.16, 1.0) ** 2
    return unit(x)


def tap(freq, length):
    return unit(
        mix(
            (0, modes(freq, length)),
            (0.0005, 0.47 * air(length * 2.6, 491, 4493, 0.00034, length * 0.24)),
            (0.003, 0.53 * contact(0.61, length * 0.59)),
        )
    )


def buckle(hz=1245, decay=0.062):
    return modes(hz, decay, (1, 1.012, 1.563, 2.39, 3.92), (1, 0.48, 0.41, 0.26, 0.13), 0.00073)


def gust(length, force):
    """One pressure front passing a listener and a slower, airy wake."""
    t = time(length)
    centre = 0.29 * length
    d = (t - centre) / length
    near = np.exp(-(np.abs(d * 6.5) ** 1.62))
    wake = np.exp(-(((d - 0.147) * 3.76) ** 2))
    leading = noise(t, 220 * force, 1031 * force) * np.exp(-(((d + 0.069) * 8) ** 2))
    bottom = noise(t, 72 * force, 308 * force) * near
    return unit(
        0.55 * bottom
        + 0.28 * leading
        + 0.207 * noise(t, 151, 758) * wake
        + 0.061 * noise(t, 1270, 6800) * near
    )


def step(i):
    # Small claw sounds arrive just after the weight lands on the pads.
    size = (0.93, 0.84, 1.05)[i]
    return mix(
        (0, 0.81 * contact(size, 0.024)),
        (0.002, 0.22 * grains(0.076, 93, 460, 4210, 0.00115)),
        (0.004, 0.28 * air(0.108, 490, 3320, 0.0021, 0.021)),
        (0.015, 0.13 * tap(694 + i * 41, 0.007)),
        (0.031, 0.091 * tap(897 - i * 45, 0.006)),
        (0.024, 0.15 * air(0.097, 230, 1820, 0.006, 0.02)),
    )


def crunch(weight):
    return mix(
        (0, 0.56 * tap(315 * weight, 0.014)),
        (0.004, 0.72 * grains(0.067, 84, 396, 3660, 0.00133)),
        (0.014, 0.49 * air(0.093, 870, 4510, 0.00071, 0.018)),
        (0.044, 0.51 * grains(0.081, 53, 458, 3266, 0.00123)),
        (0.051, 0.39 * contact(0.54, 0.022)),
    )


def bubbles(n, width, radius, length=0.011):
    """Air pockets with resonant frequency inversely proportional to bubble radius."""
    x = np.zeros(round((width + 0.14) * SR))
    for _ in range(n):
        pos = round(RNG.beta(1.17, 2.55) * width * SR)
        r = radius * RNG.uniform(0.23, 1.25)
        hz = min(6800, 3260 / r)
        d = length * RNG.uniform(0.47, 1.7)
        t = time(5 * d)[: len(x) - pos]
        chirp = hz * t * (1 + 0.045 * t / d)
        x[pos : pos + len(t)] += RNG.random() ** 2 * np.sin(TAU * chirp) * strike(t, 0.00072, d)
    return unit(x)


def mouth(i, recordings):
    # Tiny wet release low in the mix, with a second, quieter bite of dry crumb.
    drips = recordings["water5" if i else "water2"]
    return mix(
        (0, 0.39 * contact(0.725, 0.037)),
        (0.009, 0.48 * crunch(0.823 + 0.144 * i)),
        (0.027, 0.148 * tail(unit(drips[: round(SR * 0.141)]), 0.021)),
        (0.066, 0.24 * air(0.139, 317, 1441, 0.022, 0.03)),
        (0.102 + 0.016 * i, 0.14 * grains(0.074, 83, 488, 3123)),
    )


def action(rec):
    sounds = {}
    sounds["rumble"] = mix(
        (0, gust(0.738, 0.763)),
        (0.017, 0.91 * contact(1.41, 0.148)),
        (0.091, 0.39 * air(0.693, 38, 124, 0.081, 0.197)),
        (0.199, 0.26 * contact(1.13, 0.124)),
        (0.367, 0.17 * contact(1.25, 0.102)),
    )
    sounds["button"] = early(mix((0, tap(449, 0.017)), (0.038, 0.42 * tap(651, 0.01))), 0.078, 0.07)
    sounds["hover"] = mix((0, 0.48 * tap(595, 0.011)), (0.001, 0.42 * air(0.056, 222, 1024, 0.0014, 0.013)))
    sounds["tick"] = early(tap(533, 0.028), 0.137, 0.115)
    sounds["hop"] = early(
        mix(
            (0, 0.79 * step(1)),
            (0.032, 0.48 * step(2)),
            (0.023, 0.438 * gust(0.28, 1.48)),
            (0.082, 0.061 * buckle(1174, 0.047)),
            (0.101, 0.042 * buckle(1589, 0.034)),
        ),
        0.084,
    )
    sounds["dash"] = mix(
        (0, gust(0.391, 1.067)),
        (0.032, 0.15 * grains(0.283, 202, 526, 3182, 0.0014)),
        (0.062, 0.11 * air(0.273, 1169, 5235, 0.021, 0.063)),
    )
    sounds["bonk"] = early(
        mix(
            (0, 0.9 * contact(1.07, 0.062)),
            (0.002, 0.684 * tap(284, 0.043)),
            (0.012, 0.404 * grains(0.11, 72, 177, 2120, 0.0027)),
            (0.041, 0.26 * contact(0.836, 0.046)),
            (0.088, 0.132 * air(0.196, 107, 744, 0.01, 0.044)),
        ),
        0.197,
        0.209,
    )
    sounds["impact"] = early(
        mix(
            (0, contact(1.268, 0.079)),
            (0.003, 0.35 * air(0.142, 523, 2912, 0.0011, 0.024)),
            (0.008, 0.48 * contact(0.86, 0.047)),
            (0.017, 0.23 * grains(0.128, 127, 428, 2300, 0.00181)),
            (0.06, 0.26 * air(0.207, 93, 614, 0.021, 0.055)),
        ),
        0.134,
        0.197,
    )
    sounds["bite"] = early(
        mix(
            (0, 0.364 * gust(0.212, 1.32)),
            (0.051, 0.838 * tap(391, 0.019)),
            (0.054, 0.64 * contact(0.82, 0.034)),
            (0.057, 0.31 * grains(0.067, 43, 703, 3324, 0.0012)),
            (0.066, 0.45 * tap(288, 0.014)),
            (0.093, 0.21 * air(0.175, 332, 1474, 0.014, 0.028)),
        ),
        0.122,
    )
    sounds["yum"] = mix(
        (0, crunch(0.936)),
        (0.074, 0.49 * crunch(1.124)),
        (0.042, 0.23 * unit(rec["water5"])),
        (0.102, 0.22 * contact(0.83, 0.043)),
        (0.124, 0.086 * buckle(966, 0.061)),
    )
    sounds["pop"] = mix(
        (0, 0.63 * contact(0.85, 0.052)),
        (0.004, 0.56 * bubbles(6, 0.031, 7.44, 0.008)),
        (0.029, 0.51 * gust(0.274, 0.938)),
    )
    for i in range(3):
        sounds[f"foot{i}"] = step(i)
        snow = rec[f"snow{(1, 3, 4)[i]}"]
        sounds[f"snow{i}"] = mix((0, unit(snow[: round(0.234 * SR)])), (0.002, 0.44 * contact(0.85, 0.026)))
        water = rec[f"water{(2, 3, 5)[i]}"]
        start = round((0.032, 0.003, 0)[i] * SR)
        sounds[f"splash{i}"] = mix(
            (0, unit(water[start : start + round(0.237 * SR)])), (0.002, 0.39 * contact(0.77, 0.025))
        )
    for i in range(2):
        sounds[f"chomp{i}"] = mouth(i, rec)
    sounds["plunge"] = mix(
        (0, contact(1.25, 0.089)),
        (0.004, 0.84 * unit(rec["water2"])),
        (0.027, 0.83 * unit(rec["water3"])),
        (0.091, 0.62 * bubbles(161, 0.524, 6.81)),
        (0.159, 0.41 * unit(rec["water5"])),
        (0.033, 0.73 * air(0.68, 197, 5050, 0.041, 0.134)),
    )
    return sounds


def tidal(t, lo, hi):
    """Band-limited periodic noise on exact bins. Every band wraps at the loop boundary."""
    bins = np.fft.rfftfreq(len(t), 1 / SR)
    gains = np.exp(
        -0.5 * (np.log(np.maximum(bins, 0.001) / np.sqrt(lo * hi)) / (0.38 * np.log(hi / lo))) ** 2
    )
    gains[(bins < lo * 0.51) | (bins > hi * 1.76)] = 0
    amplitudes = np.fft.rfft(RNG.normal(size=len(t))) * gains
    x = np.fft.irfft(amplitudes, n=len(t))
    return x / rms(x)


def breeze():
    t = time(10.24)
    swell = np.tanh(0.48 * tidal(t, 0.098, 0.37) + 0.107 * tidal(t, 0.4, 1.04))
    leaves = 0.62 + 0.23 * np.tanh(tidal(t, 0.22, 0.68))
    lows = tidal(t, 57, 195)
    middle = tidal(t, 188, 823)
    air = tidal(t, 519, 1970)
    canopy = tidal(t, 2440, 7840)
    x = (
        0.456 * lows * (1 + 0.34 * swell)
        + 0.32 * middle * (1 + 0.43 * swell)
        + 0.164 * air * (1 + 0.39 * swell)
        + 0.066 * canopy * leaves
    )
    # Anchor the cycle on a quiet zero crossing for clean startup in a sprite.
    zeroes = np.flatnonzero(np.diff(np.signbit(x)))
    i = zeroes[np.argmin(abs(x[zeroes]) + abs(x[zeroes + 1]))]
    return np.roll(x, -i - 1)


def songbird(i):
    # Uneven syllables, with amplitude and pitch gently coupled by breath pressure.
    contours = [
        [[1920, 2210, 2340, 2270, 2190], [1810, 1740, 1694, 1685], [1680, 1740, 1734, 1673]],
        [[2380, 2970, 2610, 2302], [2180, 2760, 2381, 2123], [2550, 2180, 1766, 1742]],
        [[1520, 1983, 2015, 2077], [1914, 2292, 1700], [1700, 1942, 1637], [1472, 1991, 1598]],
    ][i]
    lengths = ([0.186, 0.125, 0.11], [0.071, 0.074, 0.123], [0.13, 0.098, 0.092, 0.121])[i]
    events = []
    at = 0
    for j, (dur, curve) in enumerate(zip(lengths, contours)):
        t = time(dur)
        pitch = np.interp(t, np.linspace(0, dur, len(curve)), curve) + noise(t, 24, 106) * 9.1
        phase = TAU * np.cumsum(pitch) / SR
        breath = np.sin(t * np.pi / dur) ** 0.86 * (1 + 0.059 * noise(t, 31, 86))
        chirp = np.sin(phase) + 0.066 * np.sin(phase * 2) + 0.087 * noise(t, 1145, 4020)
        events.append((at, (0.89 - 0.064 * j) * chirp * breath))
        at += dur + RNG.uniform(0.029, 0.086)
    return early(mix(*events), 0.33, 0.344)


def scenery(rec):
    t = time(4.21)
    crest = np.exp(-(((t - 1.48) / 0.7) ** 2))
    wash = np.exp(-(((t - 2.17) / 1.13) ** 2))
    shore = (
        crest * noise(t, 67, 239)
        + 0.6 * wash * noise(t, 186, 1594)
        + (0.22 * wash + 0.13 * crest) * noise(t, 1801, 7501)
    )
    surf = mix(
        (0, unit(shore * np.sin(np.pi * t / 4.21) ** 0.72)),
        (1.087, 0.26 * unit(rec["water1"])),
        (1.181, 0.31 * unit(rec["water6"])),
        (1.267, 0.32 * bubbles(896, 2.47, 5.1, 0.008)),
        (1.448, 0.23 * unit(rec["water3"])),
    )
    return {
        "bird0": songbird(0),
        "bird1": songbird(1),
        "bird2": songbird(2),
        "surf": surf,
        "breeze": breeze(),
    }


def marimba(note, d=0.172):
    hz = 440 * 2 ** ((note - 69) / 12)
    bar = modes(hz, d, (1, 1.006, 3.98, 9.81, 14.29), (1, 0.274, 0.114, 0.044, 0.014), 0.0035)
    mallet = air(0.125, 418, 2170, 0.0016, 0.017)
    return mix((0, 0.168 * mallet), (0.001, bar), (0.001, 0.119 * contact(0.61, 0.022)))


def ping(hz, length=0.154):
    return modes(
        hz, length, (1, 1.003, 2.01, 2.712, 4.089, 5.62), (1, 0.63, 0.156, 0.122, 0.075, 0.033), 0.005
    )


def accents():
    win = early(
        mix(
            (0, 0.31 * contact(0.97, 0.062)),
            (0.012, 0.75 * marimba(62)),
            (0.119, 0.69 * marimba(66)),
            (0.233, 0.65 * marimba(69)),
            (0.346, 0.69 * marimba(71)),
            (0.479, 0.78 * marimba(74, 0.221)),
            (0.485, 0.62 * marimba(57, 0.197)),
            (0.501, 0.48 * marimba(66, 0.174)),
            (0.532, 0.16 * ping(1108, 0.163)),
            (0.641, 0.109 * ping(1478, 0.128)),
            (0.439, 0.24 * air(0.492, 2271, 9760, 0.054, 0.096)),
        ),
        0.22,
        0.294,
    )
    lose = early(
        mix(
            (0, 0.87 * marimba(65, 0.123)),
            (0.159, 0.74 * marimba(62, 0.13)),
            (0.391, 0.716 * marimba(57, 0.236)),
            (0.402, 0.41 * marimba(53, 0.198)),
            (0.442, 0.15 * ping(659, 0.14)),
        ),
        0.259,
        0.335,
    )
    return {
        "winJingle": tail(win[: round(1.48 * SR)], 0.17),
        "loseJingle": tail(lose[: round(1.31 * SR)], 0.17),
        "bell": early(
            mix((0, ping(622, 0.193)), (0.007, 0.23 * buckle(1246, 0.124)), (0, 0.27 * tap(374, 0.022))),
            0.183,
            0.296,
        ),
        "disco": early(
            mix(
                (0, marimba(66, 0.089)), (0.08, 0.75 * marimba(69, 0.082)), (0.169, 0.66 * ping(739, 0.088))
            ),
            0.11,
        ),
        "alert": early(
            mix(
                (0, 0.5 * tap(323, 0.076)),
                (0.01, ping(392, 0.103)),
                (0.259, 0.87 * ping(493, 0.119)),
                (0.265, 0.2 * tap(417, 0.051)),
            ),
            0.146,
        ),
        "orbit": early(
            mix(
                (0, ping(415, 0.216)), (0.187, 0.531 * ping(622, 0.187)), (0.392, 0.183 * ping(834, 0.225))
            ),
            0.299,
            0.414,
        ),
        "chime": early(
            mix(
                (0, ping(788, 0.241)),
                (0.236, 0.581 * ping(1172, 0.244)),
                (0.36, 0.43 * ping(888, 0.217)),
                (0.62, 0.276 * ping(658, 0.193)),
            ),
            0.24,
            0.317,
        ),
    }


def active(x):
    # Gate entire 20 ms frames, keeping the natural dynamics within each hit.
    blocks = x[: len(x) // 960 * 960].reshape(-1, 960)
    power = np.mean(blocks * blocks, axis=1)
    return np.sqrt(power[power > np.max(power) * 10 ** (-18 / 10)].mean())


def db(x):
    return 20 * np.log10(x)


def master(name, x):
    if name != "breeze":
        x = band(x, 39, 16400)
        n = round(0.0009 * SR)
        x[:n] *= np.sin(np.linspace(0, np.pi / 2, n)) ** 2
        tail(x, min(0.043, 0.16 * len(x) / SR))
    quiet = name.startswith(("foot", "bird", "snow", "splash", "hover"))
    target = 10 ** ((-21.5 if name == "breeze" else -20.5 if quiet else -19) / 20)
    # Oversample the limiter. Its soft knee only shapes high peaks.
    hi = signal.resample_poly(x, 4, 1, window=("kaiser", 10))
    gain = target / active(x)
    for _ in range(3):
        loud = hi * gain
        soft = np.maximum(abs(loud) - 0.481, 0)
        limited = np.sign(loud) * (np.minimum(abs(loud), 0.481) + 0.196 * np.tanh(soft / 0.196))
        y = signal.resample_poly(limited, 1, 4, window=("kaiser", 10))
        gain *= target / active(y)
    true_peak = peak(signal.resample_poly(y, 4, 1))
    if true_peak > 0.682:
        y *= 0.682 / true_peak
    # TPDF dither at 24-bit precision.
    return np.rint(y * 2**23 + RNG.random(len(y)) - RNG.random(len(y))).astype(np.int32) << 8


def render_effects(folder):
    rec = recordings(folder)
    sounds = action(rec) | accents() | scenery(rec)
    pieces = []
    offset = 0
    table = [
        "// Generated by scripts/royale/audio/clips.py. Offsets and lengths in seconds.",
        "export const clips = {",
    ]
    pad = np.zeros(round(0.032 * SR), dtype=np.int32)

    for name, x in sounds.items():
        pcm = master(name, x)
        y = pcm.astype(float) / 2**31
        true_peak = db(peak(signal.resample_poly(y, 4, 1)))
        print(
            f"{name:12} {len(y) / SR:6.3f}s   active {db(active(y)):5.1f}   RMS {db(rms(y)):5.1f}   peak {true_peak:5.1f}"
        )
        assert true_peak < -3

        if name not in MASTER_ONLY:
            table.append(f"  {name}: [{round(offset / SR, 8)}, {round(len(pcm) / SR, 8)}],")

        pieces.extend([pcm, pad])
        offset += len(pcm) + len(pad)

    table.append("} as const;\n")

    output = ROOT / "public/royale/audio/effects.flac"
    sheet = ROOT / "src/royale/audio/clips.ts"
    data = np.concatenate(pieces)
    output.parent.mkdir(exist_ok=True, parents=True)
    sheet.parent.mkdir(exist_ok=True, parents=True)
    sf.write(output, data, SR, subtype="PCM_24", compression_level=0.91)
    check, rate = sf.read(output, dtype="int32")
    assert rate == SR and np.array_equal(data, check)
    sheet.write_text("\n".join(table))
    count = len(sounds.keys() - MASTER_ONLY)
    print(f"{count} game effects, {offset} master samples, {output.stat().st_size} bytes")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as work:
        render_effects(Path(sys.argv[1]) if len(sys.argv) > 1 else Path(work))
