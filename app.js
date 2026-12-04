/* Briefing Bourse — app sans dépendance. Lit les JSON de data/ et config/. */
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const nf = (n, d = 2) => Number(n).toLocaleString("fr-CH", {minimumFractionDigits: d, maximumFractionDigits: d});
const pct = (n, d) => { if (n == null || isNaN(n)) return "—"; const dd = d ?? (Math.abs(n) >= 10 ? 1 : 2); if (Math.abs(n) < 0.5 * 10 ** -dd) return nf(0, dd) + " %"; return (n > 0 ? "+" : "−") + nf(Math.abs(n), dd) + " %"; };
const cls = n => n == null || isNaN(n) || Math.abs(n) < 0.005 ? "fl" : n > 0 ? "up" : "dn";
const rcol = v => v >= 8 ? "var(--red)" : v >= 5 ? "var(--orange)" : "var(--green)";
const money = (v, c) => v == null ? "—" : c === "USD" ? "$" + nf(v) : c === "EUR" ? nf(v) + " €" : nf(v) + (c ? " " + c : "");
const dLong = iso => new Date(iso + "T12:00:00").toLocaleDateString("fr-CH", {weekday: "long", day: "numeric", month: "long", year: "numeric"});
const dShort = iso => new Date(iso + "T12:00:00").toLocaleDateString("fr-CH", {day: "numeric", month: "short"});
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
const get = async p => {
  const r = await fetch(p, {cache: "no-cache"});
  if (!r.ok) throw new Error(p + " : " + r.status);
  if (r.headers.get("X-From-Cache")) S.offlineHit = true;
  return r.json();
};
let toastT;
const toast = m => { const t = $("toast"); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 2600); };

const S = {tr: {trends: [], names: {}}, trRange: 1, trF: "all", prevPx: {}, offlineHit: false, idx: [], latest: null, b: null, P: {quotes: {}, tracking: {}}, wl: [], ch: {stocks: [], fx: []}, allCh: [], gloss: [], theme: "Tout", edit: false};
const Q = () => S.P.quotes || {};
const isLatest = () => S.b && S.b.date === S.latest;
/* un cours n'est « frais » que s'il est aussi récent que le plus récent du groupe */
const freshest = syms => syms.map(s => Q()[s]?.date || "").sort().at(-1) || "";

function spark(all, w = 64, h = 30) {
  const closes = all?.slice(-22);                 // mini-courbe = 1 mois
  if (!closes || closes.length < 2) return `<svg class="spark" aria-hidden="true"></svg>`;
  const mn = Math.min(...closes), mx = Math.max(...closes), rg = mx - mn || 1, n = closes.length;
  const pts = closes.map((c, i) => `${(i / (n - 1) * w).toFixed(1)},${(h - 3 - (c - mn) / rg * (h - 6)).toFixed(1)}`).join(" ");
  const col = closes[n - 1] >= closes[0] ? "var(--green)" : "var(--red)";
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${col}" stroke-width="1.7" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
}
const flash = (sym, q) => q && S.prevPx[sym] != null && S.prevPx[sym] !== q.last ? " flash" : "";
function stockRow(sym, name, sub, {note = "", del = false, lvl = null} = {}) {
  const q = Q()[sym];
  const right = q ? `<b>${lvl ?? money(q.last, q.currency)}</b><span class="pill ${cls(q.change_pct)}${flash(sym, q)}">${pct(q.change_pct)}</span>` : `<span class="sec small">Cours bientôt</span>`;
  return `<li class="stock tap${note ? " stockWrap" : ""}" data-sym="${esc(sym)}" tabindex="0">${del ? `<button class="del" type="button" data-rm="${esc(sym)}" aria-label="Retirer ${esc(sym)}"></button>` : ""}<div class="nm"><div class="sym">${esc(name)}</div><div class="sub">${esc(sub)}</div></div>${q ? spark(q.closes) : ""}<div class="px">${right}</div>${note ? `<p class="wnote">${esc(note)}</p>` : ""}</li>`;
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
  $("agenda").innerHTML = b.agenda.map(agRow).join("");
  agTick();
  $("sources").textContent = "Sources : " + (b.sources || []).join(", ") + ".";

  const past = $("past");
  past.hidden = isLatest();
  if (!isLatest()) past.innerHTML = `<span>Briefing du ${esc(dLong(b.date))}</span><button type="button" id="backLatest">Revenir à aujourd'hui</button>`;
}

/* ---------- AGENDA (ligne dépliable : descriptif, impact par secteur, lien en direct) ---------- */
const safeUrl = u => /^https:\/\//.test(u || "") ? u : "";
// « Ven 4.12 · 14h30 » → instant (heure suisse). Année tirée de la date du briefing.
function zurichTs(y, mo, d, h, mi) {
  const t = Date.UTC(y, mo - 1, d, h, mi);
  const f = new Intl.DateTimeFormat("en-GB", {timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23"});
  const o = Object.fromEntries(f.formatToParts(new Date(t)).map(p => [p.type, +p.value]));
  return t - (Date.UTC(o.year, o.month - 1, o.day, o.hour, o.minute) - t);
}
function agWhen(a) {
  const m = /(\d{1,2})\.(\d{1,2})(?:.*?(\d{1,2})h(\d{2})?)?/.exec(a.when || ""); if (!m || !S.b) return null;
  const [by, bm] = S.b.date.split("-").map(Number), mo = +m[2], y = mo < bm - 6 ? by + 1 : by;
  const timed = m[3] != null;
  return {ts: zurichTs(y, mo, +m[1], timed ? +m[3] : 0, timed ? +(m[4] || 0) : 0), timed};
}
function agStatus(ts, timed) {
  const now = Date.now(), day = 864e5;
  const z = t => new Date(t).toLocaleDateString("fr-CH", {timeZone: "Europe/Zurich"});
  const sameDay = z(now) === z(ts);
  if (timed) {
    if (now >= ts + 2 * 36e5) return {cls: "past", txt: "Passé"};
    if (now >= ts) return {cls: "live", txt: "En cours"};
    const min = Math.round((ts - now) / 6e4);
    if (min < 60) return {cls: "soon", txt: `dans ${min} min`};
    if (sameDay || min < 12 * 60) return {cls: "soon", txt: `dans ${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`};
  } else {
    if (sameDay) return {cls: "soon", txt: "Aujourd'hui"};
    if (now > ts + day) return {cls: "past", txt: "Passé"};
  }
  const j = Math.ceil((ts - now) / day);
  return {cls: "", txt: j <= 1 ? "demain" : `dans ${j} j`};
}
function agTick() {
  for (const li of document.querySelectorAll("li.ag[data-ts]")) {
    const st = agStatus(+li.dataset.ts, li.dataset.timed === "1"), c = li.querySelector(".cd");
    c.textContent = st.txt; c.className = "cd " + st.cls; li.classList.toggle("done", st.cls === "past");
  }
  renderNextEv();
}
setInterval(agTick, 30000);
/* Fichier calendrier (.ics) : l'iPhone propose « Ajouter au calendrier », avec rappel 30 min avant */
const icsName = a => (a.what || "evenement").split(/[:(]/)[0].trim().slice(0, 40).replace(/[^\p{L}\p{N} _-]/gu, "") || "evenement";
const icsEsc = t => String(t || "").replace(/\\/g, "\\\\").replace(/[;,]/g, m => "\\" + m).replace(/\n/g, "\\n");
function icsHref(a, w) {
  const u = t => new Date(t).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const d = t => new Date(t).toLocaleDateString("sv-SE", {timeZone: "Europe/Zurich"}).replace(/-/g, "");
  const top = (a.impact || []).slice().sort((x, y) => y.prob - x.prob).slice(0, 3).map(x => `${x.sector} ${x.prob} %`).join(", ");
  const desc = [a.detail, top && "Secteurs touchés (estimation) : " + top, a.live?.url && "En direct : " + a.live.url, "Briefing Bourse · pas un conseil financier."].filter(Boolean).join("\n\n");
  const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Briefing Bourse//FR", "BEGIN:VEVENT",
    `UID:${w.ts}-${icsName(a).replace(/\s/g, "")}@briefing-bourse`, `DTSTAMP:${u(Date.now())}`,
    ...(w.timed ? [`DTSTART:${u(w.ts)}`, `DTEND:${u(w.ts + 36e5)}`] : [`DTSTART;VALUE=DATE:${d(w.ts)}`, `DTEND;VALUE=DATE:${d(w.ts + 864e5 + 36e5)}`]),
    `SUMMARY:${icsEsc(a.what)}`, `DESCRIPTION:${icsEsc(desc)}`, ...(a.live?.url ? [`URL:${a.live.url}`] : []),
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsEsc(a.what)}`, `TRIGGER:${w.timed ? "-PT30M" : "PT9H"}`, "END:VALARM",
    "END:VEVENT", "END:VCALENDAR"];
  return "data:text/calendar;charset=utf-8," + encodeURIComponent(L.join("\r\n"));
}
function agRow(a, i) {
  const imp = (a.impact || []).slice().sort((x, y) => y.prob - x.prob);
  const url = safeUrl(a.live?.url), syms = a.symbols || [];
  const w = agWhen(a), cd = w ? `<span class="cd"></span>` : "";
  const ts = w ? ` data-ts="${w.ts}" data-timed="${w.timed ? 1 : 0}"` : "";
  const more = a.detail || a.result || imp.length || url || syms.length || w;
  if (!more) return `<li class="ag" data-i="${i}"${ts}><div class="ag-hd"><span class="t">${esc(a.when)}</span>${cd}<span class="w">${esc(a.what)}</span></div></li>`;
  return `<li class="ag tap" data-i="${i}"${ts} role="button" tabindex="0" aria-expanded="false"><div class="ag-hd"><span class="t">${esc(a.when)}</span>${cd}<span class="w">${esc(a.what)}</span><svg class="chev"><use href="#i-chev"/></svg></div>
    <div class="ag-more" hidden>
      ${a.result ? `<div class="ag-res"><b>Résultat</b><p>${esc(a.result)}</p></div>` : ""}
      ${a.detail ? `<p class="ag-d">${esc(a.detail)}</p>` : ""}
      ${syms.length ? `<div class="ag-syms">${syms.map(sy => { const q = Q()[sy]; return `<button type="button" class="ag-sym" data-sym="${esc(sy)}"><b>${esc(sy)}</b>${q ? ` <span class="${cls(q.change_pct)}">${pct(q.change_pct)}</span>` : ""}</button>`; }).join("")}</div>` : ""}
      ${imp.length ? `<div class="ag-imp"><b>Chance d'influencer (estimation)</b>${imp.map(x => `<div class="ag-s"><div class="row-sb"><span>${esc(x.sector)}</span><span class="p">${esc(x.prob)} %</span></div><div class="meter"><i style="width:${Math.max(0, Math.min(100, x.prob))}%"></i></div>${x.why ? `<p>${esc(x.why)}</p>` : ""}</div>`).join("")}</div>` : ""}
      <div class="ag-acts">${url ? `<a class="ag-live" href="${esc(url)}" target="_blank" rel="noopener"><span class="dot" aria-hidden="true"></span>${esc(a.live.label || "Suivre en direct")}</a>` : ""}${w && agStatus(w.ts, w.timed).cls !== "past" ? `<a class="ag-cal" href="${icsHref(a, w)}" download="${esc(icsName(a))}.ics"><svg aria-hidden="true"><use href="#i-cal"/></svg>Ajouter au calendrier</a>` : ""}</div>
    </div></li>`;
}
function toggleAg(li) {
  const m = li.querySelector(".ag-more"); if (!m) return;
  const open = m.hidden; m.hidden = !open; li.setAttribute("aria-expanded", open);
}
$("agenda").addEventListener("click", e => {
  const sb = e.target.closest(".ag-sym"); if (sb) { openSheet(sb.dataset.sym, sb); return; }
  if (e.target.closest("a")) return;
  const li = e.target.closest("li.ag.tap"); if (li) toggleAg(li);
});
$("agenda").addEventListener("keydown", e => {
  const li = e.target.closest("li.ag.tap");
  if (li && e.target === li && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); toggleAg(li); }
});

// Carte « Prochain événement » en haut d'Aujourd'hui
function renderNextEv() {
  const el = $("nextEv"); if (!el || !S.b) return;
  const now = Date.now();
  const nx = isLatest() ? S.b.agenda.map((a, i) => ({a, i, w: agWhen(a)})).filter(x => x.w && agStatus(x.w.ts, x.w.timed).cls !== "past").sort((x, y) => x.w.ts - y.w.ts)[0] : null;
  if (!nx) { el.hidden = true; return; }
  const st = agStatus(nx.w.ts, nx.w.timed), top = (nx.a.impact || []).slice().sort((x, y) => y.prob - x.prob)[0];
  el.hidden = false; el.dataset.i = nx.i;
  el.innerHTML = `<div class="row-sb"><span class="cap">Prochain événement</span><span class="cd ${st.cls}">${esc(st.txt)}</span></div>
    <h3>${esc(nx.a.what)}</h3><p class="sec small">${esc(nx.a.when)}${top ? ` · touche surtout ${esc(top.sector)} (${esc(top.prob)} %)` : ""}</p>`;
}
$("nextEv").addEventListener("click", () => {
  const li = document.querySelector(`#agenda li[data-i="${$("nextEv").dataset.i}"]`); if (!li) return;
  if (li.classList.contains("tap") && li.querySelector(".ag-more").hidden) toggleAg(li);
  li.scrollIntoView({behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center"});
});
const agFor = sym => (S.b?.agenda || []).filter(a => (a.symbols || []).includes(sym) && (!agWhen(a) || agStatus(agWhen(a).ts, agWhen(a).timed).cls !== "past"));

/* ---------- PARIS (carte partagée avec l'onglet Suisse) ---------- */
function betCard(x) {
  const q = Q()[x.symbol], on = inWl(x.symbol);
  return `<article class="card bet tap" data-sym="${esc(x.symbol)}"><div class="hd"><div><h3>${esc(x.name)}</h3><div class="tk">${esc(x.symbol)} · ${esc(x.exchange)} · ${esc(x.theme)}</div></div><div class="rk" style="background:${rcol(x.risk)}" aria-label="Risque ${esc(x.risk)} sur 10">${esc(x.risk)}</div></div>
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
  $("track").innerHTML = rows.map(r => `<li class="stock tap" data-sym="${esc(r.sym)}" tabindex="0"><div class="nm"><div class="sym">${esc(r.bet?.name || r.q?.name || r.sym)}</div><div class="sub">Signalée le ${esc(dShort(r.t.first_date))} à ${money(r.t.first_price, r.t.currency)}${r.bet ? " · risque " + esc(r.bet.risk) + "/10" : ""}</div></div><div class="px"><b>${r.q ? money(r.q.last, r.q.currency) : "—"}</b><span class="pill ${cls(r.perf)}">${pct(r.perf)}</span></div></li>`).join("")
    || `<li class="empty">Le suivi démarre à la première mise à jour des cours.</li>`;
  $("trackNote").textContent = "Cours de clôture la veille du briefing où l'action est apparue, comparé au dernier cours. Gagnants et perdants restent affichés.";
}
document.addEventListener("click", e => {
  const s = e.target.closest("[data-star]"); if (!s) return;
  const sym = s.dataset.star, on = inWl(sym);
  on ? removeFromWl(sym) : addToWl(sym);
  toast(on ? "Retirée de ta watchlist" : "Ajoutée à ta watchlist");
  renderBets(); renderSuisse(); renderWatchlist(); if (SH.sym) fillSheet();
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
  const c1 = smi?.closes?.slice(-22), m1 = c1?.length > 1 ? (c1.at(-1) / c1[0] - 1) * 100 : null;
  $("smiNote").textContent = m1 != null ? `Sur un mois : ${pct(m1)}` : "La courbe apparaît après la première mise à jour des cours.";
  drawSmi();
  $("bnsRate").textContent = C.bns.rate; $("bnsNext").textContent = C.bns.next; $("bnsText").textContent = C.bns.text;
  $("fx").innerHTML = S.ch.fx.map(f => { const q = Q()[f.symbol]; return `<li class="stock tap" data-sym="${esc(f.symbol)}" tabindex="0"><div class="nm"><div class="sym">${esc(f.short)}</div><div class="sub">${esc(f.name)}</div></div>${q ? spark(q.closes) : ""}<div class="px"><b>${q ? nf(q.last, 4) : "—"}</b>${q ? `<span class="pill ${cls(q.change_pct)}">${pct(q.change_pct)}</span>` : ""}</div></li>`; }).join("");
  $("fxNote").textContent = C.fx_note || "";

  const pool = S.allCh.length ? S.allCh : S.ch.stocks;
  const syms = pool.map(s => s.symbol), fresh = freshest(syms);
  const live = pool.map(s => ({...s, q: Q()[s.symbol]})).filter(s => s.q && s.q.date === fresh && s.q.change_pct != null);
  const sorted = [...live].sort((a, b) => b.q.change_pct - a.q.change_pct);
  const row = s => stockRow(s.symbol, s.name, s.sector || "Bourse suisse");
  $("h-up").textContent = `Plus fortes hausses`; $("h-dn").textContent = `Plus fortes baisses`;
  $("chMovNote").textContent = live.length ? `Parmi les ${live.length} actions suisses cotées aujourd'hui. Les petites sociétés peuvent bouger fort sur peu d'échanges.` : "";
  $("chUp").innerHTML = sorted.slice(0, 5).map(row).join("") || `<li class="empty">Après la prochaine mise à jour des cours.</li>`;
  $("chDn").innerHTML = sorted.slice(-5).reverse().map(row).join("") || `<li class="empty">Après la prochaine mise à jour des cours.</li>`;
  $("chAll").innerHTML = [...S.ch.stocks].sort((a, b) => a.name.localeCompare(b.name, "fr")).map(row).join("");
  $("chNews").innerHTML = C.news.map(n => `<li><h3>${esc(n.title)}</h3><p>${esc(n.text)}</p></li>`).join("");
  $("chBets").innerHTML = [...C.bets].sort((a, b) => b.risk - a.risk).map(betCard).join("");
  $("chNote").textContent = C.note || "";
}
const smiSvg = $("smiChart");
function drawSmi() {
  const c = Q()["^SSMI"]?.closes?.slice(-22), W = smiSvg.clientWidth, H = smiSvg.clientHeight;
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
/* index de recherche : toutes les actions suisses + paris + watchlist + tout ce qui a un cours */
function searchIndex() {
  const m = new Map();
  const add = (sym, name, sub) => { if (!m.has(sym)) m.set(sym, {sym, name, sub: sub || ""}); };
  for (const x of S.wl) add(x.symbol, x.name, "");
  for (const x of S.ch.stocks) add(x.symbol, x.name, x.sector);
  for (const x of S.allCh) add(x.symbol, x.name, x.sector || "Bourse suisse");
  for (const x of allBets()) add(x.symbol, x.name, x.theme);
  for (const t of S.tr.trends) { add(t.etf.symbol, t.etf.name, "ETF · " + t.short); for (const sym of t.stocks) add(sym, S.tr.names[sym] || sym, t.short); }
  for (const [sym, q] of Object.entries(Q())) if (!sym.startsWith("^") && !sym.endsWith("=X")) add(sym, q.name || sym, "");
  return [...m.values()];
}
const nameOf = sym => S.wl.find(x => x.symbol === sym)?.name || S.tr.names[sym] || S.tr.trends.find(t => t.etf.symbol === sym)?.etf.name || S.allCh.find(x => x.symbol === sym)?.name || S.ch.stocks.find(x => x.symbol === sym)?.name || allBets().find(x => x.symbol === sym)?.name || Q()[sym]?.name || sym;
const WL = {sort: (() => { try { return localStorage.getItem("bb-sort") || "perso"; } catch { return "perso"; } })()};
function wlSymbols() {
  const hidden = store.get("bb-hidden");
  return [...new Set([...S.wl.map(x => x.symbol), ...store.get("bb-added"), ...store.get("bb-stars")])].filter(s => !hidden.includes(s));
}
const inWl = sym => wlSymbols().includes(sym);
function addToWl(sym) {
  store.set("bb-hidden", store.get("bb-hidden").filter(x => x !== sym));
  if (!inWl(sym)) { const a = store.get("bb-added"); a.push(sym); store.set("bb-added", a); }
}
function removeFromWl(sym) {
  store.set("bb-added", store.get("bb-added").filter(x => x !== sym));
  store.set("bb-stars", store.get("bb-stars").filter(x => x !== sym));
  if (S.wl.some(w => w.symbol === sym)) store.set("bb-hidden", [...new Set([...store.get("bb-hidden"), sym])]);
}
function renderWatchlist() {
  const notes = S.b.watchlist_notes || {};
  let list = wlSymbols();
  if (WL.sort === "var") list = [...list].sort((a, b) => (Q()[b]?.change_pct ?? -1e9) - (Q()[a]?.change_pct ?? -1e9));
  if (WL.sort === "nom") list = [...list].sort((a, b) => nameOf(a).localeCompare(nameOf(b), "fr"));
  $("wl").innerHTML = list.map(sym => {
    const bet = allBets().find(x => x.symbol === sym);
    const ev = agFor(sym)[0], evw = ev && agWhen(ev);
    return stockRow(sym, nameOf(sym), sym + (bet ? ` · pari ${bet.risk}/10` : "") + (ev ? ` · 📅 ${evw ? agStatus(evw.ts, evw.timed).txt : ev.when}` : ""), {note: notes[sym], del: S.edit});
  }).join("") || `<li class="empty">Ta watchlist est vide. Cherche une action ci-dessus.</li>`;
  for (const b of $("wlSort").children) b.setAttribute("aria-pressed", b.dataset.s === WL.sort);
  $("wlCount").textContent = `${list.length} action${list.length > 1 ? "s" : ""}`;
  $("editBtn").textContent = S.edit ? "OK" : "Modifier";
  $("editBtn").style.fontWeight = S.edit ? "600" : "400";
  // résumé du jour
  const ch = list.map(s => Q()[s]?.change_pct).filter(v => v != null);
  const up = ch.filter(v => v > 0.005).length, dn = ch.filter(v => v < -0.005).length, avg = ch.length ? ch.reduce((a, b) => a + b, 0) / ch.length : null;
  const best = [...list].filter(s => Q()[s]?.change_pct != null).sort((a, b) => Q()[b].change_pct - Q()[a].change_pct);
  $("wlSum").innerHTML = ch.length ? `<div class="row-sb"><div><p class="cap">Ta watchlist aujourd'hui</p><p class="bigNum ${cls(avg)}">${pct(avg)}</p><p class="sec small">en moyenne · <span class="up">${up} en hausse</span> · <span class="dn">${dn} en baisse</span></p></div>
    <div class="bars" aria-hidden="true"><span style="flex:${up || 0.001};background:var(--green)"></span><span style="flex:${dn || 0.001};background:var(--red)"></span></div></div>
    <p class="small mt12">Meilleure : <b class="tap" data-sym="${esc(best[0])}">${esc(nameOf(best[0]))}</b> <span class="up">${pct(Q()[best[0]].change_pct)}</span> · Pire : <b class="tap" data-sym="${esc(best.at(-1))}">${esc(nameOf(best.at(-1)))}</b> <span class="${cls(Q()[best.at(-1)].change_pct)}">${pct(Q()[best.at(-1)].change_pct)}</span></p>`
    : `<p class="sec small">Le résumé du jour apparaît dès que les cours de tes actions sont disponibles.</p>`;
}
function renderSugg() {
  const q = norm($("addSym").value.trim());
  const box = $("sugg");
  if (!q) { box.hidden = true; box.innerHTML = ""; return; }
  const res = searchIndex().map(x => {
    const n = norm(x.name), sy = norm(x.sym);
    const score = sy === q || sy.split(".")[0] === q ? 0 : n.startsWith(q) ? 1 : sy.startsWith(q) ? 2 : n.split(/[\s\-+&]/).some(w => w.startsWith(q)) ? 3 : n.includes(q) ? 4 : 9;
    return {...x, score};
  }).filter(x => x.score < 9).sort((a, b) => a.score - b.score || a.name.localeCompare(b.name, "fr")).slice(0, 8);
  const raw = $("addSym").value.trim().toUpperCase();
  const rawOk = /^[A-Z0-9.^=\-]{1,16}$/.test(raw) && !res.some(r => r.sym === raw) && (!res.length || raw.includes("."));
  box.innerHTML = res.map(r => {
    const q2 = Q()[r.sym], has = inWl(r.sym);
    return `<li class="stock tap" data-sym="${esc(r.sym)}" tabindex="0"><div class="nm"><div class="sym">${esc(r.name)}</div><div class="sub">${esc(r.sym)}${r.sub ? " · " + esc(r.sub) : ""}</div></div>${q2 ? `<div class="px"><b>${money(q2.last, q2.currency)}</b><span class="pill ${cls(q2.change_pct)}">${pct(q2.change_pct)}</span></div>` : ""}<button class="addb${has ? " on" : ""}" type="button" data-add="${esc(r.sym)}" aria-label="${has ? "Déjà dans" : "Ajouter à"} ta watchlist : ${esc(r.name)}">${has ? "✓" : "+"}</button></li>`;
  }).join("") + (rawOk ? `<li class="stock"><div class="nm"><div class="sym">Ajouter « ${esc(raw)} »</div><div class="sub">Symbole Yahoo Finance (ex. AAPL, RHM.DE)</div></div><button class="addb" type="button" data-add="${esc(raw)}" aria-label="Ajouter ${esc(raw)}">+</button></li>` : "")
    || `<li class="empty">Aucune action trouvée.</li>`;
  box.hidden = false;
}
$("addSym").addEventListener("input", renderSugg);
$("addForm").addEventListener("submit", e => {
  e.preventDefault();
  const first = $("sugg").querySelector("[data-add]");
  if (first) first.click();
});
$("sugg").addEventListener("click", e => {
  const b = e.target.closest("[data-add]"); if (!b) return;
  const sym = b.dataset.add;
  if (inWl(sym)) { toast("Déjà dans ta watchlist"); return; }
  addToWl(sym); toast(nameOf(sym) + " ajouté");
  $("addMsg").textContent = Q()[sym] ? "" : `${sym} ajouté. Son cours sera récupéré si c'est un symbole Yahoo valide (ajoute-le à config/watchlist.json ou demande-le à Claude).`;
  renderWatchlist(); renderSugg(); renderBets(); if (SH.sym) fillSheet();
});
$("editBtn").addEventListener("click", () => { S.edit = !S.edit; renderWatchlist(); });
$("wlSort").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; WL.sort = b.dataset.s; try { localStorage.setItem("bb-sort", WL.sort); } catch {} renderWatchlist(); });
$("wl").addEventListener("click", e => {
  const b = e.target.closest("[data-rm]"); if (!b) return;
  removeFromWl(b.dataset.rm); toast(nameOf(b.dataset.rm) + " retiré"); renderWatchlist(); renderBets(); renderSuisse();
});


/* ---------- TENDANCES ---------- */
function perf(sym, months) {
  const c = Q()[sym]?.closes; if (!c || c.length < 2) return null;
  const n = months === 1 ? 22 : 63;
  if (c.length < Math.min(n, 15)) return null;
  const base = c[Math.max(0, c.length - 1 - n)];
  return (c.at(-1) / base - 1) * 100;
}
function momentum(t) {
  const m1 = perf(t.etf.symbol, 1), m3 = perf(t.etf.symbol, 3);
  if (m1 == null) return {label: "Pas encore de données", cls: "c-fl", score: null, m1, m3};
  const sc = m3 == null ? m1 : 0.6 * m1 + 0.4 * (m3 / 3);
  const [label, c] = sc > 6 ? ["En forte hausse", "c-up"] : sc > 1.5 ? ["En hausse", "c-up"] : sc > -1.5 ? ["Stable", "c-fl"] : sc > -6 ? ["En baisse", "c-dn"] : ["En forte baisse", "c-dn"];
  return {label, cls: c, score: sc, m1, m3};
}
const riskTxt = r => r <= 4 ? "faible" : r <= 7 ? "moyen" : "spéculatif";
function chips(list) {
  return list.map(sym => { const q = Q()[sym]; return `<button class="chipbtn" type="button" data-open="${esc(sym)}">${esc(S.tr.names[sym] || nameOf(sym))}${q?.change_pct != null ? ` <span class="${cls(q.change_pct)}">${pct(q.change_pct)}</span>` : ""}</button>`; }).join("");
}
function renderTrends() {
  const T = S.tr.trends; if (!T.length) return;
  for (const b of $("trRange").children) b.setAttribute("aria-pressed", +b.dataset.r === S.trRange);
  const rows = T.map(t => ({t, v: perf(t.etf.symbol, S.trRange)})).filter(r => r.v != null).sort((a, b) => b.v - a.v);
  const mx = Math.max(2, ...rows.map(r => Math.abs(r.v)));
  $("trMom").innerHTML = rows.map(r => `<li class="tap" data-open="${esc(r.t.etf.symbol)}"><span class="nm">${esc(r.t.short)}</span><span class="mbar"><i style="${r.v >= 0 ? "left:50%" : "right:50%"};width:${Math.abs(r.v) / mx * 50}%;background:var(${r.v >= 0 ? "--green" : "--red"})"></i></span><span class="v ${cls(r.v)}">${pct(r.v, 1)}</span></li>`).join("")
    || `<li class="empty">L'élan apparaît après la prochaine mise à jour des cours.</li>`;
  $("trMomNote").textContent = rows.length ? `Variation de l'ETF de chaque tendance sur ${S.trRange === 1 ? "1 mois" : "3 mois"}. Touche une barre pour voir le graphique.` : "";
  const notes = S.b.tendances_notes || {};
  const keep = t => S.trF === "all" || (S.trF === "low" && t.risk <= 4) || (S.trF === "mid" && t.risk >= 5 && t.risk <= 7) || (S.trF === "high" && t.risk >= 8);
  $("trCards").innerHTML = T.filter(keep).map(t => {
    const m = momentum(t), q = Q()[t.etf.symbol];
    return `<article class="card trend" id="tr-${esc(t.id)}">
      <div class="hd"><div><h3>${esc(t.name)}</h3><div class="tk">Horizon : ${esc(t.horizon)} · risque ${riskTxt(t.risk)}</div></div><div class="rk" style="background:${rcol(t.risk)}" aria-label="Risque ${esc(t.risk)} sur 10">${esc(t.risk)}</div></div>
      <div class="trm"><span class="chip ${m.cls}">${esc(m.label)}</span><span class="small">1 mois <b class="${cls(m.m1)}">${pct(m.m1, 1)}</b> · 3 mois <b class="${cls(m.m3)}">${pct(m.m3, 1)}</b></span></div>
      ${notes[t.id] ? `<p class="wnote">${esc(notes[t.id])}</p>` : ""}
      <p class="small">${esc(t.why)}</p>
      <div class="ud"><div class="a"><b>Ce qui la pousse</b>${esc(t.drivers)}</div><div class="b"><b>Ce qui peut la casser</b>${esc(t.dangers)}</div></div>
      <div class="how"><p class="cap">Comment y investir</p>
        <button class="etf tap" type="button" data-open="${esc(t.etf.symbol)}"><span><b>${esc(t.etf.symbol)}</b> · ${esc(t.etf.name)}<br><span class="sec small">ETF · ${esc(t.etf.where)}</span></span>${q ? `<span class="px"><b>${money(q.last, q.currency)}</b><span class="pill ${cls(q.change_pct)}">${pct(q.change_pct)}</span></span>` : ""}</button>
        ${t.stocks.length ? `<p class="sec small mt4">Actions liées</p><div class="chips">${chips(t.stocks)}</div>` : ""}
        ${t.swiss.length ? `<p class="sec small mt4">Côté suisse</p><div class="chips">${chips(t.swiss)}</div>` : ""}
      </div></article>`;
  }).join("");
}
$("trRange").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; S.trRange = +b.dataset.r; renderTrends(); });
$("trFilter").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; S.trF = b.dataset.f; for (const x of $("trFilter").children) x.setAttribute("aria-pressed", x === b); renderTrends(); });
document.addEventListener("click", e => { const b = e.target.closest("[data-open]"); if (b) openSheet(b.dataset.open, b); });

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


/* ---------- CONVERSION EN FRANCS ---------- */
function chfRate(cur) {
  if (cur === "CHF") return 1;
  if (cur === "USD") return Q()["CHF=X"]?.last ?? null;
  if (cur === "EUR") return Q()["EURCHF=X"]?.last ?? null;
  return null;
}
const pxCHF = sym => { const q = Q()[sym]; if (!q) return null; const r = chfRate(q.currency); return r == null ? null : q.last * r; };
const chf = v => nf(v, 2) + " CHF";

/* ---------- PORTEFEUILLE FICTIF ---------- */
const PF0 = () => ({start: 10000, cash: 10000, created: new Date().toISOString(), pos: {}, log: []});
const pfGet = () => { try { return JSON.parse(localStorage.getItem("bb-pf")) || PF0(); } catch { return PF0(); } };
const pfSet = pf => { try { localStorage.setItem("bb-pf", JSON.stringify(pf)); } catch {} };
function pfValue(pf) {
  let v = pf.cash;
  for (const [sym, p] of Object.entries(pf.pos)) { const x = pxCHF(sym); v += x == null ? p.cost : p.qty * x; }
  return v;
}
function renderPf() {
  const pf = pfGet(), total = pfValue(pf), pnl = (total / pf.start - 1) * 100;
  $("pfTotal").textContent = chf(total);
  $("pfPnl").className = "pill " + cls(pnl); $("pfPnl").textContent = pct(pnl);
  $("pfSub").textContent = `Départ : ${chf(pf.start)} le ${dShort(pf.created.slice(0, 10))} · Liquidités : ${chf(pf.cash)}`;
  const pos = Object.entries(pf.pos);
  $("pfPos").innerHTML = pos.map(([sym, p]) => {
    const x = pxCHF(sym), val = x == null ? p.cost : p.qty * x, g = (val / p.cost - 1) * 100;
    const bet = allBets().find(b => b.symbol === sym);
    return `<li class="stock tap" data-sym="${esc(sym)}" tabindex="0"><div class="nm"><div class="sym">${esc(bet?.name || Q()[sym]?.name || sym)}</div><div class="sub">${esc(sym)} · investi ${chf(p.cost)}${bet ? " · risque " + esc(bet.risk) + "/10" : ""}</div></div><div class="px"><b>${chf(val)}</b><span class="pill ${cls(g)}">${pct(g)}</span></div></li>`;
  }).join("") || `<li class="empty">Aucune position. Touche une action, puis « Acheter ».</li>`;
  $("pfLog").innerHTML = pf.log.slice(-8).reverse().map(l => `<li><div class="nm grow"><div class="strong">${l.side === "buy" ? "Achat" : "Vente"} · ${esc(l.sym)}</div><div class="sec small">${esc(dShort(l.d.slice(0, 10)))} · ${nf(l.qty, 4)} action(s)</div></div><b class="${l.side === "buy" ? "" : "up"}">${l.side === "buy" ? "−" : "+"}${chf(l.chf)}</b></li>`).join("") || `<li class="empty">Pas encore d'ordre.</li>`;
}
let resetArm = 0;
$("pfReset").addEventListener("click", () => {
  if (Date.now() - resetArm > 4000) { resetArm = Date.now(); $("pfReset").textContent = "Touche encore pour confirmer"; return; }
  pfSet(PF0()); resetArm = 0; $("pfReset").textContent = "Recommencer avec 10 000 CHF"; renderPf(); toast("Portefeuille remis à 10 000 CHF");
});
const W = {tab: (() => { try { return localStorage.getItem("bb-wtab") || "list"; } catch { return "list"; } })()};
function showWTab() {
  for (const b of $("wlTabs").children) b.setAttribute("aria-pressed", b.dataset.w === W.tab);
  $("pfPane").hidden = W.tab !== "pf"; $("wlPane").hidden = W.tab === "pf"; $("editBtn").hidden = W.tab === "pf";
}
$("wlTabs").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; W.tab = b.dataset.w; try { localStorage.setItem("bb-wtab", W.tab); } catch {} showWTab(); });
showWTab();

/* ---------- BOT DE TRADING FICTIF ---------- */
function botChart(svg, hist, bench0) {
  const W2 = svg.clientWidth, H = svg.clientHeight;
  if (!W2 || !H) return;
  if (!hist || hist.length < 2) { svg.innerHTML = `<text x="${W2 / 2}" y="${H / 2}" text-anchor="middle" font-size="14" fill="var(--sec)">La courbe apparaît après le 2e jour de trading</text>`; return; }
  const ser = [
    {k: "spx", col: "var(--sec)", v: hist.map(h => h.spx && bench0["^GSPC"] ? h.spx / bench0["^GSPC"] * 100 : null)},
    {k: "smi", col: "var(--red)", v: hist.map(h => h.smi && bench0["^SSMI"] ? h.smi / bench0["^SSMI"] * 100 : null)},
    {k: "bot", col: "var(--blue)", v: hist.map(h => h.v / 100)}
  ];
  const all = ser.flatMap(x => x.v).filter(v => v != null);
  const mn = Math.min(...all, 100), mx = Math.max(...all, 100), rg = mx - mn || 1, n = hist.length, T = 8, B = 8;
  const x = i => i * W2 / (n - 1), y = v => T + (mx - v) / rg * (H - T - B);
  svg.innerHTML = `<line x1="0" x2="${W2}" y1="${y(100)}" y2="${y(100)}" stroke="var(--sep)" stroke-dasharray="4 4"/>` +
    ser.map(z => `<polyline points="${z.v.map((v, i) => v == null ? "" : `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}" fill="none" stroke="${z.col}" stroke-width="${z.k === "bot" ? 2.6 : 1.6}" stroke-linejoin="round" stroke-linecap="round"/>`).join("");
}
const BOT = {k: (() => { try { return localStorage.getItem("bb-bot") || "agressif"; } catch { return "agressif"; } })()};
$("botTabs").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; BOT.k = b.dataset.b; try { localStorage.setItem("bb-bot", BOT.k); } catch {} renderBot(); });
function botValue(B) {
  if (!B) return null;
  return B.cash + Object.entries(B.positions || {}).reduce((a, [sym, p]) => { const q = Q()[sym], r = q && chfRate(q.currency); return a + (q && r ? p.qty * q.last * r : p.cost); }, 0);
}
function renderBot() {
  for (const b of $("botTabs").children) b.setAttribute("aria-pressed", b.dataset.b === BOT.k);
  const va = botValue(S.bots?.agressif), vp = botValue(S.bots?.prudent);
  $("botDuel").innerHTML = va != null && vp != null ? `Duel depuis le départ : 🔥 <b class="${cls(va / 100 - 100)}">${pct(va / 100 - 100)}</b> · 🛡️ <b class="${cls(vp / 100 - 100)}">${pct(vp / 100 - 100)}</b>` : "";
  const B = S.bots?.[BOT.k];
  $("botCap").textContent = `Valeur du bot ${BOT.k} · départ 10 000 CHF`;
  $("botRules").innerHTML = (B?.rules || []).map(([t, x]) => `<li><div class="nm grow"><div class="strong">${esc(t)}</div><div class="sec small">${esc(x)}</div></div></li>`).join("");
  if (!B) { $("botTotal").textContent = "—"; $("botRegime").textContent = "Ce bot démarre ce soir, après la clôture de Wall Street."; for (const id of ["botPos", "botLog", "botRadar"]) $(id).innerHTML = ""; return; }
  const pos = Object.entries(B.positions || {});
  const live = sym => { const q = Q()[sym], r = q && chfRate(q.currency); return q && r ? {last: q.last, chf: q.last * r} : null; };
  const total = B.cash + pos.reduce((a, [sym, p]) => { const l = live(sym); return a + (l ? p.qty * l.chf : p.cost); }, 0);
  const pnl = (total / B.start - 1) * 100;
  $("botTotal").textContent = chf(total);
  $("botPnl").className = "pill " + cls(pnl); $("botPnl").textContent = pct(pnl);
  const bm = (sym) => { const q = Q()[sym], b0 = B.bench0?.[sym]; return q && b0 ? (q.last / b0 - 1) * 100 : null; };
  const smi = bm("^SSMI"), spx = bm("^GSPC");
  $("botVs").innerHTML = `<span>Même période : SMI <b class="${cls(smi)}">${pct(smi)}</b></span><span>S&amp;P 500 <b class="${cls(spx)}">${pct(spx)}</b></span>`;
  $("botSub").textContent = `Démarré le ${dShort(B.created)} · liquidités ${chf(B.cash)} · dernière décision le ${dShort(B.history?.at(-1)?.d || B.created)}`;
  botChart($("botChart"), B.history, B.bench0 || {});
  const a = B.analysis || {};
  $("botRegime").textContent = (a.regime || "") + (a.breadth != null ? ` ${a.breadth} % des actions qu'il surveille sont au-dessus de leur moyenne 50 jours.` : "");
  $("botPos").innerHTML = pos.map(([sym, p]) => {
    const l = live(sym), g = l ? (l.last / p.entry - 1) * 100 : null, val = l ? p.qty * l.chf : p.cost;
    const nm = B.trades.findLast?.(t => t.sym === sym)?.name || sym;
    const stop = Math.max(p.entry * 0.85, p.peak * 0.8);
    return `<li class="stock tap" data-sym="${esc(sym)}" tabindex="0"><div class="nm"><div class="sym">${esc(nm)}</div><div class="sub">achat ${money(p.entry, p.ccy)} · stop ${nf(stop)}</div></div><div class="px"><b>${chf(val)}</b><span class="pill ${cls(g)}">${pct(g)}</span></div></li>`;
  }).join("") || `<li class="empty">Aucune position : le bot est 100 % en cash.</li>`;
  $("botLog").innerHTML = (B.trades || []).slice(-10).reverse().map(t => `<li class="tap" data-sym="${esc(t.sym)}"><div class="nm grow"><div class="strong"><span class="${t.side === "buy" ? "bbuy" : "bsell"}">${t.side === "buy" ? "Achat" : "Vente"}</span> · ${esc(t.name)}${t.pnl != null ? ` <span class="${cls(t.pnl)}">${pct(t.pnl, 1)}</span>` : ""}</div><div class="sec small">${esc(dShort(t.d))} · ${chf(t.chf)} à ${money(t.price, t.ccy)}</div><div class="why">${esc(t.why)}</div></div></li>`).join("") || `<li class="empty">Pas encore d'ordre.</li>`;
  const firm = n => String(n).split(" (")[0].toLowerCase(), held = new Set(pos.map(([sym]) => firm(B.trades.findLast?.(t => t.sym === sym)?.name || sym)));
  $("botRadar").innerHTML = (a.radar || []).filter(r => !B.positions?.[r.sym] && !held.has(firm(r.name))).slice(0, 6).map(r => stockRow(r.sym, r.name, `${pct(r.r21, 1)} en 1 mois · ${pct(r.r63, 1)} en 3`)).join("") || `<li class="empty">Aucune action ne passe les filtres en ce moment.</li>`;
}

/* ---------- FICHE D'UNE ACTION ---------- */
const SH = {sym: null, range: 22, back: null};
function lineChart(svg, c) {
  const W2 = svg.clientWidth, H = svg.clientHeight;
  if (!W2 || !H) return;
  if (!c || c.length < 2) { svg.innerHTML = `<text x="${W2 / 2}" y="${H / 2}" text-anchor="middle" font-size="14" fill="var(--sec)">Graphique après la prochaine mise à jour des cours</text>`; return; }
  const mn = Math.min(...c), mx = Math.max(...c), rg = mx - mn || 1, n = c.length, T = 16, B = 20;
  const x = i => i * W2 / (n - 1), y = v => T + (mx - v) / rg * (H - T - B);
  const col = c[n - 1] >= c[0] ? "var(--green)" : "var(--red)", id = "g" + svg.id;
  const line = c.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const d = mx >= 1000 ? 0 : 2;
  svg.innerHTML = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".28"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>
    <polygon points="0,${H - B} ${line} ${W2},${H - B}" fill="url(#${id})"/>
    <polyline points="${line}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
    <line x1="0" x2="${W2}" y1="${H - B}" y2="${H - B}" stroke="var(--sep)"/>
    <text x="${W2}" y="${T - 4}" text-anchor="end" font-size="12" fill="var(--sec)">max ${nf(mx, d)}</text>
    <text x="${W2}" y="${H - 5}" text-anchor="end" font-size="12" fill="var(--sec)">min ${nf(mn, d)}</text>`;
}
function fillSheet() {
  const sym = SH.sym, q = Q()[sym], bet = allBets().find(b => b.symbol === sym);
  const trEtf = S.tr.trends.find(t => t.etf.symbol === sym);
  const name = bet?.name || trEtf?.etf.name || S.tr.names[sym] || S.wl.find(x => x.symbol === sym)?.name || S.ch.stocks.find(x => x.symbol === sym)?.name || S.ch.fx.find(x => x.symbol === sym)?.short || q?.name || sym;
  $("shName").textContent = name;
  $("shSym").textContent = sym + (bet ? ` · ${bet.exchange} · ${bet.theme}` : trEtf ? ` · ETF « ${trEtf.short} » · ${trEtf.etf.where}` : "") + (q?.date ? ` · cours du ${dShort(q.date)}` : "");
  $("shPx").textContent = q ? money(q.last, q.currency) : "—";
  $("shCh").className = "pill " + cls(q?.change_pct); $("shCh").textContent = pct(q?.change_pct);
  for (const b of $("shRange").children) b.setAttribute("aria-pressed", +b.dataset.r === SH.range);
  const c = q?.closes?.slice(-SH.range);
  $("shPerf").textContent = c?.length > 1 ? `Sur ${SH.range === 22 ? "1 mois" : "3 mois"} : ${pct((c.at(-1) / c[0] - 1) * 100)}` : "";
  requestAnimationFrame(() => lineChart($("shChart"), c));
  const note = S.b.watchlist_notes?.[sym], tr = S.P.tracking?.[sym];
  $("shInfo").innerHTML = (bet ? `<div class="bet shBet"><div class="row-sb"><p class="fact">${esc(bet.fact)}</p><div class="rk" style="background:${rcol(bet.risk)}" aria-label="Risque ${esc(bet.risk)} sur 10">${esc(bet.risk)}</div></div><div class="ud"><div class="a"><b>Si ça explose</b>${esc(bet.upside)}</div><div class="b"><b>Si ça rate</b>${esc(bet.downside)}</div></div></div>` : "")
    + (tr && q ? `<p class="small mt12">Signalée le ${esc(dShort(tr.first_date))} à ${money(tr.first_price, tr.currency)} : <b class="${cls(q.last / tr.first_price - 1)}">${pct((q.last / tr.first_price - 1) * 100)}</b> depuis.</p>` : "")
    + (note ? `<p class="wnote mt12">${esc(note)}</p>` : "")
    + agFor(sym).map(a => { const w = agWhen(a), st = w ? agStatus(w.ts, w.timed) : null; return `<div class="shEv mt12"><span class="cap">À venir${st ? ` · ${esc(st.txt)}` : ""}</span><p><b>${esc(a.when)}</b> · ${esc(a.what)}</p>${a.detail ? `<p class="sec small mt4">${esc(a.detail)}</p>` : ""}</div>`; }).join("");
  const pf = pfGet(), p = pf.pos[sym], x = pxCHF(sym), isFx = sym.endsWith("=X") || sym.startsWith("^");
  $("shPos").textContent = isFx ? "Les indices et les devises ne s'achètent pas ici." :
    x == null ? "Cours en francs indisponible pour le moment." :
    p ? `Tu as ${nf(p.qty, 4)} action(s), valeur ${chf(p.qty * x)} (investi ${chf(p.cost)}, ${pct((p.qty * x / p.cost - 1) * 100)}). Liquidités : ${chf(pf.cash)}.`
      : `1 action ≈ ${chf(x)}. Liquidités disponibles : ${chf(pf.cash)}.`;
  const can = !isFx && x != null;
  $("shBuy").disabled = !can; $("shAmt").disabled = !can; $("shPresets").hidden = !can;
  $("shSell").hidden = !(p && x != null);
  const on = inWl(sym);
  $("shStar").hidden = isFx;
  $("shStar").textContent = on ? "Dans ta watchlist" : "Ajouter à ma watchlist";
  $("shStar").setAttribute("aria-pressed", on); $("shStar").disabled = false;
}
function openSheet(sym, from) {
  SH.sym = sym; SH.range = 22; SH.back = from || document.activeElement;
  $("shAmt").value = "";
  $("sheetBg").hidden = false; $("sheet").hidden = false;
  document.body.classList.add("noscroll");
  requestAnimationFrame(() => { $("sheet").classList.add("open"); $("sheetBg").classList.add("open"); });
  fillSheet(); $("sheet").scrollTop = 0; $("shClose").focus({preventScroll: true});
}
function closeSheet() {
  if (!SH.sym) return;
  $("sheet").classList.remove("open"); $("sheetBg").classList.remove("open");
  document.body.classList.remove("noscroll");
  const back = SH.back; SH.sym = null;
  setTimeout(() => { if (!SH.sym) { $("sheet").hidden = true; $("sheetBg").hidden = true; } }, 280);
  back?.focus?.({preventScroll: true});
}
document.addEventListener("click", e => {
  if (e.target.closest("button, a, input, .del")) return;
  const t = e.target.closest("[data-sym]"); if (t) openSheet(t.dataset.sym, t);
});
document.addEventListener("keydown", e => {
  if (e.key === "Escape") closeSheet();
  if ((e.key === "Enter" || e.key === " ") && e.target.matches?.("li[data-sym]")) { e.preventDefault(); openSheet(e.target.dataset.sym, e.target); }
});
$("sheetBg").addEventListener("click", closeSheet);
$("shClose").addEventListener("click", closeSheet);
$("shRange").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; SH.range = +b.dataset.r; fillSheet(); });
$("shPresets").addEventListener("click", e => { const b = e.target.closest("button"); if (b) $("shAmt").value = b.dataset.a; });
$("shBuy").addEventListener("click", () => {
  const amt = parseFloat(String($("shAmt").value).replace(",", ".")), x = pxCHF(SH.sym), pf = pfGet();
  if (!(amt > 0)) { toast("Choisis un montant"); return; }
  if (amt > pf.cash + 1e-6) { toast("Pas assez de liquidités fictives"); return; }
  const qty = amt / x, p = pf.pos[SH.sym] || {qty: 0, cost: 0};
  p.qty += qty; p.cost += amt; pf.pos[SH.sym] = p; pf.cash -= amt;
  pf.log.push({d: new Date().toISOString(), side: "buy", sym: SH.sym, qty, chf: amt});
  pfSet(pf); $("shAmt").value = ""; toast(`Achat fictif : ${chf(amt)}`); fillSheet(); renderPf();
});
$("shSell").addEventListener("click", () => {
  const pf = pfGet(), p = pf.pos[SH.sym], x = pxCHF(SH.sym); if (!p || x == null) return;
  const val = p.qty * x; pf.cash += val; delete pf.pos[SH.sym];
  pf.log.push({d: new Date().toISOString(), side: "sell", sym: SH.sym, qty: p.qty, chf: val});
  pfSet(pf); toast(`Vendu : ${chf(val)} (${pct((val / p.cost - 1) * 100)})`); fillSheet(); renderPf();
});
$("shStar").addEventListener("click", () => {
  const s = SH.sym, on = inWl(s);
  on ? removeFromWl(s) : addToWl(s);
  toast(on ? "Retirée de ta watchlist" : "Ajoutée à ta watchlist");
  renderWatchlist(); renderBets(); renderSuisse(); fillSheet();
});
const shObs = new ResizeObserver(() => { if (SH.sym) lineChart($("shChart"), Q()[SH.sym]?.closes?.slice(-SH.range)); }); shObs.observe($("shChart"));

/* ---------- RAFRAÎCHISSEMENT AUTOMATIQUE ---------- */
async function refresh() {
  try {
    S.offlineHit = false;
    S.prevPx = Object.fromEntries(Object.entries(Q()).map(([k, v]) => [k, v.last]));
    const [P, idx, bot, botP] = await Promise.all([get("data/prices.json"), get("data/briefings/index.json"), get("data/bot.json").catch(() => S.bots?.agressif), get("data/bot-prudent.json").catch(() => S.bots?.prudent)]);
    const wasLatest = isLatest(), newLatest = idx.briefings[0].date;
    S.P = P; S.idx = idx.briefings; S.bots = {agressif: bot, prudent: botP};
    if (newLatest !== S.latest) { S.latest = newLatest; if (wasLatest) { S.b = await get(`data/briefings/${newLatest}.json`); toast("Nouveau briefing disponible"); } }
    renderAll(); S.loadedAt = Date.now(); showOffline();
    setTimeout(() => { S.prevPx = {}; }, 1500);
    return true;
  } catch { S.offlineHit = true; showOffline(); return false; }
}
function showOffline() { $("offline").hidden = !S.offlineHit && navigator.onLine !== false; }
window.addEventListener("online", () => refresh());
window.addEventListener("offline", showOffline);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && Date.now() - (S.loadedAt || 0) > 60000) refresh(); });
setInterval(() => { if (document.visibilityState === "visible") refresh(); }, 5 * 60000);


/* ---------- BARRE DE TITRE COMPACTE ---------- */
const titleObs = new IntersectionObserver(es => { for (const e of es) $("navbar").classList.toggle("show", !e.isIntersecting && e.boundingClientRect.top < 0); });
function watchTitle(v) {
  titleObs.disconnect();
  const h1 = $("v-" + v)?.querySelector("h1"); if (!h1) return;
  $("navTitle").textContent = h1.textContent.trim();
  $("navbar").classList.remove("show");
  titleObs.observe(h1);
}

/* ---------- STATUT DES BOURSES (heure suisse, jours fériés non pris en compte) ---------- */
function zonedParts(tz, d = new Date()) {
  const f = new Intl.DateTimeFormat("en-GB", {timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23"});
  const o = Object.fromEntries(f.formatToParts(d).map(p => [p.type, p.value]));
  return {wd: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(o.weekday), min: +o.hour * 60 + +o.minute};
}
const hm = m => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;
function market(name, tz, open, close) {
  const z = zonedParts("Europe/Zurich"), x = zonedParts(tz);
  const shift = z.min - x.min;                      // décalage horaire avec Zurich, en minutes
  const fix = m => ((m % 1440) + 1440) % 1440;
  const o = fix(open + shift), c = fix(close + shift);
  const wk = x.wd >= 1 && x.wd <= 5;
  if (wk && x.min >= open && x.min < close) return {open: true, txt: `${name} ouverte · ferme à ${hm(c)}`};
  if (wk && x.min < open) return {open: false, txt: `${name} ouvre à ${hm(o)}`};
  const next = x.wd === 5 || x.wd === 6 ? "lundi" : x.wd === 0 ? "lundi" : "demain";
  return {open: false, txt: `${name} fermée · ouvre ${next} à ${hm(o)}`};
}
function renderMarkets() {
  const six = market("SIX", "Europe/Zurich", 9 * 60, 17 * 60 + 30), us = market("Wall Street", "America/New_York", 9 * 60 + 30, 16 * 60);
  const pill = m => `<span class="mk${m.open ? " open" : ""}"><i></i>${esc(m.txt)}</span>`;
  $("mkts").innerHTML = pill(six) + pill(us);
  $("mktsCh").innerHTML = pill(six);
}
setInterval(renderMarkets, 30000);

/* ---------- TIRER POUR ACTUALISER ---------- */
{
  let y0 = null, dy = 0, busy = false;
  const ptr = $("ptr");
  const set = (d, a) => { ptr.style.transform = `translateY(${Math.min(d, 90) - 50}px) rotate(${d * 3}deg)`; ptr.style.opacity = a; };
  window.addEventListener("touchstart", e => { if (busy || SH.sym || window.scrollY > 0 || e.touches.length > 1) { y0 = null; return; } y0 = e.touches[0].clientY; dy = 0; ptr.style.transition = "none"; }, {passive: true});
  window.addEventListener("touchmove", e => { if (y0 == null) return; dy = (e.touches[0].clientY - y0) * 0.55; if (dy > 0 && window.scrollY <= 0) set(dy, Math.min(1, dy / 60)); }, {passive: true});
  window.addEventListener("touchend", async () => {
    if (y0 == null) return; y0 = null;
    ptr.style.transition = "transform .3s var(--ease), opacity .3s";
    if (dy < 65) { set(0, 0); return; }
    busy = true; set(70, 1); ptr.classList.add("spin");
    const ok = await refresh();
    ptr.classList.remove("spin"); set(0, 0); busy = false;
    toast(ok ? "À jour · " + new Date().toLocaleTimeString("fr-CH", {hour: "2-digit", minute: "2-digit"}) : "Hors ligne : rien de neuf");
  });
}

/* ---------- FICHE : GLISSER VERS LE BAS POUR FERMER ---------- */
{
  let y0 = null, dy = 0;
  const sh = $("sheet"), wide = () => window.matchMedia("(min-width:700px)").matches;
  sh.addEventListener("touchstart", e => { if (wide() || sh.scrollTop > 0) { y0 = null; return; } y0 = e.touches[0].clientY; dy = 0; }, {passive: true});
  sh.addEventListener("touchmove", e => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); if (dy > 0) { sh.classList.add("drag"); sh.style.transform = `translateY(${dy}px)`; } }, {passive: true});
  sh.addEventListener("touchend", () => {
    if (y0 == null) return; y0 = null; sh.classList.remove("drag"); sh.style.transform = "";
    if (dy > 110) closeSheet();
  });
}

/* ---------- MISES À JOUR DE L'APP ---------- */
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  let reloading = false;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || reloading) return;          // première installation : rien à recharger
    reloading = true;
    const go = () => location.reload();
    if (SH.sym) { toast("Nouvelle version : rechargement à la fermeture de la fiche"); const t = setInterval(() => { if (!SH.sym) { clearInterval(t); go(); } }, 500); }
    else go();
  });
  navigator.serviceWorker.register("sw.js").then(reg => {
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
  }).catch(() => {});
}

/* ---------- NAVIGATION ---------- */
const views = ["aujourdhui", "suisse", "tendances", "paris", "bot", "watchlist", "plus", "secteurs", "historique", "lexique"];
const tabOf = v => ["secteurs", "historique", "lexique"].includes(v) ? "plus" : ["tendances", "paris", "bot"].includes(v) ? "investir" : v;
function route() {
  const h = location.hash.slice(1), v = views.includes(h) ? h : "aujourdhui";
  for (const x of views) $("v-" + x).classList.toggle("on", x === v);
  for (const a of document.querySelectorAll(".tabbar a")) a.dataset.tab === tabOf(v) ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  watchTitle(v);
  if (v === "tendances" || v === "paris" || v === "bot") { const tab = document.querySelector('.tabbar a[data-tab="investir"]'); if (tab) tab.setAttribute("href", "#" + v); }
  if (v === "historique") drawRisk();
  if (v === "suisse") drawSmi();
  if (v === "bot") renderBot();
  if (v !== "watchlist" && S.edit) { S.edit = false; renderWatchlist(); }
}
window.addEventListener("hashchange", () => { route(); window.scrollTo(0, 0); });
async function openDate(date) {
  try { S.b = await get(`data/briefings/${date}.json`); renderAll(); location.hash = "aujourdhui"; route(); window.scrollTo(0, 0); }
  catch { toast("Impossible de charger ce briefing."); }
}
function renderAll() { renderToday(); renderSuisse(); renderTrends(); renderBets(); renderWatchlist(); renderPf(); renderBot(); renderSectors(); renderHistory(); if (SH.sym) fillSheet(); }

async function boot() {
  try {
    const [idx, P, wl, ch, gloss, all, tr, bot, botP] = await Promise.all([
      get("data/briefings/index.json"),
      get("data/prices.json").catch(() => ({quotes: {}, tracking: {}})),
      get("config/watchlist.json").catch(() => ({stocks: []})),
      get("config/suisse.json").catch(() => ({stocks: [], fx: []})),
      get("data/glossary.json").catch(() => []),
      get("config/actions-suisses.json").catch(() => ({stocks: []})),
      get("config/tendances.json").catch(() => ({trends: [], names: {}})),
      get("data/bot.json").catch(() => null),
      get("data/bot-prudent.json").catch(() => null)
    ]);
    S.idx = idx.briefings; S.latest = S.idx[0].date; S.P = P; S.wl = wl.stocks || []; S.ch = {stocks: ch.stocks || [], fx: ch.fx || []}; S.gloss = gloss; S.allCh = all.stocks || []; S.tr = {trends: tr.trends || [], names: tr.names || {}}; S.bots = {agressif: bot, prudent: botP};
    S.b = await get(`data/briefings/${S.latest}.json`);
    renderAll(); renderGloss(); route(); S.loadedAt = Date.now(); showOffline(); renderMarkets();
  } catch (err) {
    console.error(err);
    toast("Les données n'ont pas pu être chargées. Recharge la page.");
  }
}
boot();

}
