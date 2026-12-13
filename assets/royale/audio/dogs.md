# Canine voices

[dogs.flac](../../../public/royale/audio/dogs.flac) contains 15 separate performances from five recordings of real dogs. The dogs were selected for their sound. The recordings do not establish that any dog is a Pembroke Welsh Corgi.

[dogs.ts](../../../src/royale/audio/dogs.ts) gives the start and duration of each cue in seconds. There are four alert barks, four playful calls, four more aggressive calls and three growls. The shortest growl is `growl2`. `play3` includes a second dog answering the first, and `play4` starts with a little whine.

## Recording credits

Joseph Sardin released the following 48 kHz WAV recordings through BigSoundBank under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

| Recording                                                                                | Cues                                         |
| ---------------------------------------------------------------------------------------- | -------------------------------------------- |
| [2 small dogs bark and growl](https://bigsoundbank.com/small-dogs-bark-growl-s1060.html) | alert2, play2, play3, snarl4, growl1, growl2 |
| [Barking dog #1](https://bigsoundbank.com/barking-dog-s0916.html)                        | alert1, play1, play4                         |
| [Barking Dog #2](https://bigsoundbank.com/barking-dog-2-s2954.html)                      | alert3, alert4                               |

Two 44.1 kHz WAV excerpts come from Karol J. Piczak's **ESC-10** subset, released under [Creative Commons Attribution 3.0 Unported](https://creativecommons.org/licenses/by/3.0/). The [collection license and credits](https://github.com/karolpiczak/ESC-50/blob/33c8ce9eb2cf0b1c2f8bcf322eb349b6be34dbb6/LICENSE) list both original Freesound recordings as CC0. The [metadata](https://github.com/karolpiczak/ESC-50/blob/33c8ce9eb2cf0b1c2f8bcf322eb349b6be34dbb6/meta/esc50.csv) marks both excerpts as ESC-10.

| Original recording                                                                    | ESC-10 excerpt   | Cues                   |
| ------------------------------------------------------------------------------------- | ---------------- | ---------------------- |
| [DogBARKING.wav](https://freesound.org/people/ahill86/sounds/207124/) by ahill86      | 4-207124-A-0.wav | snarl1, snarl2, growl3 |
| [Barking Dog](https://freesound.org/people/Suprasummun/sounds/180977/) by Suprasummun | 3-180977-A-0.wav | snarl3                 |

The game edits isolate individual calls, fold stereo to mono, resample to 48 kHz where needed, filter rumble and hiss, fade the edges and match levels. All calls retain their original pitch and speed. The FLAC file embeds the credits and license link.

## Rebuilding and checks

Use Python 3.12 with NumPy, SciPy, SoundFile and curl. Run from the repository root.

```sh
python3 scripts/royale/audio/dogs.py
```

The [builder](../../../scripts/royale/audio/dogs.py) checks SHA-256 digests before using any download. To reuse sources, pass an existing cache directory as the first argument. Keep the original WAV filenames.

The output is 16-bit mono FLAC with 40 ms of silence between cues and at both ends. The builder checks for zero-valued endpoints and a lossless decode. It measures active RMS over 10 ms frames within 20 dB of the loudest frame and estimates true peaks at four times the sample rate. Each cue targets −20 dBFS active RMS with a peak below −3 dBTP.
