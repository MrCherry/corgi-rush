# Arena lighting

The terrestrial panoramas come from [Poly Haven under CC0](https://polyhaven.com/license). The game loads the local Radiance RGBE files without contacting an external service.

| Arena | Local file | Original 1K HDR |
| --- | --- | --- |
| Pinepeak Park | `alps.hdr` | [Alps Field](https://polyhaven.com/a/alps_field) by Andreas Mischok |
| Biscuit Bay | `mondello.hdr` | [Spiaggia di Mondello](https://polyhaven.com/a/spiaggia_di_mondello) by Andreas Mischok |
| Frostbite Falls | `frost.hdr` | [Rogland Moonlit Night](https://polyhaven.com/a/rogland_moonlit_night) by Greg Zaal |
| Redrock Rodeo and Sakura Sound | `mesa.hdr` and `sakura.hdr` | [Industrial Sunset 02 (Pure Sky)](https://polyhaven.com/a/industrial_sunset_02_puresky) by Sergej Majboroda and Jarod Guest, with separate ground colours |
| Lunar Landing | `moon.hdr` | Generated from the position of Earth and the colour of sunlit lunar soil |

To rebuild, download `alps_field_1k.hdr`, `spiaggia_di_mondello_1k.hdr`, `rogland_moonlit_night_1k.hdr` and `industrial_sunset_02_puresky_1k.hdr` into one directory. Run `node scripts/royale/lighting.mjs <directory>` from the repository root. The script compresses the brightest pixels before downsampling so the shadow-casting light can supply direct sunlight separately.
