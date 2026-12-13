// atan jumps by a full turn at the back of the panorama. RepeatWrapping
// handles the texels, but implicit mip selection still sees that jump.
// Measure the shortest horizontal step on both screen axes before filtering.
export const panoramaGLSL = `
  vec3 samplePanorama(sampler2D photo, vec2 uv, float bias) {
    vec2 dx = dFdx(uv), dy = dFdy(uv);
    dx.x -= round(dx.x);
    dy.x -= round(dy.x);
    float scale = exp2(bias);
    return textureGrad(photo, uv, dx * scale, dy * scale).rgb;
  }
`;
