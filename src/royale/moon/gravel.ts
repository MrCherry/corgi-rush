import * as T from "three";
import { elevationAt } from "../ground";
import { groves } from "../groves";
import { TAU, point } from "../valley/geometry";
import { footpaths } from "../valley/paths";
import { basins } from "./basins";

type Random = () => number;
type Stone = { matrix: T.Matrix4; tone: number };

function collectFragments(radius: number, random: Random) {
  const tiles = new Map<string, Stone[]>();
  const pose = new T.Object3D();
  const paths = footpaths(5);
  function scatter(x: number, z: number, scale: number) {
    if (paths.at(x, z) > 0.3) return;
    const size = (0.047 + 0.24 * random() ** 3) * scale;
    pose.position.set(x, elevationAt(5, x, z) - size * 0.12, z);
    pose.scale.set(size * 1.22, size * (0.36 + 0.45 * random()), size * 0.89);
    pose.rotation.set(random() * 0.61, random() * TAU, random() * 0.27);
    pose.updateMatrix();

    const key = Math.floor(x / 36) + "," + Math.floor(z / 36);
    const group = tiles.get(key) ?? [];
    group.push({ matrix: pose.matrix.clone(), tone: 0.39 + 0.95 * random() });
    tiles.set(key, group);
  }

  for (let i = 0; i < radius * 20; i++) {
    const center = point(random() * TAU, radius * Math.sqrt(random()));
    for (let j = 0; j < 7; j++) {
      const offset = point(random() * TAU, random() ** 1.5 * 4.3);
      scatter(center.x + offset.x, center.z + offset.z, j === 0 ? 1.06 : 0.71);
    }
  }
  for (const [x, z, r] of basins) {
    for (let i = 0; i < r * 32; i++) {
      const a = random() * TAU;
      const p = point(
        a,
        r * (1.025 + (random() - 0.5) * 0.51) + Math.sin(a * 13) * 0.41,
      );
      scatter(x + p.x, z + p.z, 1.37);
    }
  }
  for (const rock of groves(5)) {
    if (rock.kind !== "rock") continue;
    for (let i = 0; i < 27; i++) {
      const p = point(random() * TAU, rock.r * (0.75 + random() ** 2 * 1.86));
      scatter(rock.x + p.x, rock.z + p.z, 1.62);
    }
  }

  return tiles;
}

export function scatterEjecta(
  scene: T.Scene,
  radius: number,
  random: Random,
  map: T.Texture,
  viewer: T.Vector3,
) {
  const shape = new T.IcosahedronGeometry(1);
  const surface = new T.MeshLambertMaterial({ map });
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
  for (const material of [surface, depth]) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.viewer = { value: viewer };
      shader.vertexShader =
        "uniform vec3 viewer;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
        float range=distance(instanceMatrix[3].xyz,viewer);
        transformed*=1.-smoothstep(27.,41.,range);`,
        );
    };
  }

  const tint = new T.Color();
  const pieces = collectFragments(radius, random);
  const debris = Array.from(pieces.values(), (stones) => {
    const mesh = new T.InstancedMesh(shape, surface, stones.length);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.customDepthMaterial = depth;
    for (const [i, { matrix, tone }] of stones.entries()) {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, tint.setRGB(tone * 0.71, tone * 0.83, tone));
    }
    mesh.computeBoundingSphere();
    scene.add(mesh);
    return mesh;
  });

  return () => {
    for (const mesh of debris) {
      const bounds = mesh.boundingSphere!;
      mesh.visible =
        bounds.center.distanceToSquared(viewer) < (bounds.radius + 42) ** 2;
    }
  };
}
