/* Briefing Bourse — app sans dépendance. Lit les fichiers JSON du dossier data/ et config/. */
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const nf = (n, d = 2) => Number(n).toLocaleString("fr-CH", {minimumFractionDigits: d, maximumFractionDigits: d});
const pct = (n, d) => (n >= 0 ? "+" : "−") + nf(Math.abs(n), d ?? (Math.abs(n) >= 10 ? 1 : 2)) + " %";
const cls = n => n > 0 ? "up" : n < 0 ? "dn" : "fl";
const rc = v => v >= 8 ? "#c4123a" : v >= 5 ? "#e0a100" : "#00a86b";
const CUR = {USD: "$", CHF: "CHF", EUR: "€"};
const money = (v, c) => v == null ? "—" : (c === "USD" ? "$" + nf(v) : nf(v) + " " + (CUR[c] || c || ""));
const dLong = iso => new Date(iso + "T12:00:00").toLocaleDateString("fr-CH", {weekday: "long", day: "numeric", month: "long", year: "numeric"});
const dShort = iso => new Date(iso + "T12:00:00").toLocaleDateString("fr-CH", {day: "numeric", month: "short"});
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
const get = async p => { const r = await fetch(p, {cache: "no-cache"}); if (!r.ok) throw new Error(p + " : " + r.status); return r.json(); };

const S = {idx: [], latest: null, b: null, prices: {quotes: {}, tracking: {}}, wl: [], gloss: [], theme: "Tout", viewing: null};

/* ---------- AUJOURD'HUI ---------- */
function renderToday() {
  const b = S.b, isLatest = b.date === S.latest;
  $("date").textContent = b.label || dLong(b.date);
  $("headline").textContent = b.headline;
  $("lede").textContent = b.lede;
  $("riskScore").textContent = b.risk.score + "/10";
  $("riskLabel").textContent = b.risk.label;
  $("riskWhy").textContent = b.risk.why;
  const r = 48, C = 2 * Math.PI * r, f = Math.min(1, Math.max(0, b.risk.score / 10));
  $("gauge").innerHTML = `<circle cx="60" cy="60" r="${r}" fill="none" stroke="currentColor" stroke-opacity=".15" stroke-width="14"/><circle cx="60" cy="60" r="${r}" fill="none" stroke="${rc(b.risk.score)}" stroke-width="14" stroke-linecap="round" stroke-dasharray="${C * f} ${C}" transform="rotate(-90 60 60)"/><text x="60" y="69" text-anchor="middle" font-size="28" font-weight="800" fill="currentColor">${esc(b.risk.score)}</text>`;

  // Cours en direct si disponibles (seulement pour le briefing le plus récent)
  const Q = S.prices.quotes || {};
  let live = false;
  // un cours n'est « en direct » que s'il est aussi récent que le plus récent des indices (sinon Yahoo est en retard)
  const newest = b.indices.map(i => Q[i.symbol]?.date || "").sort().at(-1);
  const rows = b.indices.map(i => {
    const q = isLatest && Q[i.symbol];
    if (q && q.change_pct != null && q.date === newest) { live = true; return {name: i.name, ch: q.change_pct, lvl: nf(q.last, 0)}; }
    return {name: i.name, ch: i.change, lvl: i.level};
  });
  const mx = Math.max(1.5, ...rows.map(x => Math.abs(x.ch)));
  $("bars").innerHTML = rows.map(x => {
    const w = Math.abs(x.ch) / mx * 50, ok = x.ch >= 0;
    return `<div class="row"><b>${esc(x.name)}</b><div class="bar mid" title="${esc(x.lvl)}"><i style="${ok ? "left" : "right"}:50%;width:${w}%;background:var(${ok ? "--up" : "--dn"})"></i></div><span class="pct ${cls(x.ch)}">${pct(x.ch)}</span></div>`;
  }).join("");
  $("liveNote").textContent = live && S.prices.updated
    ? "Cours en direct, mis à jour le " + new Date(S.prices.updated).toLocaleString("fr-CH", {day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"}) + "."
    : "Variations de la dernière séance clôturée.";

  $("kpis").innerHTML = b.kpis.map(k => `<div class="kpi">${k.term ? `<button class="g" type="button" data-term="${esc(k.term)}">${esc(k.name)}</button>` : `<div class="lbl">${esc(k.name)}</div>`}<div class="v">${esc(k.value)}</div><div class="c ${esc(k.trend)}">${esc(k.change)}</div></div>`).join("");
  $("kpiNote").textContent = b.kpi_note || "";
  $("news").innerHTML = b.news.map(n => `<li><h3>${esc(n.title)}</h3><p>${esc(n.text)}</p></li>`).join("");
  $("scen").innerHTML = b.scenarios.map(s => `<div class="box scen"><div class="p">${esc(s.prob)} %</div><h3 class="mt">${esc(s.title)}</h3><p>${esc(s.text)}</p></div>`).join("");
  $("scenNote").textContent = b.scen_note || "";
  $("agenda").innerHTML = b.agenda.map(a => `<div class="ag"><span class="t">${esc(a.when)}</span><span>${esc(a.what)}</span></div>`).join("");
  $("sources").textContent = (b.sources || []).join(", ");

  const past = $("past");
  past.hidden = isLatest;
  if (!isLatest) past.innerHTML = `<span>Tu regardes le briefing du ${esc(dLong(b.date))}</span><button type="button" id="backLatest">Revenir à aujourd'hui</button>`;
}

/* ---------- WATCHLIST ---------- */
function spark(closes) {
  if (!closes || closes.length < 2) return "";
  const mn = Math.min(...closes), mx = Math.max(...closes), rg = mx - mn || 1, n = closes.length;
  const pts = closes.map((c, i) => `${(i / (n - 1) * 100).toFixed(2)},${(38 - (c - mn) / rg * 34).toFixed(2)}`).join(" ");
  const col = closes[n - 1] >= closes[0] ? "var(--up)" : "var(--dn)";
  return `<svg class="spark" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${col}" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}
function allBets() {
  // toutes les actions citées dans le briefing affiché
  return (S.b?.bets?.items || []);
}
function nameOf(sym) {
  const w = S.wl.find(x => x.symbol === sym); if (w) return w.name;
  const bt = allBets().find(x => x.symbol === sym); if (bt) return bt.name;
  return S.prices.quotes?.[sym]?.name || sym;
}
function renderWatchlist() {
  const added = store.get("bb-added"), stars = store.get("bb-stars");
  const base = S.wl.map(x => x.symbol);
  const list = [...new Set([...base, ...added, ...stars])];
  const notes = S.b.watchlist_notes || {};
  $("wlIntro").textContent = "Les actions que tu suis, avec leur cours, leur évolution sur un mois et le commentaire du jour quand il y a du nouveau.";
  $("wl").innerHTML = list.map(sym => {
    const q = S.prices.quotes?.[sym], local = !base.includes(sym);
    const bet = allBets().find(x => x.symbol === sym);
    const m1 = q?.closes?.length > 1 ? (q.closes.at(-1) / q.closes[0] - 1) * 100 : null;
    return `<article class="box stock"><div class="hd"><div><h3>${esc(nameOf(sym))}</h3><div class="tk">${esc(sym)}${bet ? ` · <span class="tag">pari risqué ${esc(bet.risk)}/10</span>` : ""}</div></div>${local ? `<button class="icon" type="button" data-rm="${esc(sym)}" aria-label="Retirer ${esc(sym)}">Retirer</button>` : ""}</div>
      ${q ? `<div class="hd"><span class="px">${money(q.last, q.currency)}</span><span class="pct ${cls(q.change_pct)}">${pct(q.change_pct)} <span class="lbl">jour</span></span></div>${spark(q.closes)}${m1 != null ? `<div class="lbl">Sur un mois : <b class="${cls(m1)}">${pct(m1)}</b></div>` : ""}`
          : `<p class="lbl">Cours pas encore disponible. ${local ? "Ajoute ce symbole dans config/watchlist.json pour que les cours soient récupérés automatiquement." : "Il apparaîtra après la prochaine mise à jour automatique des cours."}</p>`}
      ${notes[sym] ? `<p class="wnote">${esc(notes[sym])}</p>` : ""}</article>`;
  }).join("") || `<p>Ta watchlist est vide.</p>`;
}
$("addForm").addEventListener("submit", e => {
  e.preventDefault();
  const v = $("addSym").value.trim().toUpperCase();
  if (!/^[A-Z0-9.^=\-]{1,16}$/.test(v)) { $("addMsg").textContent = "Symbole invalide. Exemples : AAPL, NESN.SW, RHM.DE"; return; }
  const a = store.get("bb-added"); if (!a.includes(v)) a.push(v); store.set("bb-added", a);
  $("addSym").value = ""; $("addMsg").textContent = v + " ajouté à ta watchlist.";
  renderWatchlist();
});
$("wl").addEventListener("click", e => {
  const b = e.target.closest("[data-rm]"); if (!b) return;
  const s = b.dataset.rm;
  store.set("bb-added", store.get("bb-added").filter(x => x !== s));
  store.set("bb-stars", store.get("bb-stars").filter(x => x !== s));
  renderWatchlist(); renderBets();
});

/* ---------- PARIS RISQUÉS ---------- */
function renderBets() {
  const B = S.b.bets, stars = store.get("bb-stars"), Q = S.prices.quotes || {};
  $("betIntro").textContent = B.intro; $("betNote").textContent = B.note || "";
  const themes = ["Tout", ...new Set(B.items.map(x => x.theme))];
  if (!themes.includes(S.theme)) S.theme = "Tout";
  $("filters").innerHTML = themes.map(t => `<button type="button" data-t="${esc(t)}" aria-pressed="${t === S.theme}">${esc(t)}</button>`).join("");
  $("bets").innerHTML = B.items.filter(x => S.theme === "Tout" || x.theme === S.theme).sort((a, b) => b.risk - a.risk).map(x => {
    const q = Q[x.symbol], on = stars.includes(x.symbol);
    return `<article class="box bet"><div class="hd"><div><h3>${esc(x.name)}</h3><div class="tk">${esc(x.symbol)} · ${esc(x.exchange)} · ${esc(x.theme)}</div></div><div class="rk" style="color:${rc(x.risk)}">${esc(x.risk)}<span style="font-size:15px">/10</span></div></div>
      <div class="rule" role="img" aria-label="Risque ${esc(x.risk)} sur 10">${Array.from({length: 10}, (_, i) => `<span style="${i < x.risk ? "background:" + rc(x.risk) : ""}"></span>`).join("")}</div>
      <p class="strong">${esc(x.fact)}</p>
      <div class="ud"><div class="a"><b>Si ça explose</b>${esc(x.upside)}</div><div class="b"><b>Si ça rate</b>${esc(x.downside)}</div></div>
      <div class="live"><span>${q ? `Cours : <b>${money(q.last, q.currency)}</b> <span class="${cls(q.change_pct)}">${pct(q.change_pct)}</span>` : `<span class="lbl">Cours à la prochaine mise à jour</span>`}</span><button class="icon" type="button" data-star="${esc(x.symbol)}" aria-pressed="${on}">${on ? "★ Suivie" : "☆ Suivre"}</button></div></article>`;
  }).join("");

  // Suivi des performances
  const T = S.prices.tracking || {};
  const rows = Object.entries(T).map(([sym, t]) => {
    const q = Q[sym], bet = B.items.find(x => x.symbol === sym);
    const perf = q && t.first_price ? (q.last / t.first_price - 1) * 100 : null;
    return {sym, t, q, bet, perf};
  }).sort((a, b) => (b.perf ?? -1e9) - (a.perf ?? -1e9));
  $("trackNote").textContent = rows.length
    ? "Cours de clôture le jour où l'action est apparue dans le briefing, comparé au dernier cours. Les gagnants comme les perdants restent affichés."
    : "Le suivi démarre dès la première mise à jour automatique des cours : chaque pari est comparé à son cours du jour où il a été signalé.";
  $("track").tBodies[0].innerHTML = rows.map(r => `<tr><td data-l="Action"><b>${esc(nameOf(r.sym))}</b> <span class="tk">${esc(r.sym)}</span></td><td data-l="Signalée le">${esc(dShort(r.t.first_date))}</td><td data-l="Risque">${r.bet ? esc(r.bet.risk) + "/10" : "—"}</td><td data-l="Cours alors" class="num">${money(r.t.first_price, r.t.currency)}</td><td data-l="Cours actuel" class="num">${r.q ? money(r.q.last, r.q.currency) : "—"}</td><td data-l="Depuis" class="num pct ${r.perf == null ? "fl" : cls(r.perf)}">${r.perf == null ? "—" : pct(r.perf)}</td></tr>`).join("");
}
$("filters").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; S.theme = b.dataset.t; renderBets(); });
$("bets").addEventListener("click", e => {
  const b = e.target.closest("[data-star]"); if (!b) return;
  const s = b.dataset.star, st = store.get("bb-stars");
  store.set("bb-stars", st.includes(s) ? st.filter(x => x !== s) : [...st, s]);
  renderBets(); renderWatchlist();
});

/* ---------- SECTEURS ---------- */
function renderSectors() {
  const s = S.b.sectors;
  $("secIntro").textContent = s.intro;
  const ym = Math.max(1, ...s.ytd.map(y => Math.abs(y.pct)));
  $("ytd").innerHTML = s.ytd.map(y => `<div class="row"><b>${esc(y.name)}</b><div class="bar"><i style="left:0;width:${Math.abs(y.pct) / ym * 100}%;background:var(${y.pct >= 0 ? "--up" : "--dn"})"></i></div><span class="pct ${cls(y.pct)}">${pct(y.pct, 1)}</span></div>`).join("");
  $("secs").innerHTML = s.themes.map(t => `<div class="box sec"><div class="top"><h3>${esc(t.name)}</h3><span class="chip c-${esc(t.trend)}">${esc(t.status)}</span></div><p>${esc(t.text)}</p><p class="w"><b>À surveiller :</b> ${esc(t.watch)}</p></div>`).join("");
  $("secNote").textContent = s.note || "";
}

/* ---------- HISTORIQUE ---------- */
function renderHistory() {
  $("hist").innerHTML = S.idx.map(d => `<button class="hitem" type="button" data-date="${esc(d.date)}"><span class="d">${esc(dLong(d.date))}</span><span>${esc(d.headline)}</span><span class="r" style="color:${rc(d.risk)}">${esc(d.risk)}/10</span></button>`).join("");
  drawRisk();
}
const fig = $("riskChart");
function drawRisk() {
  const pts = [...S.idx].reverse(), W = fig.clientWidth, H = fig.clientHeight;
  if (!W || !H) return;
  const L = 28, R = 12, T = 12, Bm = 26, n = pts.length;
  const x = i => n === 1 ? (L + W - R) / 2 : L + i * (W - L - R) / (n - 1);
  const y = v => T + (10 - v) * (H - T - Bm) / 9;
  let g = "";
  for (const v of [1, 4, 7, 10]) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="currentColor" stroke-opacity=".12"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="currentColor" opacity=".6">${v}</text>`;
  const line = pts.map((p, i) => `${x(i)},${y(p.risk)}`).join(" ");
  const step = Math.max(1, Math.ceil(n / (W < 520 ? 4 : 8)));
  const labels = pts.map((p, i) => (i % step === 0 || i === n - 1) ? `<text x="${x(i)}" y="${H - 6}" text-anchor="${n > 1 && i === 0 ? "start" : n > 1 && i === n - 1 ? "end" : "middle"}" font-size="12" fill="currentColor" opacity=".6">${esc(dShort(p.date))}</text>` : "").join("");
  const dots = pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.risk)}" r="5" fill="${rc(p.risk)}"><title>${esc(dShort(p.date))} : ${esc(p.risk)}/10</title></circle>`).join("");
  fig.innerHTML = g + (n > 1 ? `<polyline points="${line}" fill="none" stroke="currentColor" stroke-width="2"/>` : "") + dots + labels;
}
const riskObs = new ResizeObserver(drawRisk); riskObs.observe(fig);
$("hist").addEventListener("click", e => { const b = e.target.closest("[data-date]"); if (b) openDate(b.dataset.date); });
document.body.addEventListener("click", e => { if (e.target.id === "backLatest") openDate(S.latest); });

/* ---------- LEXIQUE ---------- */
function renderGloss(q = "", hit = "") {
  const n = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const k = n(q);
  $("gloss").innerHTML = S.gloss.filter(g => !k || n(g.term + " " + g.def).includes(k)).map(g => `<div class="${g.term === hit ? "hit" : ""}" id="g-${esc(n(g.term).replace(/[^a-z0-9]+/g, "-"))}"><dt>${esc(g.term)}</dt><dd>${esc(g.def)}</dd></div>`).join("") || `<p>Aucun mot trouvé.</p>`;
}
$("q").addEventListener("input", e => renderGloss(e.target.value));
$("kpis").addEventListener("click", e => {
  const b = e.target.closest("[data-term]"); if (!b) return;
  const t = b.dataset.term; location.hash = "lexique"; $("q").value = t; renderGloss(t, t);
});

/* ---------- NAVIGATION ---------- */
const views = ["aujourdhui", "watchlist", "paris", "secteurs", "historique", "lexique"];
function route() {
  const h = location.hash.slice(1), v = views.includes(h) ? h : "aujourdhui";
  for (const x of views) $("v-" + x).classList.toggle("on", x === v);
  for (const a of document.querySelectorAll(".tabs a")) {
    if (a.getAttribute("href") === "#" + v) { a.setAttribute("aria-current", "page"); a.scrollIntoView({block: "nearest", inline: "nearest"}); }
    else a.removeAttribute("aria-current");
  }
  if (v === "historique") drawRisk();
}
window.addEventListener("hashchange", () => { route(); window.scrollTo(0, 0); });

async function openDate(date) {
  try {
    S.b = await get(`data/briefings/${date}.json`);
    renderAll();
    location.hash = "aujourdhui"; route(); window.scrollTo(0, 0);
  } catch (err) { showErr("Impossible de charger le briefing du " + date + "."); }
}
function renderAll() { renderToday(); renderWatchlist(); renderBets(); renderSectors(); renderHistory(); }
function showErr(m) { const e = $("err"); e.textContent = m; e.hidden = false; setTimeout(() => e.hidden = true, 6000); }

async function boot() {
  try {
    const [idx, prices, wl, gloss] = await Promise.all([
      get("data/briefings/index.json"),
      get("data/prices.json").catch(() => ({quotes: {}, tracking: {}})),
      get("config/watchlist.json").catch(() => ({stocks: []})),
      get("data/glossary.json").catch(() => [])
    ]);
    S.idx = idx.briefings; S.latest = S.idx[0].date;
    S.prices = prices; S.wl = wl.stocks || []; S.gloss = gloss;
    S.b = await get(`data/briefings/${S.latest}.json`);
    renderAll(); renderGloss(); route();
  } catch (err) {
    console.error(err);
    showErr("Les données n'ont pas pu être chargées. Vérifie ta connexion et recharge la page.");
  }
}
boot();

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
}
