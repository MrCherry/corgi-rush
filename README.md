![Corgi Rush — a Pembroke Welsh corgi in Pinepeak Park](docs/images/corgi-rush.webp)

# Corgi Rush

**Sixteen corgis. One shrinking ring. The cats are invincible.**

A browser battle royale with six arenas, from cherry blossoms to the Moon. Play solo against 15 bots or bring up to 15 friends. Pick a coat, fold an ear and dance to charge your rage.

## Get started

Install [Bun 1.5](https://bun.com/) and use a browser with WebGL 2.

```sh
git clone https://github.com/MrCherry/corgi-rush.git
cd corgi-rush
bun install --frozen-lockfile
```

Only the person starting the game needs Bun. Everyone else just needs a browser.

| Play | Run | Open |
| --- | --- | --- |
| Solo against bots | `bun run dev` | The printed URL, then **Play solo** |
| Same Wi-Fi or Ethernet | `bun run lan` | The printed LAN address on every device, including the host |
| Over the internet | `bun run share` | The temporary HTTPS link on every device |

For internet play, install [cloudflared](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/) on the host first (`brew install cloudflared` on macOS). Anyone with the link can join. Use LAN mode only on a trusted network.

**Playing together?** Choose **Play online**, enter a name and select **Create room**. Friends can join from **Live rooms** or use **Copy invite** before the countdown ends. Keep the host tab open, even after elimination. Press Ctrl+C in the terminal to stop the server.

For a local production build, `bun run host` serves the game at [127.0.0.1:8080](http://127.0.0.1:8080/). See [hosting options](docs/hosting.md) for Tailscale and dedicated hosting.

<p align="center">
  <img src="docs/images/biscuit-bay.webp" width="32%" alt="The pack waits on the cargo ramp over Biscuit Bay">
  <img src="docs/images/sakura-sound.webp" width="32%" alt="A corgi parachutes over the cherry trees of Sakura Sound">
  <img src="docs/images/pinepeak.webp" width="32%" alt="A tabby raises a paw to defend its house in Pinepeak Park">
</p>

## Survive your first round

1. **Left-click** at the green light to jump. **Right-click in freefall** to open your parachute above 30 m. It never opens automatically.
2. Move with **WASD**, sprint with **Shift** and jump with **Space**. Press **M** to see where the ring moves next.
3. **Left-click** to bite. Dance with **E** for two seconds to send out a shockwave. **Right-click** at full charge to unleash rage.
4. Grab bones to heal. If a house hisses at you, run for the door.

On touchscreens, move with the stick and swipe to look around. On iPad, choose **Tap for sound** in the menu.

<p align="center">
  <a href="docs/images/gameplay-chase.webp"><img src="docs/images/gameplay-chase.webp" width="32%" alt="Chasing three rivals along the shrinking ring in Redrock Rodeo"></a>
  <a href="docs/images/gameplay-rooftop.webp"><img src="docs/images/gameplay-rooftop.webp" width="32%" alt="Scouting Frostbite Falls from a snowy roof with a fall damage warning"></a>
  <a href="docs/images/gameplay-bite.webp"><img src="docs/images/gameplay-bite.webp" width="32%" alt="Biting a rival in Pinepeak Park with health, rage and stamina bars visible"></a>
</p>

## Development

Built with TypeScript, Three.js and Rapier. Run `bun run test` for the test suite or `bun run build` to check types and build `dist/`.

[Controls and power-ups](docs/playing.md) · [Networking](docs/networking.md) · [Assets and credits](docs/assets.md)

## License

The **code** is available under the [MIT License](LICENSE). Ted Cherashev reserves rights to the [original models, artwork, Corgi Rush name and logo](ASSET_LICENSE.md). You can build and play locally. Check the asset terms before publishing a fork or hosting a public copy.

[Third-party notices](THIRD_PARTY_NOTICES.md) cover libraries, music, sounds, fonts and textures. In the game, open **Settings → Licenses**.
