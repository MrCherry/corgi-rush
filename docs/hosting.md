# Hosting Corgi Rush

Use Bun 1.5 from the repository root.

```sh
bun install --frozen-lockfile
bun run host
```

Open http://127.0.0.1:8080/. The host command builds the game and starts one process serving `dist/` and WebSocket upgrades at `/lobby`. Development and preview also attach a lobby at the same path.

## Temporary public link

Run `bun run share` after installing [cloudflared](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/). The command builds an isolated copy and points a temporary public URL at a free loopback port. Use the HTTPS URL on every device. Anyone with the link can see and join waiting rooms. Press Ctrl+C to stop.

In a 60-second Sakura Sound test, 16 simulated clients on one Mac used the game protocol without rendering. All 15 guests used the WebSocket relay. Both the host and guests used the public Cloudflare URL in the tunnel run. Each run recorded 900 guest round trips.

| Route | Median RTT | 95th percentile | Longest gap between updates |
| --- | ---: | ---: | ---: |
| Local loopback | 1.8 ms | 3.4 ms | 63 ms |
| Cloudflare Quick Tunnel | 37.9 ms | 123.1 ms | 434 ms |

All 18,000 expected snapshot deliveries arrived in each run. Late updates can still cause visible stutter. Performance across different networks, devices and direct WebRTC links will vary.

## Playing over Tailscale

1. Install [Tailscale](https://tailscale.com/download) on each device. Use the same tailnet or [share the host machine](https://tailscale.com/docs/features/sharing) with specific guests. Allow guests to reach the host on TCP 443. Machine sharing can expose other services too, so check the access rules first.
2. Run `bun run host` with the default loopback address. In another terminal run `tailscale serve 8080`. Follow the HTTPS setup prompt if needed. [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve) keeps access private to authorized devices.
3. Everyone, including the host, opens the printed `https://…ts.net` URL. Choose **Play online**. Set a longer countdown for a large group, create a room and copy the invite. Anyone with access to the lobby can see available rooms.
4. Keep the host tab open and the computer awake. Press Ctrl+C in both terminals when you finish.

The host browser runs the simulation. If a direct WebRTC connection fails, the game relays traffic through the same HTTPS endpoint over WebSockets.

## Public hosting

For a prebuilt release, deploy the matching `dist/`, `server/`, `package.json` and `bun.lock`. Run `bun install --frozen-lockfile --production` followed by `bun run start`. Keep the generated `.gz` files next to their originals. The server negotiates gzip for JavaScript, CSS and the corgi model. Hashed bundles are cached for a year and stable asset URLs are revalidated. Restart after replacing `dist/`.

Set `HOST` and `PORT` to change the listening address. Keep the loopback default behind a local TLS reverse proxy. For example, replace the domain in this Caddyfile with your DNS name.

```caddyfile
play.example.org {
    reverse_proxy 127.0.0.1:8080
}
```

Serve the game at the origin root. Preserve the public Host including any nonstandard port, the browser Origin and the WebSocket upgrade. Allow idle connections for at least 60 seconds. HTTPS clients use WSS automatically. Run a single instance per lobby. Rooms live in memory and disappear at restart. Limit connection bursts at the proxy and disable access logs if you need to avoid retaining addresses and invite URLs.

## Playing on a LAN

Connect both devices to the same trusted network. Find the host computer’s Wi-Fi or Ethernet IPv4 address. Replace `192.168.1.42` below with that address and run the command from the project directory after installing dependencies.

```sh
HOST=192.168.1.42 bun run host
```

On Windows PowerShell, set `$env:HOST = "192.168.1.42"` first, then run `bun run host`.

On a Mac with Wi-Fi on `en0`, you can look up the address and start the server in one step.

```sh
lan_ip="$(ipconfig getifaddr en0)" && test -n "$lan_ip" &&
  echo "Open http://$lan_ip:8080/ on both computers" &&
  HOST="$lan_ip" PORT=8080 bun run host
```

Keep the server running. Open the same address on both devices, including the host. For the example above, use `http://192.168.1.42:8080/`. This makes **Copy invite** work across devices. On plain HTTP, you may need to copy the selected link manually. Choose **Play online** and create a room. Join it from the second device. The default 10-second countdown begins with the second player when bots are off.

The address may change when the host joins another network. If the second device cannot load the game, check that the network allows devices to reach each other and permits incoming TCP on the chosen port. Guest Wi-Fi can isolate clients. Use a trusted network since anyone with access to this port can join.

## When the lobby is unavailable

If the game loads but Play Online cannot connect, check the `/lobby` WebSocket request in the browser's Network panel. A successful upgrade returns HTTP 101. An HTML response with HTTP 200 means the request reached a page handler. Restart any preview process that was already running when you updated the game or its server configuration. If the site serves only static files, run `bun run host` and forward WebSocket upgrades to that process.

The lobby retries on the same origin after one second, doubling the delay up to 30 seconds. Reconnect starts a new attempt immediately. The lobby also retries when the browser comes back online. Players who lose their connection in a waiting room must create or join a room again. Closing the lobby or starting a match stops the retries.

## Direct connections

The waiting room shows each player's round-trip time to the host. The host is local. WebRTC connects directly and WebSocket goes through the lobby server. Both paths are probed once per second, including during play. The host compares the last three samples with a 5 ms switching margin to avoid bouncing between similar routes. Closed or congested direct channels fall back to WebSocket immediately.

Only `bun run share` enables external STUN by default. Local hosting, development and preview use no external STUN unless you set `STUN_URL`.

In share mode, browsers contact [Cloudflare STUN](https://developers.cloudflare.com/realtime/turn/) at `stun:stun.cloudflare.com:3478` when joining a room with other players. The service sees network addresses. Set `STUN_URL` to another trusted STUN endpoint or use `STUN_URL="" bun run share` to disable external discovery. Direct links may still work on a LAN.

The room creator simulates the match. A full room uses up to 15 direct channels on the host and one on each guest. Choose a host with a steady frame rate and a reliable uplink. Press Esc to check how many routes are direct. Guests also see the latest round-trip time to the host in the pause menu and the optional performance display. This includes browser scheduling. An accepted action also has to wait for a simulation step, and drawing it takes a frame.

## Session and wire format

The browser generates a random 128-bit tab ID, saved in session storage when available and otherwise held in memory. The server keeps it private for the connection. There are no accounts, analytics or persistent server records. Names and looks in waiting rooms are public. An invite URL such as `/?room=abc` selects a public room. Peers may learn network addresses through WebRTC.

- Send JSON text `hello` with `version: 2`, lowercase hex `id` and `profile` as defined in `src/royale/online/protocol.ts`. All control messages use a `type` field. Receive `rooms` on registration and changes while browsing. Use `list` to refresh, `create` with region 0–5 or −1 for random and boolean bots, `join` with id, or `leave`. Invalid controls produce `error` with a message. The lobby rejects mixed versions within a room. A server that omits the version at start selects the original command and snapshot format.
- `room` updates include the roster and local slot. The optional create field `seconds` accepts 10, 15, 60 or 180 and defaults to 10. The countdown starts with bots enabled or at two humans. It resets if the second human leaves without bots. `startsAt` uses Unix milliseconds or zero while waiting. At `start`, all participants get one seed and fixed slots. The creator runs the simulation in slot zero. Guests leaving trigger `departed`. Host departure returns waiting guests to the list or closes active connections.
- Each host–guest pair starts on relay. The host offers a negotiated unordered WebRTC data channel with ID zero and no retransmission. Each side sends one `signal` with destination `to` and SDP after ICE gathering. The server replaces the destination with `from`. The server sends `stunUrl` and stable member keys in `room` so peers can negotiate before the countdown ends. The host sends `probe` messages with route choices over WebSocket and sequence strings over WebRTC. Guests echo each on the same transport. Keep the socket open even when direct.
- Binary relay frames prefix 1–65536 game bytes with one destination byte. The server validates the host–guest direction and replaces that byte with the sender slot. Game code must tolerate loss and reordering and validate payloads from other players. The host calls `broadcast(data, true)` once for the final snapshot. This reserves destination byte 255 for a single WebSocket frame that the lobby forwards to each connected guest with sender slot zero, even when the ordinary relay queue is full. The lobby ignores duplicate results and guest attempts to use that destination. The host controls outcomes. There is no host migration or anti-cheat service.
- When the server advertises `relayMask`, the host uploads one copy of each ordinary snapshot for guests requiring relay. The frame starts with 254 and a big-endian 16-bit guest mask with bit N selecting slot N. The relay forwards the payload with a single sender byte of zero. Direct peers receive the same payload over WebRTC.
- Version 2 guests send 17-byte commands. The last six bytes acknowledge the most recent decoded tick and a 16-snapshot receipt mask. The host sends changes relative to the newest frame acknowledged by every remaining guest when possible. A delta has the high tick bit set, a one-byte reference age in snapshots and the two-byte reconstructed size. The payload identifies changed groups in each 64-byte block and changed bytes within each group. Unchanged bytes retain their original precision.
- Once the 16-frame history fills, a strict majority including all relayed guests can keep receiving deltas if some direct guests stop acknowledging frames. The remaining direct guests receive full snapshots at 10 Hz until they catch up. This requires relay mask support. The host sends full snapshots to everyone when no suitable reference exists, compression yields no savings or the match ends.
- The host echoes the four-byte sequence number on every 30th version 2 command for ping measurement. When it accepts a bite, it sends that guest a 12-byte confirmation with bit 30 set in the tick followed by two big-endian float32 values for the bite and cooldown timers. Guests can start the animation and bark immediately. The host determines damage and the regular snapshots recover lost confirmations.

## Operating limits and checks

One process accepts up to 256 sockets and 16 participants per room. Every 15 seconds it checks registration and pongs. Each new connection gets at least 15 seconds to register. Per socket per second, allow up to 40 controls of at most 16 KiB each, 100 guest or 750 host binary frames, and 256 KiB for guests or 32 MiB for active hosts. Masked broadcasts count each forwarded copy against the host limits. Excess traffic disconnects the sender. The relay drops ordinary game frames when the recipient queue exceeds 16 KiB. Control traffic has a separate 1 MiB limit. The final result bypasses the game queue limit.

Budget for 20 snapshots per second. The host sends one copy per direct guest and one shared copy if any guests need the relay. The server sends one copy per relayed guest. Version 2 guests send 17-byte commands at 30 Hz, up to 60 Hz while moving or acting, with up to 90 commands per 60 simulation steps when pressing and releasing controls between steps. Load the same build on all devices.

In a 45-second Biscuit Bay run with 16 clients on one Mac, the host uploaded 6.3 kB/s to the relay and the relay sent 93 kB/s across 15 guests. These are WebSocket game payloads including routing bytes. In a separate 45-second Chrome run on Sakura Sound with host rendering and 15 direct guests in the same tab, the host sent 86 kB/s of snapshot payloads in total. All 13,500 snapshot deliveries completed. These figures exclude protocol overhead and initial downloads. Allow headroom for full snapshots and bursts of activity. Check latency on the actual network before an event.

Run `bun run test tests/transport.test.ts tests/royale-lobby.test.ts tests/royale-network.test.ts tests/sync.test.ts tests/snapshot-deltas.test.ts tests/royale-controls-network.test.ts tests/peer-recovery.test.ts tests/guest-response.test.ts tests/royale-online-flight.test.ts` for loopback and simulation checks. These use 16 real WebSocket connections for the burst test and a test peer for WebRTC state transitions. To check a browser deployment, join from two devices, confirm the same countdown and arena, and open the pause screen to check direct and relayed counts. Repeat with UDP blocked to verify relay. Disconnect the host to check guest recovery.
