![Corgi Rush — a Pembroke Welsh corgi in Pinepeak Park](docs/images/corgi-rush.webp)

# Corgi Rush

**Sixteen corgis. One shrinking ring. The cats are invincible.**

Be the last corgi standing in this browser battle royale. Take on 15 bots or play with friends across six arenas.

## Get started

Install [Bun 1.5](https://bun.com/) on the host computer. Friends only need a browser with WebGL 2.

```sh
git clone https://github.com/MrCherry/corgi-rush.git
cd corgi-rush
bun install --frozen-lockfile
```

- **Solo** — `bun run dev` starts the game and reloads it when you edit the code. Open the printed link and choose **Play solo**.
- **Local server** — `bun run host` builds the game and serves it with the multiplayer lobby at [127.0.0.1:8080](http://127.0.0.1:8080/).
- **Same network** — `bun run lan` finds your local IP and prints a link for everyone on your network.
- **Internet** — Install [cloudflared](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/) and run `bun run share` for a temporary public link. Anyone with it can join. Press **Ctrl+C** to stop sharing.

**Playing together?** Open the link and choose **Play online → Create room**. Friends can join from **Live rooms**. Your tab runs the match, so keep it open even if you get knocked out.

[More hosting options](docs/hosting.md) · [How multiplayer works](docs/networking.md)

<p align="center">
  <img src="docs/images/biscuit-bay.webp" width="32%" alt="The pack waits on the cargo ramp over Biscuit Bay">
  <img src="docs/images/sakura-sound.webp" width="32%" alt="A corgi parachutes over the cherry trees of Sakura Sound">
  <img src="docs/images/pinepeak.webp" width="32%" alt="A tabby raises a paw to defend its house in Pinepeak Park">
</p>

## Survive your first round

**Left-click** at the green light to jump. **Right-click** to open your parachute before you drop below 30 m.

Move with **WASD**, hold **Shift** to sprint and **left-click** to bite. Press **E** to dance and charge your rage. When it’s full, **right-click** to unleash it.

Bones heal you. If a house hisses, run.

[All controls and power-ups](docs/playing.md)

<p align="center">
  <a href="docs/images/gameplay-chase.webp"><img src="docs/images/gameplay-chase.webp" width="32%" alt="Chasing three rivals along the shrinking ring in Redrock Rodeo"></a>
  <a href="docs/images/gameplay-rooftop.webp"><img src="docs/images/gameplay-rooftop.webp" width="32%" alt="Scouting Frostbite Falls from a snowy roof with a fall damage warning"></a>
  <a href="docs/images/gameplay-bite.webp"><img src="docs/images/gameplay-bite.webp" width="32%" alt="Biting a rival in Pinepeak Park with health, rage and stamina bars visible"></a>
</p>

## Development

- `bun run build` checks types and builds the game in `dist/`.
- `bun run test` runs the test suite.

## License and credits

The code is available under the [MIT License](LICENSE). Ted Cherashev retains the rights to the original models, artwork, Corgi Rush name and logo.

You can build and play locally. Before publishing a copy, check the [asset terms](ASSET_LICENSE.md) and [third-party notices](THIRD_PARTY_NOTICES.md).

[Assets and credits](docs/assets.md)
