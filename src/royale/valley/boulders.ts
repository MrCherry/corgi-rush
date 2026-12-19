import * as THREE from "three";
import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";
import { elevationAt } from "../ground";
import { rockHull, groves } from "../groves";
import { footpaths } from "./paths";
import { point, TAU } from "./geometry";

const V = THREE.Vector3;
export function boulders(
  scene: THREE.Scene,
  loader: THREE.TextureLoader,
  random: () => number,
  region = 0,
) {
  const paths = footpaths(region);
  const map = loader.load("rock_boulder_cracked.webp");
  const relief = loader.load("rock_boulder_cracked-n.webp");
  const lichen = loader.load("lichen_rock.webp");
  lichen.colorSpace = map.colorSpace = THREE.SRGBColorSpace;
  for (const tex of [map, relief, lichen]) {
    tex.anisotropy = 4;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  }

  const granite = new THREE.MeshStandardMaterial({
    map,
    vertexColors: true,
    roughness: 0.93,
  });
  granite.addEventListener("dispose", () => {
    relief.dispose();
    lichen.dispose();
  });

  granite.onBeforeCompile = (shader) => {
    shader.uniforms.lichen = { value: lichen };
    shader.uniforms.relief = { value: relief };
    const varying = "varying vec3 rockAt,rockNormal;\n";
    shader.vertexShader =
      varying +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      rockAt=position;
      rockNormal=normal;
    `,
      );

    // Blend in world space to preserve the grain across the rounded breaks
    // between ledges. Patches of lichen favour the upward-facing surfaces.
    shader.fragmentShader =
      varying +
      "uniform sampler2D lichen,relief;\n" +
      shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `
      vec3 n=normalize(rockNormal);
      vec3 w=n*n;
      w*=w;
      w/=dot(w,vec3(1.));
      vec3 st=rockAt*.42;
      st.y+=.21*st.x-.13*st.z;
      vec3 bed=texture2D(map,st.zy).rgb*w.x+texture2D(map,st.xz).rgb*w.y+texture2D(map,st.xy).rgb*w.z;
      float grain=dot(bed,vec3(.28,.61,.11));
      vec3 stone=mix(bed,vec3(grain),.72)*vec3(.69,.75,.81);
      vec3 stain=texture2D(lichen,rockAt.xz*.27+rockAt.y*vec2(.073,.124)).rgb;
      float damp=smoothstep(.012,.137,stain.g)*smoothstep(-.4,.74,n.y);
      diffuseColor.rgb*=mix(stone,stain*vec3(1.04,1.14,.91),.81*damp);
    `,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `
      vec2 nx=texture2D(relief,st.zy).xy-.5;
      vec2 ny=texture2D(relief,st.xz).xy-.5;
      vec2 nz=texture2D(relief,st.xy).xy-.5;
      vec3 detail=vec3(0.,nx.yx)*w.x+vec3(ny.x,0.,ny.y)*w.y+vec3(nz,0.)*w.z;
      normal=normalize(normal+mat3(viewMatrix)*detail*1.52);
    `,
        );
  };

  const pos: number[] = [],
    normals: number[] = [],
    colors: number[] = [];
  const v = new V(),
    n = new V(),
    round = new V();
  const pebbles: THREE.Matrix4[] = [];
  const pebble = new THREE.Object3D();

  for (const rock of groves(region)) {
    if (rock.kind !== "rock") continue;
    const { x, z, height, r } = rock;
    const y = elevationAt(region, x, z);
    const points = rockHull(rock);
    const hull = new ConvexGeometry(
      Array.from({ length: points.length / 3 }, (_, j) =>
        new V().fromArray(points, 3 * j),
      ),
    );

    const tint = 0.71 + 0.58 * random();
    for (let i = 0; i < hull.attributes.position.count; i++) {
      v.fromBufferAttribute(hull.attributes.position, i);
      n.fromBufferAttribute(hull.attributes.normal, i);
      round.set(v.x, (v.y / height - 0.47) * r * 1.73, v.z).normalize();
      n.lerp(round, 0.51).normalize();
      pos.push(v.x + x, v.y + y, v.z + z);
      normals.push(n.x, n.y, n.z);
      const ao = THREE.MathUtils.smoothstep(v.y, -0.32, 0.68) * 0.59 + 0.42;
      colors.push(ao * tint, ao, ao * (1.17 - 0.23 * tint));
    }
    hull.dispose();

    // Loose scree is small enough to run over. The larger stones above
    // use exactly the same convex points as their colliders.
    const direction = random() * TAU;
    for (let i = 0; i < 12; i++) {
      const p = point(
        direction + (random() - 0.5) * 3,
        r * (0.72 + random() ** 2 * 1.66),
      );
      p.x += x;
      p.z += z;
      if (paths.at(p.x, p.z) > 0.52) continue;
      p.y = elevationAt(region, p.x, p.z);
      pebble.position.copy(p);
      const size = 0.056 + 0.263 * random() ** 2;
      pebble.scale.set(size, size * (0.31 + 0.46 * random()), size * 0.74);
      pebble.rotation.set(random() * 0.61, random() * TAU, random() * 0.34);
      pebble.updateMatrix();
      pebbles.push(pebble.matrix.clone());
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  const stone = new THREE.Mesh(g, granite);
  stone.castShadow = stone.receiveShadow = true;

  const scree = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1),
    new THREE.MeshLambertMaterial({ map, color: 0x928fa0 }),
    pebbles.length,
  );
  scree.frustumCulled = false;
  scree.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scree.receiveShadow = true;

  const viewer = { value: new V() };
  const fadeEnd = 68;
  scree.material.onBeforeCompile = (shader) => {
    shader.uniforms.viewer = viewer;
    shader.vertexShader =
      "uniform vec3 viewer;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
         float range=distance(instanceMatrix[3].xyz,viewer);
         transformed*=1.-smoothstep(44.,${fadeEnd}.,range);`,
      );
  };
  scene.add(stone, scree);

  // Keep the entire blend band resident between buffer updates, including
  // during a fast descent. The large collidable rocks never change size.
  const last = new V(Infinity, 0, 0);
  const step = 5;
  return (focus: THREE.Vector3) => {
    viewer.value.copy(focus);
    if (last.distanceToSquared(focus) < step * step) return;
    last.copy(focus);
    let count = 0;
    for (const matrix of pebbles) {
      if (
        v.setFromMatrixPosition(matrix).distanceToSquared(focus) >
        (fadeEnd + step + 1) ** 2
      )
        continue;
      scree.setMatrixAt(count++, matrix);
    }
    scree.count = count;
    scree.visible = count > 0;
    scree.instanceMatrix.needsUpdate = true;
  };
}
