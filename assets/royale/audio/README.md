# Corgi Rush audio

[Music and recording credits](../../../public/royale/audio/credits.txt)

Sound starts after the first interaction. Open **Settings** to adjust music, effects, barks and the announcer separately. Release a slider for barks, effects or speech to preview the level. The game serves all audio files locally from `public/royale/audio/`. The preview stays outside the web build.

The first interaction loads the current music and wind loop if their channels are audible. The flight and battle scenes each prepare a few short sounds that need to play immediately. Other effects, surface sounds and individual lines load when triggered. Muting all channels before play skips audio requests. A scene change cancels a pending download of the previous track.

## Music

The game uses excerpts from five [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) tracks. [score.py](../../../scripts/royale/audio/score.py) copies the original stereo MP3 frames at 44.1 kHz and 320 kbps. [Score](../../../src/royale/audio/score.ts) adjusts the level, tempo and fades after decoding.

| Scene | Recording | Artist |
| --- | --- | --- |
| Menu | [Echoes of Home](https://www.scottbuckley.com.au/library/echoes-of-home/) | Scott Buckley |
| Flight and descent | [Clear Skies](https://www.scottbuckley.com.au/library/clear-skies/) | Scott Buckley |
| Exploration and motion reel | [Rites of Passage](https://www.scottbuckley.com.au/library/rites-of-passage/) | Scott Buckley |
| Final chase | [Simulacra](https://www.scottbuckley.com.au/library/simulacra/) | Scott Buckley |
| Dance and dance reel | [Dance the Night Away](https://freemusicarchive.org/music/beat-mekanik/single/dance-the-night-away/) | Johnathon M. Horner (JMHBM / Beat Mekanik) |

The chase begins when six dogs remain or the ring reaches 69% of its starting radius. A dance temporarily takes over the music. The 118 BPM track plays at 120 BPM to match the animation, with four eight-second sections in rotation. After a dance the interrupted music resumes where it left off.

## Voices and effects

- [Paws](paws.md) covers 73 recorded and layered clips for movement across seven surfaces, takeoff, landing, breathing and collar sounds.
- [Dogs](dogs.md) covers 15 recorded calls, including playful barks, alerts, snarls and growls. The game keeps their natural pitch and shuffles each group.
- [Announcer](announcer.md) covers 27 English cues for ten events. During a match, the [director](../../../src/royale/audio/direction.ts) tracks the lines already played, skips repeated reactions, spaces out calls and queues important announcements. The music drops under the voice and fades back up.
- [Effects](effects.md) covers 35 cues, including bite, collision, pickup and wind layers. The [mixer](../../../src/royale/audio.ts) pans nearby activity relative to the camera. Walls muffle distant action. Entering a building introduces short reflections and reduces wind and music levels.

## Rebuilding

The assets are included. To regenerate them, install Python 3.12 with NumPy, SciPy and SoundFile, plus curl, FFmpeg and bsdtar. Run the following from the project root. Each builder verifies its source downloads by SHA-256 and accepts an optional cache directory as its first argument.

```sh
python3 scripts/royale/audio/score.py
python3 scripts/royale/audio/announcer.py
python3 scripts/royale/audio/dogs.py
python3 scripts/royale/audio/clips.py
python3 scripts/royale/audio/paws.py
bun scripts/split-audio.ts
bun run test tests/royale-audio.test.ts
```

The [splitter](../../../scripts/split-audio.ts) decodes each available master, cuts the original PCM at sample boundaries, writes FLAC files, then checks every decoded sample. It moves the three full masters into this directory for local reuse. The game build needs only the smaller files already in `public/royale/audio/`.

## House cats

[Zabuhailo’s original cat hiss](https://freesound.org/people/Zabuhailo/sounds/146963/) is released under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). The [high-quality preview](https://cdn.freesound.org/previews/146/146963_2580450-hq.mp3) ships as `public/royale/audio/hiss.mp3`. Web Audio adjusts gain and pitch during playback and places the hiss at the cat.
