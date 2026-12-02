#!/usr/bin/env python3
"""Bot de trading FICTIF (10 000 CHF), style agressif et suiveur de tendance.

Lit data/prices.json, décide une fois par jour (après la clôture de Wall Street)
et écrit data/bot.json. Aucun argent réel, aucun courtier.

    python3 scripts/bot.py            # décide si l'heure est venue et pas encore fait aujourd'hui
    python3 scripts/bot.py --force    # décide maintenant (premier lancement, tests)

Règles (affichées aussi dans l'app) :
- Univers : paris risqués du briefing, actions des tendances, toute la bourse suisse, watchlist (CHF, USD, EUR).
- Achat : cours au-dessus des moyennes 20 et 50 jours, en hausse sur 1 et 3 mois.
  Style agressif : seulement les actions qui bougent d'au moins 1,5 % par jour en moyenne (volatilité 20 jours).
  Classement : 60 % perf 1 mois + 40 % perf 3 mois (+5 points si c'est un pari risqué du jour).
- Jamais deux titres de la même entreprise (ex. Swatch porteur et nominative).
- Au plus 5 positions de ~20 % chacune.
- Vente : stop-loss −15 % sous le prix d'achat, stop suiveur −20 % sous le plus haut atteint,
  ou tendance cassée (cours 3 % sous la moyenne 20 jours).
- Marché dangereux (S&P 500 ET SMI sous leur moyenne 50 jours) : aucun nouvel achat.
- Frais simulés : 0,2 % par ordre.
"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PRICES, OUT = ROOT / "data" / "prices.json", ROOT / "data" / "bot.json"

START = 10_000.0
MAX_POS = 5
FEE = 0.002
STOP, TRAIL, BREAK = 0.15, 0.20, 0.03
BET_BONUS = 5.0
MIN_VOL = 1.5  # agressif : seulement des actions qui bougent d'au moins 1,5 % par jour en moyenne
RUN_HOUR_UTC = 21  # Wall Street ferme à 21h00 UTC en hiver (20h00 en été)


def load(p: Path, default):
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return default


def fr(v: float, sign: bool = True) -> str:
    return (f"{v:+.1f}" if sign else f"{v:.1f}").replace(".", ",").replace("-", "−")


def ma(c: list[float], n: int) -> float:
    return sum(c[-n:]) / n


def ret(c: list[float], n: int) -> float:
    return (c[-1] / c[-1 - n] - 1) * 100


def fx(quotes: dict, cur: str) -> float | None:
    if cur == "CHF":
        return 1.0
    sym = {"USD": "CHF=X", "EUR": "EURCHF=X"}.get(cur)
    q = quotes.get(sym or "")
    return q["last"] if q and q.get("last") else None


def names_and_universe() -> tuple[dict, set, set]:
    names, uni, bets = {}, set(), set()
    tr = load(ROOT / "config" / "tendances.json", {"trends": [], "names": {}})
    names.update(tr.get("names", {}))
    for t in tr["trends"]:
        uni.update(t.get("stocks", []) + t.get("swiss", []))
    for f in ("actions-suisses.json", "suisse.json", "watchlist.json"):
        for s in load(ROOT / "config" / f, {}).get("stocks", []):
            uni.add(s["symbol"]); names.setdefault(s["symbol"], s.get("name", s["symbol"]))
    idx = sorted((ROOT / "data" / "briefings").glob("????-??-??.json"))
    if idx:
        b = load(idx[-1], {})
        for x in b.get("bets", {}).get("items", []) + b.get("suisse", {}).get("bets", []):
            uni.add(x["symbol"]); bets.add(x["symbol"]); names[x["symbol"]] = x["name"]
    return names, uni, bets


def analyse(quotes: dict, uni: set, bets: set) -> list[dict]:
    """Classe les actions en tendance haussière (candidats à l'achat)."""
    out = []
    for s in uni:
        q = quotes.get(s)
        if not q or q.get("currency") not in ("CHF", "USD", "EUR"):
            continue
        c = q.get("closes") or []
        if len(c) < 64 or c[-1] < 1:
            continue
        m20, m50, r21, r63 = ma(c, 20), ma(c, 50), ret(c, 21), ret(c, 63)
        rr = [(c[i] / c[i - 1] - 1) * 100 for i in range(len(c) - 20, len(c))]
        mu = sum(rr) / len(rr)
        vol = (sum((r - mu) ** 2 for r in rr) / len(rr)) ** 0.5
        score = 0.6 * r21 + 0.4 * r63 + (BET_BONUS if s in bets else 0)
        out.append({"sym": s, "r21": round(r21, 1), "r63": round(r63, 1), "vol": round(vol, 1), "score": round(score, 1),
                    "ok": c[-1] > m20 > m50 and r21 > 0 and r63 > 0 and vol >= MIN_VOL})
    return sorted(out, key=lambda x: -x["score"])


def regime(quotes: dict) -> tuple[bool, str]:
    st = {}
    for s, n in (("^GSPC", "S&P 500"), ("^SSMI", "SMI")):
        c = quotes.get(s, {}).get("closes") or []
        st[n] = len(c) >= 50 and c[-1] > ma(c, 50)
    if not any(st.values()):
        return False, "S&P 500 et SMI sous leur moyenne 50 jours : marché baissier, le bot n'achète rien de nouveau."
    if all(st.values()):
        return True, "S&P 500 et SMI au-dessus de leur moyenne 50 jours : tendance de fond haussière, le bot peut acheter."
    up = [n for n, v in st.items() if v][0]
    return True, f"Marché partagé : seul le {up} est au-dessus de sa moyenne 50 jours. Le bot achète mais reste sur ses gardes."


def run(force: bool = False, now: datetime | None = None) -> str:
    now = now or datetime.now(timezone.utc)
    P = load(PRICES, {"quotes": {}})
    quotes = P.get("quotes", {})
    day = now.date().isoformat()
    st = load(OUT, None) or {"start": START, "created": day, "cash": START, "positions": {}, "trades": [], "history": [],
                             "bench0": {}, "last_run": None}
    if not force and (now.hour < RUN_HOUR_UTC or st["last_run"] == day):
        return "pas encore l'heure" if now.hour < RUN_HOUR_UTC else "déjà fait aujourd'hui"

    names, uni, bets = names_and_universe()
    uni |= set(st["positions"])
    ranked = analyse(quotes, uni, bets)
    can_buy, reg = regime(quotes)

    def px_chf(sym):
        q = quotes.get(sym)
        r = fx(quotes, q["currency"]) if q else None
        return (q["last"] * r) if q and r else None

    def value():
        return st["cash"] + sum((px_chf(s) or p["cost"] / p["qty"]) * p["qty"] for s, p in st["positions"].items())

    def trade(side, sym, qty, reason, pnl=None):
        q = quotes[sym]; chf = qty * px_chf(sym); fee = chf * FEE
        st["cash"] += -chf - fee if side == "buy" else chf - fee
        t = {"d": day, "side": side, "sym": sym, "name": names.get(sym, sym), "qty": round(qty, 6),
             "price": q["last"], "ccy": q["currency"], "chf": round(chf, 2), "why": reason}
        if pnl is not None:
            t["pnl"] = round(pnl, 1)
        st["trades"].append(t)

    # 1. ventes
    for sym, p in list(st["positions"].items()):
        q = quotes.get(sym)
        if not q or px_chf(sym) is None:
            continue
        c, last = q["closes"], q["last"]
        p["peak"] = max(p["peak"], last)
        gain = (last / p["entry"] - 1) * 100
        why = None
        if last <= p["entry"] * (1 - STOP):
            why = f"Stop-loss : {fr(gain)} % depuis l'achat (limite −15 %)."
        elif last <= p["peak"] * (1 - TRAIL):
            why = f"Stop suiveur : −{(1 - last / p['peak']) * 100:.0f} % sous son plus haut, on sécurise ({fr(gain)} % au total)."
        elif len(c) >= 20 and last < ma(c, 20) * (1 - BREAK):
            why = f"Tendance cassée : cours nettement sous sa moyenne 20 jours ({fr(gain)} % au total)."
        if why:
            trade("sell", sym, p["qty"], why, gain)
            del st["positions"][sym]

    # 2. achats
    total = value()
    if can_buy:
        for x in ranked:
            if len(st["positions"]) >= MAX_POS or st["cash"] < total * 0.05:
                break
            firm = lambda s: names.get(s, s).split(" (")[0].lower()
            if not x["ok"] or x["sym"] in st["positions"] or px_chf(x["sym"]) is None \
                    or any(firm(x["sym"]) == firm(h) for h in st["positions"]):
                continue
            amt = min(total / MAX_POS, st["cash"] / (1 + FEE))
            sym, last = x["sym"], quotes[x["sym"]]["last"]
            qty = amt / px_chf(sym)
            why = f"Tendance forte : {fr(x['r21'])} % sur 1 mois, {fr(x['r63'])} % sur 3 mois, au-dessus de ses moyennes 20 et 50 jours, bouge de {fr(x['vol'], False)} % par jour en moyenne."
            if sym in bets:
                why += " C'est un pari risqué du briefing."
            trade("buy", sym, qty, why)
            st["positions"][sym] = {"qty": qty, "entry": last, "peak": last, "d": day, "cost": round(amt, 2),
                                    "ccy": quotes[sym]["currency"]}

    # 3. bilan du jour
    for b in ("^SSMI", "^GSPC"):
        if b in quotes:
            st["bench0"].setdefault(b, quotes[b]["last"])
    h = {"d": day, "v": round(value(), 2), "smi": quotes.get("^SSMI", {}).get("last"), "spx": quotes.get("^GSPC", {}).get("last")}
    st["history"] = [x for x in st["history"] if x["d"] != day] + [h]
    up = sum(1 for s in uni if len((quotes.get(s) or {}).get("closes") or []) >= 50 and quotes[s]["closes"][-1] > ma(quotes[s]["closes"], 50))
    tot = sum(1 for s in uni if len((quotes.get(s) or {}).get("closes") or []) >= 50)
    st["analysis"] = {
        "d": day, "regime": reg, "can_buy": can_buy,
        "breadth": round(up / tot * 100) if tot else None,
        "radar": [{"sym": x["sym"], "name": names.get(x["sym"], x["sym"]), "r21": x["r21"], "r63": x["r63"], "vol": x["vol"]}
                  for x in ranked if x["ok"]][:8],
    }
    st["positions"] = {s: {k: (round(v, 6) if isinstance(v, float) else v) for k, v in p.items()} for s, p in st["positions"].items()}
    st["cash"] = round(st["cash"], 2)
    st["trades"] = st["trades"][-300:]
    st["last_run"] = day
    OUT.write_text(json.dumps(st, ensure_ascii=False, indent=1), encoding="utf-8")
    return f"{day} : valeur {h['v']} CHF, {len(st['positions'])} position(s)"


if __name__ == "__main__":
    print(run(force="--force" in sys.argv))
