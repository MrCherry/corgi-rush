import { defaultAppearance, type Appearance } from "./appearance.ts";
import { markings } from "./coats.ts";
import { tailMotion } from "./tail.ts";
import { expression } from "./expression.ts";
import { teeth, biteDuration, biteRecovery } from "./fangs.ts";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";

interface PhysicalPart {
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
}

export interface DogPose {
  rampDistance?: number;
  pushOff?: number;
  leapTime?: number;
  suspension?: number;
  groundHeight?: (x: number, z: number, y: number) => number;
  verticalSpeed?: number;
  activeRecovery?: boolean;
  brace?: number;
  clearance?: number;
  gazeYaw?: number;
  gazePitch?: number;
  attentive?: boolean;
  time: number;
  dt: number;
  speed: number;
  turn: number;
  airborne: boolean;
  /** Seconds remaining in the brief recovery from a damaging fall. */
  sore?: number;
  bite: number;
  /** Seconds since the attacking teeth first made contact. */
  biteContact?: number;
  /** Incoming impulse in the victim's local frame and seconds since impact. */
  hit?: { x: number; z: number; age: number };
  angry: boolean;
  dance: number;
  limp: number;
  parts?: PhysicalPart[];
}

export interface Dog {
  root: THREE.Group;
  body: THREE.Bone;
  paws: THREE.Bone[];
  /** Touchdowns since the preceding pose. Bits 0..3 follow paws (FL, FR, BL, BR). */
  readonly pawStrikes: number;
  pose(state: DogPose): void;
  setVisibility(weight: number): void;
  updateCoat(projectedSize: number, indoors: number, low?: boolean): void;
}

const { sin, cos, PI, min, max } = Math;
const tau = PI * 2;
const contactTolerance = 0.0005;
const { smoothstep, damp, lerp, clamp } = THREE.MathUtils;
const jawOrigin = { x: 0, y: 0.52, z: 0 };

// A shared mipmapped undercoat fills gaps between the geometric guard hairs.
// Short and long fibers overlap in a seamless tile. The spare channels hold
// fine grain and the rounded islands of skin on the nose.
function undercoat() {
  let seed = 127;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const size = 256;
  const strands = new Float32Array(size * size);
  const index = (x: number, y: number) => (y & 255) * size + (x & 255);
  for (let strand = 0; strand < 8300; strand++) {
    const x = random() * size,
      y = Math.floor(random() * size);
    const length = 8 + Math.floor(random() * 44);
    const arc = random() * 3 - 1.5;
    const shade = random() - 0.49;
    for (let i = 0; i < length; i++) {
      const taper = sin((PI * i) / length);
      const point = x + taper * arc;
      const start = Math.floor(point),
        f = point - start;
      strands[index(start, y + i)] += shade * taper * (1 - f);
      strands[index(start + 1, y + i)] += shade * taper * f;
    }
  }
  const bytes = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < strands.length; i++) {
    const x = i % size,
      y = Math.floor(i / size);
    bytes[i * 4] = 128 + strands[i] * 110;
    bytes[i * 4 + 1] =
      128 + 78 * (strands[index(x + 1, y)] - strands[index(x - 1, y)]);
    bytes[i * 4 + 2] = random() * 255;
  }
  // Tile the cells in both directions. The difference between the two
  // nearest distances gives a narrow groove where adjacent cells meet.
  const cells = Array.from({ length: 32 * 32 }, () => [
    0.1 + random() * 0.8,
    0.1 + random() * 0.8,
  ]);
  for (let i = 0; i < strands.length; i++) {
    const x = (i % size) / 8,
      y = Math.floor(i / size) / 8;
    let first = Infinity,
      second = Infinity;
    for (let v = Math.floor(y) - 1; v <= Math.floor(y) + 1; v++) {
      for (let u = Math.floor(x) - 1; u <= Math.floor(x) + 1; u++) {
        const [dx, dy] = cells[(u & 31) + (v & 31) * 32];
        const d = (x - u - dx) ** 2 + (y - v - dy) ** 2;
        if (d < first) {
          second = first;
          first = d;
        } else second = Math.min(d, second);
      }
    }
    const ridge = smoothstep(Math.sqrt(second) - Math.sqrt(first), 0, 0.235);
    bytes[i * 4 + 3] = (95 + 148 * ridge) * (1 - 0.42 * first);
  }
  const texture = new THREE.DataTexture(
    new Uint8Array(bytes.buffer),
    size,
    size,
  );
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

const surfaceVaryings = `
  varying vec4 vLook, vProjection;
  varying vec3 vCoatMask;
  varying vec3 restPoint, restNormal;
`;
const groomShader = `
  uniform sampler2D fibers, headCoat, bodyCoat;
  uniform vec3 bandana;
  uniform vec3 dye;
  uniform vec4 markings; // saddle density, blaze width, lateral offset, flank height
  // Follow the ruff, flanks, pasterns and forehead in undeformed coordinates
  // so the pattern cannot slide as the skeleton bends.
  vec3 comb(vec3 p, vec3 n){
    vec3 blend = n*n;
    blend *= blend;
    blend /= max(.0001,dot(blend,vec3(1.)));
    float limb = 1.-smoothstep(.24,.51,p.y);
    float brush = 1.-smoothstep(-.978,-.86,p.z);
    float muzzle = smoothstep(.775,.97,p.z);
    float ear = smoothstep(1.12,1.23,p.y);
    float haunch = (1.-smoothstep(-.76,-.44,p.z))*(1.-smoothstep(.41,.69,p.y));
    float bib = smoothstep(.19,.62,p.z)*(1.-smoothstep(.66,.93,p.y))*(1.-muzzle);
    float downward = max(max(limb,ear),max(haunch,bib));
    // Cross-fade hair samples, keeping both UV fields continuous. Blending
    // the coordinates themselves pinches the fur into stripes at the jaw.
    vec2 side = vec2(p.y-.52*p.z+.009*sin(18.*p.z+9.*p.y),p.z);
    vec2 back = vec2(p.x+.012*sin(8.*p.z+9.*p.x)+.008*sin(19.*p.z-13.*p.x),p.z);
    vec2 cheek = vec2(p.y+.83*p.x*p.x+.007*sin(27.*p.x-9.*p.y),p.x);
    vec2 front = vec2(p.x+.009*sin(13.*p.y+17.*p.x),p.y);
    float blaze = (1.-smoothstep(.03,.176,abs(p.x)))*smoothstep(.68,.86,p.z);
    vec3 grain = mix(texture2D(fibers,side*vec2(2.94,1.98)).rgb,
                     texture2D(fibers,p.zy*vec2(3.21,1.92)).rgb,downward)*blend.x;
    grain += texture2D(fibers,back*vec2(2.55,1.5)).rgb*blend.y;
    grain += mix(texture2D(fibers,cheek*vec2(4.32,3.54)).rgb,
                 texture2D(fibers,front*vec2(3.76,2.4)).rgb,max(blaze,downward))*blend.z;
    // Keep fine hairs running along the tail while it curls and twists.
    if (brush>0.) {
      vec2 silk = vec2(p.y-.19*p.z+.004*sin(p.x*19.+p.z*32.),p.z);
      grain = mix(grain,texture2D(fibers,silk*vec2(4.2,1.3)).rgb,brush*blend.x);
    }
    // The short hairs turn over the knuckles. Sample them across the arch
    // and down each side, without stretching the stocking over the toes.
    if (p.y < .21) {
      float curl = .0025*sin(97.*p.x+54.*p.z+46.*p.y);
      vec2 instep = vec2(p.x+curl,p.y-.77*p.z);
      vec2 ankle = vec2(p.z+.51*p.y-curl,p.y);
      vec3 fine = mix(texture2D(fibers,instep*vec2(6.7,5.3)).rgb,
                      texture2D(fibers,ankle*vec2(6.7,5.3)).rgb,blend.x);
      grain = mix(grain,fine,.81*(1.-smoothstep(.085,.21,p.y)));
    }
    return (grain-.5)*vec3(1.-.49*muzzle,1.,1.);
  }
`;

// Keep the runtime mesh to one draw per dog. The artist masks travel with
// each vertex, including the individual tapered locks of outer coat.
function coatMaterial(
  color: number,
  coat: number,
  id: number,
  fibers: THREE.DataTexture,
  headCoat: THREE.Texture | null,
  bodyCoat: THREE.Texture | null,
  skylight: THREE.IUniform<number>,
) {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: 1,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.skylight = skylight;
    shader.uniforms.bandana = { value: new THREE.Color(color) };
    const pattern = markings(coat, id);
    shader.uniforms.dye = { value: new THREE.Vector3().fromArray(pattern.dye) };
    shader.uniforms.markings = {
      value: new THREE.Vector4(
        pattern.saddle,
        pattern.blaze,
        pattern.offset,
        pattern.flank,
      ),
    };
    shader.uniforms.fibers = { value: fibers };
    shader.uniforms.headCoat = { value: headCoat };
    shader.uniforms.bodyCoat = { value: bodyCoat };
    shader.vertexShader =
      surfaceVaryings +
      "attribute vec4 _look, _projection, _coatmask;\n" +
      shader.vertexShader.replace(
        "#include <color_vertex>",
        "#include <color_vertex>\n vLook = _look; vProjection=_projection; vCoatMask=_coatmask.rgb; restPoint=position; restNormal=normal;",
      );
    shader.fragmentShader =
      surfaceVaryings +
      groomShader +
      "uniform float skylight;\n" +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `
          #include <color_fragment>
          // Share the elimination dither with close camera passes. A moving
          // tail can sweep across the lens before the rest of the dog does.
          float coverage = opacity * smoothstep(.11,.48,length(vViewPosition));
          if(coverage<1. && fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>=coverage) discard;
          vec3 fiber = comb(restPoint,restNormal);
          float pile = smoothstep(.868,.90,vLook.r);
          float pad = 1.-step(.025,abs(vLook.a-.375));
          float claw = 1.-step(.025,abs(vLook.a-.125));
          float nose = step(.67,vLook.a)*(1.-smoothstep(.41,.69,vLook.r));
          float eye = 1.-step(.025,abs(vLook.a-.5));
          float leather = 0.;
          if (nose>0.) {
            vec2 skin = vec2(restPoint.x,restPoint.y-.61*restPoint.z);
            leather = texture2D(fibers,skin*9.4).a-.72;
          } else if (pad>0.) {
            leather = texture2D(fibers,restPoint.xz*16.).a-.72;
          }
          // Interlocked projections follow the same skin weights as the guard
          // hair. The animated eye and the opening of the mouth use no decal.
          // Change the stripe in the central strip only. The iris, lids and
          // shadows around each eye stay registered to the original texture.
          vec3 p = restPoint;
          float bridge = (1.-smoothstep(.049,.109,abs(p.x)))*smoothstep(.814,.936,p.y)
                         *smoothstep(.55,.74,p.z);
          vec2 headUV = vProjection.xy;
          headUV.x += bridge*.566*((p.x-markings.z)/markings.y-p.x);
          vec3 coat = mix(diffuseColor.rgb,texture2D(headCoat,headUV).rgb,vCoatMask.x);
          coat=mix(coat,texture2D(headCoat,vProjection.zw).rgb,vCoatMask.y);
          coat=mix(coat,texture2D(bodyCoat,vProjection.zw).rgb,vCoatMask.z);
          // At the front of the snout the side projection becomes tangent
          // to the skin. Return to the white undercoat around the philtrum.
          float snout = pile*smoothstep(.949,1.076,restPoint.z)*(1.-smoothstep(.049,.098,abs(restPoint.x)));
          coat = mix(coat, diffuseColor.rgb, .92*snout);
          // Blend the nape into the white ruff across the two UV charts.
          float nape = pile*(1.-smoothstep(.41,.62,restPoint.z))*smoothstep(.73,.88,restPoint.y);
          float fleck = .041*fiber.r + .012*sin(48.*restPoint.x+17.*restPoint.z);
          float cap = smoothstep(.878,1.043,restPoint.y+fleck+.16*abs(restPoint.x));
          vec3 collar = mix(vec3(.86,.795,.689),vec3(.633,.246,.075),cap);
          coat = mix(coat,collar,.59*nape);
          float warmth = smoothstep(.08,.38,(coat.r-coat.b)/(.035+coat.r));
          // White stockings, the muzzle, tail flag and chest keep their ivory.
          // Shape the saddle in bind space so flexing the legs cannot split it.
          float fur = (1.-vLook.b)*smoothstep(.836,.86,vLook.r);
          float pigment = smoothstep(.20,.75,warmth)*fur;
          vec3 warm = coat*vec3(.973,.842,.765);
          coat = mix(coat,warm,pile*warmth);
          coat *= mix(vec3(1.),dye,pigment);
          if (markings.x > 0.) {
            float flank = .409+markings.w+.061*smoothstep(.04,.31,abs(p.x))
                          +.192*smoothstep(.27,.75,-p.z)
                          +.109*smoothstep(-.096,.239,p.z);
            float fuzz = .065*fiber.r+.023*fiber.b+.012*sin(22.*p.z+14.*p.y);
            float withers = 1.-smoothstep(.112,.209,p.z+fuzz);
            float brush = 1.-smoothstep(-.977,-.825,p.z);
            float y = p.y+fuzz;
            float blanket = smoothstep(flank-.045,flank+.053,y)*withers;
            blanket = mix(blanket,smoothstep(.54,.65,y)*vLook.g,brush);
            float spine = smoothstep(flank-.155,flank+.22,y)*withers;
            float crown = smoothstep(1.007,1.168,y)*(1.-smoothstep(.625,.837,p.z))
                          *smoothstep(.435,.579,p.z);
            float guard = smoothstep(-.18,.19,fiber.r+.36*fiber.b);
            // Red-headed tricolours keep tan temples, ears and cheeks.
            float black = markings.x>.96 ? blanket : 0.;
            float ticking = markings.x*(.70+.68*guard)
                          *max(mix(spine,blanket,brush),.39*crown);
            float tips = markings.x>.96 ? .17*crown*guard : ticking;
            float density = min(1.,max(black,tips))*pigment;
            vec3 charcoal = vec3(.024,.020,.019)*(.44+1.53*coat.r+.32*fiber.b);
            coat = mix(coat,charcoal,density);
          }
          // Reduce high-frequency contrast before it shimmers at a distance.
          float detail = 1.-smoothstep(.003,.018,length(fwidth(restPoint)));
          vec2 cloth = vec2(restPoint.x + .6*restPoint.z, restPoint.y-.25*restPoint.z);
          float weave=detail*sin(1090.*cloth.x)*sin(970.*cloth.y);
          coat = mix(coat, bandana * (coat.r*1.39) * (1.+.085*weave), vLook.b);
          coat *= 1.+pile*(fiber.r*.83+fiber.b*.10)+(nose+pad)*(fiber.b*.18+leather*.52);
          coat *= 1.+vLook.b*fiber.b*.23+claw*(fiber.r*.26+fiber.b*.085);
          diffuseColor.rgb = coat;
        `,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
           roughnessFactor=clamp(vLook.r+fiber.r*(pile*.15+claw*.28)+(nose+pad)*(fiber.b*.087-leather*.091),.12,1.);`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
           // Both sides of a tapered guard hair share the outward skin normal.
           if (!gl_FrontFacing && pile>.8) normal = -normal;
           float structure = fiber.r*pile*.32+fiber.b*((nose+pad)*.105+vLook.b*.15)+weave*vLook.b*.09+(nose+pad)*.29*leather;
           vec2 ripple = vec2(dFdx(structure),dFdy(structure));
           normal=normalize(normal-vec3(ripple,0.));`,
        )
        .replace(
          "#include <aomap_fragment>",
          `#include <aomap_fragment>
           reflectedLight.indirectDiffuse *= skylight;
           reflectedLight.indirectSpecular *= skylight;`,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `
          #include <emissivemap_fragment>
          totalEmissiveRadiance += vec3(.09)*(1.-step(.025,abs(vLook.a-.25)));
        `,
        )
        .replace(
          "#include <opaque_fragment>",
          `
          float rim = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);
          float sheen = (.14+.109*fiber.g)*pile;
          outgoingLight += sqrt(max(outgoingLight,vec3(0.)))*vec3(1.,.89,.76)*rim*sheen;
          // The brow shades the upper cornea. Preserve the dark pupil
          // below a soft, travelling reflection of the sky.
          if (eye>0.) {
            vec3 skyRay = inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
            float sky = smoothstep(.28,.92,skyRay.y)*(1.-smoothstep(.14,.81,abs(skyRay.x+.18)));
            vec3 glint = normalize(vec3(-.27,.91,.31));
            float sparkle = smoothstep(.978,1.,dot(skyRay,glint));
            outgoingLight /= 1. + 1.8*max(outgoingLight,vec3(0.));
            outgoingLight += vec3(.012,.017,.021)*(sky+6.*sparkle*detail)*(1.-rim);
          }
          #include <opaque_fragment>
        `,
        );
  };
  return material;
}

function progressiveGroom(mesh: THREE.BufferGeometry) {
  // Keep the entire skin, accessories and every eleventh guard hair at
  // all distances. The rest can be drawn a strand at a time.
  const index = mesh.index!;
  const look = mesh.getAttribute("_look");
  const counts = new Uint16Array(mesh.getAttribute("position").count);
  for (let i = 0; i < index.count; i++) counts[index.getX(i)]++;
  const indices = [],
    strands = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i),
      b = index.getX(i + 1),
      c = index.getX(i + 2);
    if (
      i % 11 &&
      counts[a] === 1 &&
      counts[b] === 1 &&
      counts[c] === 1 &&
      look.getX(a) >= 0.868
    )
      strands.push(i);
    else indices.push(a, b, c);
  }

  const base = indices.length;
  // Interleave regions of the authored groom to avoid growing a whole
  // patch of hair at once. Every rival shares this one immutable buffer.
  for (let lane = 0; lane < 257; lane++)
    for (let j = lane; j < strands.length; j += 257) {
      const i = strands[j];
      indices.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
    }
  const order = new THREE.Uint32BufferAttribute(indices, 1);
  const distant = simplifyCoat(mesh, counts);
  return { order, base, extra: strands.length, distant };
}

function shareCoat(
  geometry: THREE.BufferGeometry,
  indices: THREE.BufferAttribute,
) {
  const mesh = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes))
    mesh.setAttribute(name, attribute);
  mesh.setIndex(indices);
  return mesh;
}

// The artist exports the scarf last. Share the original buffers and omit
// its contiguous indices when the player chooses a natural coat.
function makeBareCoat(geometry: THREE.BufferGeometry) {
  const flags = geometry.getAttribute("_coatmask"),
    indices = geometry.index!;
  let end = indices.count;
  while (end >= 3 && flags.getW(indices.getX(end - 3)) === 0) end -= 3;
  const bare = shareCoat(geometry, indices);
  bare.setDrawRange(0, end);
  return bare;
}

function clusterVertices(geometry: THREE.BufferGeometry, counts: Uint16Array) {
  const { position, skinIndex, _coatmask } = geometry.attributes;
  const cells = new Map<number, number>();
  const vertices = new Uint32Array(position.count);
  const cellsPerMeter = 48;
  for (let i = 0; i < position.count; i++) {
    if (counts[i] === 1) {
      vertices[i] = i;
      continue;
    }
    const x = Math.round(position.getX(i) * cellsPerMeter);
    const y = Math.round(position.getY(i) * cellsPerMeter);
    const z = Math.round(position.getZ(i) * cellsPerMeter);
    const piece = skinIndex.getX(i) * 2 + _coatmask.getW(i);
    const key = ((piece * 256 + x) * 256 + y) * 256 + z;
    const first = cells.get(key) ?? i;
    if (first === i) cells.set(key, i);
    vertices[i] = first;
  }

  return vertices;
}

function simplifyCoat(geometry: THREE.BufferGeometry, counts: Uint16Array) {
  const vertices = clusterVertices(geometry, counts);
  const order = [];
  const source = geometry.index!;
  for (let i = 0; i < source.count; i += 3) {
    const a = vertices[source.getX(i)];
    const b = vertices[source.getX(i + 1)];
    const c = vertices[source.getX(i + 2)];
    if (counts[a] === 1 && counts[b] === 1 && counts[c] === 1) continue;
    if (a !== b && b !== c && c !== a) order.push(a, b, c);
  }
  const dressed = shareCoat(
    geometry,
    new THREE.Uint32BufferAttribute(order, 1),
  );
  return { dressed, bare: makeBareCoat(dressed) };
}

function shapeBuild(skeleton: THREE.Skeleton, sex: Appearance["sex"]) {
  if (sex === "male") return;
  skeleton.getBoneByName("head")!.scale.x = 0.925;
  skeleton.boneInverses = skeleton.boneInverses.map((inverse, i) => {
    const name = skeleton.bones[i].name;
    if (name === "hip")
      return inverse.clone().scale(new THREE.Vector3(0.96, 1, 1));
    if (name === "body" || name === "kerchief")
      return inverse.clone().scale(new THREE.Vector3(0.89, 0.96, 1));
    return inverse;
  });
}

export async function loadDogs(): Promise<
  (id: number, color: number, coat: number, look?: Appearance) => Dog
> {
  // The headless pose sampler needs just the armature and the geometry.
  async function loadCoat(name: string) {
    if (typeof document === "undefined") return null;
    const texture = await new THREE.TextureLoader().loadAsync(
      "/royale/dog/" + name + ".png",
    );
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
  }

  const [{ scene: model }, headCoat, bodyCoat] = await Promise.all([
    new GLTFLoader().loadAsync("/royale/dog/shortstack.glb"),
    loadCoat("ruff"),
    loadCoat("coat"),
  ]);
  const fibers = undercoat();
  const geometry = (model.getObjectByName("Shortstack") as THREE.SkinnedMesh)
    .geometry;
  const groom = progressiveGroom(geometry);
  const bare = makeBareCoat(geometry);

  return (id, color, coat, look = defaultAppearance) => {
    const root = clone(model) as THREE.Group;
    const mesh = root.getObjectByName("Shortstack") as THREE.SkinnedMesh;
    const rival = id !== 0 && color >= 0;
    if (rival) {
      mesh.geometry = shareCoat(geometry, groom.order);
      mesh.geometry.setDrawRange(0, groom.base);
    } else mesh.geometry = color < 0 ? bare : geometry;
    const close = mesh.geometry;
    const distant = color < 0 ? groom.distant.bare : groom.distant.dressed;

    mesh.castShadow = mesh.receiveShadow = true;
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.64, 0), 2.6);
    const skylight = { value: 1 };
    const material = coatMaterial(
      max(color, 0),
      coat,
      id,
      fibers,
      headCoat,
      bodyCoat,
      skylight,
    );
    mesh.material = material;

    shapeBuild(mesh.skeleton, look.sex);
    const animate = animator(mesh.skeleton.bones, id, root, look.ears);
    let pawStrikes = 0;

    return {
      root,
      body: mesh.skeleton.getBoneByName("body")!,
      paws: ["FL", "FR", "BL", "BR"].map(
        (key) => mesh.skeleton.getBoneByName("paw" + key)!,
      ),
      get pawStrikes() {
        return pawStrikes;
      },
      pose(state) {
        pawStrikes = animate(state);
      },
      setVisibility(weight) {
        material.opacity = weight;
        mesh.castShadow = weight > 0.5;
      },
      updateCoat(projectedSize, indoors, low = false) {
        skylight.value = 1 - 0.38 * indoors;
        if (low && id !== 0 && projectedSize < 0.12) {
          mesh.geometry = distant;
          return;
        }

        mesh.geometry = close;
        if (!rival) return;
        const coverage = smoothstep(projectedSize, 0.17, 0.57);
        mesh.geometry.setDrawRange(
          0,
          groom.base + 3 * Math.round(groom.extra * coverage),
        );
      },
    };
  };
}

// Four bars at 120 BPM. Use beats for the score, with separate attack
// and release times for each accent. A single clip can run across loops.
function spinAngle(beat: number) {
  return tau * smoothstep(beat, 10.31, 13.6);
}

function danceScore(seconds: number, weight: number) {
  const beat = (seconds % 8) * 2;
  const phrase = (start: number, peak: number, hold: number, end: number) =>
    weight * smoothstep(beat, start, peak) * (1 - smoothstep(beat, hold, end));
  const accent = (at: number, lead: number, tail: number) =>
    phrase(at - lead, at, at, at + tail);
  const nod = cos(tau * beat - 0.37) * weight;

  // Play bow, tap each forepaw and gather the weight over the haunches.
  const bow = phrase(0.06, 0.89, 1.08, 1.91);
  const prance = accent(1.66, 0.47, 0.59) - accent(2.57, 0.54, 0.52);
  const coil = accent(3.12, 0.41, 0.42);
  // Rock onto the haunches for two high fives and offer a paw on the way down.
  const upright = phrase(3.06, 3.97, 5.26, 6.38);
  const wave = accent(4.11, 0.64, 0.63) - accent(5.08, 0.66, 0.79);
  const salute = accent(6.89, 0.51, 0.78);
  const bark =
    accent(4, 0.18, 0.27) + accent(7, 0.19, 0.26) + accent(15, 0.17, 0.27);
  const land = accent(6.44, 0.39, 0.51);
  // A low wiggle, a stepped turn, and a little spring before the last yip.
  const shuffle = phrase(7.92, 8.48, 9.71, 10.12);
  const shimmy = sin(PI * (beat - 8.06) * 1.6) * shuffle;
  const twist = phrase(9.72, 10.78, 13.13, 13.89);
  const spring = clamp((beat - 14.22) / 0.65, 0, 1);
  const hop = 4 * weight * spring * (1 - spring);
  const dip = accent(14.11, 0.38, 0.26) + accent(15.06, 0.28, 0.41);
  const tip = accent(15.44, 0.37, 0.56);
  return {
    beat,
    nod,
    bow,
    prance,
    coil,
    upright,
    wave,
    salute,
    bark,
    land,
    shuffle,
    shimmy,
    twist,
    hop,
    dip,
    tip,
  };
}

const still = danceScore(0, 0);

// Impulse response for compressing a limb under load and recoiling. The
// shoulder absorbs the first impulse and the pelvis follows.
function compression(t: number, peak: number) {
  const x = t / peak;
  return x < 0 || x > 10 ? 0 : x * Math.exp(1 - x);
}

function gaitFrequency(speed: number) {
  return (
    0.92 +
    1.47 * (1 - Math.exp(-speed * 0.51)) +
    1.13 * smoothstep(speed, 2.8, 8.5) +
    0.51 * smoothstep(speed, 8, 15)
  );
}

// A few local points bound the pad arch, the outer toes and the heel.
// These contacts are only needed while interpolating a rolling body.
const padSurface = [
  [0, -0.101, 0.027],
  [0, -0.084, -0.056],
  [0, -0.049, 0.175],
  ...[-1, 1].flatMap((s) => [
    [s * 0.086, -0.094, 0.11],
    [s * 0.097, -0.074, 0.141],
    [s * 0.023, -0.097, 0.162],
    [s * 0.084, -0.043, 0.164],
    [s * 0.068, -0.077, 0.158],
    [s * 0.101, -0.035, 0.088],
  ]),
];

function settleContacts(root: THREE.Group, bone: Record<string, THREE.Bone>) {
  const offset = new THREE.Vector3();
  const point = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const pitch = new THREE.Vector3(1, 0, 0);
  const feet = ["FL", "FR", "BL", "BR"].map((key) => ({
    pad: bone["paw" + key],
    shoulder: bone["leg" + key],
    lift: 0,
  }));
  const ears = ["L", "R"].map((key, i) => ({
    base: bone["ear" + key],
    tip: bone["tuft" + key],
    side: i ? -1 : 1,
  }));
  const head = bone.head;
  let height: DogPose["groundHeight"];
  let level = 0;
  function depth(part: THREE.Bone, x: number, y: number, z: number) {
    point.set(x, y, z).applyMatrix4(part.matrixWorld);
    const floor = height
      ? height(point.x, point.z, root.position.y + 0.36)
      : level;
    return floor - point.y;
  }
  function lift(part: THREE.Bone, amount: number) {
    part.parent!.getWorldQuaternion(q).invert();
    part.position.add(offset.set(0, amount, 0).applyQuaternion(q));
  }
  let neckLift = 0;
  return (state: DogPose, limp: number) => {
    if (!limp) {
      neckLift = 0;
      for (const foot of feet) foot.lift = 0;
      return;
    }
    const contact = smoothstep(limp, 0, 0.22);
    const decay = Math.exp(-state.dt * 31);
    height = state.groundHeight;
    const clearance = state.clearance ?? 0;
    level =
      root.position.y -
      max(-0.25, clearance) * (clearance < 0 ? state.limp : 1);
    root.updateMatrixWorld(true);
    for (const foot of feet) {
      const pad = foot.pad;
      // Let the toes unfurl as the pad makes first contact.
      const toe = depth(pad, 0, -0.094, 0.166);
      const m = pad.matrixWorld.elements;
      const flex =
        clamp(Math.atan2(m[9], m[5]), -0.55, 0) *
        smoothstep(toe, -0.035, 0.07) *
        contact;
      if (flex && m[5] > 0.12) {
        pad.quaternion.multiply(q.setFromAxisAngle(pitch, flex));
        pad.updateMatrixWorld();
      }
      let intrusion = 0;
      for (const [x, y, z] of padSurface)
        intrusion = max(intrusion, depth(pad, x, y, z));
      // Yield at the shoulder through a loaded pad, then release gradually.
      foot.lift = max(foot.lift * decay, clamp(intrusion - 0.003, 0, 0.117));
      if (foot.lift) lift(foot.shoulder, foot.lift * contact);
    }
    let pressure = max(
      0,
      depth(head, 0.131, -0.167, 0.203),
      depth(head, -0.131, -0.167, 0.203),
      depth(head, 0, -0.102, 0.449),
      depth(bone.jaw, 0, -0.114, 0.213),
    );
    // Include the outer whisker pads when the muzzle rolls onto its side.
    for (const s of [-1, 1]) {
      pressure = max(
        pressure,
        depth(head, 0.282 * s, -0.086, 0.299),
        depth(head, 0.293 * s, -0.141, 0.28),
      );
    }
    for (const ear of ears) {
      const rim = () =>
        max(
          depth(ear.tip, 0.051 * ear.side, 0.123, -0.018),
          depth(ear.tip, 0.137 * ear.side, 0.112, 0),
          depth(ear.base, 0.248 * ear.side, 0.218, -0.03),
          depth(ear.tip, 0.109 * ear.side, 0.021, 0),
        );
      const tip = rim();
      if (tip > -0.035) {
        // Flatten the pinna against the skull on a sideways landing.
        ear.base.rotation.x -= 0.48 * contact * smoothstep(tip, -0.035, 0.11);
        ear.base.rotation.z +=
          ear.side * 0.63 * contact * smoothstep(tip, 0.038, 0.168);
        ear.base.updateMatrixWorld(true);
      }
      pressure = max(pressure, rim());
    }
    neckLift = max(neckLift * decay, clamp(pressure, 0, 0.084));
    if (neckLift) lift(head, neckLift * contact);
  };
}

function animator(
  bones: THREE.Bone[],
  id: number,
  root: THREE.Group,
  earStyle: Appearance["ears"],
) {
  const bone = Object.fromEntries(bones.map((b) => [b.name, b]));
  const rest = Object.fromEntries(
    bones.map((b) => [b.name, b.position.clone()]),
  );
  const { body, hip, head } = bone;
  const legs = ["FL", "FR", "BL", "BR"].map((key, i) => ({
    bit: 1 << i,
    contactCycle: undefined as number | undefined,
    front: i < 2 ? 1 : -1,
    side: i % 2 ? -1 : 1,
    upper: bone["leg" + key],
    bend: bone["bend" + key],
    lower: bone["hock" + key],
    planted: false,
    rested: false,
    releasing: false,
    phaseOffset: undefined as number | undefined,
    anchor: new THREE.Vector3(),
    drift: new THREE.Vector3(),
    orientation: new THREE.Quaternion(),
    heading: 0,
    elevation: 0,
    settle: 0,
    settleTime: 1,
    foot: bone["paw" + key],
  }));
  const animateExpression = expression(bone, rest, id, earStyle);
  const settle = settleContacts(root, bone);
  const q = new THREE.Quaternion();
  const inv = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const reach = new THREE.Vector3();
  const elbow = new THREE.Vector3();
  const delta = new THREE.Vector3();
  const previous = root.position.clone();
  const frame = root.quaternion.clone();
  const lastFrame = frame.clone();
  const frameChange = frame.clone();
  const probe = new THREE.Vector3();
  const animateTail = tailMotion(root, bone, id);
  let heading = root.rotation.y;
  const ankle = new THREE.Quaternion();
  const shin = new THREE.Quaternion();
  const yawAxis = new THREE.Vector3(0, 1, 0);
  const axis = new THREE.Vector3();
  const local = new THREE.Quaternion();
  const identity = new THREE.Quaternion();
  const recovery = new THREE.Quaternion();
  const pitchAxis = new THREE.Vector3(1, 0, 0);
  const freePose = new THREE.Euler();
  const seed = id * 2.39996;
  // Keep the centre of each range at the reference dog's gait. These
  // traits persist across stops, changes of pace and fresh rounds.
  const quickness = sin(seed * 0.83);
  const spring = sin(seed * 1.71);
  const carriage = sin(seed * 2.38);
  const breadth = sin(seed * 1.39);
  const curiosity = sin(seed * 0.47);
  const preference = sin(seed);
  const lead = preference < 0 ? -1 : 1;
  const swayScale = 1 + 0.38 * breadth - 0.14 * quickness;
  const ears = [bone.earL, bone.earR];
  let anger = 0,
    attention = 0,
    phase = seed,
    revolutions = 0,
    pace = 0,
    fast = 0,
    walk = 1,
    strideWeight = 0,
    returning = false,
    previousLimp = 0,
    lastDance = 0,
    lean = 0,
    jump = 0,
    flightTime = 0,
    landTime = 1,
    verticalSpeed = 0,
    landingForce = 0,
    support = 0,
    weightShift = 0,
    forwardVelocity = 0,
    lateralVelocity = 0,
    angularVelocity = 0,
    neckTurn = 0,
    chestTurn = 0,
    hipTurn = 0,
    pivot = 0,
    danceWeight = 0,
    choreography = 0,
    spin = 0;
  let previousRow: number | undefined;
  let previousTime = NaN;
  return function pose(state: DogPose) {
    const { dt, time, turn, airborne, dance, parts } = state;
    const bite = clamp(state.bite, 0, 1);
    const limp = parts && parts.length >= 6 ? smoothstep(state.limp, 0, 1) : 0;
    if (limp > previousLimp || limp === 0) returning = false;
    if (
      !state.activeRecovery &&
      !returning &&
      limp > 0 &&
      limp < previousLimp
    ) {
      recovery.copy(body.quaternion);
      returning = true;
    }
    previousLimp = limp;
    const t = time * (1 + 0.117 * curiosity) + seed;
    // Keep moving between fixed simulation ticks and gently follow the beat.
    if (dance > 0) {
      choreography += dt;
      if (!lastDance && danceWeight < 0.22) choreography = dance;
      else choreography += clamp(dance - choreography, -dt * 0.17, dt * 0.17);
    }
    lastDance = dance;
    danceWeight = damp(danceWeight, dance > 0 ? 1 : 0, dance > 0 ? 10 : 7, dt);
    anger = damp(anger, state.angry ? 1 : 0, state.angry ? 9.5 : 6.5, dt);
    const groove = smoothstep(danceWeight, 0, 1) * (1 - limp);
    const {
      beat,
      nod,
      bow,
      prance,
      coil,
      upright,
      wave,
      salute,
      bark,
      land: danceLanding,
      shuffle,
      shimmy,
      twist,
      hop,
      dip,
      tip,
    } = groove > 0.00001 ? danceScore(choreography, groove) : still;
    // An unwrapped heading lets an interrupted turn take the short way home.
    const desired = dance > 0 ? spinAngle(beat) : 0;
    const remaining = Math.atan2(sin(desired - spin), cos(desired - spin));
    const prevSpin = spin;
    spin += clamp(
      dance > 0 ? remaining : remaining * (1 - Math.exp(-14 * dt)),
      -dt * 7.5,
      dt * 7.5,
    );
    if (!dance && Math.abs(remaining) < 0.00001) spin = 0;
    // Transform contact points between complete root frames, including
    // the pitch and roll of the terrain. Use the evaluated displacement,
    // so the stance paw follows the same interpolation as the camera.
    const yaw = root.rotation.y + spin;
    const dyaw = Math.atan2(sin(yaw - heading), cos(yaw - heading));
    frame.copy(root.quaternion).multiply(q.setFromAxisAngle(yawAxis, spin));
    inv.copy(frame).invert();
    frameChange.copy(inv).multiply(lastFrame);
    lastFrame.copy(frame);
    delta.subVectors(root.position, previous).applyQuaternion(inv);
    previous.copy(root.position);
    heading = yaw;
    // A planted foot moves with the fuselage. Measure depth from the ramp,
    // keeping the actual side steps of dogs moving between files.
    if (state.rampDistance !== undefined) {
      if (previousRow === undefined) delta.set(0, 0, 0);
      else delta.set(delta.x, 0, previousRow - state.rampDistance);
    } else if (delta.x === 0 && delta.z === 0) delta.z = state.speed * dt;
    previousRow = state.rampDistance;
    const speed = clamp(state.speed, 0, 15);
    const unwind = !dance && spin && dt > 0 ? (spin - prevSpin) / dt : 0;
    const steering = clamp(turn + unwind, -12, 12);
    const movingFrame = dt > 0 && delta.lengthSq() < (dt * 19) ** 2;
    const forward = movingFrame ? delta.z / dt : speed;
    const lateral = movingFrame ? delta.x / dt : 0;
    const travel = Math.hypot(forward, lateral);
    // Turning in place is a set of short side steps. The outside feet
    // travel farther than the inside feet as the radius tightens.
    angularVelocity = damp(angularVelocity, steering, 20, dt);
    forwardVelocity = damp(forwardVelocity, forward, 23, dt);
    lateralVelocity = damp(lateralVelocity, lateral, 23, dt);
    // Look into the bend first. The ribs follow the neck and the shorter
    // hindquarters finish the turn after the front feet change direction.
    neckTurn = damp(neckTurn, Math.tanh(steering * 0.245), 23, dt);
    chestTurn = damp(chestTurn, neckTurn, 14, dt);
    hipTurn = damp(hipTurn, chestTurn, 10, dt);
    const yawSpeed = Math.abs(angularVelocity);
    pivot = damp(
      pivot,
      smoothstep(yawSpeed, 0.42, 1.95) * (1 - smoothstep(travel, 0.52, 2.8)),
      18,
      dt,
    );
    const effectiveSpeed = Math.hypot(travel, angularVelocity * 0.47);
    pace = damp(pace, min(16, effectiveSpeed), 18, dt);
    lean = damp(lean, clamp(steering * (0.055 + 0.021 * speed), -1, 1), 11, dt);
    weightShift = damp(
      weightShift,
      clamp((speed - pace) * 0.56, -1, 1),
      10,
      dt,
    );

    const alive = 1 - limp;
    // Keep an airborne paw tucked until the dog reaches the descent.
    // The front paws unfold first to catch the dog's weight.
    const offGround = airborne && !limp;
    const clearance = max(0, state.clearance ?? (offGround ? 1 : 0));
    if (offGround) {
      flightTime += dt;
      verticalSpeed = damp(
        verticalSpeed,
        clamp(state.verticalSpeed ?? 6.7 - 22 * flightTime, -12, 12),
        23,
        dt,
      );
    } else {
      if (flightTime > 0.05 && !limp) {
        landingForce = clamp(-verticalSpeed / 7.1, 0.24, 1.1);
        landTime = 0;
      }
      flightTime = 0;
      verticalSpeed = damp(verticalSpeed, 0, 14, dt);
    }
    landTime += dt;
    const descent = smoothstep(-verticalSpeed, -1, 4.5);
    const landingReach = descent * (1 - smoothstep(clearance, 0.04, 0.49));
    jump = damp(
      jump,
      offGround ? 1 - landingReach * 0.46 : 0,
      offGround ? 20 : 26,
      dt,
    );
    const flying = smoothstep(jump, 0, 1) * alive;
    const launch = smoothstep(verticalSpeed, 0, 5) * flying;
    const catchFront = landingForce * compression(landTime, 0.053) * alive;
    const catchRear =
      landingForce * compression(landTime - 0.04, 0.079) * alive;
    const land = max(catchFront, danceLanding);
    strideWeight = damp(strideWeight, smoothstep(pace, 0.035, 0.91), 18, dt);
    const run = strideWeight * (1 - flying) * (1 - groove) * alive;
    // Limit phase drift while legs regroup from diagonal pairs to a gallop.
    fast += clamp(smoothstep(pace, 4.25, 6.6) - fast, -dt * 2.25, dt * 2.25);
    walk += clamp(1 - smoothstep(pace, 1.2, 2.45) - walk, -dt * 3.1, dt * 3.1);
    const idle = (1 - run) * (1 - groove) * alive;
    // Load the hindquarters before the shoulders drive forward. A long
    // pivot holds bite at one, so the launch cannot play during the turn.
    const biteTime = (1 - bite) * biteDuration;
    const windup =
      smoothstep(biteTime, 0, 0.043) * (1 - smoothstep(biteTime, 0.043, 0.1));
    const drive =
      smoothstep(biteTime, 0.041, 0.107) *
      (1 - smoothstep(biteTime, 0.215, 0.335));
    const sweepDown =
      smoothstep(biteTime, 0.108, 0.238) *
      (1 - smoothstep(biteTime, 0.242, biteDuration));
    const snap =
      smoothstep(biteTime, 0, 0.076) *
      (1 - smoothstep(biteTime, 0.246, biteDuration)) *
      alive;
    const aim =
      smoothstep(biteTime, 0.035, 0.1) *
      (1 - smoothstep(biteTime, biteDuration - biteRecovery, biteDuration));
    // On a miss the teeth still meet at the end of the contact window.
    // Keep a short squeeze before releasing the shoulders and jaw.
    const contactAge = state.biteContact ?? Infinity;
    const clampDown =
      max(
        smoothstep(biteTime, 0.202, 0.256),
        smoothstep(contactAge, 0, 0.047) *
          (1 - smoothstep(contactAge, 0.051, 0.157)),
      ) *
      (1 - smoothstep(biteTime, 0.277, 0.33)) *
      alive;
    const bound = drive * (1 - flying) * (1 - groove) * alive;
    // Follow through on the dog's leading side. Keep the muzzle centred
    // while the upper canines can still register a glancing contact.
    const pull =
      smoothstep(biteTime, 0.25, 0.294) *
      (1 - smoothstep(biteTime, 0.294, biteDuration)) *
      alive;
    const twistBite = lead * pull;
    const hurtAge = state.hit?.age ?? Infinity;
    const flinch =
      smoothstep(hurtAge, 0, 0.026) * (1 - smoothstep(hurtAge, 0.034, 0.14));
    const sideHit = (state.hit?.x ?? 0) * flinch;
    const forwardHit = (state.hit?.z ?? 0) * flinch;
    const snarl = max(anger, snap);
    // Scale cadence and length together. Altering the playback rate alone
    // would make the paws skate under a faster or shorter-striding dog.
    const cadence =
      1 +
      quickness * (0.117 - 0.046 * fast) +
      0.024 * spring * sin(t * 1.65 + 0.62 * cos(t * 0.77));
    // At low forward speed step around the centre of the rib cage in
    // four short beats. Keep walking even when the paws move quickly.
    const steppingTurn = pivot * (1 - groove) * (1 - flying) * alive;
    const frequency =
      lerp(
        gaitFrequency(pace),
        min(5.35, 1.24 + 0.39 * yawSpeed),
        steppingTurn,
      ) * cadence;
    const walking = max(walk, steppingTurn);
    const galloping = fast * (1 - steppingTurn);
    const strideLength = pace / frequency;
    const commonStance = min(
      0.49 + 0.137 * walking - 0.022 * spring,
      (0.456 + 0.059 * fast - 0.038 * quickness) / max(0.001, strideLength),
    );
    const advance = phase + tau * dt * frequency;
    revolutions += Math.floor(advance / tau);
    phase = advance % tau;
    const gait = lead * sin(phase);
    const breath =
      (0.0058 * sin(t * 3.1) + 0.0015 * sin(t * 6.2 + 0.48)) *
      idle *
      (1 + 0.3 * breadth);
    const gallop = phase - 0.35 - 0.16 * carriage;
    const load = -cos(gallop - 0.15) * fast * run;
    const impact = -cos(phase * 2 - fast * 0.7 - 0.25) * run;
    const bobbing =
      impact *
      (1 - 0.68 * walk) *
      (1 + 0.41 * spring + 0.15 * gait * preference);
    // Shift weight over the supporting diagonal while listening. The feet
    // keep fixed rest positions, so the knees flex instead of drifting.
    attention = damp(attention, state.attentive ? 1 : 0, 7, dt);
    const waiting = idle * (1 - flying);
    const listen =
      waiting *
      curiosity *
      (1 - snarl) *
      (1 - 0.76 * attention) *
      smoothstep(sin(t * 1.18 + 0.8 * cos(t * 0.64)), 0.06, 0.81);
    const balance =
      waiting * (0.016 * preference + 0.023 * breadth * sin(t * 1.27)) +
      0.012 * listen;
    const posture = (waiting + 0.52 * run) * carriage;
    // Use a lower frequency envelope on the rib cage than on the feet.
    // The pelvis pulls the hind limbs forward while the forelimbs push off.
    support = damp(support, load, 36, dt);
    const acceleration = weightShift * alive * (1 - groove) * (1 - flying);
    const brace = (state.brace ?? 0) * alive * (1 - flying);
    const bank = lean * run * (1 - 0.82 * aim);
    const slope = root.rotation.x;
    const springPitch = 0.097 * catchFront - 0.059 * catchRear;
    const chestPitch =
      0.072 * support -
      0.046 * acceleration +
      0.128 * descent * flying -
      0.181 * launch +
      springPitch;
    const sway =
      -0.068 * prance -
      0.038 * wave +
      0.05 * shimmy -
      0.049 * salute -
      0.029 * tip;
    // Pivot about the rear legs. The head and shoulders rise on an arc
    // while the hind ankles stay in their support polygon.
    const stand = 0.849 * upright;
    const bounce = 0.011 * nod * (upright + shuffle) + 0.018 * bark;
    const lift =
      0.518 +
      0.013 * posture +
      breath +
      (0.013 + 0.009 * fast) * bobbing -
      0.046 * catchFront -
      0.039 * catchRear -
      0.03 * Math.abs(bank) -
      0.014 * Math.abs(acceleration) +
      0.433 * sin(stand) -
      0.116 * upright -
      0.078 * bow -
      0.053 * coil -
      0.048 * danceLanding -
      0.037 * shuffle +
      bounce +
      0.139 * hop -
      0.043 * dip -
      0.133 * windup +
      0.017 * bound -
      0.078 * sweepDown +
      0.043 * pull +
      0.022 * flinch;
    body.position.set(
      (0.023 * walk + 0.009) * gait * run * swayScale +
        balance +
        sway +
        0.031 * bank +
        0.048 * lead * windup +
        0.039 * twistBite +
        0.048 * sideHit +
        0.31 * brace,
      lift,
      -0.475 * (1 - cos(stand)) -
        0.084 * upright +
        0.018 * listen +
        0.009 * fast * run * sin(gallop) -
        0.027 * acceleration +
        0.124 * drive +
        0.032 * sweepDown -
        0.101 * windup -
        0.084 * pull +
        0.046 * forwardHit +
        0.028 * bow -
        0.052 * coil,
    );
    body.rotation.set(
      -stand +
        0.233 * bow +
        0.049 * danceLanding +
        0.052 * shimmy -
        0.068 * salute +
        chestPitch +
        0.026 * listen -
        0.032 * posture +
        0.171 * sweepDown -
        0.019 * bound +
        0.041 * windup -
        0.043 * pull +
        0.071 * forwardHit,
      0.03 * run * gait * swayScale +
        0.77 * balance +
        0.055 * bank +
        0.156 * prance +
        0.093 * wave -
        0.115 * shimmy -
        0.071 * twist +
        0.098 * sideHit +
        0.117 * twistBite,
      -0.123 * bank +
        0.021 * run * gait * swayScale -
        0.93 * balance +
        0.118 * prance +
        0.062 * wave -
        0.088 * shimmy -
        0.105 * lead * windup +
        0.067 * lead * bound -
        0.107 * twistBite -
        0.15 * sideHit -
        brace,
    );
    hip.rotation.set(
      0.094 * fast * run * sin(gallop) -
        0.116 * bow +
        0.09 * coil +
        0.081 * upright +
        0.083 * launch -
        0.048 * catchFront +
        0.183 * windup -
        0.132 * drive,
      -0.059 * run * gait * swayScale -
        1.14 * balance -
        0.116 * bank +
        0.245 * shimmy -
        0.11 * prance -
        0.076 * wave -
        0.112 * lead * bound -
        0.167 * twistBite,
      -0.067 * shimmy + 0.069 * prance + 0.49 * balance,
    );
    const peek = idle * (1 - snarl) * smoothstep(sin(t * 1.44), 0.18, 0.87);
    head.position.copy(rest.head);
    head.position.z +=
      0.071 * drive -
      0.08 * windup -
      0.04 * pull +
      0.047 * forwardHit +
      0.019 * (snarl - snap) +
      0.026 * upright +
      0.041 * run +
      0.042 * bow +
      0.014 * catchFront;
    head.position.y +=
      breath -
      0.024 * listen +
      0.015 * posture -
      0.009 * bobbing +
      0.017 * support -
      0.035 * snarl -
      0.04 * windup +
      0.024 * upright -
      0.061 * run -
      0.076 * bow +
      0.018 * bark;
    head.rotation.set(
      0.846 * upright -
        0.166 * bow -
        0.171 * bark +
        0.06 * land -
        0.038 * nod +
        0.085 * snarl -
        0.112 * windup -
        0.221 * drive +
        0.324 * sweepDown +
        0.087 * clampDown -
        0.061 * pull -
        0.153 * flinch -
        0.023 * idle +
        0.028 * run -
        0.074 * posture +
        0.022 * spring * impact -
        0.65 * chestPitch -
        0.45 * slope * alive,
      0.19 * lean * alive +
        0.155 * listen +
        0.026 * breadth * run * gait +
        0.092 * peek * cos(t * 1.83) +
        0.205 * prance +
        0.17 * wave +
        0.258 * twist +
        0.16 * tip +
        0.227 * sideHit,
      0.05 * peek * sin(t * 2.3) +
        0.137 * listen +
        0.71 * balance +
        0.052 * bank +
        0.122 * wave -
        0.25 * prance +
        0.22 * tip +
        0.173 * shimmy -
        0.017 * run * gait * (1 + 0.68 * spring) +
        lead * (0.138 * windup - 0.132 * drive + 0.094 * clampDown) -
        0.117 * twistBite -
        0.143 * sideHit,
    );
    // The ribs roll over the supporting foreleg while the pelvis swings
    // over the supporting hind leg a quarter of a walking stride later.
    // Keep the head steadier than the trunk, especially on tight curves.
    const mobile =
      alive * (1 - flying) * (1 - groove) * (1 - max(aim, snap, flinch));
    const stroll = mobile * walking * strideWeight;
    const frontLoad = -lead * cos(phase + 0.17);
    const rearLoad = lead * sin(phase + 0.11);
    const carry = (0.61 * frontLoad + 0.39 * rearLoad) * swayScale;
    body.position.x += stroll * (0.062 * carry - 0.029 * gait * swayScale);
    body.position.y += stroll * 0.013 * cos(2 * phase - 0.31);
    body.rotation.x += stroll * 0.027 * cos(2 * phase + 0.35);
    body.rotation.y +=
      mobile * (0.108 * chestTurn - 0.027 * lean) - 0.079 * stroll * gait;
    body.rotation.z -= 0.069 * stroll * frontLoad * swayScale;
    hip.rotation.y +=
      stroll * (0.096 * gait - 0.058 * frontLoad) -
      mobile * (0.083 * chestTurn + 0.126 * hipTurn);
    hip.rotation.z += 0.057 * stroll * (frontLoad - rearLoad);
    head.rotation.x -= 0.022 * stroll * cos(2 * phase + 0.08);
    head.rotation.y +=
      mobile * (0.346 * neckTurn - 0.07 * chestTurn - 0.058 * lean) +
      0.039 * stroll * gait;
    head.rotation.z +=
      (0.047 + 0.016 * spring) * stroll * frontLoad +
      0.053 * mobile * chestTurn;
    // A hard fall compresses both shoulders first. Then lean towards the
    // sound leg, lift the other wrist and glance down before testing it.
    // At speed the same wrist folds only on its normal swing.
    let sink = 0,
      favor = 0,
      raised = 0,
      guardedSwing = 0;
    if (state.sore) {
      const remaining = state.sore;
      const weight =
        alive * (1 - flying) * (1 - groove) * (1 - max(snap, aim, flinch));
      sink =
        weight *
        smoothstep(remaining, 0.65, 0.82) *
        (1 - smoothstep(remaining, 0.82, 0.9));
      favor =
        weight *
        smoothstep(remaining, 0.025, 0.305) *
        (1 - smoothstep(remaining, 0.64, 0.85));
      const resting = 1 - smoothstep(run, 0.03, 0.74);
      const shift = lead * favor * (0.32 + 0.68 * resting);
      const glance =
        favor *
        resting *
        smoothstep(remaining, 0.16, 0.38) *
        (1 - smoothstep(remaining, 0.48, 0.73));
      const testFloor =
        smoothstep(remaining, 0.27, 0.4) *
        (1 - smoothstep(remaining, 0.4, 0.52));
      raised = favor * resting * (1 - 0.31 * testFloor);
      guardedSwing = 0.28 * favor * (1 - resting);
      body.position.x -= 0.072 * shift;
      body.position.y -= 0.052 * sink + 0.021 * favor;
      body.position.z -= 0.043 * sink;
      body.rotation.x += 0.034 * sink;
      body.rotation.z += 0.105 * shift;
      hip.rotation.z -= 0.077 * shift;
      head.rotation.x += 0.08 * sink + 0.309 * glance;
      head.rotation.y += 0.284 * lead * glance;
      head.rotation.z -= 0.167 * lead * glance;
    }
    // Load the back legs, lift the forequarters and unfold from the hip.
    // The feet are still solved against the moving floor during the crouch.
    const push = state.pushOff ?? 0;
    const flight = state.leapTime;
    const preload = smoothstep(push, 0, 0.49) * (1 - smoothstep(push, 0.49, 1));
    const thrust =
      flight === undefined
        ? smoothstep(push, 0.55, 1)
        : 1 - smoothstep(flight, 0.03, 0.27);
    const stretch =
      flight === undefined
        ? 0
        : smoothstep(flight, 0, 0.19) * (1 - smoothstep(flight, 0.35, 0.74));
    if (preload || thrust || stretch) {
      body.position.y += -0.127 * preload + 0.086 * thrust;
      body.position.z += -0.072 * preload + 0.078 * thrust;
      body.rotation.x += 0.093 * preload - 0.132 * thrust;
      hip.rotation.x += 0.176 * preload - 0.15 * thrust;
      head.rotation.x += 0.11 * preload - 0.037 * thrust - 0.073 * stretch;
    }
    animateExpression(state, {
      t,
      run,
      idle,
      snarl,
      anger,
      snap,
      biteTime,
      clampDown,
      hurtAge,
      groove,
      gait,
      shimmy,
      wave,
      phase,
      lean,
      jump,
      limp,
      peek,
      bark,
      dip,
      land,
      upright,
    });
    if (aim) {
      // The hit test sweeps a pair of spheres wider than the visible teeth.
      // Place the midpoint of the GLB's two upper canine tips on their arc.
      // Solve through the chest so a gallop or bank cannot lower the bite.
      const [tooth] = teeth(jawOrigin, 0, bite);
      // Lead with one corner of the mouth, then square up as the teeth meet.
      head.rotation.y =
        head.rotation.y * (1 - 0.88 * aim) -
        lead * 0.17 * drive * (1 - clampDown) * idle +
        0.21 * twistBite;
      inv.copy(body.quaternion).invert();
      p.set(0, tooth.y, tooth.z).sub(body.position).applyQuaternion(inv);
      reach.set(0, -0.1422, 0.2161).applyQuaternion(head.quaternion);
      // Limit neck stretch during an abrupt pivot or airborne impact.
      p.sub(reach).sub(rest.head).clampLength(0, 0.16).add(rest.head);
      head.position.lerp(p, aim);
    }
    // One ear turns before the other, then rocks back with footfall.
    for (let i = 0; i < ears.length; i++) {
      const side = i ? -1 : 1;
      const ear = ears[i].rotation;
      const swivel = listen * (0.54 + 0.39 * side * preference);
      ear.y += 0.19 * swivel;
      ear.x +=
        0.082 * posture -
        0.16 * side * swivel +
        0.064 * spring * run * sin(2 * phase - 0.51 * side) -
        0.23 * sink -
        (side === lead ? 0.23 : 0.12) * favor;
      ear.z += side * (0.072 * breadth * waiting - 0.11 * swivel);
    }
    // Sample the contact edge only for a continuous ground stride. Jump
    // landings have their own impact, including the compression afterwards.
    let pawStrikes = 0;
    const continuous =
      movingFrame &&
      dt <= 0.16 &&
      time > previousTime &&
      time - previousTime <= 0.17;
    previousTime = time;
    const stepping =
      speed > 0.22 &&
      travel > 0.18 &&
      !airborne &&
      !state.limp &&
      !state.activeRecovery &&
      !parts &&
      !dance &&
      !push &&
      flight === undefined &&
      !state.suspension &&
      landTime > 0.12;
    const turnStart =
      continuous && Math.abs(steering) > 0.1 && Math.abs(dyaw) > 0.0001;
    for (const leg of legs) {
      const { front: f, side: s, upper, bend, lower, foot } = leg;
      // Four beats at a walk (BR, FR, BL, FL), diagonal pairs at a trot,
      // then opposite leading paws in a rotary gallop (BR, BL, FL, FR).
      // Mirror the footfall order with the dog's preferred lead. The
      // diagonal pair meets together at a trot, independent of cadence.
      const leading = s === lead;
      const trot = f === 1 ? (leading ? 0 : 0.5) : leading ? 0.5 : 0;
      const offset =
        trot - (f === -1 ? (0.25 + 0.036 * carriage) * walking : 0);
      const gallop =
        (f === 1 ? (leading ? 0 : 0.89) : leading ? 0.39 : -0.5) +
        0.019 * s * spring;
      // Re-group from diagonal pairs to four separate turning steps over
      // part of a stride. Never rewind a foot in the middle of its swing.
      const desiredOffset = lerp(offset, gallop, galloping);
      const previousOffset = leg.phaseOffset ?? desiredOffset;
      const change = 0.48 * dt * frequency;
      leg.phaseOffset =
        previousOffset + clamp(desiredOffset - previousOffset, -change, change);
      const cycle = phase / tau + leg.phaseOffset;
      const u = cycle - Math.round(cycle);
      const footSpeed = Math.hypot(
        forwardVelocity - 0.216 * s * angularVelocity,
        lateralVelocity + 0.463 * f * angularVelocity,
      );
      const stance = min(
        commonStance,
        (0.517 * frequency) / max(footSpeed, 0.01),
        (0.69 * frequency) / max(yawSpeed, 0.01),
      );
      const progress = 0.5 + u / (1 - stance);
      // Once the sole is within contact tolerance, commit to the landing.
      const swing =
        (turnStart && run <= 0.09) || progress < contactTolerance
          ? 0
          : progress > 1 - contactTolerance
            ? 1
            : progress;
      const planted = swing === 0 || swing === 1;
      // The swing curve matches ground speed at touchdown and push-off.
      const sweep =
        stance * (smoothstep(swing, 0, 1) - 0.5) -
        (1 - stance) * swing * (1 - swing) * (1 - 2 * swing) ** 3;
      const step = swing === 0 ? -u - 0.5 : swing === 1 ? 0.5 - u : sweep;
      const recoveryArc = sin(PI * swing);
      const knee = recoveryArc * recoveryArc * run;
      const liftPaw = f === 1 ? upright : 0;
      const free = smoothstep(liftPaw, 0.04, 0.64);
      const direction = cos(PI * swing);
      // Put the next contact in the direction of actual travel. Sweep the
      // foot around the turn centre and account for its different radius.
      const strideTime = (step * run) / frequency;
      const turnAhead = clamp(angularVelocity * strideTime, -0.41, 0.41);
      const footX =
        (0.235 -
          0.026 * run +
          0.038 * steppingTurn +
          breadth * (0.026 * waiting + 0.011 * run)) *
        s;
      const footZ =
        0.463 * f +
        waiting * (0.051 * s * f * preference + 0.023 * f * carriage);
      // Integrate the curving path of the trunk to the middle of stance.
      // The inner wrist takes a shorter arc, the outer one reaches round it.
      const sine = sin(turnAhead),
        cosine = cos(turnAhead);
      const alongArc = Math.abs(turnAhead) > 0.0001 ? sine / turnAhead : 1;
      const acrossArc =
        Math.abs(turnAhead) > 0.0001 ? (1 - cosine) / turnAhead : 0;
      let x =
        footX * cosine +
        footZ * sine +
        (lateralVelocity * alongArc + forwardVelocity * acrossArc) * strideTime;
      let z =
        footZ * cosine -
        footX * sine +
        (forwardVelocity * alongArc - lateralVelocity * acrossArc) * strideTime;
      // The leading front wrist folds soon after lift-off. Hind paws pass
      // low under the belly, then reach forward just before touchdown.
      const swingLift =
        (0.064 + 0.051 * fast + 0.01 * f) *
        (1 + (0.27 * f - 0.04) * direction) *
        (1 + 0.25 * spring + 0.078 * f * carriage + 0.046 * s * preference);
      let y = 0.094 + swingLift * knee + (0.16 + 0.017 * f) * hop;
      z += 0.05 * f * hop;
      x += s * (0.016 * knee + 0.019 * flying);
      x += s * 0.043 * knee * steppingTurn;
      y += knee * (0.021 * steppingTurn + 0.011 * stroll * direction);
      // Take one bounding stride even when biting from a standstill.
      // Fold the wrist first, reach ahead and catch the chest on the
      // leading paw a fraction before its partner. The hips stay loaded.
      const stepTime = biteTime + (leading ? 0.008 : -0.008);
      const tender = f === 1 && leading ? raised + guardedSwing * knee : 0;
      const pawLift =
        f === 1
          ? smoothstep(stepTime, 0.048, 0.117) *
            (1 - smoothstep(stepTime, 0.134, 0.235)) *
            (1 - flying) *
            (1 - groove) *
            alive
          : 0;
      if (f === 1) {
        const reachAhead = smoothstep(stepTime, 0.087, 0.165);
        x -= s * 0.018 * tender;
        y += 0.172 * tender;
        z += 0.091 * tender;
        x += s * 0.046 * pawLift;
        z = lerp(z, footZ - 0.036 + 0.476 * reachAhead, pawLift);
        y = lerp(y, 0.295 - 0.039 * reachAhead, pawLift);
        // A running dog lands below its shifted shoulders. Avoid sending a
        // wrist all the way back to the trailing end of the interrupted gait.
        const catchStep =
          smoothstep(stepTime, 0.146, 0.193) *
          (1 - smoothstep(stepTime, 0.246, 0.319)) *
          run;
        z += max(0, footZ - 0.091 - z) * catchStep;
        z += flying * (0.045 + 0.15 * descent - 0.043 * launch);
        y += flying * (0.15 - 0.123 * descent + 0.028 * launch);
        if (s === 1) {
          x += 0.047 * salute;
          y += 0.184 * salute;
          z += 0.138 * salute;
        }
      } else {
        z += flying * (-0.177 + 0.249 * descent - 0.048 * launch);
        y += flying * (0.093 + 0.042 * descent - 0.074 * launch);
      }
      if (f === 1) {
        z += 0.165 * thrust + (0.174 + 0.024 * s) * stretch;
        y += 0.129 * thrust - 0.055 * stretch;
      } else {
        z += 0.109 * preload - 0.119 * thrust - 0.061 * stretch;
        y += 0.046 * stretch;
      }
      if (state.suspension) {
        // As the risers take the weight, relax the forelegs and let
        // the hocks trail. The opposing pairs paddle out of phase.
        const loose =
          state.suspension * flying * smoothstep(clearance, 0.38, 1.85);
        const pedal = t * 5.7 + s * f * 1.52;
        z += loose * (0.074 * sin(pedal) - 0.135);
        y += loose * (0.036 * cos(pedal) + 0.031 * f - 0.024);
        x += loose * (0.036 * s + 0.012 * sin(t * 3.1));
      }
      let pivotAngle = 0;
      if (groove > 0.00001 && f === 1 && beat < 3.15) {
        const press = smoothstep(beat, 0.12, 0.87);
        const start = s === 1 ? 1.19 : 2.07;
        const withdraw = smoothstep(beat, start, start + 0.94);
        const extended = groove * (press - withdraw);
        const high = sin(PI * withdraw) * groove;
        x += s * (0.074 * extended + 0.091 * high);
        y += 0.066 * sin(PI * press) * groove + 0.174 * high;
        z += 0.238 * extended + 0.104 * high;
      }
      if (groove > 0.00001 && beat > 9.7 && beat < 14.15) {
        // Stagger the rear paw of each pair to keep a foot supporting the turn.
        // Lock each landing in arena coordinates for its support interval.
        const offset = (f === s ? 0 : 0.25) + (f === -1 ? 0.122 : 0);
        const phase = (beat - 10 - offset) * 2;
        const step = Math.floor(phase);
        const start = 10 + offset + step * 0.5;
        const swing = smoothstep(phase - step, 0.19, 0.81);
        const from = spinAngle(start),
          to = spinAngle(start + 0.5);
        pivotAngle = (lerp(from, to, swing) - spinAngle(beat)) * groove;
        const xx = x,
          zz = z;
        x = xx * cos(pivotAngle) + zz * sin(pivotAngle);
        z = zz * cos(pivotAngle) - xx * sin(pivotAngle);
        y += 0.091 * sin(PI * swing) * smoothstep(to - from, 0, 0.33) * groove;
      }
      const sideReach = max(0, s * brace);
      x += s * sideReach * 0.54;
      y += sideReach * knee * (f > 0 ? 0.32 : 0.18);
      // Sample the surface beneath each sole as it crosses a ramp crest.
      // Ignore the sudden drop in elevation beyond the edge of the deck.
      let elevation = 0;
      if (state.groundHeight && flying < 0.94 && limp < 0.95) {
        probe.set(x, 0, z).applyQuaternion(frame).add(root.position);
        const floor = state.groundHeight(
          probe.x,
          probe.z,
          root.position.y + 0.36,
        );
        const offset = floor - probe.y;
        if (Math.abs(offset) < 0.24) {
          elevation = clamp(offset, -0.086, 0.107) * (1 - flying) * alive;
        }
      }
      leg.elevation = damp(leg.elevation, elevation, 45, dt);
      p.set(x, y + leg.elevation, z);

      // Keep the contact fixed in world coordinates throughout stance.
      // Let the foot return to its regular stride after toe-off.
      const anchor = leg.anchor;
      const lock =
        (run > 0.09 || turnStart) &&
        jump < 0.16 &&
        groove < 0.04 &&
        pawLift < 0.01 &&
        !(f === 1 && leading && raised > 0.01);
      // The first step of a turn must lift away from where the paw
      // actually rested. Otherwise it spins with the root until run fades in.
      if (turnStart && lock && leg.rested) leg.planted = true;
      leg.rested =
        !lock &&
        run <= 0.09 &&
        !offGround &&
        !limp &&
        !dance &&
        !bite &&
        !raised;
      if (leg.rested) leg.orientation.copy(frame);
      if (!planted || !lock) leg.releasing = false;
      // Number each touchdown at the end of swing, even when a frame
      // skips the entire stance. A change of pace can move the boundary
      // backwards briefly, but a paw only sounds once per stride.
      if (lock && stepping) {
        const contact =
          revolutions +
          Math.floor(cycle - (0.5 - contactTolerance) * (1 - stance));
        if (!continuous || leg.contactCycle === undefined) {
          leg.contactCycle = contact;
        } else if (contact > leg.contactCycle) {
          leg.contactCycle = contact;
          pawStrikes |= leg.bit;
        }
      } else {
        leg.contactCycle = undefined;
      }
      if (leg.planted) {
        anchor.applyQuaternion(frameChange).sub(delta);
        leg.drift.copy(anchor).sub(p);
        leg.heading -= dyaw;
        // A sudden change of direction can leave a pad underneath the
        // opposite shoulder. Pick it up early instead of dragging it.
        if (
          planted &&
          lock &&
          (anchor.x * s < 0.064 ||
            anchor.x * s > 0.435 ||
            Math.abs(anchor.z - footZ) > 0.333 ||
            Math.abs(leg.heading) > 0.56)
        ) {
          leg.releasing = true;
          leg.settle = 0.077;
          leg.settleTime = 0;
        }
      } else if (lock && planted && !leg.releasing) {
        // Do not carry the lifted foot's delayed vertical motion into
        // a new contact. Its target already includes the sampled ground.
        leg.drift.y = 0;
        leg.settle = 0;
        leg.heading = turnAhead;
        leg.orientation
          .copy(frame)
          .multiply(q.setFromAxisAngle(yawAxis, turnAhead));
      }
      // Pick up a braking paw for its last short placement. Dragging it
      // back to the neutral pose would make the dog slide after a stop.
      if (leg.planted && !lock && speed < 0.68 && yawSpeed < 0.55) {
        leg.settle = min(0.056, leg.drift.length() * 0.54);
        leg.settleTime = 0;
      }
      leg.planted = lock && planted && !leg.releasing;
      if (!leg.planted) {
        const rate =
          lock && !leg.releasing ? 8 + 43 * smoothstep(swing, 0, 0.44) : 26;
        leg.drift.multiplyScalar(Math.exp(-dt * rate));
        leg.heading = damp(leg.heading, turnAhead, rate, dt);
        leg.drift.clampLength(0, 0.32);
      }
      leg.drift.y = clamp(leg.drift.y, -0.052, 0.071);
      if (lock && !planted) leg.drift.y = max(leg.drift.y, -0.75 * (y - 0.094));
      if (leg.settle > 0) {
        leg.settleTime += dt;
        p.y +=
          leg.settle *
          compression(leg.settleTime, 0.038) *
          (1 - flying) *
          alive;
        if (leg.settleTime > 0.38) leg.settle = 0;
      }
      leg.heading = clamp(leg.heading, -0.49, 0.49);
      p.add(leg.drift);
      if (lock && !leg.planted) {
        p.x = s * clamp(s * p.x, 0.093, 0.427);
        p.z = footZ + clamp(p.z - footZ, -0.338, 0.338);
      }
      anchor.copy(p);

      // Solve through the parent frame. The distal segment rolls during
      // recovery while the elbow and stifle flex in opposite directions.
      inv.copy(body.quaternion).invert();
      p.sub(body.position).applyQuaternion(inv);
      if (f === -1) {
        q.copy(hip.quaternion).invert();
        p.sub(hip.position).applyQuaternion(q);
        inv.premultiply(q);
      }
      const wrist = f === 1 ? 0.56 + 0.29 * direction : 0.21 + 0.27 * direction;
      const fold =
        flying * (f === 1 ? 0.68 - 0.57 * descent : 0.19 + 0.13 * descent);
      const extension = clamp((footZ - anchor.z) * 1.74, -0.49, 0.62);
      const offer = f === 1 && s === 1 ? 0.38 * salute : 0;
      ankle.setFromAxisAngle(
        pitchAxis,
        extension + knee * wrist + fold + 0.31 * hop + offer + 0.57 * tender,
      );
      ankle.premultiply(inv);
      reach.copy(foot.position).applyQuaternion(ankle);
      p.sub(reach);
      upper.position.copy(rest[upper.name]);
      // Scapulae glide over the ribs as a front leg reaches ahead.
      const glide = clamp(
        (z - 0.463 * f) * (f === 1 ? 0.249 : 0.075),
        -0.079,
        0.079,
      );
      upper.position.z += glide;
      upper.position.y += (f === 1 ? 0.07 : 0.025) * glide + 0.011 * knee;
      reach.copy(p).sub(upper.position);
      const length = max(0.001, reach.length());
      axis.copy(reach).multiplyScalar(1 / length);
      const a = bend.position.length(),
        b = lower.position.length();
      // Round the extension limit with a soft minimum. This avoids angular
      // spikes as the two links approach a straight line.
      const limit = a + b - 0.004;
      const target = max(
        Math.abs(a - b) + 0.004,
        0.5 * (length + limit - Math.hypot(length - limit, 0.052)),
      );
      upper.position.addScaledVector(axis, (length - target) * (1 - free));
      const along = (a * a - b * b + target * target) / (2 * target);
      const across = Math.sqrt(max(0, a * a - along * along));
      // Bend in the sagittal plane through the leg. Projecting a fixed
      // forward vector would flip the joint on a near-horizontal foreleg.
      elbow.set(0, -axis.z * f, axis.y * f).normalize();
      elbow.multiplyScalar(across).addScaledVector(axis, along);
      reach.copy(axis).multiplyScalar(target).sub(elbow).normalize();
      shin.setFromUnitVectors(p.copy(lower.position).normalize(), reach);
      q.setFromUnitVectors(
        p.copy(bend.position).normalize(),
        elbow.normalize(),
      );
      bend.quaternion.copy(q).invert().multiply(shin);
      lower.quaternion.copy(shin).invert().multiply(ankle);
      upper.quaternion.copy(q);
      local.copy(ankle).invert().multiply(inv);
      if (leg.planted) {
        // A banked turn changes all three axes of the root. Preserve the
        // landing orientation relative to the floor until the toes lift.
        local.multiply(q.copy(frame).invert().multiply(leg.orientation));
      } else {
        local.multiply(q.setFromAxisAngle(yawAxis, leg.heading + pivotAngle));
      }
      // Toe-off lags the intended swing while the planted foot releases.
      // Limit the roll by the actual clearance of the 0.162 long forefoot.
      const roll = lerp(
        knee * (0.233 + 0.51 * direction) + 0.52 * tender,
        0.56 - 0.78 * smoothstep(stepTime, 0.081, 0.164),
        pawLift,
      );
      const maxRoll = max(0, anchor.y - leg.elevation - 0.094) / 0.162;
      const padRoll =
        0.5 * (roll + maxRoll - Math.hypot(roll - maxRoll, 0.066 * knee));
      const toe =
        padRoll +
        0.3 * hop +
        flying * (f === 1 ? 0.51 - 0.55 * descent : 0.31 + 0.17 * descent);
      foot.quaternion.copy(local).multiply(q.setFromAxisAngle(pitchAxis, toe));
      if (free > 0) {
        // Curl the free wrist between alternating high fives.
        const show = liftPaw * max(0, s * wave);
        const tuck = liftPaw * (1 - show);
        q.setFromEuler(
          freePose.set(
            -0.123 * tuck - 1.366 * show,
            0.061 * wave + 0.075 * s * show,
            s * (0.135 * tuck + 0.33 * show),
          ),
        );
        upper.quaternion.slerp(q, free);
        bend.quaternion.slerp(
          q.setFromAxisAngle(pitchAxis, -0.34 * tuck - 0.079 * show),
          free,
        );
        lower.quaternion.slerp(
          q.setFromAxisAngle(pitchAxis, 0.67 * tuck + 0.078 * show),
          free,
        );
        foot.quaternion.slerp(
          q.setFromAxisAngle(pitchAxis, 0.46 * tuck + 0.35 * show),
          free,
        );
      }
    }
    if (spin) {
      q.setFromAxisAngle(yawAxis, spin);
      body.quaternion.premultiply(q);
      body.position.applyQuaternion(q);
    }
    if (limp && parts) {
      const torso = parts[0];
      q.set(torso.qx, torso.qy, torso.qz, torso.qw);
      // A spinning torso can cross 180 degrees during recovery. Use the
      // last free pose for the return arc to avoid changing direction halfway.
      if (returning && !state.activeRecovery) {
        local.copy(recovery).slerp(identity, 1 - limp);
        body.quaternion.slerp(identity, limp).premultiply(local);
      } else body.quaternion.slerp(q, limp);
      body.position.lerp(p.set(torso.x, torso.y, torso.z), limp);
      inv.copy(q).invert();
      // Solve relative to the physics torso before mixing. The leg body's
      // center of mass sits below the rig's shoulder or hip pivot.
      for (let i = 1; i < 6; i++) {
        const part = parts[i],
          leg = legs[i - 2];
        const target = i === 1 ? head : leg.upper;
        q.set(part.qx, part.qy, part.qz, part.qw);
        if (i === 1) p.set(0, 0.121, 0.056);
        else p.set(-0.039 * leg.side, 0.262, 0.035 * leg.front);
        p.applyQuaternion(q);
        p.x += part.x - torso.x;
        p.y += part.y - torso.y;
        p.z += part.z - torso.z;
        p.applyQuaternion(inv);
        if (i >= 4) p.sub(hip.position);
        // Keep the skin attached during extreme contact impulses.
        p.sub(rest[target.name])
          .clampLength(0, i === 1 ? 0.16 : 0.12)
          .add(rest[target.name]);
        target.position.lerp(p, limp);
        q.premultiply(inv).normalize();
        const limit =
          (i === 1 ? 1.15 : 1.25) *
          (1 - smoothstep(identity.angleTo(q), 1.85, PI));
        local.copy(identity).rotateTowards(q, limit);
        target.quaternion.slerp(local, limp);
        if (leg) {
          // The rigid bodies carry proximal motion. Relax the smaller
          // joints during flight and brace the forepaws for recovery.
          const impact = smoothstep(-(state.verticalSpeed ?? 0), 0.4, 5);
          const curl = 0.31 - 0.115 * impact + 0.08 * leg.front;
          leg.bend.quaternion.slerp(
            q.setFromAxisAngle(pitchAxis, -0.26 * leg.front),
            limp,
          );
          leg.lower.quaternion.slerp(q.setFromAxisAngle(pitchAxis, curl), limp);
          leg.foot.quaternion.slerp(
            q.setFromAxisAngle(pitchAxis, curl * 0.68),
            limp,
          );
        }
      }
    }
    settle(state, limp);
    animateTail(state, {
      run,
      fast,
      gait,
      bank: bank + lead * (0.96 * bound - 0.55 * windup - 0.89 * pull),
      groove,
      beat,
      shimmy,
      upright,
      flying,
      launch: launch + thrust + 0.86 * bound,
      landing: max(land, catchRear),
      snarl,
      limp,
    });
    return pawStrikes;
  };
}
