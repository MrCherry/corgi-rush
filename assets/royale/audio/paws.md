# Paw contacts and movement

[The movement bank](../../../public/royale/audio/paws/) contains 73 clips in 48 kHz mono FLAC files grouped by surface and movement. The game uses local audio only. The source dogs include a Belgian Malinois and a small dog walking through leaves. None of the recordings identifies the dog as a Pembroke.

## In play

The [rig](../../../src/royale/dog.ts) reports each paw entering stance. The [mixer](../../../src/royale/audio/footsteps.ts) plays each contact once and gives the lighter hind paws a little less weight. When several paws plant in one frame it spreads their transients across a few milliseconds. The [surface lookup](../../../src/royale/audio/surface.ts) uses the world position of each paw. It distinguishes grass, loose soil, stone, timber, metal, snow and water. Sand and lunar dust use soil, and ice uses stone.

The jump impulse triggers the push-off. The final descent speed controls the landing, with a second, softer contact for the back feet. Sharp turns and stops can scuff the ground. Breathing builds with sustained speed, then eases off after the dog stops. **Effects** controls the paws and tag. Breathing uses the same slider as the barks. Nearby rivals are panned against the camera and muffled by obstacles.

## Recordings

These edits use [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) recordings.

| Creator | Recording | Use |
| --- | --- | --- |
| qubodup | [Dog Running Past](https://freesound.org/people/qubodup/sounds/827320/) | Individual outdoor contacts |
| qubodup | [Dog Jumps Off Tree On Grass](https://freesound.org/people/qubodup/sounds/827435/) and [Dog Jumps Onto Grass](https://freesound.org/people/qubodup/sounds/827436/) | Claw scrapes, shuffles, pad impacts and landings |
| qubodup | [Dog Panting Loop 2](https://freesound.org/people/qubodup/sounds/841349/) | Short breaths after sprinting |
| 15GPanskaBokstefflova_Nicola | [Wood floor 1](https://freesound.org/people/15GPanskaBokstefflova_Nicola/sounds/461521/) and [Wood floor 2](https://freesound.org/people/15GPanskaBokstefflova_Nicola/sounds/461524/) | Claws on boards |
| 15GPanskaBokstefflova_Nicola | [Stone tiles 1](https://freesound.org/people/15GPanskaBokstefflova_Nicola/sounds/461517/) and [Stone tiles 2](https://freesound.org/people/15GPanskaBokstefflova_Nicola/sounds/461522/) | Hard surfaces and the basis for resonant metal steps |
| 15GPanskaBokstefflova_Nicola | [Dog breathing 2](https://freesound.org/people/15GPanskaBokstefflova_Nicola/sounds/461520/) | Quieter breathing |
| cognito perceptu | [Small dog leaves](https://freesound.org/people/cognito%20perceptu/sounds/83156/) | Soft rustling over grass |
| IENBA | [Animal Footsteps](https://freesound.org/people/IENBA/sounds/658429/) | Sand, dirt and gravel foley |
| AKFeniks | [Dog Collar Jingling](https://freesound.org/people/AKFeniks/sounds/611827/) | Occasional tag sounds |
| ezwa and qubodup | [Water splashes](https://opengameart.org/content/6-short-water-splashes) and [snow recordings](https://opengameart.org/content/4-dry-snow-steps) | Water entry, wading and snow crunch |

## Rebuild

Run `python3 scripts/royale/audio/paws.py` from the project root after installing the [audio dependencies](README.md#rebuilding) and Bun 1.5. An optional first argument specifies an external download cache. Then run `bun scripts/split-audio.ts` to prepare the files for the game. The [builder](../../../scripts/royale/audio/paws.py) checks SHA-256 digests of the public high-quality Vorbis previews and the two OpenGameArt archives. It resamples, filters, fades, mixes and levels the cuts, then writes a 24-bit FLAC and formats the [cue sheet](../../../src/royale/audio/paws.ts) with `bun fmt`. A 32 ms gap separates adjacent cuts. The output format preserves the edited mix without another lossy encode.
