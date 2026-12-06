/* ===== Konfigurasi ===== */
// Jika browser memblokir BMKG (error CORS), ganti BASE dengan alamat Cloudflare Worker Anda
// dan arahkan Worker ke endpoint yang sama (lihat worker.js).
const BASE = "https://data.bmkg.go.id/DataMKG/TEWS/";
const URL_TERBARU = BASE + "autogempa.json";
const URL_LIST = BASE + "gempaterkini.json";
const INTERVAL_MS = 60000;

const $ = (id) => document.getElementById(id);
const COL = { Aman: "--ok", Waspada: "--warn", Siaga: "--alert", Bahaya: "--danger" };
let M, D, L, F, lvl = "Aman", P;

/* ===== 1. Data BMKG ===== */
function parseGempa(g) {
  const wilayah = g.Wilayah || "";
  const teks = wilayah + " " + (g.Potensi || "");
  return {
    magnitudo: parseFloat(g.Magnitude),
    kedalaman: parseFloat(g.Kedalaman),                 // "10 km" -> 10
    wilayah,
    laut: /laut|samudra|samudera|selat|teluk/i.test(teks) ? 1 : 0,  // perkiraan dari teks
    kuat: /\b(V|VI|VII|VIII|IX|X)\b/.test(g.Dirasakan || "") ? 1 : 0,
    potensi: g.Potensi || "-",
    waktu: ((g.Tanggal || "") + " " + (g.Jam || "")).trim()
  };
}

async function ambil(url) {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error("HTTP " + res.status);
  return res.json();
}

function isiParameter(g) {
  $("m").value = Math.min(9, Math.max(3, g.magnitudo));
  $("d").value = Math.min(300, Math.max(1, g.kedalaman));
  $("loc").value = g.laut;
  $("f").checked = !!g.kuat;
  update();
}

async function muatBMKG() {
  const status = $("status");
  try {
    const [t, l] = await Promise.all([ambil(URL_TERBARU), ambil(URL_LIST)]);
    const g = parseGempa(t.Infogempa.gempa);
    isiParameter(g);
    status.textContent = "Gempa terbaru: M " + g.magnitudo.toFixed(1) + ", " + g.kedalaman + " km, " +
      g.wilayah + " (" + g.waktu + "). Potensi: " + g.potensi + ". Lokasi laut/darat adalah perkiraan dari teks.";
    renderList(l.Infogempa.gempa.map(parseGempa));
  } catch (e) {
    status.textContent = "Data BMKG belum bisa dimuat (" + e.message + "). Memakai mode simulasi; ubah parameter secara manual.";
  }
}

function renderList(arr) {
  const ul = $("list");
  ul.innerHTML = "";
  arr.forEach((g) => {
    const li = document.createElement("li");
    const b = document.createElement("button");
    const mag = document.createElement("b");
    mag.textContent = "M " + g.magnitudo.toFixed(1);
    const info = document.createElement("span");
    info.textContent = g.wilayah;
    const sm = document.createElement("small");
    sm.textContent = g.waktu + " · " + g.kedalaman + " km";
    info.appendChild(sm);
    b.append(mag, info);
    b.addEventListener("click", () => isiParameter(g));
    li.appendChild(b);
    ul.appendChild(li);
  });
}

/* ===== 2. Logika digital ===== */
function read() {
  M = +$("m").value; D = +$("d").value; L = +$("loc").value; F = $("f").checked ? 1 : 0;
  $("mo").textContent = M.toFixed(1);
  $("do").textContent = D + " km";
}

function logic() {
  const A = M >= 5 ? 1 : 0, B = M >= 6.5 ? 1 : 0, S = D < 70 ? 1 : 0;
  const T = (M >= 7 && D < 100) ? 1 : 0;
  const dmg = A & S, tsu = T & L, strong = B & S;
  const siaga = dmg | (A & F), waspada = A | F, bahaya = tsu | strong;
  const name = bahaya ? "Bahaya" : siaga ? "Siaga" : waspada ? "Waspada" : "Aman";
  const msg = {
    Bahaya: tsu ? "Berpotensi tsunami. Jauhi pantai dan ikuti arahan BMKG." : "Gempa kuat dan dangkal, kerusakan besar mungkin terjadi. Berlindung dan waspada susulan.",
    Siaga: "Gempa dapat merusak. Periksa bangunan dan siapkan jalur evakuasi.",
    Waspada: "Gempa terasa atau cukup besar. Pantau informasi resmi.",
    Aman: "Tidak ada kondisi yang memicu peringatan."
  }[name];
  return {
    name, msg, bahaya, siaga, waspada,
    bits: [["A", "M ≥ 5.0", "Gempa cukup besar", A], ["B", "M ≥ 6.5", "Gempa kuat", B],
           ["S", "Kedalaman < 70 km", "Gempa dangkal", S], ["T", "M ≥ 7.0 dan kedalaman < 100 km", "Syarat tsunami", T],
           ["L", "Pusat di laut", "Lokasi laut", L], ["F", "MMI ≥ V", "Terasa kuat", F]]
  };
}

function renderLogic(r) {
  $("gates").innerHTML = r.bits.map((b) =>
    '<div class="gate"><div class="bit' + (b[3] ? " on" : "") + '">' + b[3] + '</div><div><b>' + b[2] +
    '</b><small>' + b[1] + '</small></div><code>' + b[0] + '</code></div>').join("");
  $("rules").innerHTML =
    "<code>Bahaya = (T AND L) OR (B AND S)</code> → <b>" + r.bahaya + "</b><br>" +
    "<code>Siaga = (A AND S) OR (A AND F)</code> → <b>" + r.siaga + "</b><br>" +
    "<code>Waspada = A OR F</code> → <b>" + r.waspada + "</b>";
  $("lvl").textContent = r.name;
  $("msg").textContent = r.msg;
  document.documentElement.style.setProperty("--lvl", "var(" + COL[r.name] + ")");
  lvl = r.name;
}

/* ===== 3. Simulasi kuantum: RY(q0) lalu CRY(q0 -> q1) ===== */
function probs() {
  let pd = Math.min(1, Math.max(0, (M - 4) / 4)) * (D < 70 ? 1 : D < 150 ? 0.6 : 0.3);
  pd = Math.max(0.02, Math.min(0.98, pd));
  const pt = L ? (M >= 7 && D < 100 ? 0.85 : M >= 6 ? 0.25 : 0.05) : 0.01;
  const th0 = 2 * Math.asin(Math.sqrt(pd)), th1 = 2 * Math.asin(Math.sqrt(pt));
  const a00 = Math.cos(th0 / 2), a10 = Math.sin(th0 / 2) * Math.cos(th1 / 2), a11 = Math.sin(th0 / 2) * Math.sin(th1 / 2);
  return { th0, th1, p: [a00 * a00, a10 * a10, a11 * a11] };
}

function renderQ() {
  P = probs();
  $("circ").textContent =
    "q0 ─ RY(" + P.th0.toFixed(2) + ") ───●─── ukur\n                       │\nq1 ───────────── RY(" + P.th1.toFixed(2) + ") ─ ukur";
  measure();
}

function measure() {
  const N = 1000, c = [0, 0, 0], p = P.p;
  for (let i = 0; i < N; i++) {
    const x = Math.random();
    c[x < p[0] ? 0 : x < p[0] + p[1] ? 1 : 2]++;
  }
  const lab = ["|00⟩ tidak merusak", "|10⟩ merusak", "|11⟩ merusak + tsunami"], cls = ["", "d", "t"];
  $("hist").innerHTML = c.map((v, i) =>
    '<div class="hr ' + cls[i] + '"><span>' + lab[i] + '</span><i style="width:' + (v / N * 100) + '%"></i><span>' +
    (v / 10).toFixed(1) + "% <small>(teori " + (p[i] * 100).toFixed(1) + "%)</small></span></div>").join("");
}

/* ===== 4. Seismogram ===== */
const cv = $("cv"), ctx = cv.getContext("2d");
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
let t = 0;
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

function size() {
  const r = cv.getBoundingClientRect(), dpr = devicePixelRatio || 1;
  cv.width = r.width * dpr; cv.height = r.height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function draw() {
  const w = cv.clientWidth, h = cv.clientHeight, mid = h / 2;
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = css("--line"); ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 40) {
    const xx = x - (t * 30) % 40;
    ctx.beginPath(); ctx.moveTo(xx, 0); ctx.lineTo(xx, h); ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(0, mid); ctx.lineTo(w, mid); ctx.stroke();
  const amp = Math.min(mid - 6, 2 + Math.pow(10, (M - 3) * 0.38) * 3.2);
  ctx.strokeStyle = css(COL[lvl] || "--trace"); ctx.lineWidth = 1.8; ctx.beginPath();
  for (let i = 0; i <= w; i += 2) {
    const env = Math.exp(-Math.pow((i / w - 0.55) * 3.2, 2));
    const s = Math.sin(i * 0.09 + t * 9) * 0.6 + Math.sin(i * 0.23 - t * 14) * 0.3 + Math.sin(i * 0.57 + t * 5 + Math.sin(i)) * 0.2;
    const y = mid + s * amp * (0.15 + env);
    i ? ctx.lineTo(i, y) : ctx.moveTo(i, y);
  }
  ctx.stroke();
}

function loop() { t += 0.016; draw(); if (!still) requestAnimationFrame(loop); }

/* ===== 5. Penghubung ===== */
function update() { read(); renderLogic(logic()); renderQ(); if (still) draw(); }

["m", "d", "loc", "f"].forEach((id) => $(id).addEventListener("input", update));
$("run").addEventListener("click", measure);
$("reload").addEventListener("click", muatBMKG);
document.querySelectorAll(".presets button").forEach((b) => b.addEventListener("click", () => {
  $("m").value = b.dataset.m; $("d").value = b.dataset.d; $("loc").value = b.dataset.l; $("f").checked = b.dataset.f === "1"; update();
}));
addEventListener("resize", () => { size(); draw(); });
setInterval(() => { if ($("auto").checked) muatBMKG(); }, INTERVAL_MS);

size(); update(); loop(); muatBMKG();
