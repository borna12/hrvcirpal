// ==========================================
// Atlas karta — My Maps style layers (century groups + list of points)
// ==========================================

let pointsURL = "https://hrvcirpal.stin.hr/wp-json/atlas/v1/rukopisi";
window.addEventListener("DOMContentLoaded", init);

let map;
let clusterGroup;
let visibleCenturies = new Set();

// "sve" = bilo koje slovo: na karti su rukopisi koji imaju izrezane grafeme
const ALL_KEY = "__sve__";
let selectedIconKey = ALL_KEY;

// Lista placeholder filenameova koji se tretiraju kao "nema slike"
const PLACEHOLDER_FILENAMES = ["nema.jpg", "nista.jpg"];

// Data structures
let groups = {};        // centuryLabel -> { items: [{marker, title, opis, timeRaw, ikone}] }
let groupOrder = [];    // sorted list of centuries for rendering

const iconOptions = [
  { key: "a", label: "A" },
  { key: "b", label: "B" },
  { key: "v", label: "V" },
  { key: "g", label: "G" },
  { key: "d", label: "D" },
  { key: "e", label: "E" },
  { key: "zh", label: "Ž" },
  { key: "z", label: "Z" },
  { key: "i", label: "I" },
  { key: "ji", label: "Ï" },
  { key: "jj", label: "Ĵ" },
  { key: "k", label: "K" },
  { key: "l", label: "L" },
  { key: "m", label: "M" },
  { key: "n", label: "N" },
  { key: "o", label: "O" },
  { key: "p", label: "P" },
  { key: "r", label: "R" },
  { key: "s", label: "S" },
  { key: "t", label: "T" },
  { key: "u", label: "U" },
  { key: "f", label: "F" },
  { key: "h", label: "H" },
  { key: "oh", label: "Ô" },
  { key: "ch1", label: "Ĉ" },
  { key: "c", label: "C" },
  { key: "ch", label: "Č" },
  { key: "sh", label: "Š" },
  { key: "softsign", label: "ь" },
  { key: "y", label: "Y" },
  { key: "eh", label: "Ȇ" },
  { key: "uh", label: "Ȗ" },
  { key: "ja", label: "JA" },
  { key: "je", label: "JE" }
];

// -------------------------------
// Helpers
// -------------------------------
function slugify(s) {
  return (s || "")
    .toString()
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^\w\-]+/g, "")
    .replace(/\_+/g, "_");
}

function escapeHtml(str) {
  return (str || "")
    .toString()
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// === NOVO: provjera je li URL placeholder (nema.jpg) ===
function isPlaceholderIcon(url) {
  if (!url) return true;
  const filename = url
    .toString()
    .split("?")[0]
    .split("#")[0]
    .split("/")
    .pop()
    .toLowerCase();
  // pokrivamo i scaled/resized verzije tipa "nema-150x150.jpg"
  return PLACEHOLDER_FILENAMES.some((ph) => {
    const base = ph.replace(/\.[^.]+$/, ""); // "nema"
    return filename === ph || filename.startsWith(base + "-") || filename.startsWith(base + ".");
  });
}

// === NOVO: ima li item stvarnu (ne-placeholder) ikonu za zadani ključ ===
function hasRealIcon(ikone, key) {
  if (!ikone) return false;
  // „sve“ = bilo koje slovo: prolazi rukopis koji ima barem jedan izrezani grafem
  if (key === ALL_KEY) return realIconKeys(ikone).length > 0;
  const url = ikone[key];
  if (!url) return false;
  return !isPlaceholderIcon(url);
}

// Ključevi grafema koje rukopis stvarno ima, redoslijedom azbuke
function realIconKeys(ikone) {
  if (!ikone) return [];
  return iconOptions
    .map((o) => o.key)
    .filter((k) => {
      const url = ikone[k];
      return url && !isPlaceholderIcon(url);
    });
}

// URL grafema za pin: odabrano slovo, a bez filtra prvi dostupni grafem
function pickIconUrl(ikone, key) {
  if (!ikone) return "";
  if (key !== ALL_KEY) return hasRealIcon(ikone, key) ? ikone[key] : "";
  const keys = realIconKeys(ikone);
  return keys.length ? ikone[keys[0]] : "";
}

function listLabel(title, timeRaw) {
  const t = (title || "").toString().trim();
  const y = (timeRaw || "").toString().trim();

  if (!y) return escapeHtml(t);

  if (t.toLowerCase().includes(y.toLowerCase())) {
    return escapeHtml(t);
  }

  return `${escapeHtml(t)} <span class="mymaps-point-time">(${escapeHtml(y)})</span>`;
}

function centuryLabel(vrijeme) {
  const raw = (vrijeme || "").toString().trim();
  const s = raw.toLowerCase();

  const yearMatch = s.match(/\b(1[0-9]{3}|20[0-9]{2})\b/);
  if (yearMatch) {
    const y = Number(yearMatch[1]);
    const c = Math.ceil(y / 100);
    return `${c}. st.`;
  }

  const cenMatch = s.match(/\b(\d{1,2})\b/);
  if (cenMatch) return `${Number(cenMatch[1])}. st.`;

  return raw.length ? raw : "nepoznato";
}

function centurySort(a, b) {
  const ax = a.match(/^(\d{1,2})\.\s*st\./);
  const bx = b.match(/^(\d{1,2})\.\s*st\./);
  if (ax && bx) return Number(ax[1]) - Number(bx[1]);
  if (ax) return -1;
  if (bx) return 1;
  if (a === "nepoznato") return 1;
  if (b === "nepoznato") return -1;
  return a.localeCompare(b, "hr");
}

function hidePreloader() {
  const el = document.getElementsByClassName("preloader")[0];
  if (!el) return;

  var st = el.style;
  st.opacity = 1;
  (function fade() {
    (st.opacity -= 0.1) < 0 ? (st.display = "none") : setTimeout(fade, 40);
  })();
}

// Azbučni niz rukopisa — izrezani grafemi u skočnom prozoru
function azbukaHtml(ikone) {
  const keys = realIconKeys(ikone);
  if (!keys.length) return "";

  const labelOf = {};
  iconOptions.forEach((o) => (labelOf[o.key] = o.label));

  const items = keys
    .map(
      (k) =>
        '<figure class="azb-item' +
        (k === selectedIconKey ? " is-selected" : "") +
        '">' +
        '<img src="' + ikone[k] + '" alt="' + escapeHtml(labelOf[k]) + '" loading="lazy">' +
        "<figcaption>" + escapeHtml(labelOf[k]) + "</figcaption>" +
        "</figure>"
    )
    .join("");

  return (
    '<div class="azb">' +
    '<div class="azb-title">Azbučni niz — izrezani grafemi (' + keys.length + ")</div>" +
    '<div class="azb-strip">' + items + "</div>" +
    "</div>"
  );
}

// ---------------------------------------------------------------
// Lightbox za slike u skočnom prozoru (naslovnica i izrezani grafemi)
// Zatvaranje lightboxa NE smije zatvoriti SweetAlert prozor ispod njega.
// ---------------------------------------------------------------
let lbEl = null;
let lbImg = null;
let lbCap = null;
let lbScale = 1;
let lbX = 0;
let lbY = 0;
let lbDrag = null;

function lbApply() {
  if (!lbImg) return;
  lbImg.style.transform =
    "translate(" + lbX + "px," + lbY + "px) scale(" + lbScale + ")";
  lbImg.style.cursor = lbScale > 1 ? "grab" : "zoom-in";
}

function lbReset() {
  lbScale = 1;
  lbX = 0;
  lbY = 0;
  lbApply();
}

function lbZoom(faktor) {
  lbScale = Math.min(6, Math.max(1, lbScale * faktor));
  if (lbScale === 1) {
    lbX = 0;
    lbY = 0;
  }
  lbApply();
}

// SweetAlert podiže svoj spremnik na najviši z-index, pa lightbox mora biti
// unutar njega da bi bio iznad skočnoga prozora.
function lbHost() {
  return (
    document.querySelector(".swal2-container") ||
    document.getElementById("releated-usage-map") ||
    document.body
  );
}

function buildLightbox() {
  if (lbEl) return lbEl;

  lbEl = document.createElement("div");
  lbEl.className = "lb";
  lbEl.style.display = "none";
  lbEl.innerHTML =
    '<button type="button" class="lb-close" aria-label="zatvori sliku">&times;</button>' +
    '<div class="lb-stage"><img class="lb-img" alt=""></div>' +
    '<div class="lb-caption"></div>' +
    '<div class="lb-hint">kotačić ili dvoklik = zoom · povuci = pomicanje · Esc ili klik izvan slike = zatvori</div>';

  lbHost().appendChild(lbEl);

  lbImg = lbEl.querySelector(".lb-img");
  lbCap = lbEl.querySelector(".lb-caption");
  const stage = lbEl.querySelector(".lb-stage");

  // ni jedan događaj iz lightboxa ne smije doći do SweetAlerta
  ["click", "mousedown", "mouseup", "dblclick", "wheel", "touchstart"].forEach((t) => {
    lbEl.addEventListener(t, (e) => e.stopPropagation(), false);
  });

  lbEl.addEventListener("click", (e) => {
    if (e.target === lbEl || e.target === stage || e.target.classList.contains("lb-close")) {
      closeLightbox();
    }
  });

  lbImg.addEventListener("dblclick", (e) => {
    e.preventDefault();
    if (lbScale > 1) lbReset();
    else lbZoom(2.5);
  });

  stage.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      lbZoom(e.deltaY < 0 ? 1.2 : 1 / 1.2);
    },
    { passive: false }
  );

  lbImg.addEventListener("mousedown", (e) => {
    if (lbScale <= 1) return;
    e.preventDefault();
    lbDrag = { x: e.clientX - lbX, y: e.clientY - lbY };
    lbImg.style.cursor = "grabbing";
  });
  window.addEventListener("mousemove", (e) => {
    if (!lbDrag) return;
    lbX = e.clientX - lbDrag.x;
    lbY = e.clientY - lbDrag.y;
    lbApply();
  });
  window.addEventListener("mouseup", () => {
    if (!lbDrag) return;
    lbDrag = null;
    lbApply();
  });

  return lbEl;
}

function lightboxOpen() {
  return !!lbEl && lbEl.style.display !== "none";
}

function openLightbox(src, caption) {
  if (!src) return;
  buildLightbox();
  const host = lbHost();
  if (lbEl.parentElement !== host) host.appendChild(lbEl);

  // male slike (izrezani grafemi) povećaj da se vide detalji poteza
  lbImg.style.height = "";
  lbImg.style.width = "";
  lbImg.onload = function () {
    const visina = lbImg.naturalHeight || 0;
    if (visina && visina < window.innerHeight * 0.5) {
      const cilj = Math.min(window.innerHeight * 0.7, visina * 6);
      lbImg.style.height = Math.round(cilj) + "px";
      lbImg.style.width = "auto";
    }
  };
  lbImg.src = src;
  lbImg.alt = caption || "";
  lbCap.textContent = caption || "";
  lbEl.style.display = "flex";
  lbReset();
}

function closeLightbox() {
  if (!lbEl) return;
  lbEl.style.display = "none";
  lbImg.removeAttribute("src");
  lbReset();

  // vrati fokus u skočni prozor da Esc i dalje zatvara njega
  const popup = document.querySelector(".swal2-popup");
  if (popup) {
    const meta = popup.querySelector(".swal2-confirm") || popup;
    if (meta && meta.focus) meta.focus();
  }
}

// klik na naslovnicu ili na grafem — hvatamo prije SweetAlerta
document.addEventListener(
  "click",
  (e) => {
    if (lightboxOpen()) return;

    const veza = e.target.closest ? e.target.closest(".nasl a") : null;
    if (veza) {
      e.preventDefault();
      e.stopPropagation();
      const slika = veza.querySelector("img");
      openLightbox(veza.getAttribute("href") || (slika && slika.src), "Naslovnica — prva stranica");
      return;
    }

    const grafem = e.target.closest ? e.target.closest(".azb-item") : null;
    if (grafem) {
      const slika = grafem.querySelector("img");
      const opis = grafem.querySelector("figcaption");
      if (!slika) return;
      e.preventDefault();
      e.stopPropagation();
      openLightbox(slika.src, opis ? "Grafem " + opis.textContent.trim() : "Grafem");
    }
  },
  true
);

// Esc zatvara samo lightbox, SweetAlert ostaje otvoren
document.addEventListener(
  "keydown",
  (e) => {
    if (!lightboxOpen()) return;
    if (e.key === "Escape" || e.key === "Esc") {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeLightbox();
    }
  },
  true
);

// Naslovnica (prva stranica) rukopisa u skočnom prozoru
function naslovnicaHtml(url, urlPuna, title) {
  if (!url) return "";
  const href = urlPuna || url;
  return (
    '<figure class="nasl">' +
    '<a href="' + href + '" target="_blank" rel="noopener">' +
    '<img src="' + url + '" alt="Naslovnica: ' + escapeHtml(title || "") + '" loading="lazy">' +
    "</a>" +
    "<figcaption>prva stranica \u2014 klikni za povećanje</figcaption>" +
    "</figure>"
  );
}

function openInfoModal(title, opis, ikone, naslovnica, naslovnicaPuna) {
  if (window.Swal && Swal.fire) {
    if (map && map._handlers) map._handlers.forEach((h) => h.disable());

    Swal.fire({
      title: "<strong>" + (title || "") + "</strong>",
      html:
        '<div class="swal-wp-body">' +
        naslovnicaHtml(naslovnica, naslovnicaPuna, title) +
        '<div class="swal-wp-content">' + (opis || "") + "</div>" +
        "</div>" +
        azbukaHtml(ikone),
      showCloseButton: true,
      confirmButtonText: "zatvori",
      confirmButtonColor: "#0074d9",
      target: document.getElementById("releated-usage-map"),
    }).then(() => {
      closeLightbox();
      if (map && map._handlers) map._handlers.forEach((h) => h.enable());
    });
  } else {
    alert(title || "");
  }
}

function makeDivIcon(iconUrl, title, extraClass) {
  if (!iconUrl) return null;
  return L.divIcon({
    className: "",
    iconAnchor: [15, 15],
    popupAnchor: [0, -15],
    iconSize: [30, 30],
    html:
      '<div class="marker-img tooltip ' +
      (extraClass || "") +
      '">' +
      '<img src="' +
      iconUrl +
      '" alt=""/>' +
      '<span class="tooltiptext">' +
      (title || "") +
      "</span>" +
      "</div>",
  });
}

// -------------------------------
// MyMaps Control (topright)
// -------------------------------
const MyMapsLayersControl = L.Control.extend({
  options: { position: "topright" },

  onAdd: function () {
    const container = L.DomUtil.create("div", "mymaps-control leaflet-bar");
    container.innerHTML = `
      <div class="mymaps-header">
        <div class="mymaps-title">Filteri</div>
      </div>
      <div class="mymaps-body" id="mymaps-body">
        <div class="mymaps-icon-filter">
          <div class="mymaps-subtitle">Slovo</div>
          <select id="icon-filter-select" class="mymaps-select">
            <option value="${ALL_KEY}" ${selectedIconKey === ALL_KEY ? "selected" : ""}>sve (bilo koje slovo)</option>
            ${iconOptions.map(opt => `
              <option value="${opt.key}" ${opt.key === selectedIconKey ? "selected" : ""}>
                ${opt.label}
              </option>
            `).join("")}
          </select>
        </div>

        <div class="mymaps-separator"></div>

        <div class="mymaps-subtitle">Stoljeća</div>
        <div id="mymaps-centuries"></div>
      </div>
    `;

    L.DomEvent.disableClickPropagation(container);
    L.DomEvent.disableScrollPropagation(container);

    this._container = container;
    return container;
  },

  setData: function (groupsObj, orderArr, mapInstance) {
    this._groups = groupsObj;
    this._order = orderArr;
    this._map = mapInstance;
    this.render();
  },

  render: function () {
    const body = this._container.querySelector("#mymaps-body");
    const centuriesWrap = this._container.querySelector("#mymaps-centuries");
    if (!body || !centuriesWrap) return;

    centuriesWrap.innerHTML = "";

    for (const century of this._order) {
      const g = this._groups[century];
      if (!g) continue;

      // === IZMJENA: koristi hasRealIcon umjesto direktne provjere ===
      const visibleItems = g.items.filter(it => hasRealIcon(it.ikone, selectedIconKey));
      if (!visibleItems.length) continue; // stoljeće bez pogodaka se ne prikazuje
      const isOn = visibleCenturies.has(century);

      const groupEl = document.createElement("div");
      groupEl.className = "mymaps-group";

      groupEl.innerHTML = `
        <div class="mymaps-group-header">
          <label class="mymaps-toggle">
            <input type="checkbox" ${isOn ? "checked" : ""} data-century="${century}">
            <span class="mymaps-group-title">
              ${century}
              <span class="mymaps-count">(${visibleItems.length})</span>
            </span>
          </label>
        </div>
        <ul class="mymaps-items" data-century-list="${century}">
          ${visibleItems
            .slice()
            .sort((a, b) => (a.title || "").localeCompare(b.title || "", "hr"))
            .map((it) => `
              <li class="mymaps-item">
                ${pickIconUrl(it.ikone, selectedIconKey)
                  ? `<img class="mymaps-mini-pin" src="${pickIconUrl(it.ikone, selectedIconKey)}" alt="">`
                  : `<span class="mymaps-mini-pin mymaps-mini-pin--none"></span>`}
                <a href="#" data-century="${century}" data-title="${encodeURIComponent(it.title)}" class="mymaps-link">
  <span class="mymaps-point-label">${listLabel(it.title, it.timeRaw)}</span>
</a>
              </li>
            `).join("")}
        </ul>
      `;

      centuriesWrap.appendChild(groupEl);
    }

    body.querySelectorAll('input[type="checkbox"][data-century]').forEach((cb) => {
      cb.addEventListener("change", (e) => {
        const c = e.target.getAttribute("data-century");

        if (e.target.checked) visibleCenturies.add(c);
        else visibleCenturies.delete(c);

        refreshCluster();
        this.render();
      });
    });

    body.querySelectorAll("a.mymaps-link").forEach((a) => {
      a.addEventListener("click", (e) => {
        e.preventDefault();
        const c = a.getAttribute("data-century");
        const title = decodeURIComponent(a.getAttribute("data-title") || "");
        const g = this._groups[c];
        if (!g) return;

        const it = g.items.find(x => x.title === title);
        if (!it) return;

        const latlng = it.marker.getLatLng();
        this._map.setView(latlng, 15);
        openInfoModal(it.title, it.opis, it.ikone, it.naslovnica, it.naslovnicaPuna);
      });
    });

    const select = this._container.querySelector("#icon-filter-select");
    if (select) {
      select.value = selectedIconKey;
      select.onchange = (e) => {
        selectedIconKey = e.target.value;
        refreshCluster();
        this.render();
      };
    }
  },
});

// ---------------------------------------------------------------
// Podloga karte
// Vlastiti MapTiler stil „hrvcirpal" ima isključene ceste i brodske
// (trajektne) linije, ali MapTiler ga na ovom planu ne poslužuje kao
// gotove slike (rasterske pločice vraćaju 403), nego samo kao vektorski
// stil. Zato se crta preko MapLibrea. Dok se on ne učita — i ako se ne
// učita — vidi se stara rasterska OSM podloga s cestama.
// „?ceste=1" u adresi namjerno ostavlja staru podlogu, za usporedbu.
// ---------------------------------------------------------------
const MT_KLJUC = "bAORSPxBPfSEAdo1hN6H";
const MT_STIL = "01a28398-ace4-759e-ae54-83acb7e9f713";
const OSM_URL =
  "https://api.maptiler.com/maps/osm-standard/256/{z}/{x}/{y}@2x.jpg?key=" + MT_KLJUC;
const STIL_URL =
  "https://api.maptiler.com/maps/" + MT_STIL + "/style.json?key=" + MT_KLJUC;
const ATRIBUCIJA =
  "&copy; <a href='https://www.maptiler.com/copyright/'>MapTiler</a> &copy; " +
  "<a href='http://www.openstreetmap.org/copyright'>OpenStreetMap</a>";

function ukljuciPodloguBezCesta(rasterskiSloj) {
  try {
    if (/[?&]ceste=1/.test(window.location.search)) return;
    if (!window.maplibregl || !L.maplibreGL) return;
    if (maplibregl.supported && !maplibregl.supported()) return;
  } catch (e) {
    return;
  }

  let gl;
  try {
    gl = L.maplibreGL({ style: STIL_URL, attribution: ATRIBUCIJA });
    gl.addTo(map);
  } catch (e) {
    console.warn("Podloga bez cesta nije dostupna, ostaje rasterska.", e);
    return;
  }

  const gmap = gl.getMaplibreMap && gl.getMaplibreMap();
  if (!gmap || !gmap.once) {
    console.warn("Podloga bez cesta: nema pristupa MapLibre karti, ostaje rasterska.");
    return;
  }

  // rasterska podloga odlazi tek kad je vektorska stvarno nacrtana
  gmap.once("load", () => {
    if (map.hasLayer(rasterskiSloj)) map.removeLayer(rasterskiSloj);
    console.log("Podloga bez cesta i brodskih linija je učitana.");
  });
  gmap.on("error", (e) =>
    console.warn("Podloga bez cesta javlja grešku, ostaje rasterska.", e && e.error)
  );
}

// -------------------------------
// Init
// -------------------------------
function init() {
  if (!window.L) {
    alert("Leaflet (L) nije učitan.");
    return;
  }

  const osmUrl = OSM_URL;

  const osm = L.tileLayer(osmUrl, {
    maxZoom: 19,
    attribution:
      "&copy; <a href='https://www.maptiler.com/copyright/'>MapTiler</a> &copy; " +
      "<a href='http://www.openstreetmap.org/copyright'>OpenStreetMap</a>",
  });

  map = L.map("releated-usage-map", {
    minZoom: 8,
    // bez ovoga map.getMaxZoom() uz vektorsku podlogu vraća Infinity,
    // pa markercluster zapne u beskonačnoj petlji pri dodavanju na kartu
    maxZoom: 19,
    fullscreenControl: true,
  })
    .setView([45.1470039817354, 15.693330115076954], 8)
    .addLayer(osm);

  const southWest = L.latLng(42.17, 13.1459);
  const northEast = L.latLng(46.64, 19.8);
  const bounds = L.latLngBounds(southWest, northEast);

  map.setMaxBounds(bounds);
  map.on("drag", function () {
    map.panInsideBounds(bounds, { animate: false });
  });

  groups = {};
  groupOrder = [];
  visibleCenturies = new Set();

  clusterGroup = L.markerClusterGroup({
    // na istoj lokaciji (npr. cijela dubrovačka zbirka na adresi arhiva)
    // razmakni grafeme dovoljno da se svaki vidi zasebno
    spiderfyDistanceMultiplier: 3,
    spiderLegPolylineOptions: { weight: 1.2, color: "#3b3b3b", opacity: 0.55 },
    showCoverageOnHover: false,
  });
  map.addLayer(clusterGroup);

  const ctrl = new MyMapsLayersControl().addTo(map);

  // podloga bez cesta i brodskih linija
  ukljuciPodloguBezCesta(osm);

  // podatke je index.html počeo dohvaćati prije učitavanja knjižnica
  const dohvat =
    window.__hrvcirpalPodaci ||
    fetch(pointsURL).then((r) => {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    });

  dohvat
    .then((rows) => {
      if (!Array.isArray(rows)) throw new Error("JSON nije array");

      buildGroups(rows);
      refreshCluster();
      ctrl.setData(groups, groupOrder, map);
      hidePreloader();
    })
    .catch((err) => {
      console.error(err);
      alert("Ne mogu dohvatiti JSON.\n" + err.message);
      hidePreloader();
    });
}

// -------------------------------
// Build groups + markers
// -------------------------------
function buildGroups(rows) {
  for (const item of rows) {
    const lat = Number(item.lat);
    const lon = Number(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const title = item.ime_dokumenta || "(bez imena)";
    const opis = item.opis || "";
    const century = centuryLabel(item.vrijeme_nastanka);
    const timeTag = slugify(item.vrijeme_nastanka || "nepoznato");
    const ikone = item.ikone || {};
    const naslovnica = item.naslovnica || "";
    const naslovnicaPuna = item.naslovnica_puna || naslovnica;

    if (!groups[century]) {
      groups[century] = {
        items: [],
      };
      visibleCenturies.add(century);
    }

    const marker = L.marker([lat, lon], { id: item.id || title, tags: [timeTag] });

    const selectedIconUrl = pickIconUrl(ikone, selectedIconKey);
    const divIcon = makeDivIcon(selectedIconUrl, title, timeTag);
    if (divIcon) marker.setIcon(divIcon);

    marker.on("click", (e) => {
      map.setView(e.latlng, 15);
      openInfoModal(title, opis, ikone, naslovnica, naslovnicaPuna);
    });

    groups[century].items.push({
      marker,
      title,
      opis,
      timeRaw: item.vrijeme_nastanka || "",
      ikone,
      naslovnica,
      naslovnicaPuna,
    });
  }

  groupOrder = Object.keys(groups).sort(centurySort);
}

function refreshCluster() {
  clusterGroup.clearLayers();

  for (const century of Object.keys(groups)) {
    if (!visibleCenturies.has(century)) continue;

    for (const item of groups[century].items) {
      // === IZMJENA: koristi hasRealIcon umjesto direktne provjere ===
      if (!hasRealIcon(item.ikone, selectedIconKey)) continue;

      const iconUrl = pickIconUrl(item.ikone, selectedIconKey);
      const marker = item.marker;
      const timeTag = slugify(item.timeRaw || "nepoznato");
      const divIcon = makeDivIcon(iconUrl, item.title, timeTag);

      if (divIcon) {
        marker.setIcon(divIcon);
      } else {
        marker.setIcon(new L.Icon.Default());
      }

      clusterGroup.addLayer(marker);
    }
  }
}