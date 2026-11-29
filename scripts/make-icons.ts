// Renders the PWA / home-screen icons from public/favicon.svg into public/icons/.
// Run after changing the favicon: `bun scripts/make-icons.ts` (output is committed).
import { Resvg } from "@resvg/resvg-js";

const svg = await Bun.file("public/favicon.svg").text();
// The device artwork without the outer <svg> wrapper, to place it on other canvases.
const art = svg.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
const BG = "#111114";

/** The device centred on a square of `bg`, filling `fill` of the height. */
function onBackground(bg: string | null, fill: number): string {
  // The artwork's viewBox is 50 50 1100 1100; the device is 1100 tall within it.
  const size = 1100 / fill;
  const offset = 50 - (size - 1100) / 2;
  const rect = bg ? `<rect x="${offset}" y="${offset}" width="${size}" height="${size}" fill="${bg}"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${offset} ${offset} ${size} ${size}">${rect}${art}</svg>`;
}

const icons: Array<[file: string, px: number, svg: string]> = [
  ["icon-192.png", 192, onBackground(null, 0.92)],
  ["icon-512.png", 512, onBackground(null, 0.92)],
  // Maskable: launchers crop to a circle or squircle, so keep the art inside the safe zone.
  ["maskable-512.png", 512, onBackground(BG, 0.62)],
  // iOS fills transparency with black and rounds the corners itself.
  ["apple-touch-icon.png", 180, onBackground(BG, 0.78)],
];

for (const [file, px, source] of icons) {
  const png = new Resvg(source, { fitTo: { mode: "width", value: px } }).render().asPng();
  await Bun.write(`public/icons/${file}`, png);
  console.log(`public/icons/${file} ${px}px ${png.byteLength} bytes`);
}
