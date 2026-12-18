/* SafariTracker Tanzania — app logik. Alt data ligger lokalt på enheden. */
(function () {
  "use strict";

  /* ---------- Hjælpere ---------- */
  const $ = (sel) => document.querySelector(sel);
  const view = $("#view");
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const fmtTime = (ts) => new Date(ts).toLocaleTimeString("da-DK", { hour: "2-digit", minute: "2-digit" });
  const fmtDate = (ts) => new Date(ts).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const parkById = (id) => PARKS.find((p) => p.id === id);
  const animalById = (id) => ANIMALS.find((a) => a.id === id);

  function toast(msg) {
    const t = document.createElement("div");
    t.className = "toast";
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2200);
  }

  /* Genereret "foto" pr. dyr/park (SVG, virker offline) */
  function animalArt(a) {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='400' height='400'>
      <defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>
        <stop offset='0' stop-color='hsl(${a.hue},45%,26%)'/><stop offset='1' stop-color='hsl(${(a.hue + 40) % 360},55%,12%)'/>
      </linearGradient></defs>
      <rect width='400' height='400' fill='url(#g)'/>
      <circle cx='200' cy='185' r='120' fill='hsl(${a.hue},60%,45%)' opacity='0.25'/>
      <text x='200' y='245' font-size='150' text-anchor='middle'>${a.emoji}</text>
    </svg>`;
    return "data:image/svg+xml," + encodeURIComponent(svg);
  }
  function parkArt(p) {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300'>
      <defs><linearGradient id='s' x1='0' y1='0' x2='0' y2='1'>
        <stop offset='0' stop-color='hsl(${p.hue},70%,55%)'/><stop offset='.55' stop-color='hsl(${(p.hue + 30) % 360},65%,40%)'/><stop offset='1' stop-color='hsl(${(p.hue + 50) % 360},50%,22%)'/>
      </linearGradient></defs>
      <rect width='400' height='300' fill='url(#s)'/>
      <circle cx='315' cy='70' r='30' fill='#FFF3D6' opacity='0.9'/>
      <path d='M0 210 Q100 195 200 208 T400 205 L400 300 L0 300 Z' fill='hsl(${(p.hue + 60) % 360},45%,18%)'/>
      <path d='M70 210 L82 150 M82 165 L60 145 M82 172 L104 152' stroke='#1c1408' stroke-width='5' fill='none' stroke-linecap='round'/>
      <text x='290' y='245' font-size='64' text-anchor='middle'>${p.emoji}</text>
    </svg>`;
    return "data:image/svg+xml," + encodeURIComponent(svg);
  }
  /* Rigtige fotos (lokalt bundlet); falder tilbage til genereret grafik hvis fil mangler */
  window.imgFallback = function (el, id, type) {
    el.onerror = null;
    el.src = type === "park" ? parkArt(parkById(id)) : animalArt(animalById(id));
  };
  const animalImg = (a, cls) => `<img class="${cls}" src="img/animals/${a.id}.jpg" onerror="imgFallback(this,'${a.id}','animal')" alt="">`;
  const parkImg = (p, cls) => `<img class="${cls}" src="img/parks/${p.id}.jpg" onerror="imgFallback(this,'${p.id}','park')" alt="">`;


  /* ---------- Lokal lagring ---------- */
  const LS_SIGHTINGS = "st_sightings_v1";
  const LS_FAVS = "st_favlodges_v1";
  function loadSightings() {
    try { return JSON.parse(localStorage.getItem(LS_SIGHTINGS)) || []; } catch (e) { return []; }
  }
  function saveSightings(list) { localStorage.setItem(LS_SIGHTINGS, JSON.stringify(list)); }
  function loadFavs() {
    try { return JSON.parse(localStorage.getItem(LS_FAVS)) || {}; } catch (e) { return {}; }
  }
  function saveFavs(f) { localStorage.setItem(LS_FAVS, JSON.stringify(f)); }

  /* IndexedDB til fotos (base64) — localStorage er for lille til billeder */
  const idb = {
    db: null,
    open() {
      if (this.db) return Promise.resolve(this.db);
      return new Promise((res, rej) => {
        const r = indexedDB.open("safaritracker", 1);
        r.onupgradeneeded = () => r.result.createObjectStore("photos", { keyPath: "id" });
        r.onsuccess = () => { this.db = r.result; res(this.db); };
        r.onerror = () => rej(r.error);
      });
    },
    async put(photo) {
      const db = await this.open();
      return new Promise((res, rej) => {
        const tx = db.transaction("photos", "readwrite");
        tx.objectStore("photos").put(photo);
        tx.oncomplete = res; tx.onerror = () => rej(tx.error);
      });
    },
    async get(id) {
      const db = await this.open();
      return new Promise((res, rej) => {
        const tx = db.transaction("photos", "readonly");
        const q = tx.objectStore("photos").get(id);
        q.onsuccess = () => res(q.result ? q.result.data : null);
        q.onerror = () => rej(q.error);
      });
    },
    async del(id) {
      const db = await this.open();
      return new Promise((res, rej) => {
        const tx = db.transaction("photos", "readwrite");
        tx.objectStore("photos").delete(id);
        tx.oncomplete = res; tx.onerror = () => rej(tx.error);
      });
    }
  };

  /* ---------- Iagttagelser ---------- */
  function seenAnimalIds() { return [...new Set(loadSightings().map((s) => s.animalId))]; }
  function bigFiveSeen() { return BIG_FIVE_IDS.filter((id) => seenAnimalIds().includes(id)); }

  async function addSighting(data) {
    const list = loadSightings();
    const s = {
      id: "s" + Date.now() + Math.floor(Math.random() * 999),
      animalId: data.animalId, parkId: data.parkId || null,
      lat: data.lat ?? null, lng: data.lng ?? null,
      notes: data.notes || "", ts: Date.now()
    };
    list.unshift(s);
    saveSightings(list);
    if (data.photoData) await idb.put({ id: s.id, data: data.photoData });
    return s;
  }
  async function deleteSighting(id) {
    saveSightings(loadSightings().filter((s) => s.id !== id));
    try { await idb.del(id); } catch (e) {}
  }

  /* ---------- GPS ---------- */
  function getPosition() {
    return new Promise((res) => {
      if (!navigator.geolocation) return res(null);
      navigator.geolocation.getCurrentPosition(
        (p) => res({ lat: p.coords.latitude, lng: p.coords.longitude }),
        () => res(null),
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
      );
    });
  }
  function nearestPark(lat, lng) {
    let best = null, bd = 1e9;
    for (const p of PARKS) {
      const d = (p.lat - lat) ** 2 + (p.lng - lng) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  /* ---------- Billede ---------- */
  function resizeImage(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const max = 1024;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        res(c.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = rej;
      img.src = url;
    });
  }

  /* ---------- Topbar & tabbar ---------- */
  function setHeader(eyebrow, title, showBack, actions) {
    $("#eyebrow").textContent = eyebrow;
    $("#title").textContent = title;
    $("#backBtn").classList.toggle("hidden", !showBack);
    const box = $("#topbar-actions");
    box.innerHTML = actions || "";
  }
  function setActiveTab(tab) {
    document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  }
  document.querySelectorAll(".tab").forEach((b) => {
    b.addEventListener("click", () => { location.hash = "#/" + b.dataset.tab; });
  });
  $("#backBtn").addEventListener("click", () => history.back());

  /* ---------- Router ---------- */
  const routes = [
    [/^#\/park\/(.+)$/, (m) => renderParkDetail(m[1])],
    [/^#\/animal\/(.+)$/, (m) => renderAnimalDetail(m[1])],
    [/^#\/sighting\/(.+)$/, (m) => renderSightingDetail(m[1])],
    [/^#\/new$/, () => renderNewSighting()],
    [/^#\/map$/, () => renderMap()],
    [/^#\/wildlife$/, () => renderWildlife()],
    [/^#\/journal$/, () => renderJournal()],
    [/^#\/explore$|^#?$/, () => renderExplore()]
  ];
  function route() {
    const h = location.hash || "#/explore";
    for (const [re, fn] of routes) {
      const m = h.match(re);
      if (m) { fn(m); return; }
    }
    renderExplore();
  }
  window.addEventListener("hashchange", route);

  /* ================= VIEWS ================= */

  function renderExplore() {
    setActiveTab("explore");
    setHeader("SAFARIATLAS", "Tanzania", false);
    const seen = seenAnimalIds();
    view.innerHTML = PARKS.map((p) => `
      <div class="card park-card" data-park="${p.id}">
        ${parkImg(p, "thumb")}
        <div class="info">
          <h3>${esc(p.name)}</h3>
          <div class="area">${esc(p.area)}</div>
          <div class="tag">${esc(p.highlight)}</div>
        </div>
        <span class="chev">›</span>
      </div>`).join("");
    view.querySelectorAll("[data-park]").forEach((el) =>
      el.addEventListener("click", () => { location.hash = "#/park/" + el.dataset.park; }));
    window.scrollTo(0, 0);
  }

  function renderParkDetail(id) {
    const p = parkById(id);
    if (!p) return renderExplore();
    setActiveTab("explore");
    setHeader("NATIONALPARK", p.name, true);
    const inPark = ANIMALS.filter((a) => a.bestParks.includes(id));
    const seen = seenAnimalIds();
    const bestAnimals = inPark.slice(0, 8);
    view.innerHTML = `
      <div class="detail">
        <div class="hero">${parkImg(p, "")}</div>
        <div class="kv"><span class="k">Areal</span><span class="v">${esc(p.area)}</span></div>
        <div class="kv"><span class="k">Højdepunkt</span><span class="v">${esc(p.highlight)}</span></div>
        <div class="kv"><span class="k">Koordinater</span><span class="v">${p.lat.toFixed(2)}, ${p.lng.toFixed(2)}</span></div>
        <p style="color:#D4D4D8;margin-top:12px;font-size:14.5px">${esc(p.description)}</p>
        <div class="section-title">Bedst til dyr (${inPark.length})</div>
        <div class="chips" style="flex-wrap:wrap">
          ${bestAnimals.map((a) => `<button class="park-chip ${seen.includes(a.id) ? "seen" : ""}" data-animal="${a.id}">
            ${seen.includes(a.id) ? '<svg viewBox="0 0 24 24"><path d="M4 12l5 5L20 6"/></svg>' : ""}<span>${a.emoji} ${esc(a.name)}</span></button>`).join("")}
        </div>
      </div>`;
    view.querySelectorAll("[data-animal]").forEach((el) =>
      el.addEventListener("click", () => { location.hash = "#/animal/" + el.dataset.animal; }));
    window.scrollTo(0, 0);
  }

  /* --- Map --- */
  let mapParkId = "manyara";
  let mapFilter = "Alle";
  let leafletMap = null;
  function renderMap() {
    setActiveTab("map");
    setHeader("KORT", "Parkkort", false);
    const favs = loadFavs();
    const p = parkById(mapParkId) || PARKS[0];
    const lodges = p.lodges.filter((l) =>
      mapFilter === "Alle" ? true : mapFilter === "Favoritter" ? favs[p.id + ":" + l.name] : l.type === mapFilter || (mapFilter === "Loger" && l.type === "Lodge") || (mapFilter === "Teltlejre" && l.type === "Camp"));
    view.innerHTML = `
      <div class="select-wrap"><select id="parkSelect">${PARKS.map((x) => `<option value="${x.id}" ${x.id === p.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></div>
      <div id="leafletMap"></div>
      <div class="map-legend">Tryk på en markør — zoom og panorér frit på kortet</div>
      <div class="chips">
        ${["Alle", "Favoritter", "Loger", "Teltlejre"].map((f) => `<button class="chip ${mapFilter === f ? "active" : ""}" data-f="${f}">${f === "Favoritter" ? "♥ " : ""}${f}</button>`).join("")}
      </div>
      ${lodges.length ? lodges.map((l) => `
        <div class="card lodge">
          <div class="lodge-ic">${l.type === "Camp" ? '<svg viewBox="0 0 24 24"><path d="M3 20L12 5l9 15z"/><path d="M12 12l-3 8M12 12l3 8"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M3 21V10l9-6 9 6v11"/><path d="M9 21v-6h6v6"/></svg>'}</div>
          <div class="info">
            <h3>${esc(l.name)}</h3>
            <div class="sub">${l.type} ${l.verified ? '<span class="verified"><svg viewBox="0 0 24 24"><path d="M4 12l5 5L20 6"/></svg>Verificeret</span>' : ""}</div>
          </div>
          <button class="heart-btn ${favs[p.id + ":" + l.name] ? "active" : ""}" data-lodge="${esc(l.name)}" aria-label="Favorit">
            <svg viewBox="0 0 24 24"><path d="M12 20s-7-4.5-9-9c-1.5-3.5 1-7 4.5-7C9.5 4 11 5.5 12 7c1-1.5 2.5-3 4.5-3C20 4 22.5 7.5 21 11c-2 4.5-9 9-9 9z"/></svg>
          </button>
        </div>`).join("") : `<div class="empty"><span class="big">🏕️</span>Ingen ${esc(mapFilter === "Alle" ? "favoritter" : mapFilter.toLowerCase())} fundet for ${esc(p.name)}.</div>`}`;
    $("#parkSelect").addEventListener("change", (e) => { mapParkId = e.target.value; renderMap(); });
    view.querySelectorAll("[data-f]").forEach((el) => el.addEventListener("click", () => { mapFilter = el.dataset.f; renderMap(); }));
    view.querySelectorAll("[data-lodge]").forEach((el) => el.addEventListener("click", () => {
      const f = loadFavs();
      const key = p.id + ":" + el.dataset.lodge;
      if (f[key]) delete f[key]; else f[key] = true;
      saveFavs(f); renderMap();
    }));
    initLeafletMap();
    window.scrollTo(0, 0);
  }

  function initLeafletMap() {
    if (typeof L === "undefined") return;
    if (leafletMap) { leafletMap.remove(); leafletMap = null; }
    leafletMap = L.map("leafletMap", {
      center: [-6.8, 34.8], zoom: 6, minZoom: 5, maxZoom: 9,
      zoomControl: true, attributionControl: true, worldCopyJump: false
    });
    // Eksplicit base til WebView-serveren (https://localhost i APK) så fliser aldrig rammer nettet
    const tileBase = ((window.WEBVIEW_SERVER_URL || location.origin).replace(/\/$/, "")) + "/tiles/";
    const layer = L.tileLayer(tileBase + "{z}/{x}/{y}.png", {
      maxNativeZoom: 9, maxZoom: 9, noWrap: true, attribution: "© OpenStreetMap"
    });
    layer.on("tileerror", (e) => {
      const img = e.tile;
      if (!img || img.dataset.retried) return;
      img.dataset.retried = "1";
      fetch(tileBase + e.coords.z + "/" + e.coords.x + "/" + e.coords.y + ".png")
        .then((r) => { if (!r.ok) throw 0; return r.blob(); })
        .then((b) => { img.src = URL.createObjectURL(b); })
        .catch(() => { img.style.visibility = "hidden"; });
    });
    layer.addTo(leafletMap);
    for (const pk of PARKS) {
      const sel = pk.id === mapParkId;
      const icon = L.divIcon({
        className: "park-marker",
        html: `<span class="${sel ? "sel" : ""}">${pk.emoji}</span>`,
        iconSize: [32, 32], iconAnchor: [16, 16]
      });
      const m = L.marker([pk.lat, pk.lng], { icon, title: pk.name });
      m.on("click", () => { mapParkId = pk.id; renderMap(); });
      m.addTo(leafletMap);
    }
  }

  /* --- Wildlife --- */
  let wlQuery = "";
  let wlCat = "All";
  function renderWildlife() {
    setActiveTab("wildlife");
    setHeader("DYRGUIDE", "Felthåndbog", false);
    const q = wlQuery.trim().toLowerCase();
    const list = ANIMALS.filter((a) =>
      (wlCat === "All" || a.category === wlCat) &&
      (!q || a.name.toLowerCase().includes(q) || a.latin.toLowerCase().includes(q) || a.swahili.toLowerCase().includes(q)));
    const seen = seenAnimalIds();
    view.innerHTML = `
      <div class="search">
        <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
        <input id="wlSearch" type="search" placeholder="Søg dyr, fugle, krybdyr..." value="${esc(wlQuery)}">
      </div>
      <div class="chips">
        ${["Alle", "Pattedyr", "Fugle", "Krybdyr"].map((c) => {
          const cat = c === "Alle" ? "All" : ({Pattedyr:"Mammal",Fugle:"Bird",Krybdyr:"Reptile"})[c] || c;
          return `<button class="chip ${wlCat === cat ? "active" : ""}" data-cat="${cat}">${c === "Alle" ? "" : CATEGORY_ICONS[cat] || ""}${c}</button>`;
        }).join("")}
      </div>
      <div class="count-label">${list.length} arter fundet</div>
      ${list.map((a) => `
        <div class="card animal-card" data-animal="${a.id}">
          ${animalImg(a, "thumb")}
          <div class="info">
            <span class="cat">${CATEGORY_ICONS[a.category]}${a.category}</span>
            <h3>${esc(a.name)}</h3>
            <div class="latin">${esc(a.latin)}</div>
            <div class="swahili">Swahili: ${esc(a.swahili)}</div>
            <span class="badge ${a.cons}">${esc(a.consText)}</span>
            ${seen.includes(a.id) ? '<span class="seen-flag">✓ Set på safari</span>' : ""}
          </div>
          <span class="chev">›</span>
        </div>`).join("")}`;
    const si = $("#wlSearch");
    si.addEventListener("input", (e) => { wlQuery = e.target.value; renderWildlife(); setTimeout(() => { si.focus(); si.setSelectionRange(si.value.length, si.value.length); }, 0); });
    view.querySelectorAll("[data-cat]").forEach((el) => el.addEventListener("click", () => { wlCat = el.dataset.cat; renderWildlife(); }));
    view.querySelectorAll("[data-animal]").forEach((el) => el.addEventListener("click", () => { location.hash = "#/animal/" + el.dataset.animal; }));
    window.scrollTo(0, 0);
  }

  function renderAnimalDetail(id) {
    const a = animalById(id);
    if (!a) return renderWildlife();
    setActiveTab("wildlife");
    setHeader("DYRGUIDE", a.name, true);
    const seen = seenAnimalIds().includes(id);
    const parks = a.bestParks.map(parkById).filter(Boolean);
    view.innerHTML = `
      <div class="detail">
        <div class="hero">${animalImg(a, "")}</div>
        <h2>${a.emoji} ${esc(a.name)}</h2>
        <div class="latin">${esc(a.latin)}</div>
        <div class="swahili">Swahili: ${esc(a.swahili)}</div>
        <div style="margin-top:10px"><span class="badge ${a.cons}">${esc(a.consText)}</span>${a.bigFive ? ' <span class="badge amber">🏆 Big Five</span>' : ""}</div>
        <div class="section-title">Fakta</div>
        <ul class="fact-list">${a.facts.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>
        <div class="section-title">Bedste parker at se ${esc(a.name)} i</div>
        <div class="chips" style="flex-wrap:wrap">
          ${parks.map((p) => `<button class="park-chip" data-park="${p.id}">${p.emoji} ${esc(p.name.replace(" National Park", "").replace(" Conservation Area", ""))}</button>`).join("")}
        </div>
        <button class="btn ${seen ? "secondary" : ""}" id="markSeen">${seen ? "✓ Allerede krydset af" : "Kryds af som set"}</button>
      </div>`;
    view.querySelectorAll("[data-park]").forEach((el) => el.addEventListener("click", () => { location.hash = "#/park/" + el.dataset.park; }));
    $("#markSeen").addEventListener("click", async (e) => {
      if (seen) return;
      const pos = await getPosition();
      let parkId = null;
      if (pos) { const np = nearestPark(pos.lat, pos.lng); if (np) parkId = np.id; }
      await addSighting({ animalId: id, parkId, lat: pos ? pos.lat : null, lng: pos ? pos.lng : null, notes: "" });
      toast("🦁 " + a.name + " krydset af!");
      renderAnimalDetail(id);
    });
    window.scrollTo(0, 0);
  }

  /* --- Journal --- */
  function renderJournal() {
    setActiveTab("journal");
    setHeader("SAFARIDAGBOG", "Dagbog", false, `
      <button class="icon-btn" id="exportBtn" title="Eksportér dagbog"><svg viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg></button>
      <button class="icon-btn accent" id="newBtn" title="Ny iagttagelse"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>`);
    const list = loadSightings();
    const seen = seenAnimalIds();
    const bf = bigFiveSeen();
    const bigFiveSightings = list.filter((s) => { const a = animalById(s.animalId); return a && a.bigFive; });
    const other = list.filter((s) => { const a = animalById(s.animalId); return !a || !a.bigFive; });
    view.innerHTML = `
      <div class="stats">
        <div class="stat">
          <div class="lbl"><svg viewBox="0 0 24 24"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.5"/></svg>Arter set</div>
          <div class="num">${seen.length}</div>
          <div class="sub">${list.length} iagttagelser i alt</div>
        </div>
        <div class="stat">
          <div class="lbl"><svg viewBox="0 0 24 24"><path d="M8 21h8M12 17v4M6 4h12v5a6 6 0 01-12 0z"/></svg>Big Five</div>
          <div class="num">${bf.length}/5</div>
          <div class="sub">${5 - bf.length} mangler</div>
        </div>
      </div>
      <div class="bigfive-grid">
        ${BIG_FIVE_IDS.map((id) => { const a = animalById(id); const s = seen.includes(id); return `<div class="bf-cell ${s ? "seen" : ""}"><span class="em">${a.emoji}</span><span class="nm">${esc(a.name.split(" ").pop())}</span></div>`; }).join("")}
      </div>
      <div class="section-title"><svg viewBox="0 0 24 24"><path d="M8 21h8M12 17v4M6 4h12v5a6 6 0 01-12 0z"/></svg>Big Five-iagttagelser</div>
      ${bigFiveSightings.length ? bigFiveSightings.map(sightingCard).join("") : '<div class="empty" style="padding:14px">Ingen Big Five endnu 🏆</div>'}
      <div class="section-title">Andre iagttagelser</div>
      ${other.length ? other.map(sightingCard).join("") : '<div class="empty" style="padding:14px">Tryk + for at logge din første iagttagelse 📸</div>'}
      <button id="fabNew" class="fab" aria-label="Ny iagttagelse">+</button>`;
    view.querySelectorAll("[data-sighting]").forEach((el) => el.addEventListener("click", () => { location.hash = "#/sighting/" + el.dataset.sighting; }));
    $("#newBtn").addEventListener("click", () => { location.hash = "#/new"; });
    $("#fabNew").addEventListener("click", () => { location.hash = "#/new"; });
    $("#exportBtn").addEventListener("click", exportJournal);
    window.scrollTo(0, 0);
  }

  function sightingCard(s) {
    const a = animalById(s.animalId);
    if (!a) return "";
    const isBF = !!a.bigFive;
    return `
      <div class="card sighting ${isBF ? "bigfive" : ""}" data-sighting="${s.id}">
        <img class="thumb" data-thumb="${s.id}" src="img/animals/${a.id}.jpg" onerror="imgFallback(this,'${a.id}','animal')" alt="">
        <div class="info">
          <h3>${esc(a.name)}</h3>
          <div class="meta">
            <span class="m"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>${fmtTime(s.ts)}</span>
            ${s.parkId && parkById(s.parkId) ? `<span class="m"><svg viewBox="0 0 24 24"><path d="M12 21s-6-5.3-6-10a6 6 0 1112 0c0 4.7-6 10-6 10z"/><circle cx="12" cy="11" r="2"/></svg>${esc(parkById(s.parkId).name.replace(" National Park", "").replace(" Conservation Area", ""))}</span>` : ""}
            ${s.lat != null ? `<span class="m"><svg viewBox="0 0 24 24"><path d="M12 21s-6-5.3-6-10a6 6 0 1112 0c0 4.7-6 10-6 10z"/></svg>${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}</span>` : ""}
          </div>
          <div class="date">${fmtDate(s.ts)}</div>
        </div>
        <span class="chev">›</span>
      </div>`;
  }

  /* Indlæs rigtige fotos ind over de genererede ikoner */
  async function hydrateThumbs() {
    const imgs = view.querySelectorAll("[data-thumb]");
    for (const img of imgs) {
      try {
        const data = await idb.get(img.dataset.thumb);
        if (data) img.src = data;
      } catch (e) {}
    }
  }

  function renderSightingDetail(id) {
    const s = loadSightings().find((x) => x.id === id);
    if (!s) return renderJournal();
    const a = animalById(s.animalId);
    const p = s.parkId ? parkById(s.parkId) : null;
    setActiveTab("journal");
    setHeader("SAFARIDAGBOG", a ? a.name : "Iagttagelse", true);
    view.innerHTML = `
      <div class="detail">
        <div class="hero tall"><img id="sPhoto" src="${a ? 'img/animals/' + a.id + '.jpg' : ''}" onerror="imgFallback(this,'${s.animalId}','animal')" alt=""></div>
        <h2>${a ? a.emoji + " " + esc(a.name) : "Ukendt dyr"}</h2>
        <div class="latin">${a ? esc(a.latin) : ""}</div>
        <div style="margin-top:12px">
          <div class="kv"><span class="k">Tidspunkt</span><span class="v">${fmtTime(s.ts)}, ${fmtDate(s.ts)}</span></div>
          ${p ? `<div class="kv"><span class="k">Park</span><span class="v">${esc(p.name)}</span></div>` : ""}
          ${s.lat != null ? `<div class="kv"><span class="k">GPS</span><span class="v">${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}</span></div>` : ""}
          ${s.notes ? `<div class="kv"><span class="k">Noter</span><span class="v">${esc(s.notes)}</span></div>` : ""}
        </div>
        <button class="btn secondary" id="openAnimal">Se i felthåndbogen</button>
        <button class="btn ghost" id="delBtn">Slet iagttagelse</button>
      </div>`;
    idb.get(id).then((d) => { if (d) $("#sPhoto").src = d; }).catch(() => {});
    $("#openAnimal").addEventListener("click", () => { location.hash = "#/animal/" + s.animalId; });
    $("#delBtn").addEventListener("click", async () => {
      await deleteSighting(id);
      toast("Iagttagelse slettet");
      location.hash = "#/journal";
    });
    window.scrollTo(0, 0);
  }

  /* --- Ny iagttagelse --- */
  let newPhoto = null;
  function renderNewSighting() {
    setActiveTab("journal");
    setHeader("SAFARIDAGBOG", "Ny iagttagelse", true);
    newPhoto = null;
    view.innerHTML = `
      <div class="detail">
        <div class="field">
          <label>Dyr</label>
          <div class="select-wrap"><select id="fAnimal">
            <option value="">Vælg dyr...</option>
            ${[...ANIMALS].sort((a, b) => a.name.localeCompare(b.name)).map((a) => `<option value="${a.id}">${a.emoji} ${esc(a.name)} (${esc(a.swahili)})</option>`).join("")}
          </select></div>
        </div>
        <div class="field">
          <label>Park</label>
          <div class="select-wrap"><select id="fPark">
            <option value="">Auto (nærmeste via GPS)</option>
            ${PARKS.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}
          </select></div>
        </div>
        <div class="field">
          <label>Foto</label>
          <div id="fPhotoBox" class="photo-preview hidden"><img id="fPhotoImg" alt=""></div>
          <div class="photo-actions">
            <button class="btn secondary" id="takePhoto" style="margin-top:0">📷 Tag billede</button>
            <button class="btn secondary" id="pickPhoto" style="margin-top:0">🖼️ Vælg fra galleri</button>
          </div>
        </div>
        <div class="field">
          <label>Lokation</label>
          <div class="geo-box" id="fGeo"><svg viewBox="0 0 24 24"><path d="M12 21s-6-5.3-6-10a6 6 0 1112 0c0 4.7-6 10-6 10z"/><circle cx="12" cy="11" r="2"/></svg><span>Henter GPS...</span></div>
        </div>
        <div class="field">
          <label>Noter</label>
          <textarea id="fNotes" placeholder="F.eks. flok på 12, så flove..."></textarea>
        </div>
        <button class="btn" id="saveBtn">Gem iagttagelse</button>
      </div>`;

    let pendingPos = null;
    getPosition().then((pos) => {
      pendingPos = pos;
      const g = $("#fGeo");
      if (pos) {
        const np = nearestPark(pos.lat, pos.lng);
        g.classList.add("ok");
        g.innerHTML = `<svg viewBox="0 0 24 24"><path d="M12 21s-6-5.3-6-10a6 6 0 1112 0c0 4.7-6 10-6 10z"/><circle cx="12" cy="11" r="2"/></svg><span>${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}${np ? " — nærmeste: " + esc(np.name) : ""}</span>`;
        if (np && !$("#fPark").value) $("#fPark").value = np.id;
      } else {
        g.innerHTML = `<svg viewBox="0 0 24 24"><path d="M12 21s-6-5.3-6-10a6 6 0 1112 0c0 4.7-6 10-6 10z"/><circle cx="12" cy="11" r="2"/></svg><span>GPS ikke tilgængelig — vælg park manuelt</span>`;
      }
    });

    const handleFile = async (file) => {
      if (!file) return;
      try {
        newPhoto = await resizeImage(file);
        $("#fPhotoBox").classList.remove("hidden");
        $("#fPhotoImg").src = newPhoto;
      } catch (e) { toast("Kunne ikke læse billedet"); }
    };
    $("#takePhoto").addEventListener("click", () => $("#cameraInput").click());
    $("#pickPhoto").addEventListener("click", () => $("#galleryInput").click());
    $("#cameraInput").onchange = (e) => { handleFile(e.target.files[0]); e.target.value = ""; };
    $("#galleryInput").onchange = (e) => { handleFile(e.target.files[0]); e.target.value = ""; };

    $("#saveBtn").addEventListener("click", async () => {
      const animalId = $("#fAnimal").value;
      if (!animalId) return toast("Vælg først et dyr 🦁");
      const parkId = $("#fPark").value || (pendingPos ? (nearestPark(pendingPos.lat, pendingPos.lng) || {}).id : null) || null;
      const btn = $("#saveBtn");
      btn.disabled = true; btn.textContent = "Gemmer...";
      await addSighting({
        animalId, parkId,
        lat: pendingPos ? pendingPos.lat : null,
        lng: pendingPos ? pendingPos.lng : null,
        notes: $("#fNotes").value.trim(),
        photoData: newPhoto
      });
      toast("✅ Iagttagelse gemt lokalt");
      location.hash = "#/journal";
    });
    window.scrollTo(0, 0);
  }

  /* --- Eksport --- */
  async function exportJournal() {
    const list = loadSightings();
    const out = [];
    for (const s of list) {
      const a = animalById(s.animalId);
      out.push({
        dyr: a ? a.name : s.animalId, latin: a ? a.latin : "", swahili: a ? a.swahili : "",
        park: s.parkId && parkById(s.parkId) ? parkById(s.parkId).name : null,
        tidspunkt: new Date(s.ts).toISOString(),
        gps: s.lat != null ? { lat: s.lat, lng: s.lng } : null,
        noter: s.notes || "",
        foto: await idb.get(s.id).catch(() => null)
      });
    }
    const blob = new Blob([JSON.stringify({ exported: new Date().toISOString(), sightings: out }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "safari-journal-" + new Date().toISOString().slice(0, 10) + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast("📥 Journal eksporteret (" + out.length + " iagttagelser)");
  }

  /* ---------- Start ---------- */
  // Fysisk tilbageknap på Android: gå ét skridt tilbage i appens historik
  (function backButtonFix() {
    try {
      const Cap = window.Capacitor;
      if (!Cap || !Cap.isNativePlatform || !Cap.registerPlugin) return;
      const App = Cap.registerPlugin("App");
      App.addListener("backButton", (data) => {
        if (data && data.canGoBack) window.history.back();
        else App.exitApp();
      });
    } catch (e) {}
  })();
  if (!location.hash) location.hash = "#/explore";
  route();
  /* Eftersøg fotos når journal vises */
  const origRender = { journal: renderJournal };
  window.addEventListener("hashchange", () => setTimeout(hydrateThumbs, 60));
})();
