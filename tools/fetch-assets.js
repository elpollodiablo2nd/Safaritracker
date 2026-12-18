/* Henter rigtige billeder (Wikimedia Commons) + OSM kortfliser + Leaflet til www/ */
const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..", "www");
const UA = "SafariTracker/1.0 (offline safari app; contact: local dev)";
const curl = (url, out) =>
  execSync(`curl -sfL --max-time 60 -A "${UA}" "${url}" -o "${out}"`, { stdio: "pipe" });
const curlJson = (url) =>
  JSON.parse(execSync(`curl -sfL --max-time 60 -A "${UA}" "${url}"`, { maxBuffer: 64 * 1024 * 1024 }).toString());

// Indlæs PARKS/ANIMALS fra data.js
const dataSrc = fs.readFileSync(path.join(ROOT, "data.js"), "utf8");
const ANIMALS = new Function(dataSrc + "; return ANIMALS;")();
const PARKS = new Function(dataSrc + "; return PARKS;")();

function commonsSearch(queries, minW = 800, minH = 500) {
  for (const q of queries) {
    const api =
      "https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search" +
      `&gsrsearch=${encodeURIComponent(q + " filetype:bitmap")}&gsrnamespace=6&gsrlimit=12` +
      "&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=900";
    let j;
    try { j = curlJson(api); } catch (e) { continue; }
    const pages = Object.values(j.query?.pages || {});
    for (const p of pages) {
      const ii = p.imageinfo?.[0];
      if (!ii) continue;
      if (ii.mime !== "image/jpeg") continue;
      if ((ii.width || 0) < minW || (ii.height || 0) < minH) continue;
      return ii.thumburl || ii.url;
    }
  }
  return null;
}

function downloadImage(queries, dest, minW, minH) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const url = commonsSearch(queries, minW, minH);
  if (!url) { console.log("MISS", dest); return false; }
  try {
    curl(url, dest);
    const size = fs.statSync(dest).size;
    if (size < 8000) { fs.unlinkSync(dest); console.log("SMALL", dest, size); return false; }
    console.log("OK  ", path.basename(dest), Math.round(size / 1024) + "KB");
    return true;
  } catch (e) { console.log("FAIL", dest); return false; }
}

console.log("=== Dyrebilleder ===");
let ok = 0;
for (const a of ANIMALS) {
  const dest = path.join(ROOT, "img", "animals", a.id + ".jpg");
  if (fs.existsSync(dest)) { ok++; continue; }
  const queries = [
    `"${a.latin}"`,
    `${a.latin} Africa`,
    `"${a.name}" Africa wildlife`,
    `${a.name} Tanzania`
  ];
  if (downloadImage(queries, dest, 800, 500)) ok++;
}
console.log(`Dyr: ${ok}/${ANIMALS.length}`);

console.log("=== Parkbilleder ===");
let okp = 0;
for (const p of PARKS) {
  const dest = path.join(ROOT, "img", "parks", p.id + ".jpg");
  if (fs.existsSync(dest)) { okp++; continue; }
  const short = p.name.replace(" National Park", "").replace(" Conservation Area", "");
  const queries = [
    `"${p.name}"`,
    `${short} landscape`,
    `${short} ${p.highlight}`,
    `${short} Tanzania`
  ];
  if (downloadImage(queries, dest, 900, 500)) okp++;
}
console.log(`Parker: ${okp}/${PARKS.length}`);

console.log("=== OSM fliser ===");
function tileRange(z, lngMin, lngMax, latMin, latMax) {
  const n = 2 ** z;
  const x = (lng) => Math.floor(((lng + 180) / 360) * n);
  const y = (lat) => Math.floor(((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
  const xs = [], ys = [];
  for (let xx = x(lngMin); xx <= x(lngMax); xx++) xs.push(xx);
  for (let yy = y(latMax); yy <= y(latMin); yy++) ys.push(yy);
  return { xs, ys };
}
const jobs = [];
// Hele Tanzania z5-z8
for (const z of [5, 6, 7, 8]) {
  const { xs, ys } = tileRange(z, 28.6, 40.9, -12.3, -0.3);
  for (const xx of xs) for (const yy of ys) jobs.push([z, xx, yy]);
}
// Nordlige safari-kredsløb z9 (Serengeti/Ngorongoro/Tarangire/Manyara/Arusha)
{
  const { xs, ys } = tileRange(9, 33.8, 38.3, -4.9, -1.4);
  for (const xx of xs) for (const yy of ys) jobs.push([z9fix(xx, yy), xx, yy]);
}
function z9fix() { return 9; }
let tdone = 0, tfail = 0;
for (const [z, xx, yy] of jobs) {
  const dest = path.join(ROOT, "tiles", String(z), String(xx), yy + ".png");
  if (fs.existsSync(dest)) { tdone++; continue; }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  try {
    curl(`https://tile.openstreetmap.org/${z}/${xx}/${yy}.png`, dest);
    const s = fs.statSync(dest).size;
    if (s < 500) { fs.unlinkSync(dest); tfail++; } else tdone++;
  } catch (e) { tfail++; }
  if ((tdone + tfail) % 50 === 0) console.log(`fliser: ${tdone} ok, ${tfail} fail`);
}
console.log(`Fliser: ${tdone} ok, ${tfail} fail af ${jobs.length}`);

console.log("=== Leaflet ===");
fs.mkdirSync(path.join(ROOT, "vendor"), { recursive: true });
curl("https://unpkg.com/leaflet@1.9.4/dist/leaflet.js", path.join(ROOT, "vendor", "leaflet.js"));
curl("https://unpkg.com/leaflet@1.9.4/dist/leaflet.css", path.join(ROOT, "vendor", "leaflet.css"));
console.log("Leaflet vendored");
