import { DataTexture, FloatType, RedFormat } from "three";
import { heightField, resolution } from "./ground";

const maps: DataTexture[] = [];
export function groundMap(region: number) {
  if (maps[region]) return maps[region];
  const { count, heights } = heightField(region);
  const map = new DataTexture(
    heights,
    count + 1,
    count + 1,
    RedFormat,
    FloatType,
  );
  map.needsUpdate = true;
  return (maps[region] = map);
}

// Sample the same triangle as the heightfield. Reflection tests, shallow
// pools, grass and contact shadows must follow the roads up to each door.
export const elevationGLSL = `
uniform highp sampler2D terrainHeights;
float elevationAt(int region,vec2 xz){
  float density=float[${resolution.length}](${resolution.map((n) => n.toFixed(1)).join(",")})[region];
  float cells=float(textureSize(terrainHeights,0).x-1);
  vec2 p=xz.yx*density+cells*.5;
  if(any(lessThan(p,vec2(0.))) || any(greaterThanEqual(p,vec2(cells))))return 0.;
  ivec2 origin=ivec2(p);
  vec2 f=fract(p);
  int d=1;
  if(f.x+f.y>1.){
    origin+=ivec2(1);
    f=1.-f;
    d=-1;
  }
  float a=texelFetch(terrainHeights,origin,0).r;
  float b=texelFetch(terrainHeights,origin+ivec2(d,0),0).r;
  float c=texelFetch(terrainHeights,origin+ivec2(0,d),0).r;
  return a+(b-a)*f.x+(c-a)*f.y;
}`;
