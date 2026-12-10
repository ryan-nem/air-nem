// Air Nem — family flight log
// Plain JavaScript modules, no build step: edit any file on GitHub and it's live.
import * as CONFIG from '../config.js';
const { SUPABASE_URL, SUPABASE_ANON_KEY, HOME_AIRPORT } = CONFIG;
const VAPID_PUBLIC_KEY = String(CONFIG.VAPID_PUBLIC_KEY || '').startsWith('PASTE') ? '' : CONFIG.VAPID_PUBLIC_KEY;
import { AIRPORTS } from './airports.js';

const VERSION = '1.2.3';
const SEEN_KEY = 'airnem:bell-seen';
const CACHE_KEY = 'airnem:data:v1';
const URL_KEY = 'airnem:urls:v1';
const BUCKET = 'flight-photos';
const EARTH_MI = 24901;
const KID_COLORS = ['#FFB547', '#6FB7FF', '#5EE0B5', '#C9A7FF', '#FF7A59', '#F4F1EA'];
const TIERS = [
  { name: 'Rookie Wings', min: 0 },
  { name: 'Silver Wings', min: 10 },
  { name: 'Gold Wings', min: 15 },
  { name: 'Platinum Wings', min: 20 },
  { name: 'Diamond Wings', min: 50 },
];

const $app = document.getElementById('app');
const $sheet = document.getElementById('sheet-root');
const $toast = document.getElementById('toast');

let sb = null;
const S = {
  session: null, role: null,
  kids: [], flights: [], photos: [], airports: [], members: [], notes: [],
  tab: (location.hash.slice(1) || 'home'),
  filterKid: 'all',
};

// ───────────────────────── utilities ─────────────────────────
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtN = (n) => Math.round(n).toLocaleString('en-US');
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const asDate = (s) => new Date(s + 'T12:00:00');
const fmtDate = (s, o = { month: 'short', day: 'numeric' }) => asDate(s).toLocaleDateString('en-US', o);
const daysUntil = (s) => Math.round((asDate(s) - asDate(todayStr())) / 864e5);
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));

function toast(msg, ms = 2200) {
  $toast.textContent = msg; $toast.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => $toast.classList.remove('show'), ms);
}

function apt(code) {
  code = (code || '').toUpperCase();
  const custom = S.airports.find((a) => a.code === code);
  return custom ? { code, city: custom.city || custom.name || code, lat: custom.lat, lon: custom.lon } : AIRPORTS[code] || null;
}

function miles(f) {
  const a = apt(f.origin), b = apt(f.destination);
  if (!a || !b) return 0;
  const R = 3958.8, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
// Real duration if entered, otherwise estimate: ~470 mph + 30 min taxi/climb
const minutes = (f) => f.duration_min || Math.round(miles(f) / 470 * 60 + 30);

const isEditor = () => S.role === 'owner' || S.role === 'editor';
const kidById = (id) => S.kids.find((k) => k.id === id);
const past = (list = S.flights) => list.filter((f) => f.flight_date <= todayStr());
const upcoming = () => S.flights.filter((f) => f.flight_date > todayStr()).sort((a, b) => a.flight_date.localeCompare(b.flight_date));
const forKid = (list, kid) => (kid === 'all' ? list : list.filter((f) => (f.kid_ids || []).includes(kid)));
const chrono = () => [...S.flights].sort((a, b) => a.flight_date.localeCompare(b.flight_date) || a.created_at.localeCompare(b.created_at));
const flightNo = (f) => chrono().findIndex((x) => x.id === f.id) + 1;

function tierFor(n) {
  let i = 0; while (i + 1 < TIERS.length && n >= TIERS[i + 1].min) i++;
  const next = TIERS[i + 1];
  const from = TIERS[i].min, to = next ? next.min : from;
  return { name: TIERS[i].name, next, toGo: next ? next.min - n : 0, pct: next ? (n - from) / (to - from) : 1 };
}

// ───────────────────────── icons ─────────────────────────
const I = {
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  crew: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><circle cx="17.5" cy="9" r="2.5"/><path d="M16.5 14.6c2.6.2 4.4 2 5 4.9"/></svg>',
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 11l9-7 9 7v9H3z"/></svg>',
  map: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>',
  log: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 4h11l3 3v13H5zM9 10h7M9 14h7"/></svg>',
  stats: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 20V10M12 20V4M19 20v-7"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0"/></svg>',
  cam: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  logo: (c = 'var(--accent)') => `<svg width="34" height="34" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="50" fill="${c}"/><g transform="translate(50 50) rotate(45) scale(.8) translate(-50 -50)" fill="#0B1B33"><path d="M46 22L50 12L54 22L54 80L50 86L46 80ZM46 40L12 60L12 67L46 56L54 56L88 67L88 60L54 40ZM47 72L33 82L33 87L47 82L53 82L67 87L67 82L53 72Z"/></g></svg>`,
};

// ───────────────────────── local cache (instant open) ─────────────────────────
function saveCache() {
  try {
    const { role, kids, flights, photos, airports, members, notes } = S;
    localStorage.setItem(CACHE_KEY, JSON.stringify({ email: S.session?.user?.email, role, kids, flights, photos, airports, members, notes }));
  } catch { /* storage full or blocked: app still works online */ }
}
function loadCache(email) {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (c && c.email === email) { Object.assign(S, { role: c.role, kids: c.kids, flights: c.flights, photos: c.photos, airports: c.airports, members: c.members, notes: c.notes || [] }); return true; }
  } catch { /* ignore */ }
  return false;
}

// Signed photo URLs are reused until they're close to expiring, so the browser cache hits.
let urlCache = {};
try { urlCache = JSON.parse(localStorage.getItem(URL_KEY) || '{}'); } catch { urlCache = {}; }
async function signUrls(paths) {
  const now = Date.now();
  const missing = [...new Set(paths)].filter((p) => !(urlCache[p] && urlCache[p].exp - now > 3600e3));
  if (missing.length && sb) {
    const { data } = await sb.storage.from(BUCKET).createSignedUrls(missing, 60 * 60 * 24);
    (data || []).forEach((d) => { if (d.signedUrl) urlCache[d.path] = { u: d.signedUrl, exp: now + 24 * 3600e3 }; });
    for (const k of Object.keys(urlCache)) if (urlCache[k].exp < now) delete urlCache[k];
    try { localStorage.setItem(URL_KEY, JSON.stringify(urlCache)); } catch { /* ignore */ }
  }
  return Object.fromEntries(paths.map((p) => [p, urlCache[p]?.u]));
}
async function hydrateImages(root = document) {
  const imgs = [...root.querySelectorAll('img[data-path]:not([src])')];
  if (!imgs.length) return;
  const urls = await signUrls(imgs.map((i) => i.dataset.path));
  imgs.forEach((i) => { if (urls[i.dataset.path]) i.src = urls[i.dataset.path]; });
}
const img = (path, alt = '') => `<img data-path="${esc(path)}" alt="${esc(alt)}" loading="lazy" decoding="async">`;

// ───────────────────────── data ─────────────────────────
async function refresh() {
  const { data: role, error: roleErr } = await sb.rpc('claim_owner');
  if (roleErr) { toast('Offline — showing saved data'); return; }
  if (!role) { S.role = null; renderNotInvited(); return; }
  S.role = role;
  const [k, f, p, a, m] = await Promise.all([
    sb.from('kids').select('*').order('sort').order('created_at'),
    sb.from('flights').select('*').order('flight_date', { ascending: false }),
    sb.from('photos').select('*').order('created_at', { ascending: false }),
    sb.from('airports').select('*').order('code'),
    sb.from('members').select('*').order('added_at'),
  ]);
  const err = [k, f, p, a, m].find((r) => r.error);
  if (err) { toast('Could not refresh: ' + err.error.message); return; }
  Object.assign(S, { kids: k.data, flights: f.data, photos: p.data, airports: a.data, members: m.data });
  const n = await sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(40);
  if (!n.error) S.notes = n.data;   // table missing until the notifications SQL is run: just skip
  saveCache();
  render();
  handleHash();
}

// ───────────────────────── maps & charts (SVG) ─────────────────────────
// Keep every longitude within 180° of home, so trips across the Pacific are drawn
// heading west (Tokyo to the left of Denver), not the long way round past Europe.
const homeLon = () => apt(HOME_AIRPORT)?.lon ?? 0;
const wrapLon = (lon, ref = homeLon()) => lon - 360 * Math.round((lon - ref) / 360);

// Points along the great circle between two airports (the real flight path), unwrapped so the line never jumps
function gcPoints(a, b, n = 64) {
  const r = Math.PI / 180;
  const p1 = a.lat * r, l1 = a.lon * r, p2 = b.lat * r, l2 = b.lon * r;
  const d = 2 * Math.asin(Math.sqrt(Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin((l2 - l1) / 2) ** 2));
  if (!d) return [[a.lat, wrapLon(a.lon)], [b.lat, wrapLon(b.lon)]];
  const out = []; let prev = wrapLon(a.lon);
  for (let i = 0; i <= n; i++) {
    const t = i / n, A = Math.sin((1 - t) * d) / Math.sin(d), B = Math.sin(t * d) / Math.sin(d);
    const x = A * Math.cos(p1) * Math.cos(l1) + B * Math.cos(p2) * Math.cos(l2);
    const y = A * Math.cos(p1) * Math.sin(l1) + B * Math.cos(p2) * Math.sin(l2);
    const z = A * Math.sin(p1) + B * Math.sin(p2);
    prev = wrapLon(Math.atan2(y, x) / r, prev);
    out.push([Math.atan2(z, Math.hypot(x, y)) / r, prev]);
  }
  return out;
}

function mapSVG(flights, { w = 350, h = 190, labels = true, kid = 'all' } = {}) {
  const codes = new Set([HOME_AIRPORT]);
  flights.forEach((f) => { if (apt(f.origin) && apt(f.destination)) { codes.add(f.origin); codes.add(f.destination); } });
  const pts = [...codes].map(apt).filter(Boolean);
  const midLat = pts.reduce((s, p) => s + p.lat, 0) / pts.length;
  const k = Math.cos(midLat * Math.PI / 180);
  let xs = pts.map((p) => wrapLon(p.lon) * k), ys = pts.map((p) => -p.lat);
  let minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const spanX = Math.max(maxX - minX, 8), spanY = Math.max(maxY - minY, 5);
  const pad = 28, scale = Math.min((w - pad * 2) / spanX, (h - pad * 2 - 14) / spanY);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const P = (a) => [w / 2 + (wrapLon(a.lon) * k - cx) * scale, (h - 14) / 2 + (-a.lat - cy) * scale];

  // one arc per route per kid, nudged apart so siblings' arcs sit side by side
  const seen = new Set(), arcs = [];
  flights.forEach((f) => {
    const a = apt(f.origin), b = apt(f.destination); if (!a || !b) return;
    const kidsIn = (f.kid_ids || []).filter((id) => kidById(id) && (kid === 'all' || id === kid));
    const list = kidsIn.length ? kidsIn : [null];
    list.forEach((id) => {
      const key = [f.origin, f.destination].sort().join('-') + id;
      if (seen.has(key)) return; seen.add(key);
      const kIdx = id ? S.kids.findIndex((x) => x.id === id) : 0;
      const [x1, y1] = P(a), [x2, y2] = P(b);
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
      const bend = len * (0.18 + kIdx * 0.07);
      const qx = (x1 + x2) / 2 - dy / len * bend, qy = (y1 + y2) / 2 + dx / len * bend;
      const color = id ? kidById(id).color : 'var(--accent)';
      arcs.push(`<path class="arc" d="M${x1.toFixed(1)} ${y1.toFixed(1)} Q${qx.toFixed(1)} ${qy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}" stroke="${esc(color)}" style="--len:${Math.ceil(len * 1.25)};animation-delay:${arcs.length * 70}ms"/>`);
    });
  });

  const grid = [];
  for (let gx = 0; gx <= w; gx += w / 5) grid.push(`M${gx} 0V${h}`);
  for (let gy = 0; gy <= h; gy += h / 4) grid.push(`M0 ${gy}H${w}`);
  const home = apt(HOME_AIRPORT); const [hx, hy] = P(home);
  const dots = pts.filter((p) => p.code !== HOME_AIRPORT).map((p) => {
    const [x, y] = P(p);
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" fill="#F4F1EA"/>` +
      (labels ? `<text x="${(x + 6).toFixed(1)}" y="${(y - 6).toFixed(1)}" fill="#C9D4E5" font-family="ui-monospace,Menlo,monospace" font-size="9">${esc(p.code)}</text>` : '');
  }).join('');
  return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Route map of ${flights.length} flights">
    <path d="${grid.join('')}" stroke="#1A3358" stroke-width="1"/>
    ${arcs.join('')}${dots}
    <circle cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" r="10" fill="var(--accent)" opacity=".25"/>
    <circle cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" r="5" fill="var(--accent)"/>
    <text x="${(hx + 9).toFixed(1)}" y="${(hy + 15).toFixed(1)}" fill="#F4F1EA" font-family="ui-monospace,Menlo,monospace" font-size="10">${esc(HOME_AIRPORT)} · HUB</text>
  </svg>`;
}

// ───────────────────────── interactive map (Map tab) ─────────────────────────
// Leaflet + Esri dark-gray tiles (free, no key): pinch to zoom down to streets; tap a route or airport for its flights.
// The SVG map shows first (and stays if offline) until the library loads.
let LMAP = null, leafletP = null;
function loadLeaflet() {
  if (!leafletP) {
    const css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css';
    document.head.append(css);
    leafletP = import('https://cdn.jsdelivr.net/npm/leaflet@1.9.4/+esm').then((m) => m.default || m)
      .catch((e) => { leafletP = null; throw e; });
  }
  return leafletP;
}

const flightRows = (fl) => [...fl].sort((a, b) => b.flight_date.localeCompare(a.flight_date)).slice(0, 10).map((f) =>
  `<button class="pop-row" data-act="open-flight" data-id="${f.id}"><span>${fmtDate(f.flight_date, { month: 'short', day: 'numeric', year: 'numeric' })}</span><b>${esc(f.origin)}→${esc(f.destination)}</b><i>${(f.kid_ids || []).map(kidById).filter(Boolean).map((k) => `<em style="background:${esc(k.color)}"></em>`).join('')}</i></button>`).join('')
  + (fl.length > 10 ? `<small>+ ${fl.length - 10} more in the Logbook</small>` : '');

async function mountRouteMap() {
  const el = document.getElementById('route-map'); if (!el) return;
  let L; try { L = await loadLeaflet(); } catch { return; }
  if (!el.isConnected || LMAP) return;
  const kid = S.filterKid, list = past(forKid(S.flights, kid));
  const fallback = el.innerHTML;
  try {
  el.innerHTML = '';
  // maxBounds stops panning off the top/bottom of the world; wide sideways so Tokyo (drawn west of home) fits
  const map = LMAP = L.map(el, { zoomControl: false, minZoom: 1, maxZoom: 16, zoomSnap: 0.5,
    maxBounds: [[-75, -560], [85, 560]], maxBoundsViscosity: 1 });
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
  map.kid = kid;
  L.control.zoom({ position: 'topright' }).addTo(map);
  const esri = (layer) => `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/${layer}/MapServer/tile/{z}/{y}/{x}`;
  L.tileLayer(esri('World_Dark_Gray_Base'), { maxNativeZoom: 16, maxZoom: 16,
    attribution: 'Tiles © <a href="https://www.esri.com">Esri</a> — Esri, HERE, Garmin, © OpenStreetMap contributors' }).addTo(map);
  // place names and road labels, drawn on top of the base map
  L.tileLayer(esri('World_Dark_Gray_Reference'), { maxNativeZoom: 16, maxZoom: 16, pane: 'shadowPane' }).addTo(map);

  // one route per airport pair, listing which kids flew it
  const routes = new Map();
  list.forEach((f) => {
    const a = apt(f.origin), b = apt(f.destination); if (!a || !b) return;
    const key = [f.origin, f.destination].sort().join('-');
    const r = routes.get(key) || routes.set(key, { a, b, flights: [], kids: new Set() }).get(key);
    r.flights.push(f);
    (f.kid_ids || []).filter((id) => kidById(id) && (kid === 'all' || id === kid)).forEach((id) => r.kids.add(id));
  });
  const bounds = [];
  routes.forEach((r) => {
    const line = gcPoints(r.a, r.b); bounds.push(...line);
    const ks = S.kids.filter((k) => r.kids.has(k.id));
    if (!ks.length) L.polyline(line, { color: '#FFB547', weight: 3, opacity: .9, interactive: false }).addTo(map);
    // shared routes: first kid as a wide stripe, the next drawn inside it
    ks.forEach((k, i) => L.polyline(line, { color: k.color, weight: ks.length > 1 ? (i === 0 ? 7 : 2.5) : 3, opacity: .95, lineCap: 'round', interactive: false }).addTo(map));
    const n = r.flights.length, mi = miles(r.flights[0]);
    L.polyline(line, { color: '#000', opacity: 0, weight: 22 }).addTo(map)
      .bindPopup(`<div class="pop"><div class="pop-h">${esc(r.a.code)} ⇄ ${esc(r.b.code)}</div><small>${n} flight${n > 1 ? 's' : ''} · ${fmtN(mi)} mi each way</small>${flightRows(r.flights)}</div>`, { maxWidth: 260 });
  });

  // airports: home hub, plus every airport the filtered flights touched
  const visits = {};
  list.forEach((f) => [f.origin, f.destination].forEach((c) => { (visits[c] = visits[c] || []).push(f); }));
  Object.keys({ [HOME_AIRPORT]: 1, ...visits }).forEach((code) => {
    const p = apt(code); if (!p) return;
    const ll = [p.lat, wrapLon(p.lon)], home = code === HOME_AIRPORT, fl = visits[code] || [];
    if (home) L.circleMarker(ll, { radius: 13, stroke: false, fillColor: '#FFB547', fillOpacity: .25, interactive: false }).addTo(map);
    L.circleMarker(ll, { radius: home ? 6 : 4.5, color: '#0B1B33', weight: 2, fillColor: home ? '#FFB547' : '#F4F1EA', fillOpacity: 1 })
      .addTo(map)
      .bindTooltip(home ? `${code} · HUB` : code, { permanent: true, direction: 'right', offset: [7, 0], className: home ? 'apt-label home' : 'apt-label' })
      .bindPopup(`<div class="pop"><div class="pop-h">${esc(code)} <span>${esc(p.city || '')}</span></div><small>${fl.length} flight${fl.length === 1 ? '' : 's'} in or out</small>${flightRows(fl)}</div>`, { maxWidth: 260 });
    bounds.push(ll);
  });

  const labels = () => el.classList.toggle('labels', map.getZoom() >= 3);
  map.on('zoomend', labels);
  const saved = S.mapView;
  if (saved && saved.kid === kid) map.setView(saved.center, saved.zoom);
  else if (bounds.length) map.fitBounds(bounds, { padding: [24, 24], maxZoom: 6 });
  else map.setView([39.86, wrapLon(-104.67)], 3);
  labels();
  } catch (e) {
    console.error('Route map failed, showing the simple map', e);
    if (LMAP) { LMAP.remove(); LMAP = null; }
    el.innerHTML = fallback;
  }
}

function legend(kid = 'all') {
  const ks = S.kids.filter((k) => kid === 'all' || k.id === kid);
  return ks.length ? `<div class="legend">${ks.map((k) => `<span><i style="background:${esc(k.color)}"></i>${esc(k.name)}</span>`).join('')}</div>` : '';
}

function yearBars(list) {
  const by = {};
  list.forEach((f) => { const y = f.flight_date.slice(0, 4); by[y] = by[y] || { n: 0, mi: 0 }; by[y].n++; by[y].mi += miles(f); });
  const years = Object.keys(by).sort();
  if (!years.length) return '<div class="empty">No flights yet.</div>';
  const w = 330, h = 170, max = Math.max(...years.map((y) => by[y].n));
  const bw = Math.min(46, (w - 20) / years.length - 10);
  const step = (w - 20) / years.length;
  const bars = years.map((y, i) => {
    const bh = (by[y].n / max) * (h - 60), x = 10 + i * step + (step - bw) / 2, yTop = h - 24 - bh;
    return `<rect x="${x}" y="${yTop}" width="${bw}" height="${bh}" rx="6" fill="var(--accent)"><animate attributeName="height" from="0" to="${bh}" dur=".7s" fill="freeze"/><animate attributeName="y" from="${h - 24}" to="${yTop}" dur=".7s" fill="freeze"/></rect>
      <text x="${x + bw / 2}" y="${yTop - 18}" text-anchor="middle" fill="#F4F1EA" font-size="13" font-weight="700">${by[y].n}</text>
      <text x="${x + bw / 2}" y="${yTop - 6}" text-anchor="middle" fill="#8FA3C0" font-size="9">${(by[y].mi / 1000).toFixed(1)}k mi</text>
      <text x="${x + bw / 2}" y="${h - 8}" text-anchor="middle" fill="#8FA3C0" font-size="11" font-family="ui-monospace,Menlo,monospace">${y}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Flights per year">${bars}</svg>`;
}

// ───────────────────────── shared pieces ─────────────────────────
const unseen = () => S.notes.filter((n) => n.created_at > (localStorage.getItem(SEEN_KEY) || '')).length;

function header() {
  return `<header class="top">
    <div class="brand">${I.logo()}<div><div class="wordmark">AIR NEM</div><div class="brand-sub">FAMILY FLEET</div></div></div>
    <div class="top-actions">
      <button class="icon-btn" data-act="bell" aria-label="Notifications${unseen() ? `, ${unseen()} new` : ''}">${I.bell}${unseen() ? `<span class="badge">${unseen() > 9 ? '9+' : unseen()}</span>` : ''}</button>
      <button class="icon-btn" data-act="crew" aria-label="Crew and settings">${I.crew}</button>
      ${isEditor() ? `<button class="icon-btn" data-act="new-flight" aria-label="Log a flight">${I.plus}</button>` : ''}
    </div>
  </header>`;
}

function tabbar() {
  const t = (id, label, icon) => `<button class="tab" data-tab="${id}" ${S.tab === id ? 'aria-current="page"' : ''}>${icon}${label}</button>`;
  return `<nav class="tabbar" aria-label="Main"><div class="tabbar-in">${t('home', 'Home', I.home)}${t('map', 'Map', I.map)}${t('log', 'Logbook', I.log)}${t('stats', 'Stats', I.stats)}</div></nav>`;
}

function kidChips() {
  if (S.kids.length < 2) return '';
  const c = (id, label) => `<button class="fchip" data-act="filter" data-kid="${id}" aria-pressed="${S.filterKid === id}">${esc(label)}</button>`;
  return `<div class="chips">${c('all', 'Everyone')}${S.kids.map((k) => c(k.id, k.name)).join('')}</div>`;
}

function boardingPass(f, { chip = '' } = {}) {
  const a = apt(f.origin), b = apt(f.destination);
  const crew = (f.kid_ids || []).map(kidById).filter(Boolean).map((k) => k.name).join(' + ') || '—';
  return `<button class="pass" data-act="open-flight" data-id="${f.id}" aria-label="Flight ${esc(f.origin)} to ${esc(f.destination)}">
    <div class="pass-main">
      <div class="pass-top"><span class="mono">${esc([f.airline, f.flight_number].filter(Boolean).join(' ') || 'AIR NEM')} · BOARDING PASS</span>${chip ? `<span class="chip">${esc(chip)}</span>` : ''}</div>
      <div class="pass-route">
        <div><div class="code">${esc(f.origin)}</div><div class="city">${esc(a?.city || '')}</div></div>
        <svg width="70" height="24" viewBox="0 0 80 24" aria-hidden="true"><path d="M4 18 Q40 -4 76 18" stroke="#0B1B33" stroke-width="1.5" stroke-dasharray="3 4" fill="none"/><path d="M36 6 l8 2 -8 2z" fill="#0B1B33"/></svg>
        <div style="text-align:right"><div class="code">${esc(f.destination)}</div><div class="city">${esc(b?.city || '')}</div></div>
      </div>
      <div class="pass-meta">
        <div>DATE<b>${fmtDate(f.flight_date)}</b></div>
        <div>CREW<b>${esc(crew)}</b></div>
        <div>${f.seat ? 'SEAT' : 'MILES'}<b>${f.seat ? esc(f.seat) : fmtN(miles(f))}</b></div>
      </div>
    </div>
    <div class="stub"><span>FLIGHT #${flightNo(f)}</span></div>
  </button>`;
}

// ───────────────────────── screens ─────────────────────────
function renderHome() {
  const done = past();
  const mi = done.reduce((s, f) => s + miles(f), 0);
  const ports = new Set(done.flatMap((f) => [f.origin, f.destination]));
  const hrs = done.reduce((s, f) => s + minutes(f), 0) / 60;
  const laps = mi / EARTH_MI;
  const next = upcoming()[0];
  const lapPct = Math.min(100, (laps % 1 || (laps >= 1 ? 1 : 0)) * 100);
  const recent = S.photos.slice(0, 12);

  return `${header()}
  <section class="section" style="margin-top:12px">
    <div class="label">Lifetime miles${S.kids.length ? ' · the kids' : ''}</div>
    <div style="margin-top:4px"><span class="big">${fmtN(mi)}</span><span class="unit">mi</span></div>
    <div class="sub">That’s <span class="hl">${laps.toFixed(2)}×</span> around the Earth${laps >= 1 ? ` — lap ${Math.floor(laps) + 1} in progress` : ''}</div>
    <div class="bar"><i style="width:${lapPct}%"></i></div>
    <div class="tiles">
      <div class="tile"><b>${done.length}</b><span>flights</span></div>
      <div class="tile"><b>${ports.size}</b><span>airports</span></div>
      <div class="tile"><b>${Math.round(hrs)}h</b><span>in the air</span></div>
    </div>
  </section>

  <section class="section">
    <div class="label" style="margin-bottom:8px">Next departure</div>
    ${next ? boardingPass(next, { chip: daysUntil(next.flight_date) === 1 ? 'TOMORROW' : `IN ${daysUntil(next.flight_date)} DAYS` })
      : `<div class="empty">No trips on the board.${isEditor() ? ' Tap + to add an upcoming flight.' : ''}</div>`}
  </section>

  <section class="section">
    <div class="section-head"><span class="label">Route map</span><button class="link-btn" data-tab="map">Open map →</button></div>
    <div class="map">${mapSVG(done)}${legend()}</div>
  </section>

  <section class="section">
    <div class="label" style="margin-bottom:8px">Frequent flyers</div>
    ${S.kids.length ? `<div class="kids">${S.kids.map((k) => {
      const n = past(forKid(S.flights, k.id)).length, t = tierFor(n);
      return `<div class="kid">
        <div class="kid-head"><div class="avatar" style="background:${esc(k.color)}">${esc(k.name[0] || '?')}</div>
          <div style="min-width:0"><div class="kid-name">${esc(k.name)}</div><div class="kid-tier" style="color:${esc(k.color)}">${t.name}</div></div></div>
        <div class="kid-n">${n} <small>flight${n === 1 ? '' : 's'}</small></div>
        <div class="mini-bar"><i style="width:${Math.round(t.pct * 100)}%;background:${esc(k.color)}"></i></div>
        <div class="kid-next">${t.next ? `${t.toGo} to ${t.next.name.split(' ')[0]}` : 'Top tier!'}</div>
      </div>`;
    }).join('')}</div>` : `<div class="empty">Add the boys in <button class="link-btn" data-act="crew">Crew</button> to start their frequent-flyer cards.</div>`}
  </section>

  ${recent.length ? `<section class="section">
    <div class="label" style="margin-bottom:8px">Recent photos</div>
    <div class="strip">${recent.map((p) => `<button data-act="open-flight" data-id="${p.flight_id}" aria-label="Open flight">${img(p.thumb_path)}</button>`).join('')}</div>
  </section>` : ''}`;
}

function renderMap() {
  const list = past(forKid(S.flights, S.filterKid));
  const counts = {};
  list.forEach((f) => [f.origin, f.destination].forEach((c) => { counts[c] = (counts[c] || 0) + 1; }));
  const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const max = ranked[0]?.[1] || 1;
  return `${header()}
  ${kidChips()}
  <section class="section" style="margin-top:14px">
    <div class="map leaf"><div id="route-map">${mapSVG(list, { w: 350, h: 400, kid: S.filterKid })}</div>${legend(S.filterKid)}</div>
    <div class="map-hint">Pinch to zoom · tap a route or airport to see its flights</div>
  </section>
  <section class="section">
    <div class="label" style="margin-bottom:10px">Airports visited · ${ranked.length}</div>
    ${ranked.length ? `<div class="rank">${ranked.map(([c, n]) => `<div class="rank-row"><b>${esc(c)}</b><div><div class="t"><i style="width:${n / max * 100}%"></i></div><small style="color:var(--mute);font-size:11px">${esc(apt(c)?.city || '')}${c === HOME_AIRPORT ? ' · home' : ''}</small></div><span>${n}×</span></div>`).join('')}</div>`
      : '<div class="empty">No flights yet.</div>'}
  </section>`;
}

function renderLog() {
  const soon = upcoming();
  const done = past().sort((a, b) => b.flight_date.localeCompare(a.flight_date));
  const byYear = {};
  done.forEach((f) => { (byYear[f.flight_date.slice(0, 4)] ||= []).push(f); });
  const firstPhoto = (id) => S.photos.find((p) => p.flight_id === id);
  const item = (f, future = false) => {
    const ph = firstPhoto(f.id);
    return `<button class="log-item ${future ? 'future' : ''}" data-act="open-flight" data-id="${f.id}">
      <div class="thumb">${ph ? img(ph.thumb_path) : I.cam}</div>
      <div style="min-width:0"><div class="log-route">${esc(f.origin)} → ${esc(f.destination)}</div>
        <div class="log-meta">${fmtDate(f.flight_date)} · ${fmtN(miles(f))} mi${f.airline ? ' · ' + esc(f.airline) : ''}</div></div>
      <div class="dots">${(f.kid_ids || []).map(kidById).filter(Boolean).map((k) => `<i style="background:${esc(k.color)}" title="${esc(k.name)}"></i>`).join('')}</div>
    </button>`;
  };
  return `${header()}
  ${soon.length ? `<div class="year">Upcoming <small>${soon.length}</small></div><div class="log">${soon.map((f) => item(f, true)).join('')}</div>` : ''}
  ${Object.keys(byYear).sort().reverse().map((y) => `<div class="year">${y} <small>${byYear[y].length} flights · ${fmtN(byYear[y].reduce((s, f) => s + miles(f), 0))} mi</small></div>
    <div class="log">${byYear[y].map((f) => item(f)).join('')}</div>`).join('')}
  ${!S.flights.length ? `<div class="empty" style="margin-top:20px">The logbook is empty.${isEditor() ? ' Tap + to log the first flight.' : ''}</div>` : ''}`;
}

function renderStats() {
  const list = past(forKid(S.flights, S.filterKid));
  const tally = (fn) => { const m = {}; list.forEach((f) => { const v = fn(f); if (v) m[v] = (m[v] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 5); };
  const rank = (rows, col = 52) => { const max = rows[0]?.[1] || 1; return rows.length ? `<div class="rank">${rows.map(([k, n]) => `<div class="rank-row" style="grid-template-columns:${col}px 1fr 36px"><b style="font-size:14px;overflow:hidden;text-overflow:ellipsis">${esc(k)}</b><div class="t"><i style="width:${n / max * 100}%"></i></div><span>${n}</span></div>`).join('')}</div>` : '<div class="empty">Nothing yet.</div>'; };
  const withMi = list.map((f) => ({ f, mi: miles(f) })).filter((x) => x.mi > 0).sort((a, b) => b.mi - a.mi);
  const longest = withMi[0], shortest = withMi[withMi.length - 1];
  const home = apt(HOME_AIRPORT);
  const furthest = [...new Set(list.map((f) => f.destination))].map(apt).filter(Boolean)
    .map((a) => ({ a, mi: miles({ origin: HOME_AIRPORT, destination: a.code }) })).sort((a, b) => b.mi - a.mi)[0];
  const first = [...list].sort((a, b) => a.flight_date.localeCompare(b.flight_date))[0];
  const kid = S.filterKid !== 'all' ? kidById(S.filterKid) : null;
  let firstAge = '';
  if (kid?.birthdate && first) {
    const months = Math.round((asDate(first.flight_date) - asDate(kid.birthdate)) / (30.44 * 864e5));
    firstAge = months < 24 ? `${months} months old` : `${(months / 12).toFixed(1)} years old`;
  }
  const totalMi = list.reduce((s, f) => s + miles(f), 0);
  const fact = (b, s) => `<div class="fact"><b>${b}</b><span>${s}</span></div>`;
  return `${header()}
  ${kidChips()}
  <section class="section" style="margin-top:14px">
    <div class="label" style="margin-bottom:8px">Flights per year</div>
    <div class="chart">${yearBars(list)}</div>
  </section>
  <section class="section">
    <div class="label" style="margin-bottom:8px">Records</div>
    <div class="facts">
      ${fact(longest ? `${esc(longest.f.origin)}→${esc(longest.f.destination)}` : '—', `longest flight${longest ? ` · ${fmtN(longest.mi)} mi` : ''}`)}
      ${fact(furthest && furthest.mi > 0 ? esc(furthest.a.code) : '—', `furthest from ${esc(home?.code || 'home')}${furthest && furthest.mi > 0 ? ` · ${fmtN(furthest.mi)} mi` : ''}`)}
      ${fact(list.length ? fmtN(totalMi / list.length) : '—', 'avg miles per flight')}
      ${fact(shortest && withMi.length > 1 ? `${esc(shortest.f.origin)}→${esc(shortest.f.destination)}` : '—', 'shortest hop')}
      ${fact(first ? fmtDate(first.flight_date, { month: 'short', year: 'numeric' }) : '—', firstAge ? `first flight · ${firstAge}` : 'first flight')}
      ${fact(fmtN(list.reduce((s, f) => s + minutes(f), 0) / 60), 'hours in the air (est.)')}
    </div>
  </section>
  <section class="section"><div class="label" style="margin-bottom:10px">Top airports</div>${rank(tally((f) => f.destination))}</section>
  <section class="section"><div class="label" style="margin-bottom:10px">Top airlines</div>${rank(tally((f) => f.airline), 104)}</section>`;
}

function render() {
  if (!['home', 'map', 'log', 'stats'].includes(S.tab)) S.tab = 'home';
  const view = { home: renderHome, map: renderMap, log: renderLog, stats: renderStats }[S.tab]();
  if (LMAP) {
    // re-drawing the Map tab (new data, same filter) keeps where you'd zoomed to
    S.mapView = S.tab === 'map' ? { center: LMAP.getCenter(), zoom: LMAP.getZoom(), kid: LMAP.kid } : null;
    LMAP.remove(); LMAP = null;
  }
  $app.innerHTML = view + tabbar();
  hydrateImages($app);
  if (S.tab === 'map') mountRouteMap();
}

// ───────────────────────── sheets ─────────────────────────
function openSheet(html) {
  $sheet.innerHTML = `<div class="scrim" data-act="close-sheet"></div><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
  document.body.style.overflow = 'hidden';
  hydrateImages($sheet);
}
function closeSheet() { $sheet.innerHTML = ''; document.body.style.overflow = ''; }

function flightSheet(id) {
  const f = S.flights.find((x) => x.id === id); if (!f) return;
  const photos = S.photos.filter((p) => p.flight_id === id);
  const mi = miles(f), m = minutes(f);
  openSheet(`<h2>${esc(f.origin)} → ${esc(f.destination)} <button class="icon-btn" data-act="close-sheet" aria-label="Close">${I.close}</button></h2>
    ${boardingPass(f, { chip: f.flight_date > todayStr() ? 'UPCOMING' : fmtDate(f.flight_date, { year: 'numeric' }) })}
    <div class="facts" style="margin-top:12px">
      <div class="fact"><b>${fmtN(mi)}</b><span>miles</span></div>
      <div class="fact"><b>${Math.floor(m / 60)}h ${m % 60}m</b><span>${f.duration_min ? 'flight time' : 'flight time (est.)'}</span></div>
    </div>
    ${f.notes ? `<p style="color:var(--ink2);line-height:1.5;margin:14px 0 0;white-space:pre-wrap">${esc(f.notes)}</p>` : ''}
    <div class="section-head" style="margin-top:20px"><span class="label">Photos · ${photos.length}</span>
      ${isEditor() ? `<label class="link-btn" style="cursor:pointer">+ Add photos<input class="sr" type="file" accept="image/*" multiple data-act="add-photos" data-id="${f.id}"></label>` : ''}</div>
    ${photos.length ? `<div class="grid-photos">${photos.map((p) => `<button data-act="view-photo" data-pid="${p.id}" aria-label="View photo">${img(p.thumb_path)}</button>`).join('')}</div>` : '<div class="empty">No photos yet.</div>'}
    ${isEditor() ? `<div class="btns" style="margin-top:20px"><button class="btn ghost" data-act="edit-flight" data-id="${f.id}">Edit flight</button><button class="btn danger" data-act="delete-flight" data-id="${f.id}">Delete flight</button></div>` : ''}`);
}

function flightForm(f = null, pre = null) {
  const v = f || { flight_date: todayStr(), origin: HOME_AIRPORT, destination: '', kid_ids: S.kids.map((k) => k.id), ...(pre || {}) };
  const codes = [...new Set([...Object.keys(AIRPORTS), ...S.airports.map((a) => a.code)])].sort();
  openSheet(`<h2>${f ? 'Edit flight' : pre ? 'Confirm flight' : 'Log a flight'} <button type="button" class="icon-btn" data-act="close-sheet" aria-label="Close">${I.close}</button></h2>
  ${pre ? '<p style="color:var(--ink2);font-size:14px;margin:-6px 0 14px">Found in your email. Check the details and pick who flew, then save.</p>' : ''}
  <form data-form="flight" data-id="${f?.id || ''}" autocomplete="off">
    <datalist id="codes">${codes.map((c) => `<option value="${c}">${esc(apt(c)?.city || '')}</option>`).join('')}</datalist>
    <div class="field"><label for="ff-date">Date</label><input id="ff-date" class="input" type="date" name="flight_date" required value="${esc(v.flight_date)}"></div>
    <div class="row2">
      <div class="field"><label for="ff-o">From</label><input id="ff-o" class="input" name="origin" list="codes" required maxlength="4" style="text-transform:uppercase" value="${esc(v.origin)}"></div>
      <div class="field"><label for="ff-d">To</label><input id="ff-d" class="input" name="destination" list="codes" required maxlength="4" style="text-transform:uppercase" placeholder="e.g. LAX" value="${esc(v.destination)}"></div>
    </div>
    <div class="row2">
      <div class="field"><label for="ff-al">Airline</label><input id="ff-al" class="input" name="airline" placeholder="United" value="${esc(v.airline || '')}"></div>
      <div class="field"><label for="ff-fn">Flight #</label><input id="ff-fn" class="input" name="flight_number" placeholder="UA 1234" value="${esc(v.flight_number || '')}"></div>
    </div>
    <div class="row2">
      <div class="field"><label for="ff-seat">Seat</label><input id="ff-seat" class="input" name="seat" placeholder="Lap · 14C" value="${esc(v.seat || '')}"></div>
      <div class="field"><label for="ff-dur">Flight time (min)</label><input id="ff-dur" class="input" name="duration_min" type="number" inputmode="numeric" min="1" placeholder="auto" value="${esc(v.duration_min || '')}"></div>
    </div>
    ${S.kids.length ? `<div class="field"><span class="lab">Who flew — pick one or both</span><div class="check-row">${S.kids.map((k) => `<label><input type="checkbox" name="kid" value="${k.id}" ${(v.kid_ids || []).includes(k.id) ? 'checked' : ''}><span style="color:${esc(k.color)}">●</span>${esc(k.name)}</label>`).join('')}</div></div>` : ''}
    <div class="field"><label for="ff-notes">Notes</label><textarea id="ff-notes" class="input" name="notes" rows="3" placeholder="Slept the whole way, waved at the pilot…">${esc(v.notes || '')}</textarea></div>
    ${!f ? `<div class="field"><label for="ff-ph">Photos</label><input id="ff-ph" class="input" type="file" name="photos" accept="image/*" multiple></div>` : ''}
    <div class="btns"><button class="btn" type="submit">${f ? 'Save changes' : 'Add to logbook'}</button></div>
  </form>`);
}

function crewSheet() {
  const me = S.session?.user?.email || '';
  const owner = S.role === 'owner', ed = isEditor();
  openSheet(`<h2>Crew <button class="icon-btn" data-act="close-sheet" aria-label="Close">${I.close}</button></h2>
  <div class="label" style="margin-bottom:8px">The boys</div>
  <div class="list">${S.kids.map((k) => `<div class="list-row"><div class="avatar" style="background:${esc(k.color)}">${esc(k.name[0] || '?')}</div>
    <div class="grow">${esc(k.name)}<small>${k.birthdate ? 'Born ' + fmtDate(k.birthdate, { month: 'short', year: 'numeric' }) : ''}</small></div>
    ${ed ? `<button class="x-btn" data-act="del-kid" data-id="${k.id}" aria-label="Remove ${esc(k.name)}">${I.close}</button>` : ''}</div>`).join('') || '<div class="empty">No one yet.</div>'}</div>
  ${ed ? `<form data-form="kid" style="margin-top:10px">
    <div class="row2"><div class="field"><label for="k-n">Name</label><input id="k-n" class="input" name="name" required></div>
      <div class="field"><label for="k-b">Birthday (optional)</label><input id="k-b" class="input" type="date" name="birthdate"></div></div>
    <div class="field"><span class="lab">Color</span><div class="check-row">${KID_COLORS.map((c, i) => `<label><input type="radio" name="color" value="${c}" ${i === S.kids.length % KID_COLORS.length ? 'checked' : ''}><span style="color:${c};font-size:20px">●</span></label>`).join('')}</div></div>
    <button class="btn ghost" type="submit">Add flyer</button></form>` : ''}

  <div class="label" style="margin:24px 0 8px">Family access</div>
  <div class="list">${S.members.map((m) => `<div class="list-row"><div class="grow">${esc(m.name || m.email)}<small>${m.name ? esc(m.email) + ' · ' : ''}${esc(m.role)}${m.email === me ? ' · you' : ''}</small></div>
    ${owner ? `<button class="link-btn" data-act="name-member" data-email="${esc(m.email)}">Name</button>` : ''}
    ${owner && m.email !== me ? `<button class="x-btn" data-act="del-member" data-email="${esc(m.email)}" aria-label="Remove ${esc(m.email)}">${I.close}</button>` : ''}</div>`).join('')}</div>
  ${owner ? `<form data-form="member" style="margin-top:10px">
    <div class="field"><label for="m-n">Name</label><input id="m-n" class="input" name="name" placeholder="Ari"></div>
    <div class="field"><label for="m-e">Invite by email</label><input id="m-e" class="input" type="email" name="email" required autocapitalize="none" placeholder="grandma@example.com"></div>
    <div class="field"><label for="m-r">Access</label><select id="m-r" class="input" name="role"><option value="viewer">Viewer — can look</option><option value="editor">Editor — can add flights &amp; photos</option></select></div>
    <button class="btn ghost" type="submit">Invite</button>
    <p style="font-size:12px;color:var(--mute);margin:8px 0 0">Then send them the app link. They sign in with this email.</p></form>` : ''}

  <div class="label" style="margin:24px 0 8px">Extra airports</div>
  <div class="list">${S.airports.map((a) => `<div class="list-row"><div class="grow"><b>${esc(a.code)}</b> ${esc(a.city || '')}<small>${a.lat.toFixed(3)}, ${a.lon.toFixed(3)}</small></div>
    ${ed ? `<button class="x-btn" data-act="del-airport" data-code="${esc(a.code)}" aria-label="Remove ${esc(a.code)}">${I.close}</button>` : ''}</div>`).join('') || '<p style="font-size:13px;color:var(--mute);margin:0">Over 130 airports are built in. Add any others here.</p>'}</div>
  ${ed ? `<form data-form="airport" style="margin-top:10px">
    <div class="row2"><div class="field"><label for="a-c">Code</label><input id="a-c" class="input" name="code" required maxlength="4" style="text-transform:uppercase"></div>
      <div class="field"><label for="a-city">City</label><input id="a-city" class="input" name="city" required></div></div>
    <div class="row2"><div class="field"><label for="a-lat">Latitude</label><input id="a-lat" class="input" name="lat" type="number" step="any" required></div>
      <div class="field"><label for="a-lon">Longitude</label><input id="a-lon" class="input" name="lon" type="number" step="any" required></div></div>
    <button class="btn ghost" type="submit">Add airport</button></form>` : ''}

  <div class="btns" style="margin-top:28px">
    ${ed ? '<label class="btn ghost" style="text-align:center;cursor:pointer">Import from Flightradar24 (CSV)<input class="sr" type="file" accept=".csv,text/csv" data-act="import-file"></label>' : ''}
    <button class="btn ghost" data-act="refresh">Refresh data</button>
    <button class="btn danger" data-act="sign-out">Sign out ${esc(me)}</button>
  </div>
  <p style="text-align:center;font-size:11px;color:var(--mute);margin-top:14px">Air Nem v${VERSION}</p>`);
}

function photoViewer(pid) {
  const p = S.photos.find((x) => x.id === pid); if (!p) return;
  const el = document.createElement('div');
  el.className = 'viewer';
  el.innerHTML = `${img(p.path, 'Flight photo')}<button class="icon-btn" aria-label="Close photo">${I.close}</button>
    ${isEditor() ? '<button class="btn danger del">Delete photo</button>' : ''}`;
  el.querySelector('.icon-btn').onclick = () => el.remove();
  const del = el.querySelector('.del');
  if (del) del.onclick = async () => {
    if (!confirm('Delete this photo?')) return;
    await sb.storage.from(BUCKET).remove([p.path, p.thumb_path]);
    const { error } = await sb.from('photos').delete().eq('id', p.id);
    if (error) return toast(error.message);
    S.photos = S.photos.filter((x) => x.id !== p.id); saveCache(); el.remove(); flightSheet(p.flight_id); render();
  };
  document.body.appendChild(el);
  hydrateImages(el);
}

// ───────────────────────── photos: shrink on the phone, then upload ─────────────────────────
async function loadBitmap(file) {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch {
    const url = URL.createObjectURL(file);
    try { const im = new Image(); im.src = url; await im.decode(); return im; } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
}
async function shrink(src, max, q) {
  const w0 = src.width, h0 = src.height, s = Math.min(1, max / Math.max(w0, h0));
  const c = document.createElement('canvas'); c.width = Math.round(w0 * s); c.height = Math.round(h0 * s);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', q));
}
async function uploadPhotos(flightId, files) {
  files = [...files].filter((f) => f.type.startsWith('image/') || /\.(heic|jpe?g|png|webp)$/i.test(f.name));
  let ok = 0;
  for (const [i, file] of files.entries()) {
    toast(`Uploading photo ${i + 1} of ${files.length}…`, 60000);
    try {
      const bmp = await loadBitmap(file);
      const [full, thumb] = await Promise.all([shrink(bmp, 1600, 0.82), shrink(bmp, 400, 0.72)]);
      const id = uuid(), path = `${flightId}/${id}.jpg`, thumb_path = `${flightId}/${id}_t.jpg`;
      const up = await Promise.all([
        sb.storage.from(BUCKET).upload(path, full, { contentType: 'image/jpeg', cacheControl: '31536000' }),
        sb.storage.from(BUCKET).upload(thumb_path, thumb, { contentType: 'image/jpeg', cacheControl: '31536000' }),
      ]);
      const upErr = up.find((r) => r.error); if (upErr) throw upErr.error;
      const { data, error } = await sb.from('photos').insert({ flight_id: flightId, path, thumb_path }).select().single();
      if (error) throw error;
      S.photos.unshift(data); ok++;
    } catch (e) { console.error(e); toast('A photo failed: ' + (e.message || e)); }
  }
  saveCache();
  toast(ok ? `${ok} photo${ok === 1 ? '' : 's'} added` : 'No photos uploaded');
}

// ───────────────────────── links: #flight=<id> and #new?from=…&to=… ─────────────────────────
// A pre-filled link (e.g. from the daily email check) opens the form ready to confirm:
//   #new?date=2026-12-25&from=DEN&to=SEA&airline=Alaska&flight=AS%20123&seat=14C&min=161&kids=all
function handleHash() {
  const h = location.hash.slice(1);
  if (!h.startsWith('new') && !h.startsWith('flight=')) return false;
  history.replaceState(null, '', '#' + S.tab);
  if (h.startsWith('flight=')) { flightSheet(h.slice(7)); return true; }
  if (!isEditor()) { toast('Only editors can add flights'); return true; }
  const q = new URLSearchParams(h.split('?')[1] || '');
  const kidsQ = (q.get('kids') || 'all').toLowerCase();
  const pre = {
    flight_date: q.get('date') || todayStr(),
    origin: (q.get('from') || HOME_AIRPORT).toUpperCase(),
    destination: (q.get('to') || '').toUpperCase(),
    airline: q.get('airline') || '', flight_number: q.get('flight') || '',
    seat: q.get('seat') || '', duration_min: q.get('min') ? parseInt(q.get('min'), 10) : null,
    notes: q.get('notes') || '',
    kid_ids: kidsQ === 'all' ? S.kids.map((k) => k.id) : S.kids.filter((k) => kidsQ.split(',').includes(k.name.toLowerCase())).map((k) => k.id),
  };
  const dup = S.flights.find((f) => f.flight_date === pre.flight_date && f.origin === pre.origin && f.destination === pre.destination);
  if (dup) { toast('Already in the logbook'); flightSheet(dup.id); return true; }
  flightForm(null, pre);
  return true;
}

// ───────────────────────── bell + push notifications ─────────────────────────
const pushReady = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && VAPID_PUBLIC_KEY;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;

async function pushState() {
  if (!pushReady()) return standalone() ? 'unsupported' : 'install';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.ready;
  return (await reg.pushManager.getSubscription()) ? 'on' : 'off';
}

async function bellSheet() {
  const lastSeen = localStorage.getItem(SEEN_KEY) || '';
  localStorage.setItem(SEEN_KEY, new Date().toISOString());
  const st = await pushState();
  const ago = (t) => { const m = (Date.now() - new Date(t)) / 6e4; return m < 60 ? `${Math.max(1, Math.round(m))}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : fmtDate(t.slice(0, 10)); };
  const msg = {
    on: '<div class="list-row"><div class="grow">iPhone notifications are on<small>New flights, photos, trip reminders</small></div><span style="color:var(--accent)">●</span></div>',
    off: '<button class="btn" data-act="push-on">Turn on iPhone notifications</button>',
    install: '<div class="empty">To get notifications, open Air Nem from your Home Screen (Safari → Share → Add to Home Screen).</div>',
    denied: '<div class="empty">Notifications are blocked. Turn them on in iPhone Settings → Notifications → Air Nem.</div>',
    unsupported: '<div class="empty">This device doesn’t support notifications (iPhone needs iOS 16.4 or later).</div>',
  }[st];
  openSheet(`<h2>Notifications <button class="icon-btn" data-act="close-sheet" aria-label="Close">${I.close}</button></h2>
    ${msg}
    <div class="list" style="margin-top:16px">${S.notes.map((n) => `<button class="list-row" style="border:0;text-align:left;width:100%" ${n.url ? `data-act="open-note" data-url="${esc(n.url)}"` : ''}>
      <div class="grow"><b style="font-size:14px">${esc(n.title)}</b>${n.created_at > lastSeen ? ' <span style="color:var(--accent)">●</span>' : ''}<small>${esc(n.body || '')}</small></div>
      <small style="white-space:nowrap">${ago(n.created_at)}</small></button>`).join('') || '<div class="empty">Nothing yet. New flights, photos and trip reminders will show up here.</div>'}</div>`);
  render();
}

function b64ToBytes(b64) {
  const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - b64.length % 4) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

async function enablePush() {
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { toast('Notifications not allowed'); return bellSheet(); }
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) ||
      await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID_PUBLIC_KEY) });
    const j = sub.toJSON();
    const { error } = await sb.from('push_subscriptions').upsert({ endpoint: j.endpoint, email: S.session.user.email.toLowerCase(), p256dh: j.keys.p256dh, auth: j.keys.auth });
    if (error) throw error;
    toast('Notifications on 🔔');
  } catch (e) { toast('Could not turn on: ' + (e.message || e), 4000); }
  bellSheet();
}

// ───────────────────────── Flightradar24 import ─────────────────────────
// myFlightradar24 → Settings → Export → Download CSV
function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
// "Denver / Denver International (DEN/KDEN)" → DEN ; "United Airlines (UA/UAL)" → United Airlines
const iata = (v) => { v = (v || '').trim(); const m = v.match(/\(([A-Z0-9]{3})\/[A-Z0-9]{3,4}\)/) || v.match(/\(([A-Z0-9]{3})\)/); return m ? m[1] : (/^[A-Za-z]{3}$/.test(v) ? v.toUpperCase() : ''); };
const cleanName = (v) => (v || '').replace(/\s*\(.*?\)\s*$/, '').trim();
const toMin = (v) => { const m = (v || '').match(/^(\d+):(\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
let importRows = [];

function importPreview(text) {
  const rows = parseCSV(text.replace(/^﻿/, ''));
  if (rows.length < 2) return toast('That file looks empty');
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (...names) => head.findIndex((h) => names.includes(h));
  const iDate = col('date'), iFn = col('flight number', 'flight'), iFrom = col('from'), iTo = col('to'),
    iAl = col('airline'), iDur = col('duration'), iSeat = col('seat number', 'seat'), iNote = col('note', 'notes');
  if (iDate < 0 || iFrom < 0 || iTo < 0) return toast('Not a Flightradar24 CSV (needs Date, From, To columns)', 4000);
  importRows = rows.slice(1).map((r) => ({
    flight_date: (r[iDate] || '').trim().slice(0, 10),
    origin: iata(r[iFrom]), destination: iata(r[iTo]),
    airline: cleanName(r[iAl]) || null, flight_number: (r[iFn] || '').trim() || null,
    seat: iSeat >= 0 ? (r[iSeat] || '').trim() || null : null,
    duration_min: iDur >= 0 ? toMin(r[iDur]) : null,
    notes: iNote >= 0 ? (r[iNote] || '').trim() || null : null,
  })).filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.flight_date) && r.origin && r.destination)
    .sort((a, b) => b.flight_date.localeCompare(a.flight_date));
  const isDup = (r) => S.flights.some((f) => f.flight_date === r.flight_date && f.origin === r.origin && f.destination === r.destination);
  const unknown = [...new Set(importRows.flatMap((r) => [r.origin, r.destination]).filter((c) => !apt(c)))];
  const dups = importRows.filter(isDup).length;
  openSheet(`<h2>Import flights <button class="icon-btn" data-act="close-sheet" aria-label="Close">${I.close}</button></h2>
  <form data-form="import">
    <p style="color:var(--ink2);font-size:14px;margin:0 0 12px">Found <b>${importRows.length}</b> flights${dups ? ` · ${dups} already in Air Nem (unchecked)` : ''}. Uncheck any the boys weren’t on.</p>
    ${unknown.length ? `<p style="color:var(--accent);font-size:13px;margin:0 0 12px">Not in the airport list yet: ${unknown.map(esc).join(', ')}. They’ll import, then add them in Crew → Extra airports to put them on the map.</p>` : ''}
    ${S.kids.length ? `<div class="field"><span class="lab">Who flew on these — pick one or both</span><div class="check-row">${S.kids.map((k) => `<label><input type="checkbox" name="kid" value="${k.id}" checked><span style="color:${esc(k.color)}">●</span>${esc(k.name)}</label>`).join('')}</div>
      <small style="color:var(--mute);font-size:12px">You can change who flew on any single flight later.</small></div>` : ''}
    <div class="list" style="margin:12px 0">${importRows.map((r, i) => `<label class="list-row"><input type="checkbox" name="row" value="${i}" ${isDup(r) ? '' : 'checked'} style="width:20px;height:20px">
      <div class="grow"><b>${esc(r.origin)} → ${esc(r.destination)}</b><small>${fmtDate(r.flight_date, { month: 'short', day: 'numeric', year: 'numeric' })}${r.airline ? ' · ' + esc(r.airline) : ''}${r.flight_number ? ' ' + esc(r.flight_number) : ''}${isDup(r) ? ' · already added' : ''}</small></div></label>`).join('')}</div>
    <div class="btns" style="position:sticky;bottom:0;background:var(--bg);padding-top:8px"><button class="btn" type="submit">Import selected</button></div>
  </form>`);
}

// ───────────────────────── actions ─────────────────────────
async function onAction(act, el) {
  switch (act) {
    case 'close-sheet': return closeSheet();
    case 'crew': return crewSheet();
    case 'new-flight': return flightForm();
    case 'open-flight': return flightSheet(el.dataset.id);
    case 'edit-flight': return flightForm(S.flights.find((f) => f.id === el.dataset.id));
    case 'view-photo': return photoViewer(el.dataset.pid);
    case 'filter': S.filterKid = el.dataset.kid; return render();
    case 'refresh': closeSheet(); toast('Refreshing…'); return refresh();
    case 'bell': return bellSheet();
    case 'push-on': return enablePush();
    case 'open-note': { closeSheet(); location.hash = el.dataset.url; return; }
    case 'name-member': {
      const m = S.members.find((x) => x.email === el.dataset.email);
      const name = prompt(`Display name for ${m.email}`, m.name || ''); if (name === null) return;
      const { error } = await sb.from('members').update({ name: name.trim() || null }).eq('email', m.email);
      if (error) return toast(error.message);
      m.name = name.trim() || null; saveCache(); return crewSheet();
    }
    case 'sign-out':
      if (!confirm('Sign out of Air Nem on this phone?')) return;
      await sb.auth.signOut(); localStorage.removeItem(CACHE_KEY); localStorage.removeItem(URL_KEY); location.reload(); return;
    case 'delete-flight': {
      if (!confirm('Delete this flight and its photos?')) return;
      const id = el.dataset.id, ph = S.photos.filter((p) => p.flight_id === id);
      if (ph.length) await sb.storage.from(BUCKET).remove(ph.flatMap((p) => [p.path, p.thumb_path]));
      const { error } = await sb.from('flights').delete().eq('id', id);
      if (error) return toast(error.message);
      S.flights = S.flights.filter((f) => f.id !== id); S.photos = S.photos.filter((p) => p.flight_id !== id);
      saveCache(); closeSheet(); render(); return toast('Flight deleted');
    }
    case 'del-kid': {
      const k = kidById(el.dataset.id);
      if (!confirm(`Remove ${k?.name}? Their flights stay in the logbook.`)) return;
      const { error } = await sb.from('kids').delete().eq('id', el.dataset.id);
      if (error) return toast(error.message);
      S.kids = S.kids.filter((x) => x.id !== el.dataset.id); saveCache(); render(); return crewSheet();
    }
    case 'del-member': {
      if (!confirm(`Remove access for ${el.dataset.email}?`)) return;
      const { error } = await sb.from('members').delete().eq('email', el.dataset.email);
      if (error) return toast(error.message);
      S.members = S.members.filter((m) => m.email !== el.dataset.email); saveCache(); return crewSheet();
    }
    case 'del-airport': {
      const { error } = await sb.from('airports').delete().eq('code', el.dataset.code);
      if (error) return toast(error.message);
      S.airports = S.airports.filter((a) => a.code !== el.dataset.code); saveCache(); return crewSheet();
    }
  }
}

async function onSubmit(kind, form) {
  const fd = new FormData(form);
  const btn = form.querySelector('[type=submit]'); if (btn) btn.disabled = true;
  try {
    if (kind === 'flight') {
      const row = {
        flight_date: fd.get('flight_date'),
        origin: String(fd.get('origin')).trim().toUpperCase(),
        destination: String(fd.get('destination')).trim().toUpperCase(),
        airline: String(fd.get('airline') || '').trim() || null,
        flight_number: String(fd.get('flight_number') || '').trim().toUpperCase() || null,
        seat: String(fd.get('seat') || '').trim() || null,
        duration_min: fd.get('duration_min') ? parseInt(fd.get('duration_min'), 10) : null,
        notes: String(fd.get('notes') || '').trim() || null,
        kid_ids: fd.getAll('kid'),
      };
      const unknown = [row.origin, row.destination].filter((c) => !apt(c));
      if (unknown.length) { toast(`Unknown airport ${unknown.join(', ')} — add it in Crew → Extra airports`, 4000); return; }
      const id = form.dataset.id;
      const q = id ? sb.from('flights').update(row).eq('id', id) : sb.from('flights').insert(row);
      const { data, error } = await q.select().single();
      if (error) throw error;
      S.flights = id ? S.flights.map((f) => (f.id === id ? data : f)) : [data, ...S.flights];
      saveCache();
      const files = form.querySelector('input[type=file]')?.files;
      closeSheet(); render();
      toast(id ? 'Saved' : 'Flight logged ✈︎');
      if (files?.length) { await uploadPhotos(data.id, files); render(); }
    }
    if (kind === 'import') {
      const picked = fd.getAll('row').map(Number), kidIds = fd.getAll('kid');
      const rows = picked.map((i) => ({ ...importRows[i], kid_ids: kidIds }));
      if (!rows.length) { toast('Nothing selected'); return; }
      const { data, error } = await sb.from('flights').insert(rows).select();
      if (error) throw error;
      S.flights = [...data, ...S.flights]; saveCache(); closeSheet(); render();
      toast(`Imported ${data.length} flight${data.length === 1 ? '' : 's'} ✈︎`, 3000);
    }
    if (kind === 'kid') {
      const { data, error } = await sb.from('kids').insert({
        name: String(fd.get('name')).trim(), color: fd.get('color') || KID_COLORS[0],
        birthdate: fd.get('birthdate') || null, sort: S.kids.length,
      }).select().single();
      if (error) throw error;
      S.kids.push(data); saveCache(); render(); crewSheet();
    }
    if (kind === 'member') {
      const email = String(fd.get('email')).trim().toLowerCase();
      const { data, error } = await sb.from('members').insert({ email, role: fd.get('role'), name: String(fd.get('name') || '').trim() || null }).select().single();
      if (error) throw error;
      S.members.push(data); saveCache(); crewSheet(); toast(`${email} can now sign in`);
    }
    if (kind === 'airport') {
      const { data, error } = await sb.from('airports').upsert({
        code: String(fd.get('code')).trim().toUpperCase(), city: String(fd.get('city')).trim(),
        lat: parseFloat(fd.get('lat')), lon: parseFloat(fd.get('lon')),
      }).select().single();
      if (error) throw error;
      S.airports = [...S.airports.filter((a) => a.code !== data.code), data]; saveCache(); crewSheet();
    }
  } catch (e) {
    toast(e.message || String(e), 4000);
  } finally { if (btn) btn.disabled = false; }
}

document.addEventListener('click', (e) => {
  const tab = e.target.closest('[data-tab]');
  if (tab) { S.tab = tab.dataset.tab; history.replaceState(null, '', '#' + S.tab); render(); scrollTo(0, 0); return; }
  const el = e.target.closest('[data-act]');
  if (el && el.tagName !== 'INPUT') { e.preventDefault(); onAction(el.dataset.act, el); }
});
document.addEventListener('change', async (e) => {
  const el = e.target;
  if (el.dataset?.act === 'import-file' && el.files.length) { importPreview(await el.files[0].text()); return; }
  if (el.dataset?.act === 'add-photos' && el.files.length) {
    const id = el.dataset.id; await uploadPhotos(id, el.files); flightSheet(id); render();
  }
});
document.addEventListener('submit', (e) => {
  const form = e.target.closest('[data-form]'); if (!form) return;
  e.preventDefault(); onSubmit(form.dataset.form, form);
});
window.addEventListener('hashchange', () => {
  if (!S.role) return;
  if (handleHash()) return;
  const t = location.hash.slice(1);
  if (t && t !== S.tab) { S.tab = t; render(); }
});
// Coming back to the app after a while? Pull fresh data quietly.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && S.role && Date.now() - (refresh.last || 0) > 60e3) { refresh.last = Date.now(); refresh(); }
});

// ───────────────────────── sign-in ─────────────────────────
// Email + password sign-in. No sign-in emails needed, so it works on Supabase's free
// plan without a custom email sender, and you stay signed in inside the Home Screen app.
function renderLogin(mode = 'in') {
  const first = mode === 'new';
  $app.innerHTML = `<div class="login">
    ${I.logo()}
    <h1>Air Nem</h1>
    <p>${first ? 'First time here? Use the email you were invited with and pick a password.' : 'The family flight log. Sign in to continue.'}</p>
    <form id="login-form" autocomplete="on">
      <div class="field"><label for="lg-e">Email</label><input id="lg-e" class="input" type="email" name="email" required autocapitalize="none" autocomplete="username"></div>
      <div class="field"><label for="lg-p">${first ? 'Choose a password (8+ characters)' : 'Password'}</label><input id="lg-p" class="input" type="password" name="password" required minlength="${first ? 8 : 1}" autocomplete="${first ? 'new-password' : 'current-password'}"></div>
      <button class="btn" type="submit">${first ? 'Create account' : 'Sign in'}</button>
      <button class="btn ghost" type="button" id="lg-switch" style="margin-top:10px">${first ? 'I already have a password' : 'First time? Create your password'}</button>
    </form>
  </div>`;
  document.getElementById('lg-switch').addEventListener('click', () => renderLogin(first ? 'in' : 'new'));
  const form = document.getElementById('login-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); e.stopPropagation();
    const btn = form.querySelector('[type=submit]'); btn.disabled = true;
    const fd = new FormData(form);
    const email = String(fd.get('email')).trim().toLowerCase(), password = String(fd.get('password'));
    const { data, error } = first
      ? await sb.auth.signUp({ email, password })
      : await sb.auth.signInWithPassword({ email, password });
    btn.disabled = false;
    if (error) return toast(error.message, 4500);
    if (!data.session) return toast('Account created, but email confirmation is on. Turn off "Confirm email" in Supabase → Authentication → Sign In / Providers → Email.', 7000);
    S.session = data.session; start();
  }, { capture: true });
}

function renderNotInvited() {
  $app.innerHTML = `<div class="login">${I.logo()}<h1>Almost there</h1>
    <p>You’re signed in as <b>${esc(S.session?.user?.email)}</b>, but this email hasn’t been invited to Air Nem yet. Ask Ryan or Ari to add you in Crew → Family access, then tap below.</p>
    <button class="btn" id="ni-retry">Check again</button><button class="btn ghost" id="ni-out">Sign out</button></div>`;
  document.getElementById('ni-retry').onclick = () => refresh();
  document.getElementById('ni-out').onclick = async () => { await sb.auth.signOut(); location.reload(); };
}

function renderSetup() {
  $app.innerHTML = `<div class="login">${I.logo()}<h1>Almost ready</h1>
    <p>Open <b>config.js</b> in the GitHub repo and paste your Supabase Project URL and anon key. Commit, wait a minute, then reload.</p></div>`;
}

// ───────────────────────── boot ─────────────────────────
async function start() {
  const email = S.session.user.email;
  navigator.clearAppBadge?.().catch(() => {});
  if (loadCache(email) && S.role) render();     // instant: draw from the phone first
  refresh.last = Date.now();
  await refresh();                               // then sync from the database
}

async function boot() {
  if ('serviceWorker' in navigator) {
    // When a new version installs, reload once so it shows right away instead of on a later open
    const hadWorker = !!navigator.serviceWorker.controller; let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadWorker && !reloading) { reloading = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    }).catch(() => {});
  }
  if (!/^https:\/\//.test(SUPABASE_URL) || SUPABASE_ANON_KEY.startsWith('PASTE')) return renderSetup();
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return renderLogin();
  S.session = session;
  sb.auth.onAuthStateChange((evt, s) => { if (s) S.session = s; if (evt === 'SIGNED_OUT') location.reload(); });
  start();
}

boot();
