# Corgi Rush expansion

## Integration order

1. Preserve the lighting baseline at `2e037ec`. Match Pinepeak's 384 m play area, full-length flight and search phase. Share house footprints, stairs, cover, slopes and footpaths between the simulation, radar and renderer. Test both doorways and roof approaches in every district.
2. Integrate each landscape independently. Biscuit Bay gets resort terraces and a working port skyline. Frostbite Falls gets snowy timber lodges and a lift. Redrock Rodeo gets mining and ranch streets. Sakura Sound gets waterfront gardens and temple streets. Lunar Landing gets geology, observatories and research habitats.
3. Put Random and the six arenas behind Play. Move the storm toward a different final circle each game. Check preview circles, damage, loot and bot decisions together.
4. Exercise active balance, full tumbles and recovery on the new surfaces. Retain the same rig for the wardrobe. Both body builds, three ear poses and existing coat and scarf options must work in the menu and match.
5. Keep local play available independently. For online play serve the built game and room directory from one origin. Give guests a name and a random identifier. The host chooses a map and whether to fill empty seats with bots. Invite up to 15 guests, count down and start the same seeded round.

## Network design

One browser runs the simulation. Each guest sends inputs to the host and receives state snapshots. A room with 16 players needs 15 host connections. A full mesh would require 120 pairs. The server handles signalling and relays packets if a direct link fails. A host must keep the session running throughout the match. Host migration and protection from a dishonest host are outside this model.

Check room discovery, capacity, timers, bot fill, input ownership, manual parachutes, damage and completion with real sessions. Measure transport and simulation separately. Local loopback tests cannot predict home Wi-Fi, host upload capacity or internet latency.
