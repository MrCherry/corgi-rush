"""Cut individual paw falls, push-offs and breaths from CC0 field recordings."""

import math
import subprocess
import sys
import tempfile
from hashlib import sha256
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal

from clips import ROOT, SR, recordings

# Freesound ID, uploader number and digest of the public HQ Vorbis preview.
TAKES = {
    827320: (71257, "75f41fc17bb5b2b1322cc4cd46932d609d2d3f971cbcafa19b253136b1c6f196"),
    827435: (71257, "db6a50531c21f674348573eb957bc2457409e50959a3e9c2d72725862154ec9e"),
    827436: (71257, "185c98cfb8fdda7de6a968b74b44d803e4f9ecde1870096b165971646ec52cd2"),
    83156: (57789, "dba6cf59fe06635cd6e945ca21c56b160877749b0123559f46a3a8560a7e5f3e"),
    658429: (9616576, "a3bd624a3b36fdf23b0b88bbd885766d0aeb4c9bef196a21743707e494c7298f"),
    461521: (9678908, "9ed930794941e0801a5e230e63cf7fbc9c98529f9701809b548eebeb2413e79c"),
    461524: (9678908, "3a3bed26803e5cbbfe975f792e1d45c72d0f8e2ce712f858261b6fd0209a228b"),
    461522: (9678908, "5181b63c7c3499765d2f71b17111c666989be39b6e2ef048481e72e410943c72"),
    461517: (9678908, "f9623b878b8dc58005302d02e19946f1cddd9dce92b380e893208d55dfa1a5ef"),
    611827: (7493314, "0d672ce9435346b54b88814e07d010c12c6d557b80577cc8a14c19a75d71ed91"),
    841349: (71257, "b583be39be60851610b79f2bbd7007a8bdec32379aa6056b188d9e6b43ff66b1"),
    461520: (9678908, "1414edd3339a77fc5a44cd4aedaaf7e5d87c4b65fc2c4befc44cbdfa23679224"),
}


def sources(cache):
    sounds = recordings(cache)
    for num, (author, digest) in TAKES.items():
        f = cache / f"{num}.ogg"
        if not f.exists():
            url = f"https://cdn.freesound.org/previews/{num // 1000}/{num}_{author}-hq.ogg"
            subprocess.run(["curl", "-fLsS", "--retry", "2", url, "-o", str(f)], check=True)
        if sha256(f.read_bytes()).hexdigest() != digest:
            raise ValueError(f"{num} changed, verify recording and license.")
        x, rate = sf.read(f, always_2d=True)
        factor = math.gcd(rate, SR)
        sounds[num] = signal.resample_poly(x.mean(axis=1), SR // factor, rate // factor)
    return sounds


def level(x):
    return x / np.sqrt(np.mean(x * x))


def cut(src, start, duration, low=95, high=13000, fade=0.003):
    a = round(start * SR)
    x = src[a:a + round(duration * SR)]
    filt = signal.butter(3, [low, high], btype="bandpass", fs=SR, output="sos")
    x = signal.sosfilt(filt, x)
    n = round(fade * SR)
    x[:n] *= np.sin(np.linspace(0, np.pi / 2, n)) ** 2
    n = int(len(x) * 0.39)
    x[-n:] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 2
    return level(x)


def build(src):
    # All times in seconds. Preserve the nail clicks attached to a single
    # pad and remove the next footfall, since the rig supplies the rhythm.
    def slices(key, starts, length, *args):
        return [cut(src[key], t, length, *args) for t in starts]

    grass = slices(827320, [3.342, 3.463, 3.727, 3.837, 4.043, 4.229, 4.421], .112, 95, 10200)
    leaves = slices(83156, [.109, .245, .442, .620, 1.137, 1.346, 2.5, 2.773], .101, 600, 13500)
    dirt = slices(658429, [.097, .365, .694, .997, 1.132, 1.566, 2.151, 2.462], .115, 145, 12200)
    wood = slices(461521, [1.633, 1.811, 1.954, 2.096, 2.244], .119, 90, 11000)
    wood += slices(461524, [.624, 1.032, 1.43, 1.664], .12, 90, 11000)
    stone = slices(461522, [.356, .750, .929, 1.214, 1.766, 1.915], .084, 115, 12400)
    stone += slices(461517, [.636, .813, 1.093, 1.319, 1.484], .082, 115, 12400)
    snow = [cut(src[f"snow{i}"], t, .142, 110, 10800) for i, t in enumerate([0, .009, .004, 0], 1)]
    water = [cut(src[f"water{i}"], t, .147) for i, t in [(2, .032), (3, .003), (5, .028), (6, 0)]]
    # The body of a paw landing survives a floor change. Keep the scrunch
    # and claw transients above it.
    pads = slices(827435, [.724, .959], .117, 84, 470) + slices(827436, [.009, .254, .352], .117, 86, 440)
    def layer(takes, under, gain):
        out = []
        for i, x in enumerate(takes):
            y = under[i % len(under)]
            z = np.zeros(max(len(x), len(y)))
            z[:len(x)] += x
            z[:len(y)] += gain * y
            out.append(level(z))
        return out

    # Render a short sheet-metal resonance offline from real tile contacts.
    metal = []
    for x in stone[:6]:
        ring = sum(signal.lfilter(*signal.iirpeak(hz, 28, fs=SR), x) for hz in [340, 733, 1253, 2240])
        metal.append(level(x + .52 * level(ring)))

    return {
        "grass": layer(grass, leaves, .55),
        "dirt": layer(dirt, pads, .67),
        "stone": layer(stone, pads, .69),
        "wood": layer(wood, pads, .77),
        "metal": layer(metal, pads, .67),
        "snow": layer(snow, pads, .57),
        "water": layer(water, pads, .48),
        "wade": [cut(src[f"water{i}"], t, .392) for i, t in [(2, .03), (3, .007), (6, 0)]],
        "push": slices(827435, [.124, .236], .149, 140, 10300) + slices(827436, [.555, .662], .155),
        "land": slices(827435, [.712, .953], .194, 66, 4200) + slices(827436, [.006, .242], .211, 65, 3800),
        "tag": slices(611827, [3.411, 7.711, 12.654, 16.876, 19.506], .225, 1250, 13000),
        "pant": slices(841349, [.104, .551, 1.016, 1.538], .446, 160, 11200, .029),
        "breath": slices(461520, [2.508, 3.311, 4.256, 5.125], .531, 162, 9600, .032),
    }


def save(groups):
    pieces = []
    sheet = ["// Generated by scripts/royale/audio/paws.py. Start and duration in seconds.", "export const paws = {"]
    offset = 0
    count = 0
    for name, takes in groups.items():
        sheet.append(f"  {name}: [")
        for x in takes:
            # Soft peak control protects sharp claw attacks in overlapping strides.
            y = .78 * np.tanh(x * .15)
            pieces.extend([y, np.zeros(1536)])
            sheet.append(f"    [{offset / SR:.8f}, {len(y) / SR:.8f}],")
            count += 1
            offset += len(y) + 1536
        sheet.append("  ],")
    sheet.append("} as const;")
    dest = ROOT / "public/royale/audio/paws.flac"
    sf.write(dest, np.concatenate(pieces), SR, subtype="PCM_24", compression_level=.91)
    path = ROOT / "src/royale/audio/paws.ts"
    path.write_text("\n".join(sheet) + "\n")
    subprocess.run([ROOT / 'node_modules/.bin/prettier', '--write', path], check=True)
    print(f"{count} takes · {offset / SR:.2f} s · {dest.stat().st_size} bytes")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as work:
        save(build(sources(Path(sys.argv[1] if len(sys.argv) > 1 else work))))
