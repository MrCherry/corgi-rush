![Corgi Rush — a Pembroke Welsh corgi in Pinepeak Park](docs/images/corgi-rush.webp)

# Corgi Rush

**Sixteen corgis. One shrinking ring. The cats are invincible.**

A browser battle royale with six arenas, from cherry blossoms to the Moon. Play solo against 15 bots or bring up to 15 friends. Pick a coat, fold an ear and dance to charge your rage.

## Play locally

Install [Bun 1.5](https://bun.com/) and use a browser with WebGL 2.

```sh
git clone https://github.com/MrCherry/corgi-rush.git
cd corgi-rush
bun install --frozen-lockfile
bun run dev
```

Open the URL printed in your terminal. Choose **Play solo** and pick an arena or **Random**.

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

## Play with friends

**Share a link.** Only the host needs [cloudflared](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/) (`brew install cloudflared` on macOS). Once the game dependencies are installed, run the following command.

```sh
bun run share
```

Open the printed HTTPS link and send it to your friends. They only need a browser. **Anyone with the link can join.** Press Ctrl+C to close the tunnel. Each run creates a new URL.

Choose **Play online**, enter a name and select **Create room**. Use **Copy invite** before the countdown ends. No game accounts required.

Keep the host tab open. It runs the match, even after the host gets knocked out.

[Private Tailscale setup](docs/hosting.md#playing-over-tailscale) · [LAN](docs/hosting.md#playing-on-a-lan) · [Public server](docs/hosting.md#public-hosting)

## Development

Built with TypeScript, Three.js and Rapier. Run `bun run test` for the test suite or `bun run build` to check types and build `dist/`.

[Controls and power-ups](docs/playing.md) · [Multiplayer and hosting](docs/hosting.md) · [Assets and credits](docs/assets.md)

## License

The **code** is available under the [MIT License](LICENSE). Ted Cherashev reserves rights to the [original models, artwork, Corgi Rush name and logo](ASSET_LICENSE.md). You can build and play locally. Check the asset terms before publishing a fork or hosting a public copy.

[Third-party notices](THIRD_PARTY_NOTICES.md) cover libraries, music, sounds, fonts and textures. In the game, open **Settings → Licenses**.
