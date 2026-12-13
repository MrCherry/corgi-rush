import * as T from "three";

// Each level adds geometry to a permanent shell. Stop submitting a level
// only after its coverage has reached zero, in either direction of travel.
const trim = { full: 68, end: 96 };
const fittings = { full: 29, end: 44 };
export const lodgeEye = { value: new T.Vector3() };

export function lodgeLevel(distance: number) {
  return distance < fittings.end ? 2 : distance < trim.end ? 1 : 0;
}

// The shadow camera has its own cameraPosition. Both passes must instead
// measure the same distance from the player's eye to the building origin.
export function fadeLodge(
  shader: T.WebGLProgramParametersWithUniforms,
  glass = false,
) {
  shader.uniforms.lodgeEye = lodgeEye;
  shader.vertexShader =
    `${glass ? "" : "attribute vec4 room;"}
     uniform vec3 lodgeEye;
     varying float vLodgeCoverage;
    ` +
    shader.vertexShader.replace(
      "#include <project_vertex>",
      `#include <project_vertex>
        float tier = ${glass ? "1." : "room.w"};
        float rangeToLodge = distance(lodgeEye, modelMatrix[3].xyz);
        vLodgeCoverage = tier < .5 ? 1. : 1. - (tier < 1.5
          ? smoothstep(${trim.full}., ${trim.end}., rangeToLodge)
          : smoothstep(${fittings.full}., ${fittings.end}., rangeToLodge));
      `,
    );
  shader.fragmentShader =
    "varying float vLodgeCoverage;\n" + shader.fragmentShader;
  if (glass) return;

  // Interleaved gradient noise is stable across frames. Opaque details
  // still write depth and overlapping surfaces use the same pixel mask.
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <alphatest_fragment>",
    `#include <alphatest_fragment>
     if (vLodgeCoverage < 1.) {
       float threshold = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715))));
       if (threshold >= vLodgeCoverage) discard;
     }`,
  );
}

export const lodgeDepth = new T.MeshDepthMaterial({
  depthPacking: T.RGBADepthPacking,
});
lodgeDepth.onBeforeCompile = (shader) => fadeLodge(shader);
