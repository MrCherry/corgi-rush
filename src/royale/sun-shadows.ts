import { DirectionalLight, ShaderChunk, type Scene } from "three";

// Keep r180's 16 PCFSoft depth taps. On an orthographic light the depth
// difference is proportional to the blocker-to-receiver distance. Use it
// to widen the filter beneath a canopy while keeping toes in sharp focus.
const sunlight = `
  #elif defined( SHADOWMAP_TYPE_PCF_SOFT ) && NUM_DIR_LIGHT_SHADOWS > 0 && NUM_SPOT_LIGHT_SHADOWS == 0
    vec2 grid = shadowCoord.xy * shadowMapSize - .5;
    vec2 corner = floor(grid) - .5;
    vec4 taps = vec4(-1., 0., 1., 2.);
    vec4 dx = abs(taps - fract(grid.x)), dy = abs(taps - fract(grid.y));
    mat4 blocked;
    float spread = 0.;
    for (int row = 0; row < 4; ++row) {
      vec4 gap;
      for (int col = 0; col < 4; ++col) {
        vec2 uv = (corner + vec2(float(col), float(row))) / shadowMapSize;
        gap[col] = shadowCoord.z - unpackRGBAToDepth(texture2D(shadowMap, uv));
      }
      blocked[row] = step(vec4(1.e-7), gap);
      // Fade taps into the blocker estimate as they enter the footprint.
      spread += dot(clamp(gap * shadowRadius, 0., 2.), 2. - dx) * (2. - dy[row]) / 8.;
    }

    // A separable tent centred at the actual sub-texel position. Normalise
    // both axes so fully occluded ground stays still as the camera moves.
    float width = mix(1.16, 2., smoothstep(0., 1., spread));
    vec4 wx = max(width - dx, 0.);
    vec4 wy = max(width - dy, 0.);
    float cover = dot(wx, blocked * wy) / (dot(wx, vec4(1.)) * dot(wy, vec4(1.)));

    // Blend into the distant baked tree shade before reaching the edge
    // of the moving shadow camera, instead of cutting through a building.
    vec2 edge = abs(shadowCoord.xy - .5);
    shadow = 1. - cover * (1. - smoothstep(.34, .495, max(edge.x, edge.y)));
`;

// Install before the first material compiles. Leave spot, point and other
// filter modes on their native paths, including after a hot reload.
function installSunFilter() {
  const marker = "#elif defined( SHADOWMAP_TYPE_PCF_SOFT )";
  const chunk = ShaderChunk.shadowmap_pars_fragment;
  if (!chunk.includes(sunlight))
    ShaderChunk.shadowmap_pars_fragment = chunk.replace(
      marker,
      sunlight + marker,
    );
}

export class SunShadows {
  private active?: DirectionalLight;
  constructor() {
    installSunFilter();
  }
  configure(scene: Scene, quality: number, limit: number) {
    const key = scene.children.find(
      (c): c is DirectionalLight =>
        c instanceof DirectionalLight && c.castShadow,
    );
    // Arenas are cached for replay. Only the active one needs a GPU atlas.
    if (this.active && this.active !== key) {
      this.active.shadow.map?.dispose();
      this.active.shadow.map = null;
    }
    this.active = key;
    if (!key) return;
    const size = Math.min(limit, [2048, 3072, 4096][quality] ?? 2048);
    key.shadow.mapSize.set(size, size);
    key.shadow.map?.setSize(size, size);
  }
}
