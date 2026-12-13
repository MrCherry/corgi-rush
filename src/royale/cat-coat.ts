import * as T from "three";

// Mackerel, ginger, seal point, calico, silver, tuxedo, forest and blue.
const eyes = [
  0xb7bd69, 0xd59c48, 0x7dc7ea, 0x9ebd61, 0x83ba93, 0xb4cd72, 0xdcbe68,
  0xd68736,
];
const faces = { value: null as T.Texture | null };
const fur = { value: null as T.Texture | null };

export async function loadCatCoats() {
  const loader = new T.TextureLoader().setPath("/royale/cats/");
  [faces.value, fur.value] = await Promise.all(
    ["faces.webp", "fur.webp"].map(async (file) => {
      const tex = await loader.loadAsync(file);
      tex.colorSpace = T.SRGBColorSpace;
      tex.anisotropy = 4;
      return tex;
    }),
  );
}

// All sampling uses the rest pose. A strand and the skin at its root keep
// the same markings through head turns, jaw motion and the full paw arc.
const varyings = `
varying vec3 catPos;
varying vec3 catN;
varying float catPart;
varying float catRegion;
`;
const coat = `
uniform sampler2D catFaces;
uniform sampler2D catFur;
uniform int catLook;
uniform float catRage;
uniform vec3 catEye;

vec3 catTile(sampler2D atlas, int tile, vec2 uv) {
  vec2 origin=vec2(float(tile%2),float(tile/2));
  vec2 coord=(origin+clamp(uv,vec2(.019),vec2(.981)))*.5;
  return texture2D(atlas, vec2(coord.x,1.-coord.y)).rgb;
}

float catLight(vec3 c) { return dot(c,vec3(.27,.64,.09)); }

// Align the eyelids, nose bridge and chin for the four different faces.
// Project only the surrounding coat. Eyeballs and nose have their own mesh.
vec4 landmarks(int tile) {
  // Midpoint of eyes, half spacing and tip of nose in the source tile.
  vec4 marks=vec4(.516,.462,.175,.679);
  if(tile==1) marks=vec4(.512,.477,.170,.694);
  if(tile==2) marks=vec4(.523,.525,.173,.763);
  if(tile==3) marks=vec4(.514,.524,.179,.759);
  return marks;
}

vec3 catMask(vec3 p,int tile) {
  vec4 marks=landmarks(tile);
  float x=p.x/.072;
  float y=p.y-.764;
  float v=marks.y-y*(y>0. ? (marks.y-.178)/.135 : (marks.w-marks.y)/.056);
  if(p.y<.708) v=marks.w+(.708-p.y)*(.905-marks.w)/.063;
  vec2 uv=vec2(marks.x+x*marks.z,v);
  // Keep the eyelid pigment but never project a second iris onto the fur.
  vec2 eye=vec2(marks.x+sign(x)*marks.z,marks.y);
  vec2 r=vec2(.082,.071);
  vec2 q=(uv-eye)/r;
  uv=eye+r*q/max(.001,min(1.,length(q)));
  float muzzle=smoothstep(marks.w-.08,marks.w-.02,v);
  float halfNose=.079*muzzle*(1.-smoothstep(marks.w,marks.w+.085,v));
  uv.x=marks.x+sign(x)*max(abs(uv.x-marks.x),halfNose);
  return catTile(catFaces,tile,uv);
}

vec3 catCoat() {
  vec3 p=catPos;
  float ax=abs(p.x);
  bool head=catRegion>.5 && catRegion<1.5;
  bool leg=catRegion>1.5 && catRegion<3.5;
  bool tail=catRegion>3.5 && catRegion<4.5;
  bool ear=catRegion>4.5;
  int tile=catLook<4?catLook:0;
  // Wrap the flank up and over the spine. Offset the far side of the pelt.
  vec2 uv=vec2(.49+p.z*.89-.12*p.x,.5-(p.y-.525)*1.66+.23*ax);
  if(head) uv=vec2(.51+p.x*1.47+.4*(p.z-.35),.98-(p.y-.55)*2.);
  if(ear) uv=vec2(.32+p.x,.25+(p.y-.8)*2.);
  if(tail) uv=vec2(.5+p.x*3.,.1-(p.z+.4)*.85);
  vec3 base=catTile(catFur,tile==2?2:tile,uv);
  // Finer guard hairs on the limbs, muzzle and chest.
  vec2 detailUV=vec2(p.x*1.94+p.z*1.53,p.y*1.8-p.z*.55);
  if(leg) detailUV=vec2(p.x*2.7+p.z*2.37,p.y*1.9-p.z*.26);
  if(tail) detailUV=vec2(p.x*3.15+p.y*2.92,p.z*1.5);
  float detail=catLight(catTile(catFur,2,.07+.86*abs(fract(detailUV+.15)*2.-1.)));
  float grain=clamp(.65+detail*1.95,.72,1.42);
  vec3 ivory=vec3(.83,.787,.698)*grain;
  vec3 seal=vec3(.045,.026,.021)*grain;
  float bib=smoothstep(.22,.39,p.z-.36*ax)*smoothstep(.71,.92,1.4-p.y);
  float white=0.;
  float mask=0.;
  if(head) {
    mask=smoothstep(.363,.472,p.z)*(1.-smoothstep(.14,.187,ax));
    mask*=smoothstep(.617,.665,p.y)*(1.-smoothstep(.871,.916,p.y));
  }
  if(catLook==2) {
    float point=1.-smoothstep(.135,.39,p.y);
    point=max(point,smoothstep(.393,.55,p.z));
    if(ear || tail) point=1.;
    base=mix(vec3(.72,.563,.409)*grain,seal,point);
  } else if(catLook==3) {
    white=max(bib,1.-smoothstep(.235,.40,p.y));
    if(ear) base=(p.x<0.?vec3(.53,.225,.07):vec3(.027,.022,.021))*grain;
  } else {
    if(leg || tail){
      float a=tail?(-p.z-.39)*49.:p.y*57.+p.z*10.;
      float ring=smoothstep(.08,.99,cos(a+7.*p.x+grain*1.3+.38*sin(23.*p.z+46.*p.y)));
      vec3 stripe=catLook==1?vec3(.71,.35,.135):vec3(.29,.194,.115);
      vec3 ringed=stripe*grain*(1.-ring*(catLook==1?.42:.81));
      if(leg) ringed=mix(ivory*.73,ringed,smoothstep(.07,.235,p.y+.022*grain));
      base=mix(base,ringed,tail?1.:1.-smoothstep(.28,.565,p.y));
      if(tail) base*=.26+.74*smoothstep(-1.17,-1.07,p.z);
    }
    white=.43*bib;
  }
  if(head) {
    vec3 face=catMask(p,tile);
    base=mix(base,face,mask);
    white*=1.-mask;
  }
  float l=catLight(base);
  if(catLook==4) {
    base=vec3(.92,.97,1.)*pow(l,.68);
    white=max(white,1.-smoothstep(.075,.16,p.y));
  }
  if(catLook==5 || catLook==7) {
    float grey=grain*(.62+min(.58,l*1.6));
    if(catLook==5) {
      base=vec3(.021,.022,.026)*grey;
      float blaze=1.-smoothstep(.008,.025,ax+1.25*max(0.,p.y-.71)+.008*p.x);
      float muzzle=1.-smoothstep(.064,.091,length(vec2(p.x,(p.y-.663)*1.38)));
      white=max(bib,1.-smoothstep(.11,.155,p.y+.065*p.x));
      white=max(white,smoothstep(.47,.53,p.z)*max(blaze,muzzle));
    } else {
      white=0.;
      base=vec3(.138,.159,.189)*grey;
    }
  }
  if(catLook==6) {
    base=mix(vec3(.009,.007,.006),vec3(.68,.415,.194),l*1.76);
    white=max(bib,1.-smoothstep(.185,.24,p.y));
    if(head) white=max(white,(1.-smoothstep(.665,.718,p.y))*smoothstep(.405,.50,p.z));
  }
  vec3 color=mix(base,ivory,white);
  if(ear) {
    // Sample the fan of fine hairs inside each pinna from its own side.
    float h=clamp((p.y-.80)/.189,0.,1.);
    float u=.50+sign(p.x)*(.288+(ax-.113)*1.58+.012*h);
    vec3 lining=catTile(catFaces,tile,vec2(u,.282-.264*h));
    float inset=smoothstep(1.,6.5,catPart)*smoothstep(.01,.17,h);
    color=mix(color,mix(lining,vec3(.33,.145,.128)*grain,.21),inset);
  }
  if(head){
    float socket=length(vec2((ax-.072)/.044,(p.y-.764-.16*(ax-.072))/.032));
    color*=1.-mask*.71*(1.-smoothstep(.75,1.24,socket));
    if(catLook!=2 && catLook!=7)
      color=mix(color,ivory*.86,smoothstep(.454,.542,p.z)*(1.-smoothstep(.646,.674,p.y)));
  }
  // Soft occlusion beneath the muzzle, inside the legs and around toes.
  float light=1.-.31*max(0.,-catN.y);
  if(catRegion<.5) {
    float throat=smoothstep(.226,.39,p.z)*smoothstep(.40,.63,p.y);
    light*=1.-.54*throat;
    if(catLook==0 || catLook==1 || catLook==4) color=mix(color,ivory*.78,.31*bib);
  }
  if(leg) {
    light*=.69+.31*smoothstep(.057,.117,ax);
    light*=.48+.52*smoothstep(.012,.065,p.y);
  }
  return color*light*(1.+.47*(grain-1.));
}
`;

const surface = `
#include <color_fragment>
float coverage=smoothstep(.15,.55,length(vViewPosition));
if(coverage<1. && fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))>coverage)discard;
bool pinna=catRegion>4.5;
bool hair=abs(catPart-1.)<.1 || (pinna && catPart>=1.);
bool iris=!pinna && abs(catPart-2.)<.1;
bool glint=!pinna && abs(catPart-3.)<.1;
bool pupil=!pinna && abs(catPart-4.)<.1;
bool leather=!pinna && abs(catPart-5.)<.1;
bool gums=!pinna && abs(catPart-6.)<.1;
if(hair) diffuseColor.rgb*=catCoat()*1.23;
if(iris) {
  vec2 e=vec2(abs(catPos.x)-.072,catPos.y-.764)/.033;
  e.y-=.17*e.x;
  float radius=length(e);
  float a=atan(e.y,e.x);
  float fib=.94+.09*sin(76.*a+radius*7.)+.08*sin(135.*a-radius*11.);
  float rim=1.-.84*smoothstep(.68,1.,radius);
  int tile=catLook<4?catLook:0;
  vec4 mark=landmarks(tile);
  // Draw the iris pigmentation from the lower, unreflected arc of the eye.
  vec2 source=vec2(mark.x+mark.z,mark.y)+vec2(.044*e.x,.02+.022*abs(e.y));
  vec3 pigment=catTile(catFaces,tile,source);
  vec3 tint=mix(catEye,pigment,catLook<4?.53:.23);
  tint=mix(tint,vec3(.63,.021,.005),catRage);
  float shade=.37+1.12*(1.-smoothstep(-.24,.46,e.y));
  diffuseColor.rgb*=tint*rim*fib*shade;
}
if(leather) {
  vec3 nose=catLook==2 || catLook==7 ? vec3(.047,.029,.029) :
    (catLook==0 || catLook==6 ? vec3(.36,.127,.073) : vec3(.74,.28,.234));
  float ridge=1.-.48*exp(-abs(catPos.x)*780.);
  float grain=fract(52.982*fract(dot(floor(catPos.xy*1530.),vec2(.06711,.005837))));
  diffuseColor.rgb*=nose*ridge*(.60+.56*smoothstep(.698,.719,catPos.y))*(.84+.32*grain);
}
if(gums) diffuseColor.rgb*=.32+.63*smoothstep(.47,.586,catPos.z);
`;

export function catMaterial(id: number) {
  const look = id % eyes.length;
  const aggression = { value: 0 };
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.9,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      catRage: aggression,
      catEye: { value: new T.Color(eyes[look]) },
      catLook: { value: look },
      catFaces: faces,
      catFur: fur,
    });
    shader.vertexShader =
      "attribute float feature; attribute float region;\n" +
      varyings +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
        #include <begin_vertex>
        catPart=feature;
        catPos=position;
        catN=normal;
        catRegion=region;
      `,
      );
    shader.fragmentShader =
      varyings +
      coat +
      shader.fragmentShader
        .replace("#include <color_fragment>", surface)
        .replace(
          "#include <normal_fragment_maps>",
          `
          #include <normal_fragment_maps>
          if(!gl_FrontFacing && hair) normal=-normal;
          // Resolve hair direction up close without a second normal atlas.
          float fiber=catLight(diffuseColor.rgb);
          vec2 slope=vec2(dFdx(fiber),dFdy(fiber));
          if(hair) normal=normalize(normal-vec3(clamp(slope,vec2(-.2),vec2(.2)),0.)*.63);
        `,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `
          #include <roughnessmap_fragment>
          if(iris || pupil || glint) roughnessFactor=.265;
          if(leather || gums) roughnessFactor=.43;
        `,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `
          #include <emissivemap_fragment>
          if(iris) totalEmissiveRadiance+=diffuseColor.rgb*(.13+catRage*.72);
          if(glint) totalEmissiveRadiance+=vec3(.38);
        `,
        );
  };
  return { material, aggression };
}
