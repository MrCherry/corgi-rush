# Corgi Rush sound effects

[The effects library](../../../public/royale/audio/effects/) contains 25 mono effects, stored as lossless 24-bit audio at 48 kHz. The [cue sheet](../../../src/royale/audio/clips.ts) gives each start time and duration in seconds. The master has 32 ms of silence between cues. The game downloads each cue separately. The wind loop ends before this padding. Commentary, dog vocalizations and background music have separate files.

## Source recordings

Both collections include public domain dedications in their bundled `info.txt` files. They are offered under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The generator downloads the original archives and verifies their SHA-256 digests before reading individual FLAC files.

| Creator                  | Recording                                                                                                                                                      | Edits and uses                                                                                                                                                          |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ezwa, edited by qubodup  | [6 Short water splashes](https://opengameart.org/content/6-short-water-splashes) · [archive](https://opengameart.org/sites/default/files/ezwa-water_splash.7z) | Takes 02, 03 and 05 supply splashes and water entry. Short layers from 02 and 05 soften the dry snack and bite sounds. Takes 01, 03 and 06 appear under the shore wash. |
| Iwan “qubodup” Gabovitch | [4 dry snow steps](https://opengameart.org/content/4-dry-snow-steps) · [archive](https://opengameart.org/sites/default/files/qubodup-snow_steps_dry_0.7z)      | The first 234 ms of takes 01, 03 and 04 carry the snow crunch. A lower, shorter contact sound gives each paw weight.                                                    |

Both archives contain 44.1 kHz recordings. The generator mixes the channels to mono, converts them to 48 kHz with a 160/147 polyphase filter, then removes very low rumble and softens high-frequency hiss. The recordings never pass through the old 24 kHz mix or a lossy codec.

## Original sound design

[clips.py](../../../scripts/royale/audio/clips.py) synthesizes all other layers directly at 48 kHz. No external instruments, impulse responses or sample libraries are needed.

- The hop plays in the settings preview. Running, jumping and water entry use [recorded paw contacts](paws.md). The filtered air rush remains in canopy deployment and the cat swipe.
- The bite combines two jaw contacts with a quick approach sound. Tiny overlapping cracks and a quiet water layer give treats their crunch.
- Damped resonances shape the wooden button, rounded collision knock, bell and wind chimes. The result cues use short, original marimba phrases lasting 1.48 and 1.31 seconds.
- Wind uses four bands of periodic noise with slower gusts and leaf rustle. The 10.24-second loop starts at a quiet zero crossing. Bird calls follow individual pitch and breath curves.

## Levels and verification

The master targets −19 dBFS active RMS. Hover, ground steps, snow, splashes and birds sit at −20.5 dBFS. The breeze measures −21.5 dBFS across its full loop. Active RMS includes 20 ms frames within 18 dB of the loudest frame in the cue. Gameplay gain, speed and distance adjustments happen after decoding.

The renderer applies a soft peak limiter at 4× oversampling and triangular dither at 24-bit precision. It checks every cue against a −3 dBTP ceiling, then decodes the final FLAC and compares its samples with the PCM master. The highest estimated true peak in this build is −3.5 dBTP.

## Rebuild

Run the following command at the repository root with `uv`, `curl`, `bsdtar`, FFmpeg and Bun available. A writable cache directory may be supplied as the last argument to reuse the two source archives.

```sh
uv run --no-project --python 3.12 --with numpy==2.5.5 --with scipy==1.18.1 --with soundfile==0.14.0 python -B scripts/royale/audio/clips.py
bun scripts/split-audio.ts
```

The local master retains ten earlier movement sounds to keep the seeded mix and sample positions stable. The cue sheet lists only the 25 effects used by the game. The splitter exports those files and moves the full master out of the web build.
