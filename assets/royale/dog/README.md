# Shortstack

Shortstack is the original Pembroke model for Corgi Rush. The [Blender generator](../../../scripts/royale/dog/pembroke.py) builds the neutral mesh, armature, skin weights and groom in [shortstack.glb](../../../public/royale/dog/shortstack.glb). The generated Blender project stays local.

The game uses arena lighting and a Three.js shader for the undercoat, six coat variations and optional neckwear. The [wardrobe settings](../../../src/royale/coats.ts) control the shade, white blaze and dark tipping on the back. The red-headed tricolor’s dark saddle follows the example in the [Pembroke Welsh Corgi Club of America’s photo guide](https://pwcca.org/Color-of-the-PWC).

The [AKC photographs](https://www.akc.org/dog-breeds/pembroke-welsh-corgi/), a profile view and an agility photo served as visual references. The original [head and ruff](ruff.png) and [body](coat.png) texture sources were generated with ImageGen. Both PNGs are packed inside the editable Blender file. The game loads full-resolution WebP copies alongside the GLB and uses the author's masks to keep the printed eyes and mouth off the moving parts of the face.

Both development and production builds [pack the dog](../../../scripts/pack-dog.ts) with Meshoptimizer and cache the result in `.cache`. Positions on the shared skin, the index sequence, bone weights, masks and UVs stay intact. The packer rounds individual guard hair coordinates to 1/65536 of a metre and encodes normals with 13-bit octahedral compression. It expects the generator's single skinned primitive with one buffer view per attribute and 32-bit indices.

## Rebuild

From the repository root with Blender 5.2 installed, run

```sh
blender -b --factory-startup --python-exit-code 1 --python scripts/royale/dog/pembroke.py
```

This command overwrites the source GLB and writes a local shortstack.blend. Keep any manual edits separately. After replacing a PNG, rebuild the texture copies with libwebp and run the game build.

```sh
for texture in coat ruff; do
  cwebp -q 94 -m 6 -sharp_yuv "assets/royale/dog/$texture.png" -o "public/royale/dog/$texture.webp"
done
bun run build
```

The bandana follows the same elliptical sections and skin weights as the ruff. Both hems turn inward to meet the coat. The tag hangs from a ring that pivots at the eyelet, with a matching pair of anchors on the head and chest. This keeps the tag attached as the neck bends and twists.

The generator uses a deterministic seed and places tapered locks by area across the body surface. Their normals follow the skin to soften the lighting. The player gets the full groom, while other runners draw fewer locks from the same vertex buffers. The single skinned primitive has 49 joints. A shared, mipmapped texture follows the fur direction in the game. The Blender material uses the `Groom` attribute for its directional fibers. The shader reads roughness, coat variation, bandana tint and optical surface from successive channels of `_LOOK`. The last channel selects claw at 0.125, catchlight at 0.25, paw pad at 0.375, cornea at 0.5 and nose at 0.75. Grooves in a small cellular texture break up light across the pads and nose. The two UV pairs in `_PROJECTION` follow the skin. The first three channels of `_COATMASK` weight the frontal, profile and body maps. Its last channel separates the bandana from the coat.

The runtime [animator](../../../src/royale/dog.ts) drives the bones procedurally. Its space uses +Y up, +Z forward and a foot-level origin. The six physics transforms control the torso, head, front left, front right, back left and back right limbs in that order. The [face controller](../../../src/royale/expression.ts) coordinates eye and head tracking, upper and lower lids, independent ear tips, sniffing and post-exercise panting. The upper lip lifts over a fixed gumline to expose the canines. The mobile whisker pads meet the lower jaw during sniffing. The tongue retracts before the jaws meet.

## Motion

The model follows the head, coat and body proportions in the [Pembroke Welsh Corgi Club breed standard](https://pwcca.org/AKC-Breed-Standard). The footfall sequence follows the walk, trot and rotary gallop described in [Canine Gait Analysis, Table 1](https://todaysveterinarypractice.com/wp-content/uploads/sites/4/2016/05/2016-0304_Rehab-Gait-Analysis.pdf). During ground contact the animator accounts for the dog's translation and rotation before solving each elbow, wrist, stifle and hock.

The undocked tail has seven joints extending back from the pelvis, with longer cream feathering underneath and a white tip. Each runner has an individual wag frequency and range. The [tail animation](../../../src/royale/tail.ts) transfers movement from one joint to the next through damped springs. The tip follows the base with a delay, lifts in free fall and drops under the canopy. During a tumble, each link checks the terrain below it and bends along the surface.

The dance runs for 16 beats at 120 BPM. Shortstack bows, lifts alternating forepaws, balances on the hind feet, shows the paw pads, shakes the hips, steps around in a full turn and hops. Jaw accents land at 2, 3.5 and 7.5 seconds.

Run `bun run test tests/asset-delivery.test.ts tests/royale-{animation,paws,strides,recovery}.test.ts` to compare the delivered model with the source and sample the rig at different frame rates, including planted turns, gait changes, expressions, dance interruptions, impacts and recovery. The paw test checks all 20 contact patches on the skinned mesh at rest, at a walk and at a gallop.
