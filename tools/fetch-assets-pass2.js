/* Pass 2: hent manglende billeder via en.wikipedia pageimages (lead-billede) */
const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..", "www");
const UA = "SafariTracker/1.0 (offline safari app; contact: local dev)";
const curl = (url, out) => execSync(`curl -sfL --max-time 60 -A "${UA}" "${url}" -o "${out}"`, { stdio: "pipe" });
const curlJson = (url) => JSON.parse(execSync(`curl -sfL --max-time 60 -A "${UA}" "${url}"`, { maxBuffer: 64 * 1024 * 1024 }).toString());

const dataSrc = fs.readFileSync(path.join(ROOT, "data.js"), "utf8");
const ANIMALS = new Function(dataSrc + "; return ANIMALS;")();
const PARKS = new Function(dataSrc + "; return PARKS;")();

const PARK_TITLES = {
  serengeti: "Serengeti National Park",
  ngorongoro: "Ngorongoro Conservation Area",
  tarangire: "Tarangire National Park",
  manyara: "Lake Manyara National Park",
  ruaha: "Ruaha National Park",
  nyerere: "Selous Game Reserve",
  katavi: "Katavi National Park",
  arusha: "Arusha National Park",
  gombe: "Gombe Stream National Park",
  mahale: "Mahale Mountains National Park"
};

function wikiImage(title) {
  const api = "https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1" +
    `&titles=${encodeURIComponent(title)}&prop=pageimages&piprop=thumbnail&pithumbsize=1000`;
  try {
    const j = curlJson(api);
    const pages = Object.values(j.query?.pages || {});
    return pages[0]?.thumbnail?.source || null;
  } catch (e) { return null; }
}

function save(url, dest) {
  if (!url) return false;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  try {
    curl(url, dest);
    const s = fs.statSync(dest).size;
    if (s < 8000) { fs.unlinkSync(dest); return false; }
    console.log("OK  ", path.basename(dest), Math.round(s / 1024) + "KB");
    return true;
  } catch (e) { return false; }
}

let ok = 0, total = 0;
for (const a of ANIMALS) {
  const dest = path.join(ROOT, "img", "animals", a.id + ".jpg");
  if (fs.existsSync(dest)) continue;
  total++;
  const tries = [a.latin, a.name, a.name + " (animal)"];
  for (const t of tries) {
    if (save(wikiImage(t), dest)) { ok++; break; }
  }
}
console.log(`Dyr pass2: ${ok}/${total} nye`);

let okp = 0, totalp = 0;
for (const p of PARKS) {
  const dest = path.join(ROOT, "img", "parks", p.id + ".jpg");
  if (fs.existsSync(dest)) continue;
  totalp++;
  if (save(wikiImage(PARK_TITLES[p.id] || p.name), dest)) okp++;
}
console.log(`Parker pass2: ${okp}/${totalp} nye`);
