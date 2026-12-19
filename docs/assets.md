# Assets and credits

The repository includes everything needed to play. The game loads the selected arena on demand and fetches sounds as the round unfolds.

## Characters and artwork

- [Shortstack](../assets/royale/dog/README.md) is the original Pembroke model. The build [packs the rig](../scripts/pack-dog.ts) for the browser. The Blender generator and two source textures let you rebuild it.
- The [house cats](../src/royale/cat-model.ts) share a skinned mesh with [eight appearances](../src/royale/cat-coat.ts).
- ImageGen supplied the corgi coat maps, cat face and fur atlases, title lettering, arena cards, Mount Fuji panorama and cherry blossoms. The README shows scenes rendered in the game.
- [Barlow](https://github.com/google/fonts/tree/main/ofl/barlow) ships under the [SIL Open Font License](../public/royale/ui/Barlow-OFL.txt).

## Arenas

| Arena | Materials and sources |
| --- | --- |
| Pinepeak Park | [Landscape](../assets/royale/valley/credits.md), [woodland](../public/royale/valley/credits.md) and [rocks](../public/royale/valley/stone-credits.md) |
| Biscuit Bay | [Coast and ocean](../assets/royale/beach/README.md) |
| Frostbite Falls | [Snow and night sky](../assets/royale/frost/credits.md) |
| Redrock Rodeo | [Desert and rock](../assets/royale/mesa/credits.md) |
| Sakura Sound | [Mount Fuji](../public/royale/sakura/fuji.webp) and [blossoms](../public/royale/sakura/blossoms.webp) with materials from Pinepeak, Redrock and Biscuit Bay |
| Lunar Landing | [Earth, stars and lunar terrain](../public/royale/moon/credits.md) |

The arenas share [HDR lighting](../public/royale/lighting/credits.md), [building materials](../public/royale/lodges/CREDITS.md) and [prop textures](../public/royale/toys/credits.md). The menu uses [smaller copies](../scripts/title-textures.ts) of Pinepeak textures.

## Audio

Music by Scott Buckley and Johnathon M. Horner (Beat Mekanik). See the [track list and recording credits](../public/royale/audio/credits.txt) for individual licenses and the [audio guide](../assets/royale/audio/README.md) for source recordings and rebuild instructions.
