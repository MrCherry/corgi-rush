# Corgi Rush · Battle Royale

Play solo against 15 bots or join a room with up to 16 players to be the last Pembroke inside the ring. The main game uses WebGL 2 and runs entirely in the browser. Cosmetic choices, volume, graphics settings and personal records stay in local storage on the current origin.

## Run

Use [Bun 1.5](https://bun.com/) from the repository root.

```sh
bun install --frozen-lockfile
bun run dev
```

Open the printed URL. The development server watches `src/`, `public/` and `index.html`. It reloads the page after a successful rebuild. A reload ends a running match.

| Command | Result |
| --- | --- |
| `bun run typecheck` | Incremental strict TypeScript check of the game and build scripts |
| `bun run test` | Run the isolated test files in parallel and save timings in `.cache/` for the next run |
| `bun run build` | Check types and publish a complete `dist/` with minified JS and CSS, game assets and gzip variants |
| `bun run preview` | Serve the built game and lobby on port 4173 |
| `bun run host` | Build and serve the game and lobby on port 8080 |

For a standalone browser bundling check, run `bun build ./index.html --outdir .cache/browser`. For a playable release use `bun run build`, which also copies the runtime models, sounds and textures from `public/royale/`. The Blender generator and audio tools are optional.

For slower computers, choose **Settings → Graphics → Low**. Append `?quality=low` to the game URL to start with lightweight rendering before the menu loads. For an invite use `/?room=abc&quality=low`. This keeps your saved preset until you change Graphics yourself.

## Play with friends

Run `bun run host` to build the game and serve it alongside the lobby on `http://127.0.0.1:8080/`. Development and preview also include a lobby. For a public URL use the [hosting instructions](docs/hosting.md). Each server has its own room list. A loopback link works only on the same computer.

1. Choose **Play online**, enter a display name and use **My corgi** to adjust your look. No account is required.
2. Select a room or create one. Choose a map or Random and decide whether to fill empty slots with bots. The countdown defaults to 10 seconds. You can also choose 15 seconds, 1 minute or 3 minutes. With bot fill enabled the countdown starts immediately. Otherwise it starts with the second player.
3. Share **Copy invite** before the countdown ends. The room is also visible in the public directory. First-time visitors can enter their name and select **Join invite**. Players with a remembered name join directly.
4. Keep the host tab open. Pause shows the direct and relayed connection counts. The simulation continues during online pause and after elimination. A departing guest hands their seat to a bot if fill is enabled. If the host leaves, the match ends.

## First round

The main menu shows your dog, two others chasing a ball and a low pass by the transport. Three.js renders the scene live with one shared dog model and smaller alpine textures. The game loads the selected arena's terrain and buildings together when you pick a solo map or when the countdown starts in your online room. Audio loads by scene and event. Muting before the first sound skips audio downloads.

On iPad, choose **Tap for sound** or tap anywhere in the menu to start audio. To play silently, tap the crossed-out speaker first. If Safari pauses sound when you switch apps, the game tries to resume when you return. Tap again if Safari requires another gesture.

Select **My corgi** to choose male or female, upright ears or one folded ear on either side, six coat variations and eight bandanas. Ginger, Deep red, Honey and Fawn span the red shades. Sable has dark-tipped guard hairs. Tricolor has a red head and a dark saddle. The patterns follow the [Pembroke Welsh Corgi Club of America’s examples](https://pwcca.org/Color-of-the-PWC). The last swatch removes the bandana. Drag the model to rotate it, scroll to zoom in on the face and press C to reset the view. Move the pointer across the preview to catch the dog's eye. **Dance** pulls the camera back for an eight-second routine with a play bow, alternating paw taps, a hind-leg balance, a hip shimmy, a stepped spin and a hop.

Select **Play solo**, then choose an arena or **Random** to board with 15 rivals. Random visits all six before repeating a map. The camera sweeps past the tail, cuts to a tracking shot under the wing and then holds a wide shot of the open ramp until your corgi leaves the plane. Disabling camera effects skips the exterior shots. Your corgi trots down the centre aisle and waits at the edge while the others use four staggered lanes. Wait for the green light and the **Jump from plane** prompt. You have about 23 seconds to choose your exit while the others jump at intervals. The plane releases you automatically at the end of its run. Left-click to jump. Right-click once you are in freefall to open your parachute. You can also press Space separately for each action. Early clicks on the ramp are ignored. The parachute never opens automatically. A warning sounds at 45 m. Open above 30 m to give the canopy time to slow you down. Landing without an open canopy or hitting the ground faster than 13 m/s eliminates you. Hold Shift to descend more quickly. Aim for a roof to scout or land near a doorway to collect supplies.

Every arena has 32 buildings across a 384 m play area. Pinepeak Park features 364 pines, 350 birches and 242 [boulders](public/royale/valley/stone-credits.md). Twenty buildings on each map have a second floor. Every house has two entrances. Short gold marks on the radar show the doors. The larger buildings have gold outlines on the map. Follow the carpeted stairs for a supply case, hide behind the counter or escape through the gap in the gallery railing. Town halls have a second stairway. The camera moves closer and widens its view as you enter. You can look around the room, under the gallery and up the stairs without losing the ceiling. The roof hides your radar marker. Solid walls block sight, bites and dance pulses. You can still be spotted through an open doorway. Some opponents wait in cover until the ring forces them to move.

Press **M** or tap the radar to expand the map. Every arena shows named settlements, paths, trees and terrain. The yellow dashed line marks the flight route. On the ground, radar only reveals rivals within 15 m who are in the open. Biting and fighting sounds carry farther than the radar in the valley. The arena selector lets you pick a different map or shuffle all six. Spring pads launch you and bumpers knock you away. High ground gives a view of the pack. The covered route beneath the bridge lets you break pursuit.

## House cats

About 30% of houses have a resident cat, including 10 in Pinepeak. Check the sides of the doorway, corners and upper landings. An open door can reveal a cat from the street. Cats never appear on radar. A hiss and red eyes signal a chase. Cats pounce, outrun a sprinting corgi and follow you down stairs. They stop at the doorway. Each downward swipe deals up to 55 HP. A second hit can knock you out. Jump as the paw goes up, change direction, or use a pearl shield. Cats attack rivals too. Bites, rage and dance pulses cannot hurt cats.

## Supplies

Pinepeak starts with 191 outdoor bone treats and 36 outdoor chests. The game scatters them differently each round, keeping them clear of walls, trees, rocks and other supplies. Each of the 32 buildings has a golden biscuit on the ground floor and a chest upstairs or in the main room. A regular treat gives 12 HP, 11 rage and 25 stamina. A golden biscuit doubles the health and rage gains and completely restores stamina.

A white cross marks first aid. It restores full health and stays available if you already have 100 HP. All other chests restore 8 HP and grant one of the following rewards.

Look for coloured triangles on the map during the drop. They mark extra rooftop chests on eight buildings in each arena. The locations change every round. One Pinepeak roof always has a feather. You can also find feathers indoors and on the ground.

After touchdown, falling faster than 13 m/s costs HP. At normal gravity that is roughly a 4.5 m drop from rest. Running off a low edge is safer than jumping from the ridge. A hard landing makes your corgi yelp and lift a paw. A pearl shield absorbs the impact. Featherlight makes the fall gentler but very long drops can still hurt.

| Reward | Effect | Duration |
| --- | --- | --- |
| Zoomies | Run faster | 12 s |
| Pearl shield | Block hits while the storm can still hurt you | 14 s |
| Full rage | Fill the rage meter | Instant |
| Bone magnet | Collect treats within 6 m on the same floor | 18 s |
| Power bite | Deal 35% more bite damage | 12 s |
| Spring paws | Jump higher and recover stamina faster | 14 s |
| Featherlight | Reduce gravity for your corgi by 60% | 16 s |
| Endless stamina | Sprint without draining the stamina bar | 15 s |
| Bone broth | Recover 3 HP per second out of combat. Only found indoors. | 16 s |

Treats return after 26 seconds, golden biscuits after 40, chests after 48 and first aid after 68. Supplies wait for nearby dogs to move at least 6 m away. Restocking stops outside the safe area and when the circle shrinks below a 22 m radius.

## Controls

| Action | Controls |
| --- | --- |
| Leave the plane | Left-click, press Space or tap Jump from plane |
| Open the parachute | Right-click in freefall, press Space again or tap Open parachute |
| Glide and dive | WASD or left stick to steer, hold Shift or Dive for a faster descent |
| Expand or collapse the map | M or tap the radar |
| Move relative to the camera | WASD or arrow keys |
| Walk slowly | Hold V while moving, or nudge the touch stick. Shift takes priority. |
| Look around | Select an arena in solo mode, click the canvas or resume to capture the mouse. Move the mouse to orbit in either direction, including full vertical turns. If the cursor stays visible, hold it at an edge to continue rotating. With Mouse look off, drag with the middle mouse button. |
| Zoom and recenter | Wheel to zoom, C to reset, Z and X to rotate without a mouse |
| Snap at a nearby rival or hit a tennis ball | Click or hold the left mouse button, or press F |
| Sprint or jump | Hold Shift while moving or press Space |
| Dance | E starts a routine. Move, attack or press E again to stop. |
| Rage | Right-click or press Q at full charge, even while holding Bite |
| Pause and release the pointer | Esc or P |

Adjust **Look speed** in Settings. Enable **Keep horizon level** to stop just short of vertical while retaining full horizontal turns.

On touchscreens use the left stick, swipe the open field to look around and tap the action buttons. Sound starts on interaction. Settings has separate sliders for music, effects, barks and the announcer, plus a blood toggle, camera options and a performance display.

Full stamina lasts five seconds at a sprint. Release Shift to recover. After running out, release Shift and wait for at least 30% stamina before sprinting again.

Gold fangs mark your bite target. Standing still favors nearby rivals in the direction of the camera. Moving favors rivals ahead of your corgi. Each attack has a bark. A hit makes the other corgi flinch and yelp. Sprinting into a bite or landing the third hit of a combo produces stronger knockback. Every two uninterrupted seconds of dancing sends out a short-range pulse and adds rage. Rage lasts seven seconds, reduces incoming damage and strengthens bites. Watch the dashed circle on the radar for the next safe area. Each match has a new final location on open ground. The ring starts closing 62 seconds after the first dog lands. Four contractions alternate with holds of 20, 18 and 11 seconds. Buildings offer no protection from the storm. Low gravity, double dance power, falling tennis balls and bonus healing rotate in random order during play.

## Arenas

| Arena | Diameter at start | Distinctive features |
| --- | ---: | --- |
| [Pinepeak Park](assets/royale/valley/credits.md) | 384 m | Chalets, villas, clock towers, supply caches and [woodland trails](public/royale/valley/credits.md) |
| [Biscuit Bay](assets/royale/beach/README.md) | 384 m | Tidal pools slow movement, breaking surf, waterfront terraces, palms and a lighthouse |
| [Frostbite Falls](assets/royale/frost/credits.md) | 384 m | Slippery ice, snow tracks, aurora, glaciers, cable cars and Nordic chalets |
| [Redrock Rodeo](assets/royale/mesa/credits.md) | 384 m | Faster stamina recovery, dust devils, western storefronts and an ore tram |
| Sakura Sound | 384 m | A shallow lake with mirrored scenery, a pagoda, lanterns and drifting petals |
| [Lunar Landing](public/royale/moon/credits.md) | 384 m | Reduced gravity, airlocks, crater ridges, passing UFO and a rotating Earth |

## Implementation and assets

- [Arena loading](src/royale/arena.ts) reuses the menu scene for Pinepeak and swaps in full-size textures. After changing the valley artwork, regenerate the menu textures with `bun scripts/title-textures.ts` and `cwebp` installed.
- [Model packing](scripts/pack-dog.ts) compresses the dog during the build and leaves the editable GLB intact. [Character detail](src/royale/animal-detail.ts) selects simpler meshes as dogs and cats get smaller on screen. Close views retain the full triangle count.
- [Match](src/royale/match.ts) and [physics](src/royale/physics.ts) run a fixed 60 Hz simulation. A running dog braces against lateral pushes. Rapier exchanges the running collider for six linked bodies on impact. Light hits plant the paws while a heavy impact knocks the dog over. Joint motors help it stand back up on slopes. The [renderer](src/royale/stage.ts) interpolates movement and joint rotation between ticks. [Fang sweeps](src/royale/fangs.ts) test two canine arcs against the head, ribcage and pelvis. [Effects](src/royale/impact.ts) draw short glints, splashes and optional blood droplets.
- The [follow camera](src/royale/camera.ts) sweeps a sphere from the dog's body to the target and then toward the camera. It checks the fixed physics geometry and the oriented bounds of furniture, eaves and other architectural details. The arm retracts immediately and extends gradually after clearing cover.
- [Airlift](src/royale/drop.ts) simulates departure, glide and landing on the same clock as the ground game. [FlightView](src/royale/flight-view.ts) renders the aircraft, ramp, suspension lines and fabric canopies. [Shelters](src/royale/shelters.ts) drive construction, Rapier colliders and route planning. The [building textures](public/royale/lodges/CREDITS.md) use Poly Haven materials.
- Each [dog](src/royale/dog.ts) has its own cadence, leading paw, stride length, foot lift and head carriage. The [movement sounds](assets/royale/audio/paws.md) follow individual paw contacts, ground material, jumping and breathing effort. On the aircraft, paw placement follows distance along the moving deck. The exit command starts the crouch. The last push drives the launch, the sound of the paws leaving the deck and the side view of the jump. Disabling camera effects skips the side view.
- [Cats](src/royale/cats.ts) share a [skinned mesh](src/royale/cat-model.ts) with eight builds and [coat patterns](src/royale/cat-coat.ts). Each round shuffles the eight appearances before reusing one. [Room paths](src/royale/cat-paths.ts) connect both doors and floors to each [ambush spot](src/royale/cat-hideouts.ts). [Every cat](src/royale/cat-view.ts) has its own skeleton and paw shadows. The [wrist trajectory](src/royale/cat-swat.ts) shares timing with sound and damage. Each swat locks one target and checks reach and visibility again on contact. Rivals remember the danger for 12 seconds after a hit.
- [Rivals](src/royale/brain.ts) plan around the bridge and bumpers, weigh threats and pickups, lead moving targets and respond to shields and the shrinking ring. [Terrain](src/royale/ground.ts) drives the geometry, physics height fields and surface effects.
- On High and Ultra each arena loads a local [HDR panorama](public/royale/lighting/credits.md) for indirect light and reflections. [Lighting](src/royale/environment.ts) keeps the original fill lights at full strength if floating-point targets or a panorama are unavailable. [Sun shadows](src/royale/sun-shadows.ts) sharpen near contact and soften with distance from the caster. Pinepeak blends into baked tree and building shade at range. [Lodge details](src/royale/lodges/detail.ts), vegetation, terrain, loot and fur density transition gradually with distance.
- [Screen-space rays](src/royale/rays.ts) add local bounce light, occlusion and reflections, plus shadow-map sampling for light scattering. They require floating-point render targets and only see geometry in the depth buffer. The [Sakura lake](src/royale/lake.ts) also renders a separate mirrored camera, while the ocean uses sky and approximate boat reflections.
- [Low](src/royale/graphics.ts) caps the 3D view at the pixel count of 1280 × 720, keeps the interface at native resolution and skips HDR downloads, dynamic sun shadows, screen-space rays and the second lake camera. It reduces grass density, particles and distant character detail while keeping the player model and simulation intact.
- [Shortstack](assets/royale/dog/README.md) uses a 49-joint Blender rig. The full-length tail has seven joints and a white tip. Each dog's [wag](src/royale/tail.ts) responds to movement, turns, dance beats, wind and falls. Its guide includes the editable source, reproducible GLB export, two ImageGen coat maps, movement references. The [music and audio guide](assets/royale/audio/README.md) lists the five licensed music tracks, recorded barks, commentary, effects and rebuild scripts.
- [Image generation manifest](assets/royale/imagegen.json) records the prompts for the included UI and scenery. Each output path is relative to the repository root. The menu uses the title and two arena atlases. Sakura Sound uses the Fuji panorama and transparent blossom spray. Its grass, stone, water detail and structural materials reuse the Valley, Mesa, Beach and [prop textures](public/royale/toys/credits.md).
- [Barlow](https://github.com/google/fonts/tree/main/ofl/barlow) is bundled with the [SIL Open Font License](public/royale/ui/Barlow-OFL.txt). Arena credits link the individual sources. [Solar System Scope](https://www.solarsystemscope.com/textures/) supplied the lunar scene's Earth, cloud, city and sky textures under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). They are downsampled, converted to WebP and shaded in real time.

## Verification

Run `bun run test` and `bun run build` for a strict TypeScript check and production bundles. The `tests/royale*.test.ts` suites cover aircraft exits, manual canopy deployment and impact speed, stamina use and recovery, cat encounters and dodges, all 192 buildings, roof heights, door clearance, storm phases, pose continuity, planted paws, turns and dance interruptions, decision making, bite sweeps, shields, physical terrain agreement, ragdoll recovery and complete seeded matches in every arena. Multiplayer tests cover live WebSocket rooms, short packet loss, replicated poses, exits, storm timing and final results.
