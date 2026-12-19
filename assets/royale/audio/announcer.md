# Royale announcer

Tim Rockk performed the English commentary in [Game Voice](https://opengameart.org/content/game-voice) and released the recordings under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The [original ZIP](https://opengameart.org/sites/default/files/all_game_voice_audio_files_0.zip) contains stereo 16-bit PCM WAV files sampled at 44.1 kHz. All speech in this track comes from those recordings.

The game uses 27 cues across ten events, with three or four options per event. Shared lines have one entry in the [cue table](../../../src/royale/audio/announcer.ts). Warnings and the final duel use general commentary because the source has no storm or remaining-player announcements. The double start call, the compliment on a takedown and the longer victory reaction each combine two takes. The other cues use a single take or an excerpt.

## Production

[announcer.py](../../../scripts/royale/audio/announcer.py) verifies the archive digest, mixes the original channels to mono, cuts the phrases, resamples to 48 kHz, filters rumble, adjusts presence and levels the active speech to approximately −19 dBFS RMS. The script checks peaks below −3 dBFS with fourfold oversampling. Each cue includes short silent guards. The 35 ms gap between cues lies outside the playback ranges.

The FLAC master contains 41.600 seconds of mono 16-bit audio. Each [line](../../../public/royale/audio/voice/) ships separately. The builder decodes it and compares every sample with the mastered PCM.

## Rebuild

Run the following command at the repository root with Python 3.12, NumPy, SciPy, FFmpeg, Bun and curl available.

```sh
python3 scripts/royale/audio/announcer.py
bun scripts/split-audio.ts
```

An optional directory argument lets the builder reuse an existing copy of `all_game_voice_audio_files_0.zip`.
