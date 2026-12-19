export const waterGLSL = `
  float resolveRipples(vec2 p) {
    vec2 dx=dFdx(p),dy=dFdy(p);
    float metersPerPixel=sqrt(abs(dx.x*dy.y-dx.y*dy.x));
    return 1.-smoothstep(.035,.17,metersPerPixel);
  }
`;
