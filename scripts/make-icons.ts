import { Resvg } from "@resvg/resvg-js";

const svg = await Bun.file("public/favicon.svg").text();
const art = svg.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
const BG = "#111114";

function onBackground(bg: string | null, fill: number): string {
  const size = 1100 / fill;
  const offset = 50 - (size - 1100) / 2;
  const rect = bg ? `<rect x="${offset}" y="${offset}" width="${size}" height="${size}" fill="${bg}"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${offset} ${offset} ${size} ${size}">${rect}${art}</svg>`;
}

const icons: Array<[file: string, px: number, svg: string]> = [
  ["icon-192.png", 192, onBackground(null, 0.92)],
  ["icon-512.png", 512, onBackground(null, 0.92)],
  ["maskable-512.png", 512, onBackground(BG, 0.62)],
  ["apple-touch-icon.png", 180, onBackground(BG, 0.78)],
];

for (const [file, px, source] of icons) {
  const png = new Resvg(source, { fitTo: { mode: "width", value: px } }).render().asPng();
  await Bun.write(`public/icons/${file}`, png);
  console.log(`public/icons/${file} ${px}px ${png.byteLength} bytes`);
}
