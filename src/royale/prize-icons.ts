import * as T from "three";
import { prizes, type Prize } from "./loot";

// The same die-cut symbols appear on the chest medallions and perk timers.
const dies: Record<Prize["key"], string> = {
  zoom: "M14 1 4 14H11L9 23 21 9H13Z",
  bubble: "M12 2 21 5V11Q21 17 12 22Q3 17 3 11V5ZM12 5 6 7V11Q6 16 12 19Z",
  charge:
    "M13 1Q22 9 20 16Q18 22 12 22Q3 22 3 14Q3 9 7 6L8 12Q14 8 13 1ZM13 11Q12 15 9 16Q8 20 12 20Q16 20 16 17Q16 14 13 11Z",
  magnet:
    "M3 3H9V7H3ZM15 3H21V7H15ZM3 9H9V13A3 3 0 0 0 15 13V9H21V13A9 9 0 0 1 3 13Z",
  power: "M2 5Q12 1 22 5L19 21Q14 18 14 9H10Q10 18 5 21Z",
  bounce:
    "M2 11 12 2 22 11 19 14 12 8 5 14ZM3 18 12 11 21 18 18 21 12 17 6 21Z",
  broth:
    "M2 11H22Q22 17 15 19V21H9V19Q2 17 2 11ZM7 9Q3 5 8 2Q7 5 10 9ZM13 9Q10 4 15 1Q13 5 16 9Z",
  endless:
    "M1 12C1 5 8 4 12 9C16 4 23 5 23 12S16 20 12 15C8 20 1 19 1 12ZM4 12C4 16 7 16 10 12C7 8 4 8 4 12ZM20 12C20 16 17 16 14 12C17 8 20 8 20 12Z",
  feather:
    "M1 22Q7.5 10 19.5 4.75Q11.25 7 5 14Q5.25 11 7.25 8.5L7.25 11 9.5 6.5Q14 2 23 1.5Q22.5 7 20 10L15 11.25 19 11.75Q17 14.5 14 15.75L10.25 15.75 12 17Q9.25 18 6.5 17.5L3 23Z",
  aid: "M9 2H15V9H22V15H15V22H9V15H2V9H9Z",
};
export const tint = (p: Prize) => "#" + p.color.toString(16).padStart(6, "0");
export const badgeIcon = (p: Prize) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24"><path fill="currentColor" fill-rule="evenodd" d="' +
  dies[p.key] +
  '"/></svg>';

function atlas() {
  const canvas = document.createElement("canvas");
  const width = 144;
  canvas.width = width * prizes.length;
  canvas.height = width;
  const ctx = canvas.getContext("2d")!;
  prizes.forEach((p, i) => {
    ctx.save();
    ctx.translate((i + 0.5) * width, width / 2);
    function disc(radius: number, fill: string | CanvasGradient) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    const hue = tint(p);
    const halo = ctx.createRadialGradient(0, 0, 38, 0, 0, 71);
    halo.addColorStop(0, hue + "ef");
    halo.addColorStop(1, hue + "00");
    disc(71, halo);
    disc(48, "#352415");
    const metal = ctx.createLinearGradient(-18, -35, 32, 43);
    for (const [i, t] of [
      "#fff4c2",
      "#e4a048",
      "#ffe59a",
      "#996236",
      "#ffedb9",
    ].entries())
      metal.addColorStop(i / 4, t);
    disc(46, metal);
    const enamel = ctx.createRadialGradient(-13, -27, 1, 7, 3, 53);
    enamel.addColorStop(0, p.key === "aid" ? "#ff8390" : "#4d667f");
    enamel.addColorStop(0.55, p.key === "aid" ? "#d82043" : "#12223e");
    enamel.addColorStop(1, p.key === "aid" ? "#7f0f27" : "#0b1120");
    disc(40, enamel);
    ctx.scale(2.84, 2.84);
    ctx.translate(-12, -12);
    ctx.fillStyle = p.key === "aid" ? "#ffffff" : hue;
    ctx.fill(new Path2D(dies[p.key]), "evenodd");
    ctx.restore();
  });
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

export function markers(count: number) {
  const geometry = new T.PlaneGeometry(1, 1);
  const tile = new T.InstancedBufferAttribute(new Float32Array(count), 1);
  geometry.setAttribute("tile", tile);
  const mesh = new T.InstancedMesh(
    geometry,
    new T.ShaderMaterial({
      uniforms: { art: { value: atlas() } },
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute float tile;
      varying vec2 coord;
      varying float visibility;
      void main(){
        coord=vec2((tile+uv.x)/${prizes.length}.0,uv.y);
        vec4 p=modelViewMatrix*instanceMatrix[3];
        // Cap the whole halo at 9.5% of the viewport height. Inside the
        // close camera's sight line fade the medal out completely.
        float depth=max(0.,-p.z);
        float span=min(clamp(depth*.051,.72,1.4),.19*depth/projectionMatrix[1][1]);
        visibility=instanceMatrix[1].y*smoothstep(2.8,4.35,depth);
        p.xy+=position.xy*span;
        gl_Position=projectionMatrix*p;
      }`,
      fragmentShader: `uniform sampler2D art;
      varying vec2 coord;
      varying float visibility;
      void main(){
        gl_FragColor=texture2D(art,coord);
        gl_FragColor.a*=visibility;
        #include <colorspace_fragment>
      }`,
    }),
    count,
  );
  mesh.frustumCulled = false;
  mesh.count = 0;
  return { mesh, tile };
}
