import * as T from "three";
import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";
import { rockHull, type Tree } from "../groves";
import { elevationAt } from "../ground";

export function addBasalt(scene: T.Scene, trees: Tree[], map?: T.Texture) {
  const pos: number[] = [],
    normals: number[] = [],
    colors: number[] = [];
  const vertex = new T.Vector3(),
    face = new T.Vector3(),
    round = new T.Vector3();

  for (const rock of trees) {
    if (rock.kind !== "rock") continue;
    const { x, z, height, r } = rock;
    const y = elevationAt(5, x, z);
    const points = rockHull(rock);
    const hull = new ConvexGeometry(
      Array.from({ length: points.length / 3 }, (_, i) =>
        new T.Vector3().fromArray(points, i * 3),
      ),
    );

    const { position, normal } = hull.attributes;
    const tone = 0.95 + 0.26 * Math.sin(x * 5 + z);
    for (let i = 0; i < position.count; i++) {
      vertex.fromBufferAttribute(position, i);
      face.fromBufferAttribute(normal, i);
      round
        .set(vertex.x, (vertex.y / height - 0.47) * r * 1.72, vertex.z)
        .normalize();
      face.lerp(round, 0.44).normalize();
      pos.push(vertex.x + x, vertex.y + y, vertex.z + z);
      normals.push(face.x, face.y, face.z);

      const depth = T.MathUtils.smoothstep(vertex.y, -0.32, 0.56);
      const shade =
        (0.42 + 0.58 * depth) * (0.55 + 0.55 * Math.max(0, face.y)) * tone;
      colors.push(0.75 * shade, 0.92 * shade, 1.22 * shade);
    }
    hull.dispose();
  }

  if (!pos.length) return;
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));

  const material = new T.MeshStandardMaterial({
    map: map ?? null,
    vertexColors: true,
    roughness: 0.93,
  });

  if (map)
    material.onBeforeCompile = (shader) => {
      const varyings = "varying vec3 basaltAt, faceDir;\n";
      shader.vertexShader =
        varyings +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          `
      #include <begin_vertex>
      basaltAt=position;
      faceDir=normal;
    `,
        );
      shader.fragmentShader =
        varyings +
        shader.fragmentShader.replace(
          "#include <map_fragment>",
          `
      vec3 w=faceDir*faceDir;
      w*=w;
      w/=dot(w,vec3(1.));
      vec3 st=basaltAt*.36;
      st.y+=.21*st.x-.13*st.z;
      vec3 stone=texture2D(map,st.zy).rgb*w.x+texture2D(map,st.xz).rgb*w.y+texture2D(map,st.xy).rgb*w.z;
      diffuseColor.rgb*=mix(stone,vec3(dot(stone,vec3(.26,.62,.12))),.75);
    `,
        );
    };

  const rock = new T.Mesh(g, material);
  rock.castShadow = rock.receiveShadow = true;
  scene.add(rock);
}
