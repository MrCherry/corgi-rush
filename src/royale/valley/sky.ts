import { panoramaGLSL } from "../panorama";

// Both the horizon and the distant terrain sample this same sky. A single
// atmosphere across the far clipping plane keeps the view seamless in flight.
export const skyGLSL = `
  ${panoramaGLSL}
  uniform sampler2D alps, clouds;
  uniform float wind;
  vec3 ridgeLight(vec3 ray) {
    vec3 d = normalize(ray);
    float u = .75 + atan(d.x,-d.z)*.15915494;
    // The high ridgeline sits beyond the modeled foothills. Lower
    // its apparent horizon as we climb above the valley floor.
    float rise = clamp((cameraPosition.y-5.)/325.,0.,.33);
    float elevation = atan(d.y+rise, length(d.xz));
    float el = atan((d.y+rise)*1.06, length(d.xz))*.31830989 + .003;
    // Map back into the 4096 x 640 horizon strip of the original 2:1 panorama.
    float v = (200.+2048.*el)/640.;
    vec3 ridge = samplePanorama(alps,vec2(u, v),0.);
    float altitude = atan((d.y+rise)*1.58, length(d.xz))*.31830989;
    vec3 sky = samplePanorama(clouds,vec2(u+wind+.037,.569+.86*altitude),0.);
    float mask = max(smoothstep(.315,.51,ridge.b)*smoothstep(.0,.032,el),smoothstep(.165,.20,el));
    ridge = ridge * vec3(1.17,1.22,1.28) + vec3(.044,.075,.103);
    float white = smoothstep(.42,.82,sky.r);
    sky = mix(sky*vec3(.4,1.06,1.31),sky*vec3(1.12,1.045,1.),white);
    sky += vec3(.075,.052,.026)*(1.-smoothstep(.018,.138,elevation));
    vec3 color = mix(ridge,sky,mask);
    float glow = max(0.,dot(d,normalize(vec3(-32.,28.,-23.))));
    color += vec3(1.,.64,.22)*pow(glow,18.)*.56;
    color += vec3(1.,.85,.58)*(.68*pow(glow,265.)+8.*smoothstep(.99993,.99998,glow));
    // Keep the near fields in the panorama below the haze layer
    // while airborne, so only the photographic peaks show through.
    float flight = smoothstep(5.,68.,cameraPosition.y);
    float mist = smoothstep(mix(-.045,.014,flight),mix(.052,.185,flight),d.y+rise);
    return mix(mix(vec3(.485,.708,.864),vec3(.317,.49,.596),flight),color,mist);
  }
`;
