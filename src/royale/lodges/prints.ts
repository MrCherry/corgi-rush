import * as T from "three";

// Names follow the streets and trades in Pinepeak. The front and rear
// plaques on a house always agree, even when approached from the woods.
const names = [
  "West Ridge Inn",
  "Ridge Hall",
  "Foxglove Café",
  "The Shepherd",
  "Pine Forge",
  "Edelweiss",
  "Pine Pass Inn",
  "The Wheelwright",
  "Villa Rosa",
  "Timberline",
  "East Mill",
  "Primrose",
  "High Farm",
  "Market Hall",
  "Bell Hill Café",
  "The Bell",
  "Clock Hall",
  "Café Fir",
  "The Pines",
  "Woodworks",
  "Bluebell",
  "South End Inn",
  "The Saddler",
  "Wisteria",
  "West Pasture",
  "West Lodge",
  "Lakeside",
  "Chalet Fern",
  "East Lookout",
  "Snowdrop Café",
  "Pinepeak Inn",
  "Town Hall",
];

const storefronts = [
  "Cape View Inn",
  "Sea Glass",
  "The Boathouse",
  "Salt & Lemon",
  "The Quay",
  "Marina Café",
  "Coral House",
  "Palm Beach",
  "Lido Club",
  "The Blue Fin",
  "Sailmaker",
  "The Pelican",
  "East Pier",
  "The Oyster",
  "Tide Pool",
  "Azure Villa",
];
const soundShops = [
  "West Gate Inn",
  "The Potter",
  "Silk & Indigo",
  "Tea Hill",
  "Jasmine House",
  "Matcha Mill",
  "Yuzu Sweets",
  "Temple Inn",
  "Paper & Ink",
  "Wind Chimes",
  "The Lantern",
  "East Gate",
  "Bamboo Hats",
  "Pine & Plum",
  "The Kite Shop",
  "Ferry House",
  "Boatwright",
  "River Market",
  "Pagoda Inn",
  "Koi Café",
  "Bell Tower",
  "Gold Leaf",
  "Orchard Inn",
  "Cherry Tea",
  "Petal Bakery",
  "Cedar House",
  "Moon Bridge",
  "Garden Inn",
  "Silk Fans",
  "Lotus House",
  "Reed Cottage",
  "Sunset Tea",
];
const firstShop = -61;
const shopTop = 1024;
const shopNames = storefronts.concat(soundShops);
const atlasHeight = shopTop + 96 * Math.ceil(shopNames.length / 8);

export function getSoundSign(index: number) {
  return firstShop - storefronts.length - index;
}

export function getShopSign(index: number) {
  return firstShop - (index % storefronts.length);
}

export const firstSign = -5;
export const firstPrint = firstSign - names.length;
export const firstRug = firstPrint - 4;

type Pen = CanvasRenderingContext2D;
function diamond(
  g: Pen,
  x: number,
  y: number,
  w: number,
  h: number,
  ink: string,
) {
  g.fillStyle = ink;
  g.beginPath();
  g.moveTo(x - w, y);
  g.lineTo(x, y - h);
  g.lineTo(x + w, y);
  g.lineTo(x, y + h);
  g.closePath();
  g.fill();
}

function plaque(g: Pen, i: number, shop = false) {
  const sakura = shop && i >= storefronts.length;
  const palette = sakura
    ? ["#52212a", "#213544", "#953125", "#214640"]
    : shop
      ? ["#064a61", "#993e29", "#1a706b", "#29457c"]
      : ["#263f37", "#30394a", "#653032", "#583626"];
  const ink = palette[i % 4];
  g.fillStyle = ink;
  g.fillRect(0, 0, 256, 96);
  g.strokeStyle = "#d49d58";
  g.lineWidth = 2;
  g.strokeRect(7, 7, 242, 82);
  g.strokeRect(11, 11, 234, 74);

  g.fillStyle = "#ffefc2";
  g.font = "bold 29px Georgia, serif";
  g.fillText(shop ? shopNames[i] : names[i], 128, 53, 214);
  g.font = "bold 11px Georgia, serif";
  g.fillStyle = "#e3b274";
  const place = sakura
    ? "S A K U R A   S O U N D"
    : shop
      ? "B I S C U I T   B A Y"
      : "P I N E P E A K";
  g.fillText(place, 128, 73);
  const gap = Math.max(53, Math.ceil(g.measureText(place).width / 2) + 8);

  diamond(g, 128, 22, 6, 5, "#fbd991");
  for (const s of [-1, 1]) {
    g.fillStyle = "#e3b274";
    g.fillRect(128 + 10 * s, 21, 31 * s, 1.5);
    g.fillRect(128 + gap * s, 68, Math.min(31, 108 - gap) * s, 1.5);
  }
}

// A set of framed relief prints. Each ridge has its own snowline and
// tree line, drawn once on the same sheet as the shop lettering.
function print(g: Pen, i: number) {
  const sky = g.createLinearGradient(0, 0, 0, 224);
  sky.addColorStop(0, ["#357997", "#915b63", "#193153", "#53787d"][i]);
  sky.addColorStop(1, i === 2 ? "#a8bcd7" : "#ffe6ac");
  g.fillStyle = sky;
  g.fillRect(0, 0, 512, 256);
  g.fillStyle = "#ffe8ae";
  g.beginPath();
  g.arc(i % 2 ? 124 : 379, 74, 37, 0, 2 * Math.PI);
  g.fill();
  for (let n = 0; n < 3; n++) {
    for (let x = 0; x < 512; x++) {
      const t = x + 99 * i + n * 71;
      const ridge =
        97 +
        49 * n +
        15 * Math.sin(0.023 * t) +
        27 * Math.abs(Math.sin(0.033 * t)) +
        4 * Math.sin(t * 0.16) +
        3 * Math.sin(t * 0.47);
      g.fillStyle = ["#d9dace", "#7491a0", "#32566a"][n];
      g.fillRect(x, ridge, 1, 256);
      g.fillStyle = ["#7999a8", "#355669", "#132f3a"][n];
      g.fillRect(
        x,
        ridge + 13 - 6 * Math.cos(0.07 * t) - 5 * Math.sin(0.17 * t),
        1,
        256,
      );
    }
  }
  g.fillStyle = "#172d37";
  for (let j = 0; j < 57; j++) {
    const x = j * 9.2,
      height =
        32 + Math.pow(Math.cos(0.0061 * x), 4) * (77 + 42 * Math.cos(j * 16));
    for (let k = 0; k < 4; k++) {
      const y = 253 - height * (1 - k * 0.19),
        w = height * (0.046 + 0.015 * k);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x - w, y + height * 0.45);
      g.lineTo(x + w, y + height * 0.45);
      g.closePath();
      g.fill();
    }
  }
  g.strokeStyle = "#ffedc8";
  g.lineWidth = 12;
  g.strokeRect(7, 7, 498, 242);
}

function kilim(g: Pen, i: number) {
  const [field, edge, highlight] = [
    ["#a13e31", "#223d4a", "#df9a4f"],
    ["#234959", "#773428", "#eac693"],
    ["#4a6358", "#332b38", "#eaa961"],
    ["#6d3543", "#2c3546", "#d58649"],
  ][i];
  const ivory = "#f7d8a2";
  g.fillStyle = field;
  g.fillRect(0, 0, 512, 384);
  for (const j of [9, 37, 43]) {
    g.lineWidth = j === 9 ? 10 : 4;
    g.strokeStyle = j === 37 ? ivory : edge;
    g.strokeRect(j, j, 512 - 2 * j, 384 - 2 * j);
  }
  for (const x of [25, 487])
    for (let y = 24; y < 380; y += 21) diamond(g, x, y, 8, 8, ivory);
  for (const y of [25, 359])
    for (let x = 46; x < 475; x += 21) diamond(g, x, y, 8, 8, highlight);
  for (let j = 0; j < 3; j++) {
    const x = 118 + j * 138;
    diamond(g, x, 192, 69, 129, highlight);
    diamond(g, x, 192, 62, 114, edge);
    diamond(g, x, 192, 51, 72, ivory);
    diamond(g, x, 192, 41, 58, field);
    diamond(g, x, 192, 25, 36, highlight);
    diamond(g, x, 192, 14, 24, edge);
    for (const s of [-1, 1]) {
      diamond(g, x, 192 + s * 86, 9, 16, ivory);
      for (const d of [-1, 1])
        diamond(g, x + d * 45, 192 + s * 92, 10, 18, edge);
    }
  }
  for (let k = 0; k < 384; k += 2) {
    g.fillStyle = k % 4 ? "#ffeac12b" : "#1c102432";
    g.fillRect(0, k, 512, 1);
  }
}

export function printAtlas() {
  if (typeof document === "undefined") return new T.Texture();
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = atlasHeight;
  const g = canvas.getContext("2d")!;
  g.textAlign = "center";

  for (let i = 0; i < names.length; i++) {
    g.setTransform(1, 0, 0, 1, (i % 8) * 256, Math.floor(i / 8) * 96);
    plaque(g, i);
  }
  for (let i = 0; i < 4; i++) {
    g.setTransform(1, 0, 0, 1, i * 512, 384);
    print(g, i);
    g.setTransform(1, 0, 0, 1, i * 512, 640);
    kilim(g, i);
  }
  for (let i = 0; i < shopNames.length; i++) {
    g.setTransform(1, 0, 0, 1, (i % 8) * 256, shopTop + Math.floor(i / 8) * 96);
    plaque(g, i, true);
  }

  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// Inset the UVs to protect the edge of each tile under texture filtering.
export function printUV(uv: number[], finish: number, u: number, v: number) {
  const shop = finish <= firstShop;
  const i = (shop ? firstShop : firstSign) - finish;
  if (shop || finish > firstPrint) {
    const top = (shop ? shopTop : 0) + Math.floor(i / 8) * 96;
    uv.push(
      ((i % 8) * 256 + 3 + 250 * u) / 2048,
      1 - (top + 3 + 90 * (1 - v)) / atlasHeight,
    );
  } else {
    const rug = finish <= firstRug;
    uv.push(
      ((i % 4) * 512 + 3 + 506 * u) / 2048,
      1 - ((rug ? 643 : 387) + (rug ? 378 : 250) * (1 - v)) / atlasHeight,
    );
  }
}
