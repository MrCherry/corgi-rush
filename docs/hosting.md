# Hosting Corgi Rush

See the [quick start](../README.md#get-started) for solo, LAN and internet play. The game and WebSocket lobby share one port. The browser that creates the room runs the match.

## Playing on a LAN

`bun run lan` picks a private IPv4 address and a free port. If you have several adapters, select the one your friends can reach. Replace the example address with yours.

```sh
HOST=192.168.1.42 PORT=8080 bun run lan
```

In PowerShell, set `$env:HOST = "192.168.1.42"` and `$env:PORT = "8080"` first. Allow incoming TCP on the chosen port. Guest Wi-Fi may isolate devices. If copying an invite over HTTP fails, copy the selected link manually.

## Playing over Tailscale

1. Install [Tailscale](https://tailscale.com/download) on each device. Use the same tailnet or [share the host machine](https://tailscale.com/docs/features/sharing) with specific guests. Allow guests to reach the host on TCP 443. Machine sharing can expose other services too, so check the access rules first.
2. Run `bun run host` with the default loopback address. In another terminal run `tailscale serve 8080`. Follow the HTTPS setup prompt if needed. [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve) keeps access private to authorized devices.
3. Everyone, including the host, opens the printed `https://…ts.net` URL. Choose **Play online**. Set a longer countdown for a large group, create a room and copy the invite. Anyone with access to the lobby can see available rooms.
4. Keep the host tab open and the computer awake. Press Ctrl+C in both terminals when you finish.

## Public hosting

For a prebuilt release, deploy the matching `dist/`, `server/`, `package.json` and `bun.lock`. Run `bun install --frozen-lockfile --production` followed by `bun run start`. Keep the generated `.gz` files next to their originals. The server negotiates gzip for JavaScript, CSS and the corgi model. Hashed bundles are cached for a year and stable asset URLs are revalidated. Restart after replacing `dist/`.

Set `HOST` and `PORT` to change the listening address. Keep the loopback default behind a local TLS reverse proxy. For example, replace the domain in this Caddyfile with your DNS name.

```caddyfile
play.example.org {
    reverse_proxy 127.0.0.1:8080
}
```

Serve the game at the origin root. Preserve the public Host including any nonstandard port, the browser Origin and the WebSocket upgrade. Allow idle connections for at least 60 seconds. HTTPS clients use WSS automatically. Run a single instance per lobby. Rooms live in memory and disappear at restart. Limit connection bursts at the proxy and disable access logs if you need to avoid retaining addresses and invite URLs.

## Direct connections

Only `bun run share` enables external STUN by default. Local hosting, development and preview use no external STUN unless you set `STUN_URL`.

In share mode, browsers contact [Cloudflare STUN](https://developers.cloudflare.com/realtime/turn/) at `stun:stun.cloudflare.com:3478` when joining a room with other players. The service sees network addresses. Set `STUN_URL` to another trusted STUN endpoint or use `STUN_URL="" bun run share` to disable external discovery. Direct links may still work on a LAN.

See [networking](networking.md) for route selection, packet formats and server limits.

## Troubleshooting

If the page loads but the lobby fails, check `/lobby` in the browser's Network panel. A successful WebSocket upgrade returns HTTP 101. An HTML response with HTTP 200 usually means the proxy sent the request to a static page handler. Forward upgrades to the game server.
