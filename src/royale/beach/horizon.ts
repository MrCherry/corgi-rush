import { SceneTextures } from "../scene-textures";
import * as THREE from "three";
import { Batch, point } from "../valley/geometry";
import { measureBeach } from "./ocean";

type Random = () => number;
const V = THREE.Vector3;

function sailboat(color: number) {
  const b = new Batch();
  const canvas = 0xfffaeb;
  const trim = 0x613720;
  const hull = (t: number, y: number, side: number) =>
    new V(
      9 * (t - 0.5),
      y + 0.23 * (t - 0.48) ** 2 * 4,
      side * (0.43 + 0.75 * y) * (1 - t ** 4),
    );
  for (let n = 0; n < 8; n++) {
    const u = n / 8,
      v = (n + 1) / 8;
    for (const s of [-1, 1]) {
      for (const [a, d, c] of [
        [-0.27, 0.43, 0x184b6c],
        [0.43, 0.57, color],
        [0.57, 0.96, canvas],
        [0.96, 1.04, trim],
      ]) {
        b.face(c, hull(u, a, s), hull(v, a, s), hull(v, d, s), hull(u, d, s));
      }
    }
    b.face(
      0xc89155,
      hull(u, 1.04, -1),
      hull(u, 1.04, 1),
      hull(v, 1.04, 1),
      hull(v, 1.04, -1),
    );
  }
  b.face(
    canvas,
    hull(0, -0.27, -1),
    hull(0, -0.27, 1),
    hull(0, 1.04, 1),
    hull(0, 1.04, -1),
  );
  b.box(-0.55, 1.39, 0, 3.8, 0.72, 1.65, canvas);
  for (const z of [-0.836, 0.836])
    for (let i = 0; i < 4; i++)
      b.box(-1.9 + 0.91 * i, 1.42, z, 0.73, 0.32, 0.052, 0x153648);
  b.beam(new V(0.67, 1, 0), new V(0.67, 12, 0), 0.069, canvas);
  b.beam(new V(0.67, 2.1, 0), new V(-4.72, 2.1, 0), 0.053, trim);
  b.face(
    color,
    new V(0.67, 12, 0),
    new V(-1.16, 11.86, 0.27),
    new V(0.67, 11.42, 0),
  );

  for (const s of [-1, 1]) {
    const panel = (t: number, u: number) =>
      new V(
        0.67 + s * (0.063 + u * (1 - t) * (s === 1 ? 3.5 : 5.38)),
        (s === 1 ? 1.77 : 2.22) + t * (s === 1 ? 8.68 : 9.1),
        Math.sin(u * Math.PI) * 0.89 * (1 - t) + 0.37 * u * (1 - t),
      );
    for (let i = 0; i < 12; i++) {
      const c = i === 9 || i === 1 ? color : canvas;
      for (let j = 0; j < 6; j++) {
        const a = panel(i / 12, j / 6),
          d = panel((i + 1) / 12, j / 6),
          e = panel((i + 1) / 12, (j + 1) / 6),
          f = panel(i / 12, (j + 1) / 6);
        b.face(c, a, f, e, d);
      }
    }
  }
  return b.mesh();
}

function reef(scene: THREE.Scene, random: Random, radius: number) {
  const rocks = new Batch();
  const rock = new THREE.IcosahedronGeometry(1, 2);
  for (const [angle, distance] of [
    [-0.61, 20],
    [0.89, 12],
    [1.92, 25],
    [3.77, 14],
    [4.83, 11],
  ]) {
    const bearing = point(angle, 1);
    const surf = radius + measureBeach(bearing.x, bearing.z);
    rocks.at(point(angle, surf + distance - 7), -angle);
    for (let i = 0; i < 13; i++) {
      const x = 12 * (random() - 0.5),
        z = 5 * (random() - 0.5);
      const size = (0.32 + random() * 1.89) * (1 - 0.093 * Math.abs(x));
      const scale = new V(1.72 * size, 1.26 * size, 1.51 * size);
      const color = new THREE.Color(0xe5dac9).multiplyScalar(
        0.64 + random() * 0.72,
      );

      rocks.piece(
        rock,
        new V(x, -0.48, z),
        scale,
        color,
        new THREE.Quaternion().setFromEuler(
          new THREE.Euler(random(), random() * 3, random()),
        ),
      );
    }
  }
  rock.dispose();

  const mesh = rocks.mesh();
  const g = mesh.geometry,
    pos = g.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i),
      y = pos.getY(i);
    pos.setY(
      i,
      y +
        0.127 * Math.sin(x * 6.2 + z * 2.7) +
        0.106 * Math.sin(y * 5.7 - z * 3.1),
    );
  }
  g.computeVertexNormals();

  const texture = new SceneTextures().load(
    "/royale/beach/coast_land_rocks_01.webp",
  );
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  mesh.material.onBeforeCompile = (shader) => {
    shader.uniforms.reef = { value: texture };
    shader.vertexShader =
      "varying vec3 rockPosition;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
    rockPosition=position;`,
      );
    shader.fragmentShader =
      "uniform sampler2D reef; varying vec3 rockPosition;\n" +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        `#include <map_fragment>
    vec2 sampleUV=rockPosition.xz*.39+rockPosition.y*vec2(.13,.41);
    diffuseColor.rgb*=texture2D(reef,sampleUV).rgb*(1.56+2.2*smoothstep(-.4,.51,rockPosition.y));`,
      );
  };
  scene.add(mesh);
}

function raiseCliffs(
  width: number,
  depth: number,
  height: number,
  angle: number,
) {
  const geo = new THREE.PlaneGeometry(width, depth, 56, 27).rotateX(
    -Math.PI / 2,
  );
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    const layers =
      0.17 * Math.cos(0.053 * x + 1.21 * angle + 0.034 * z) +
      0.068 * Math.cos(0.13 * x - 0.14 * z - angle) +
      0.036 * Math.sin(0.49 * x + 0.37 * z);
    const spine = Math.hypot(x / width, z / depth);
    const rise =
      1 - THREE.MathUtils.smoothstep(spine - 0.21 * layers, 0.147, 0.426);
    pos.setY(i, height * rise * (0.77 + layers) - 3.4);
  }
  geo.computeVertexNormals();
  return geo;
}

function makeCliffs() {
  const map = new SceneTextures().load(
    "/royale/valley/rock_boulder_cracked.webp",
  );
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;

  const limestone = new THREE.MeshLambertMaterial({ map });
  const varyings = "varying vec3 cliff, slope;\n";
  limestone.onBeforeCompile = (shader) => {
    shader.vertexShader =
      varyings +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
       cliff=position;
       slope=normal;
       vec3 point=(modelMatrix*vec4(position,1.)).xyz;
       transformed.y-=58.*smoothstep(392.,504.,distance(cameraPosition,point));`,
      );
    shader.fragmentShader =
      varyings +
      shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `vec3 weights=slope*slope;
         vec3 bed=texture2D(map,cliff.zy*.073).rgb*weights.x
                  +texture2D(map,cliff.xz*.08).rgb*weights.y
                  +texture2D(map,cliff.xy*.073).rgb*weights.z;
         float lichen=texture2D(map,cliff.xz*.32+cliff.y*.18).r;
         float growth=smoothstep(.48,.82,slope.y+(lichen-.4)*.68)*smoothstep(.85,5.,cliff.y);
         vec3 rock=bed*vec3(.69,.85,.98)*(.73+.4*lichen);
         rock*=.71+.29*smoothstep(-.4,.13,cos(.73*cliff.y+.056*cliff.x)+lichen);
         vec3 herbs=vec3(.083,.137,.046)*(.28+1.67*lichen);
         diffuseColor.rgb*=mix(rock,herbs,growth)*(.41+.59*smoothstep(.0,1.3,cliff.y));`,
        )
        .replace(
          "#include <fog_fragment>",
          `#ifdef USE_FOG
         float haze=1.-exp(-.31*fogDensity*fogDensity*vFogDepth*vFogDepth);
         gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.42,.64,.76),haze);
         #endif`,
        );
  };
  return limestone;
}

function buildIslands(scene: THREE.Scene, radius: number) {
  const islands = new THREE.Group();
  islands.name = "Outer islands";
  const limestone = makeCliffs();

  for (const [angle, distance, width, depth, height] of [
    [-1.6, 146, 238, 123, 51],
    [-1.28, 99, 87, 56, 22],
    [-0.56, 128, 168, 96, 39],
    [-0.29, 102, 84, 38, 19],
    [0.76, 163, 207, 129, 42],
    [1.32, 116, 173, 84, 32],
    [1.56, 91, 92, 55, 18],
    [2.78, 154, 231, 141, 54],
    [3.18, 89, 116, 54, 23],
    [3.89, 121, 154, 91, 29],
  ]) {
    const mesh = new THREE.Mesh(
      raiseCliffs(width, depth, height, angle),
      limestone,
    );
    mesh.position.copy(point(angle, radius + distance));
    mesh.rotation.y = -angle;
    islands.add(mesh);
  }
  scene.add(islands);
}

function flock(scene: THREE.Scene, radius: number) {
  const b = new Batch();
  const white = 0xfff9ef;
  const charcoal = 0x384459;
  b.beam(new V(0, 0, -0.27), new V(0, 0.044, 0.27), 0.069, white);
  b.ball(new V(0, 0.067, 0.2), 0.183, white);
  b.face(
    0xfaa534,
    new V(-0.05, 0.061, 0.26),
    new V(0.05, 0.061, 0.26),
    new V(0, 0.042, 0.41),
  );
  b.face(
    white,
    new V(-0.135, -0.026, -0.32),
    new V(0.135, -0.026, -0.32),
    new V(0, 0, -0.11),
  );
  for (const side of [-1, 1]) {
    const a = new V(side * 0.38, 0.12, 0.17),
      d = new V(side * 0.41, 0.12, -0.11);
    const tip = new V(side * 0.74, 0.043, -0.19),
      corner = new V(side * 0.69, 0.059, -0.025);
    b.face(white, new V(0, 0, -0.11), new V(0, 0, 0.16), a, d);
    b.face(white, d, a, corner, tip);
    b.face(charcoal, corner, tip, new V(side * 0.974, -0.021, -0.33));
  }
  const geo = b.geometry();
  const mat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  const time = { value: 0 };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.seconds = time;
    shader.vertexShader =
      "uniform float seconds;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
      float phase=instanceMatrix[3].x*.11+seconds;
      transformed.y+=abs(position.x)*sin(phase*6.)*smoothstep(.0,.72,sin(phase*1.44))*.41;`,
      );
  };
  const mesh = new THREE.InstancedMesh(geo, mat, 11);
  const pose = new THREE.Object3D();
  mesh.frustumCulled = false;
  scene.add(mesh);
  return (elapsed: number) => {
    time.value = elapsed;
    for (let i = 0; i < mesh.count; i++) {
      const angle = Math.floor(i / 4) * 2.1 + i * 0.11 + elapsed * 0.093;
      pose.position.copy(
        point(
          angle,
          radius + 24 + Math.sin(i * 2.38) * 8,
          8 + Math.cos(i * 2.7) * 2 + Math.sin(elapsed * 0.66 + i) * 0.93,
        ),
      );
      pose.rotation.set(
        Math.sin(elapsed + i) * 0.11,
        Math.PI * 0.5 - angle,
        0.21 * Math.cos(angle * 5 + i),
      );
      pose.updateMatrix();
      mesh.setMatrixAt(i, pose.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
}

export function makeHorizon(
  scene: THREE.Scene,
  random: Random,
  positions: THREE.Vector3[],
  radius: number,
) {
  buildIslands(scene, radius);
  reef(scene, random, radius);
  const birds = flock(scene, radius);

  const boats = [0x934135, 0x9e865d, 0x476c85, 0x9d4848].map((c, i) => {
    const mesh = sailboat(c);
    const angle = [0.026, 1.27, 3.18, 4.14][i];
    const direction = point(angle, 1);
    const distance =
      radius + measureBeach(direction.x, direction.z) + [25, 34, 24, 21][i];
    mesh.position.copy(point(angle, distance));
    positions[i] = mesh.position;
    mesh.scale.setScalar([0.87, 0.64, 1, 0.76][i]);
    mesh.rotation.y = -angle - 0.22;
    scene.add(mesh);
    return (t: number) => {
      mesh.position.y = -0.339 + 0.086 * Math.sin(t * 2.3 + i);
      mesh.rotation.x = 0.064 * Math.cos(t * 1.27 + i);
      mesh.rotation.z = 0.028 * Math.sin(t * 1.53 + i);
      mesh.position.x =
        Math.sin(angle) * distance + Math.sin(t * 0.071 + i) * 4;
    };
  });
  return (t: number) => {
    birds(t);
    for (const float of boats) float(t);
  };
}
