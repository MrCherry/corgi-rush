"""Cut the game's licensed stereo cues without another lossy encode.

Pass a folder containing the original downloads to rebuild from cache.
The in-game mix sets levels, fades and timing after decoding.
"""
from hashlib import sha256
from pathlib import Path
import subprocess
import sys
import tempfile

OUT = Path(__file__).resolve().parents[3] / "public/royale/audio"
LIBRARY = "https://www.scottbuckley.com.au/library/wp-content/uploads/"
CUTS = [
    ("lobby", "echoes-of-home", LIBRARY + "2025/05/EchoesOfHome.mp3",
     "b980963ac01d5211e2729906e2f5e74915a9d5df22fc8744e2d95045bb120e8e", 0.53, 56),
    ("flight", "clear-skies", LIBRARY + "2024/02/ClearSkies.mp3",
     "0b71c4460054e26f3a98cfe3477f3f967b8d5e4df0da1440ccc40d2a01eb31ab", 89.4, 62),
    ("battle", "rites-of-passage", LIBRARY + "2023/11/RitesOfPassage.mp3",
     "b7c05f20329781f947ba8fdf1ca00fb2b4c91a3b8da12d527d5dca866d406059", 0, 149),
    ("chase", "simulacra", LIBRARY + "2025/03/Simulacra.mp3",
     "f65439c7685594e63a9e1d586dc9487b5ac231b3e210e0f5c39c7ee7ddd1a794", 48, 145),
    ("dance", "dance-the-night-away",
     "https://files.freemusicarchive.org/storage-freemusicarchive-org/tracks/DmLhlcY5dwBQYPyH9jRCBoqVlrgpNQj96O2WHpHu.mp3",
     "17a3fc063705e81c6d55edf487d6703d528e76b524fcd99c3ef93b64a8a9cf7f", 16.5, 33.2),
]


def build(cache):
    OUT.mkdir(exist_ok=True, parents=True)
    for cue, name, url, digest, start, duration in CUTS:
        src = cache / (name + ".mp3")
        if not src.is_file():
            subprocess.run(["curl", "-fsSL", "--retry", "2", url, "-o", src], check=True)
        if sha256(src.read_bytes()).hexdigest() != digest:
            raise ValueError(f"Unexpected source for {name}")
        subprocess.run([
            "ffmpeg", "-v", "error", "-y", "-ss", str(start), "-i", src,
            "-t", str(duration), "-map", "0:a:0", "-c", "copy",
            "-metadata", "license=https://creativecommons.org/licenses/by/4.0/",
            "-metadata", "source=" + url,
            OUT / (cue + ".mp3"),
        ], check=True)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as work:
        build(Path(sys.argv[1] if len(sys.argv) > 1 else work))
