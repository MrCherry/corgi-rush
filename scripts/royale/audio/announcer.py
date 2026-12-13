"""Master the Royale announcer from Tim Rockk's original PCM takes (CC0)."""

import io
import json
import subprocess
import sys
import tempfile
import wave
import zipfile
from hashlib import sha256
from pathlib import Path

import numpy as np
from scipy import ndimage, signal

ROOT = Path(__file__).resolve().parents[3]
DEST = ROOT / "public/royale/audio/announcer.flac"
TABLE = ROOT / "src/royale/audio/announcer.ts"
ARCHIVE = "all_game_voice_audio_files_0.zip"
URL = "https://opengameart.org/sites/default/files/" + ARCHIVE
DIGEST = "4725aef181208ce95d47d50063f59bce6f4b369e410a2d048d010aeb463c3a78"
SR = 48_000
MS = SR // 1000

# Edit list in the time base of each original WAV. Each piece gives the
# take, in and out points in seconds and an optional pause in milliseconds.
# Preserve words and whole phrases. A repeated call uses separate takes.
EXIT = "G THE RACE IS STARTING IN 3 2 1 GO"
GO = "GC GO HARD OR GO HOME"
PAY = "GC BREAK AND PAY"
NICE = "GC NICE THINGS"
HURT = "GC THATS GOTTA HURT"
TAKES = {
    "getReady": "G GET READY",
    "commencing": "G GAME COMENCING",
    "goHard": GO,
    "go": [(EXIT, 4.65, 5.86)],
    "goGo": [(GO, 1.061, 1.406, 13), (EXIT, 4.716, 5.86)],
    "gottaHurt": HURT,
    "noPain": "GC NO PAIN NO GAIN",
    "breakIt": PAY,
    "ooh": [("GC HE'LL FEEL THAT", 0.05, 0.97)],
    "knockout": "GF KNOCKOUT",
    "takedown": "GF TAKE DOWN",
    "unexpected": "GC I DIDNT SEE THAT HAPPENING",
    "niceTakedown": [(NICE, 2.523, 3.009, 14), ("GF TAKE DOWN", 0.06, 1.31)],
    "extraPower": "G EXTRA POWER",
    "turbo": "G TURBO",
    "useIt": "GC USE IT OR LOSE IT",
    "bonus": [("G BONUS POINTS", 0.05, 0.574)],
    "nice": [(NICE, 2.523, 3.009)],
    "whoa": [(HURT, 0.05, 0.794)],
    "ticking": "G THE CLOCK IS TICKING",
    "finishIt": "GF FINISH IT",
    "theEnd": "GC THIS COULD BE THE END",
    "victory": "GF VICTORY",
    "whoaVictory": [(HURT, 0.037, 0.814, 69), ("G VICTORY", 0.033, 1.28)],
    "gameOver": "G GAME OVER",
    "niceThings": NICE,
    "disappointed": "GC DISSAPOINITING",
}
CALLS = {
    "ready": ["getReady", "commencing", "ticking"],
    "go": ["go", "goGo", "goHard"],
    "hit": ["gottaHurt", "noPain", "breakIt", "ooh"],
    "knockout": ["knockout", "takedown", "unexpected", "niceTakedown"],
    "power": ["extraPower", "turbo", "useIt"],
    "loot": ["bonus", "nice", "extraPower", "whoa"],
    "storm": ["ticking", "getReady", "goHard", "theEnd"],
    "final": ["finishIt", "theEnd", "goHard", "noPain"],
    "win": ["victory", "whoaVictory", "noPain"],
    "lose": ["gameOver", "unexpected", "niceThings", "disappointed"],
}


def db(value):
    return 10 ** (value / 20)


def read(source, title):
    with wave.open(io.BytesIO(source.read(title + ".wav"))) as stream:
        assert stream.getparams()[:3] == (2, 2, 44100)
        data = np.frombuffer(stream.readframes(stream.getnframes()), "<i2")
    return data.reshape(-1, 2).mean(axis=1) / 32768


def assemble(source, spec):
    if isinstance(spec, str):
        return read(source, spec)
    combined = np.zeros(0)
    gap = 0
    ramp = np.sin(np.linspace(0, np.pi / 2, 616)) ** 2
    tail = np.cos(np.linspace(0, np.pi / 2, 1296)) ** 2
    for name, start, stop, *pause in spec:
        part = read(source, name)[round(start * 44100) : round(stop * 44100)]
        part[: len(ramp)] *= ramp
        part[-len(tail) :] *= tail
        onset = len(combined) + gap
        combined = np.pad(combined, (0, len(part) + gap))
        combined[onset:] += part
        gap = round(pause[0] * 44.1) if pause else 0
    return combined


def bell(freq, q, gain):
    """Peaking EQ, preserving the natural pitch and length of the take."""
    w, a = 2 * np.pi * freq / SR, db(gain / 2)
    s, c = np.sin(w) / (2 * q), -2 * np.cos(w)
    return np.array([1 + s * a, c, 1 - s * a, 1 + s / a, c, 1 - s / a]) / (1 + s / a)


def levels(x):
    # Short frames separate pauses from syllables, without giving a louder
    # master to a take which simply has a few extra beats between words.
    frame = MS * 20
    rms = np.sqrt(
        np.mean(np.pad(x, (0, -len(x) % frame)).reshape(-1, frame) ** 2, axis=1)
    )
    return np.sqrt(np.mean(rms[rms > rms.max() * db(-26)] ** 2))


def peak(x):
    return np.max(np.abs(signal.resample_poly(x, 4, 1)))


def master(take):
    x = signal.resample_poly(take, 160, 147, window=("kaiser", 10.5))
    eq = np.vstack(
        (
            signal.butter(2, 66, "highpass", fs=SR, output="sos"),
            bell(345, 0.82, -1.35),
            bell(2950, 0.97, 2.75),
            bell(5900, 1.12, 1.05),
        )
    )
    x = signal.sosfilt(eq, x)
    envelope = np.sqrt(np.maximum(0, ndimage.uniform_filter1d(x * x, 10 * MS)))
    speech = np.flatnonzero(envelope > max(db(-48), envelope.max() * db(-36)))
    left = max(0, speech[0] - 25 * MS)
    right = min(len(x), speech[-1] + 52 * MS)
    x = x[left:right].copy()
    # Very gentle downward expansion only below sibilants and breaths.
    x *= np.interp(envelope[left:right], (db(-62), db(-45)), (0.25, 1))
    x[: 8 * MS] *= np.sin(np.linspace(0, np.pi / 2, 8 * MS)) ** 2
    x[-24 * MS :] *= np.cos(np.linspace(0, np.pi / 2, 24 * MS)) ** 2
    x *= db(-19) / levels(x)
    # Look ahead at plosives. Attenuate locally, without clipping or
    # shrinking an entire sentence because it contains a single loud pop.
    crest = ndimage.maximum_filter1d(np.abs(x), 11 * MS)
    gain = np.minimum(1, db(-3.65) / np.maximum(crest, 1e-8))
    x *= ndimage.uniform_filter1d(gain, 8 * MS)
    x *= min(db(-19) / levels(x), db(-3.15) / peak(x))
    return np.pad(x, (7 * MS, 13 * MS + (-len(x) % MS)))


def render(folder, work):
    archive = folder / ARCHIVE
    if not archive.exists():
        subprocess.run(
            ["curl", "-fsSL", "--retry", "2", URL, "-o", str(archive)], check=True
        )
    if sha256(archive.read_bytes()).hexdigest() != DIGEST:
        raise ValueError(
            f"{ARCHIVE} changed. Verify its contents and license before using it."
        )
    assert set(TAKES) == {key for group in CALLS.values() for key in group}
    samples = []
    table = [
        "// Generated by scripts/royale/audio/announcer.py. Offsets and lengths in seconds.",
        "export const lines = {",
    ]
    offset = 0
    with zipfile.ZipFile(archive) as source:
        for key, spec in TAKES.items():
            voice = master(assemble(source, spec))
            pcm = np.rint(voice * 32767).astype("<i2")
            x = pcm.astype(float) / 32768
            rms, top = 20 * np.log10([levels(x), peak(x)])
            print(
                f"{key:16} {len(x) / SR:5.3f}s  RMS {rms:6.2f} dBFS  peak {top:5.2f} dBTP"
            )
            assert -20 < rms < -18 and top < -3
            table.append(f"  {key}: [{offset / SR}, {len(x) / SR}],")
            gap = np.zeros(35 * MS, dtype="<i2")
            samples.extend([pcm, gap])
            offset += len(pcm) + len(gap)
    table += ["} as const;", "", "export const calls = {"]
    for event, keys in CALLS.items():
        table.append(f"  {event}: {json.dumps(keys)},")
    table.append("} as const;\n")
    raw = np.concatenate(samples).tobytes()
    flac = work / "master.flac"
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-f",
            "s16le",
            "-ar",
            str(SR),
            "-ac",
            "1",
            "-i",
            "-",
            "-c:a",
            "flac",
            "-compression_level",
            "8",
            str(flac),
        ],
        input=raw,
        check=True,
    )
    decoded = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", str(flac), "-f", "s16le", "-"]
    )
    assert decoded == raw
    DEST.write_bytes(flac.read_bytes())
    TABLE.write_text("\n".join(table))
    print(f"{len(TAKES)} lines, {offset / SR:.3f}s, {DEST.stat().st_size} bytes")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as work:
        render(Path(sys.argv[1]) if len(sys.argv) > 1 else Path(work), Path(work))
