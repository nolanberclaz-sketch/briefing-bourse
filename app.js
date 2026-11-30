/* Briefing Bourse — app sans dépendance. Lit les JSON de data/ et config/. */
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const nf = (n, d = 2) => Number(n).toLocaleString("fr-CH", {minimumFractionDigits: d, maximumFractionDigits: d});
const pct = (n, d) => n == null ? "—" : (n >= 0 ? "+" : "−") + nf(Math.abs(n), d ?? (Math.abs(n) >= 10 ? 1 : 2)) + " %";
const cls = n => n == null ? "fl" : n > 0 ? "up" : n < 0 ? "dn" : "fl";
const rcol = v => v >= 8 ? "var(--red)" : v >= 5 ? "var(--orange)" : "var(--green)";
const money = (v, c) => v == null ? "—" : c === "USD" ? "$" + nf(v) : c === "EUR" ? nf(v) + " €" : nf(v) + (c ? " " + c : "");
const dLong = iso => new Date(iso + "T12:00:00").toLocaleDateString("fr-CH", {weekday: "long", day: "numeric", month: "long", year: "numeric"});
const dShort = iso => new Date(iso + "T12:00:00").toLocaleDateString("fr-CH", {day: "numeric", month: "short"});
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
const get = async p => { const r = await fetch(p, {cache: "no-cache"}); if (!r.ok) throw new Error(p + " : " + r.status); return r.json(); };
let toastT;
const toast = m => { const t = $("toast"); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 2600); };

const S = {idx: [], latest: null, b: null, P: {quotes: {}, tracking: {}}, wl: [], ch: {stocks: [], fx: []}, gloss: [], theme: "Tout", edit: false};
const Q = () => S.P.quotes || {};
const isLatest = () => S.b && S.b.date === S.latest;
/* un cours n'est « frais » que s'il est aussi récent que le plus récent du groupe */
const freshest = syms => syms.map(s => Q()[s]?.date || "").sort().at(-1) || "";

function spark(closes, w = 64, h = 30) {
  if (!closes || closes.length < 2) return `<svg class="spark" aria-hidden="true"></svg>`;
  const mn = Math.min(...closes), mx = Math.max(...closes), rg = mx - mn || 1, n = closes.length;
  const pts = closes.map((c, i) => `${(i / (n - 1) * w).toFixed(1)},${(h - 3 - (c - mn) / rg * (h - 6)).toFixed(1)}`).join(" ");
  const col = closes[n - 1] >= closes[0] ? "var(--green)" : "var(--red)";
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${col}" stroke-width="1.7" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
}
function stockRow(sym, name, sub, {note = "", del = false, lvl = null} = {}) {
  const q = Q()[sym];
  const right = q ? `<b>${lvl ?? money(q.last, q.currency)}</b><span class="pill ${cls(q.change_pct)}">${pct(q.change_pct)}</span>` : `<span class="sec small">Cours bientôt</span>`;
  return `<li class="stock${note ? " stockWrap" : ""}">${del ? `<button class="del" type="button" data-rm="${esc(sym)}" aria-label="Retirer ${esc(sym)}"></button>` : ""}<div class="nm"><div class="sym">${esc(name)}</div><div class="sub">${esc(sub)}</div></div>${q ? spark(q.closes) : ""}<div class="px">${right}</div>${note ? `<p class="wnote">${esc(note)}</p>` : ""}</li>`;
}
function ring(score) {
  const r = 46, C = 2 * Math.PI * r, f = Math.min(1, Math.max(0, score / 10));
  return `<circle cx="60" cy="60" r="${r}" fill="none" stroke="var(--fill)" stroke-width="14"/><circle cx="60" cy="60" r="${r}" fill="none" stroke="${rcol(score)}" stroke-width="14" stroke-linecap="round" stroke-dasharray="${C * f} ${C}" transform="rotate(-90 60 60)"/>`;
}

/* ---------- AUJOURD'HUI ---------- */
function renderToday() {
  const b = S.b;
  $("date").textContent = b.label || dLong(b.date);
  $("headline").textContent = b.headline;
  $("lede").textContent = b.lede;
  $("gauge").innerHTML = ring(b.risk.score);
  $("riskScore").innerHTML = `${esc(b.risk.score)}<span class="sec" style="font-size:22px">/10</span>`;
  $("riskLabel").textContent = b.risk.label;
  $("riskLabel").style.color = rcol(b.risk.score);
  $("riskWhy").textContent = b.risk.why;

  const syms = b.indices.map(i => i.symbol), fresh = freshest(syms);
  let live = false;
  $("indices").innerHTML = b.indices.map(i => {
    const q = Q()[i.symbol];
    if (isLatest() && q && q.date === fresh && q.change_pct != null) {
      live = true;
      return stockRow(i.symbol, i.name, "", {lvl: nf(q.last, 0)}).replace('<div class="sub"></div>', "");
    }
    return `<li class="stock"><div class="nm"><div class="sym">${esc(i.name)}</div></div><div class="px"><b>${esc(i.level)}</b><span class="pill ${cls(i.change)}">${pct(i.change)}</span></div></li>`;
  }).join("");
  $("liveNote").textContent = live && S.P.updated
    ? "Cours mis à jour le " + new Date(S.P.updated).toLocaleString("fr-CH", {day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"}) + "."
    : "Dernière séance clôturée.";

  $("kpis").innerHTML = b.kpis.map(k => `<button class="tile" type="button" ${k.term ? `data-term="${esc(k.term)}"` : ""}><div class="lbl">${esc(k.name)}</div><div class="v">${esc(k.value)}</div><div class="c ${esc(k.trend)}">${esc(k.change)}</div></button>`).join("");
  $("kpiNote").textContent = (b.kpi_note || "") + " Touche un chiffre pour son explication.";
  $("news").innerHTML = b.news.map(n => `<li><h3>${esc(n.title)}</h3><p>${esc(n.text)}</p></li>`).join("");
  $("scen").innerHTML = b.scenarios.map(s => `<li class="scen"><div class="row-sb"><h3>${esc(s.title)}</h3><span class="p">${esc(s.prob)} %</span></div><div class="meter"><i style="width:${Math.min(100, s.prob)}%"></i></div><p>${esc(s.text)}</p></li>`).join("");
  $("scenNote").textContent = b.scen_note || "";
  $("agenda").innerHTML = b.agenda.map(a => `<li class="ag"><span class="t">${esc(a.when)}</span><span class="w">${esc(a.what)}</span></li>`).join("");
  $("sources").textContent = "Sources : " + (b.sources || []).join(", ") + ".";

  const past = $("past");
  past.hidden = isLatest();
  if (!isLatest()) past.innerHTML = `<span>Briefing du ${esc(dLong(b.date))}</span><button type="button" id="backLatest">Revenir à aujourd'hui</button>`;
}

/* ---------- PARIS (carte partagée avec l'onglet Suisse) ---------- */
function betCard(x) {
  const q = Q()[x.symbol], on = store.get("bb-stars").includes(x.symbol);
  return `<article class="card bet"><div class="hd"><div><h3>${esc(x.name)}</h3><div class="tk">${esc(x.symbol)} · ${esc(x.exchange)} · ${esc(x.theme)}</div></div><div class="rk" style="background:${rcol(x.risk)}" aria-label="Risque ${esc(x.risk)} sur 10">${esc(x.risk)}</div></div>
    <div class="rule" aria-hidden="true">${Array.from({length: 10}, (_, i) => `<span style="${i < x.risk ? "background:" + rcol(x.risk) : ""}"></span>`).join("")}</div>
    <p class="fact">${esc(x.fact)}</p>
    <div class="ud"><div class="a"><b>Si ça explose</b>${esc(x.upside)}</div><div class="b"><b>Si ça rate</b>${esc(x.downside)}</div></div>
    <div class="ft"><span>${q ? `<b>${money(q.last, q.currency)}</b> <span class="${cls(q.change_pct)}">${pct(q.change_pct)}</span>` : `<span class="sec">Cours bientôt</span>`}</span><button class="tint" type="button" data-star="${esc(x.symbol)}" aria-pressed="${on}">${on ? "Suivie" : "Suivre"}</button></div></article>`;
}
const allBets = () => [...(S.b?.bets?.items || []), ...(S.b?.suisse?.bets || [])];
function renderBets() {
  const B = S.b.bets;
  $("betIntro").textContent = B.intro; $("betNote").textContent = B.note || "";
  const themes = ["Tout", ...new Set(B.items.map(x => x.theme))];
  if (!themes.includes(S.theme)) S.theme = "Tout";
  $("filters").innerHTML = themes.map(t => `<button type="button" data-t="${esc(t)}" aria-pressed="${t === S.theme}">${esc(t)}</button>`).join("");
  $("bets").innerHTML = B.items.filter(x => S.theme === "Tout" || x.theme === S.theme).sort((a, b) => b.risk - a.risk).map(betCard).join("");

  const T = S.P.tracking || {};
  const rows = Object.entries(T).map(([sym, t]) => {
    const q = Q()[sym], bet = allBets().find(x => x.symbol === sym);
    return {sym, t, q, bet, perf: q && t.first_price ? (q.last / t.first_price - 1) * 100 : null};
  }).sort((a, b) => (b.perf ?? -1e9) - (a.perf ?? -1e9));
  $("track").innerHTML = rows.map(r => `<li class="stock"><div class="nm"><div class="sym">${esc(r.bet?.name || r.q?.name || r.sym)}</div><div class="sub">Signalée le ${esc(dShort(r.t.first_date))} à ${money(r.t.first_price, r.t.currency)}${r.bet ? " · risque " + esc(r.bet.risk) + "/10" : ""}</div></div><div class="px"><b>${r.q ? money(r.q.last, r.q.currency) : "—"}</b><span class="pill ${cls(r.perf)}">${pct(r.perf)}</span></div></li>`).join("")
    || `<li class="empty">Le suivi démarre à la première mise à jour des cours.</li>`;
  $("trackNote").textContent = "Cours de clôture la veille du briefing où l'action est apparue, comparé au dernier cours. Gagnants et perdants restent affichés.";
}
document.addEventListener("click", e => {
  const s = e.target.closest("[data-star]"); if (!s) return;
  const sym = s.dataset.star, st = store.get("bb-stars"), on = st.includes(sym);
  store.set("bb-stars", on ? st.filter(x => x !== sym) : [...st, sym]);
  toast(on ? "Retirée de ta watchlist" : "Ajoutée à ta watchlist");
  renderBets(); renderSuisse(); renderWatchlist();
});
$("filters").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; S.theme = b.dataset.t; renderBets(); });

/* ---------- SUISSE ---------- */
function renderSuisse() {
  const C = S.b.suisse; if (!C) return;
  $("chIntro").textContent = C.intro;
  const smi = Q()["^SSMI"], smiB = S.b.indices.find(i => i.symbol === "^SSMI");
  const useLive = isLatest() && smi && smi.date === freshest(S.b.indices.map(i => i.symbol));
  $("smiLvl").textContent = useLive ? nf(smi.last, 0) : (smiB?.level || "—");
  const ch = useLive ? smi.change_pct : smiB?.change;
  $("smiCh").className = "pill " + cls(ch); $("smiCh").textContent = pct(ch);
  const m1 = smi?.closes?.length > 1 ? (smi.closes.at(-1) / smi.closes[0] - 1) * 100 : null;
  $("smiNote").textContent = m1 != null ? `Sur un mois : ${pct(m1)}` : "La courbe apparaît après la première mise à jour des cours.";
  drawSmi();
  $("bnsRate").textContent = C.bns.rate; $("bnsNext").textContent = C.bns.next; $("bnsText").textContent = C.bns.text;
  $("fx").innerHTML = S.ch.fx.map(f => { const q = Q()[f.symbol]; return `<li class="stock"><div class="nm"><div class="sym">${esc(f.short)}</div><div class="sub">${esc(f.name)}</div></div>${q ? spark(q.closes) : ""}<div class="px"><b>${q ? nf(q.last, 4) : "—"}</b>${q ? `<span class="pill ${cls(q.change_pct)}">${pct(q.change_pct)}</span>` : ""}</div></li>`; }).join("");
  $("fxNote").textContent = C.fx_note || "";

  const syms = S.ch.stocks.map(s => s.symbol), fresh = freshest(syms);
  const live = S.ch.stocks.map(s => ({...s, q: Q()[s.symbol]})).filter(s => s.q && s.q.date === fresh && s.q.change_pct != null);
  const sorted = [...live].sort((a, b) => b.q.change_pct - a.q.change_pct);
  const row = s => stockRow(s.symbol, s.name, s.sector);
  $("chUp").innerHTML = sorted.slice(0, 3).map(row).join("") || `<li class="empty">Après la prochaine mise à jour des cours.</li>`;
  $("chDn").innerHTML = sorted.slice(-3).reverse().map(row).join("") || `<li class="empty">Après la prochaine mise à jour des cours.</li>`;
  $("chAll").innerHTML = [...S.ch.stocks].sort((a, b) => a.name.localeCompare(b.name, "fr")).map(row).join("");
  $("chNews").innerHTML = C.news.map(n => `<li><h3>${esc(n.title)}</h3><p>${esc(n.text)}</p></li>`).join("");
  $("chBets").innerHTML = [...C.bets].sort((a, b) => b.risk - a.risk).map(betCard).join("");
  $("chNote").textContent = C.note || "";
}
const smiSvg = $("smiChart");
function drawSmi() {
  const c = Q()["^SSMI"]?.closes, W = smiSvg.clientWidth, H = smiSvg.clientHeight;
  if (!W || !H) return;
  if (!c || c.length < 2) { smiSvg.innerHTML = ""; $("smiFig").style.display = "none"; return; }
  $("smiFig").style.display = "";
  const mn = Math.min(...c), mx = Math.max(...c), rg = mx - mn || 1, n = c.length, T = 14, B = 20;
  const x = i => i * W / (n - 1), y = v => T + (mx - v) / rg * (H - T - B);
  const col = c[n - 1] >= c[0] ? "var(--green)" : "var(--red)";
  const line = c.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  smiSvg.innerHTML = `<defs><linearGradient id="smiG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".28"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>
    <polygon points="0,${H - B} ${line} ${W},${H - B}" fill="url(#smiG)"/>
    <polyline points="${line}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
    <line x1="0" x2="${W}" y1="${H - B}" y2="${H - B}" stroke="var(--sep)"/>
    <text x="${W}" y="${T - 3}" text-anchor="end" font-size="12" fill="var(--sec)">max ${nf(mx, 0)}</text>
    <text x="${W}" y="${H - 5}" text-anchor="end" font-size="12" fill="var(--sec)">min ${nf(mn, 0)}</text>
    <text x="0" y="${H - 5}" font-size="12" fill="var(--sec)">il y a 1 mois</text>`;
}
const smiObs = new ResizeObserver(drawSmi); smiObs.observe(smiSvg);

/* ---------- WATCHLIST ---------- */
function renderWatchlist() {
  const base = S.wl.map(x => x.symbol), added = store.get("bb-added"), stars = store.get("bb-stars");
  const list = [...new Set([...base, ...added, ...stars])], notes = S.b.watchlist_notes || {};
  const nameOf = sym => S.wl.find(x => x.symbol === sym)?.name || S.ch.stocks.find(x => x.symbol === sym)?.name || allBets().find(x => x.symbol === sym)?.name || Q()[sym]?.name || sym;
  $("wl").innerHTML = list.map(sym => {
    const bet = allBets().find(x => x.symbol === sym);
    return stockRow(sym, nameOf(sym), sym + (bet ? ` · pari ${bet.risk}/10` : ""), {note: notes[sym], del: S.edit && !base.includes(sym)});
  }).join("") || `<li class="empty">Ta watchlist est vide.</li>`;
  $("editBtn").textContent = S.edit ? "OK" : "Modifier";
  $("editBtn").style.fontWeight = S.edit ? "600" : "400";
}
$("editBtn").addEventListener("click", () => { S.edit = !S.edit; renderWatchlist(); });
$("addForm").addEventListener("submit", e => {
  e.preventDefault();
  const v = $("addSym").value.trim().toUpperCase();
  if (!/^[A-Z0-9.^=\-]{1,16}$/.test(v)) { $("addMsg").textContent = "Symbole invalide. Exemples : AAPL, NESN.SW, RHM.DE"; return; }
  const a = store.get("bb-added"); if (!a.includes(v)) a.push(v); store.set("bb-added", a);
  $("addSym").value = ""; $("addMsg").textContent = Q()[v] ? "" : `${v} ajouté. Si son cours n'apparaît pas, ajoute-le aussi dans config/watchlist.json (ou demande-le à Claude).`;
  toast(v + " ajouté"); renderWatchlist();
});
$("wl").addEventListener("click", e => {
  const b = e.target.closest("[data-rm]"); if (!b) return;
  const s = b.dataset.rm;
  store.set("bb-added", store.get("bb-added").filter(x => x !== s));
  store.set("bb-stars", store.get("bb-stars").filter(x => x !== s));
  toast(s + " retiré"); renderWatchlist(); renderBets(); renderSuisse();
});

/* ---------- SECTEURS ---------- */
function renderSectors() {
  const s = S.b.sectors;
  $("secIntro").textContent = s.intro;
  const ym = Math.max(1, ...s.ytd.map(y => Math.abs(y.pct)));
  $("ytd").innerHTML = s.ytd.map(y => `<li class="ytd"><span class="nm">${esc(y.name)}</span><span class="track"><i style="width:${Math.abs(y.pct) / ym * 100}%;background:var(${y.pct >= 0 ? "--green" : "--red"})"></i></span><span class="v ${cls(y.pct)}">${pct(y.pct, 1)}</span></li>`).join("");
  $("secs").innerHTML = s.themes.map(t => `<article class="card theme"><div class="row-sb"><h3>${esc(t.name)}</h3><span class="chip c-${esc(t.trend)}">${esc(t.status)}</span></div><p class="small">${esc(t.text)}</p><p class="small sec"><b>À surveiller :</b> ${esc(t.watch)}</p></article>`).join("");
  $("secNote").textContent = s.note || "";
}

/* ---------- HISTORIQUE ---------- */
function renderHistory() {
  $("hist").innerHTML = S.idx.map(d => `<li class="stock" data-date="${esc(d.date)}" role="button" tabindex="0" style="cursor:pointer"><div class="nm"><div class="sym" style="text-transform:capitalize">${esc(dLong(d.date))}</div><div class="sub">${esc(d.headline)}</div></div><div class="rk" style="background:${rcol(d.risk)};width:36px;height:36px;font-size:16px">${esc(d.risk)}</div><svg class="chev"><use href="#i-chev"/></svg></li>`).join("");
  drawRisk();
}
const fig = $("riskChart");
function drawRisk() {
  const pts = [...S.idx].reverse(), W = fig.clientWidth, H = fig.clientHeight;
  if (!W || !H) return;
  const L = 22, R = 10, T = 10, Bm = 24, n = pts.length;
  const x = i => n === 1 ? (L + W - R) / 2 : L + i * (W - L - R) / (n - 1);
  const y = v => T + (10 - v) * (H - T - Bm) / 9;
  let g = "";
  for (const v of [1, 5, 10]) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--sep)"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="var(--sec)">${v}</text>`;
  const step = Math.max(1, Math.ceil(n / (W < 520 ? 4 : 8)));
  const labels = pts.map((p, i) => (i % step === 0 || i === n - 1) ? `<text x="${x(i)}" y="${H - 5}" text-anchor="${n > 1 && i === 0 ? "start" : n > 1 && i === n - 1 ? "end" : "middle"}" font-size="12" fill="var(--sec)">${esc(dShort(p.date))}</text>` : "").join("");
  const line = pts.map((p, i) => `${x(i)},${y(p.risk)}`).join(" ");
  const dots = pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.risk)}" r="5" fill="${rcol(p.risk)}" stroke="var(--card)" stroke-width="2"><title>${esc(dShort(p.date))} : ${esc(p.risk)}/10</title></circle>`).join("");
  fig.innerHTML = g + (n > 1 ? `<polyline points="${line}" fill="none" stroke="var(--blue)" stroke-width="2.2" stroke-linejoin="round"/>` : "") + dots + labels;
}
const riskObs = new ResizeObserver(drawRisk); riskObs.observe(fig);
const openFromList = e => { const li = e.target.closest("[data-date]"); if (li) openDate(li.dataset.date); };
$("hist").addEventListener("click", openFromList);
$("hist").addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openFromList(e); } });
document.body.addEventListener("click", e => { if (e.target.id === "backLatest") openDate(S.latest); });

/* ---------- LEXIQUE ---------- */
const norm = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
function renderGloss(q = "") {
  const k = norm(q);
  $("gloss").innerHTML = S.gloss.filter(g => !k || norm(g.term + " " + g.def).includes(k)).map(g => `<li><h3>${esc(g.term)}</h3><p>${esc(g.def)}</p></li>`).join("") || `<li class="empty">Aucun mot trouvé.</li>`;
}
$("q").addEventListener("input", e => renderGloss(e.target.value));
$("kpis").addEventListener("click", e => {
  const b = e.target.closest("[data-term]"); if (!b) return;
  const t = b.dataset.term; $("q").value = t; renderGloss(t); location.hash = "lexique";
});

/* ---------- NAVIGATION ---------- */
const views = ["aujourdhui", "suisse", "paris", "watchlist", "plus", "secteurs", "historique", "lexique"];
const tabOf = v => ["secteurs", "historique", "lexique"].includes(v) ? "plus" : v;
function route() {
  const h = location.hash.slice(1), v = views.includes(h) ? h : "aujourdhui";
  for (const x of views) $("v-" + x).classList.toggle("on", x === v);
  for (const a of document.querySelectorAll(".tabbar a")) a.dataset.tab === tabOf(v) ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  if (v === "historique") drawRisk();
  if (v === "suisse") drawSmi();
  if (v !== "watchlist" && S.edit) { S.edit = false; renderWatchlist(); }
}
window.addEventListener("hashchange", () => { route(); window.scrollTo(0, 0); });
async function openDate(date) {
  try { S.b = await get(`data/briefings/${date}.json`); renderAll(); location.hash = "aujourdhui"; route(); window.scrollTo(0, 0); }
  catch { toast("Impossible de charger ce briefing."); }
}
function renderAll() { renderToday(); renderSuisse(); renderBets(); renderWatchlist(); renderSectors(); renderHistory(); }

async function boot() {
  try {
    const [idx, P, wl, ch, gloss] = await Promise.all([
      get("data/briefings/index.json"),
      get("data/prices.json").catch(() => ({quotes: {}, tracking: {}})),
      get("config/watchlist.json").catch(() => ({stocks: []})),
      get("config/suisse.json").catch(() => ({stocks: [], fx: []})),
      get("data/glossary.json").catch(() => [])
    ]);
    S.idx = idx.briefings; S.latest = S.idx[0].date; S.P = P; S.wl = wl.stocks || []; S.ch = {stocks: ch.stocks || [], fx: ch.fx || []}; S.gloss = gloss;
    S.b = await get(`data/briefings/${S.latest}.json`);
    renderAll(); renderGloss(); route();
  } catch (err) {
    console.error(err);
    toast("Les données n'ont pas pu être chargées. Recharge la page.");
  }
}
boot();

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
}
