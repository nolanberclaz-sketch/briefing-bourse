#!/usr/bin/env python3
"""Deux bots de trading FICTIFS (10 000 CHF chacun) qui suivent la tendance : un agressif, un prudent.

Lisent data/prices.json, décident une fois par jour (après la clôture de Wall Street)
et écrivent data/bot.json (agressif) et data/bot-prudent.json (prudent). Aucun argent réel, aucun courtier.

    python3 scripts/bot.py            # décide si l'heure est venue et pas encore fait aujourd'hui
    python3 scripts/bot.py --force    # décide maintenant (premier lancement, tests)

Les règles de chaque bot sont dans PROFILES ci-dessous ; elles sont aussi recopiées dans le JSON
(champ "rules") et affichées telles quelles dans l'app.
"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PRICES = ROOT / "data" / "prices.json"

START = 10_000.0
FEE = 0.002
RUN_HOUR_UTC = 21  # Wall Street ferme à 21h00 UTC en hiver (20h00 en été)

PROFILES = {
    "agressif": {
        "out": ROOT / "data" / "bot.json",
        "label": "Agressif",
        "universe": ("bets", "trend_stocks", "spi", "watch"),
        "max_pos": 5, "stop": 0.15, "trail": 0.20,
        "break_ma": 20, "break_pct": 0.03,       # vend si le cours passe 3 % sous la moyenne 20 jours
        "need_r21": True,                        # doit monter sur 1 ET 3 mois
        "min_vol": 1.5, "max_vol": None,         # seulement des actions qui bougent beaucoup
        "w21": 0.6, "w63": 0.4, "bet_bonus": 5.0,
        "rules": [
            ["Quand il décide", "Une fois par jour ouvrable, vers 22 h, après la clôture de Wall Street. Il ne regarde que les chiffres, jamais les news."],
            ["Ce qu'il achète", "Paris risqués, actions des tendances, toute la bourse suisse. Seulement si le cours est au-dessus de ses moyennes 20 et 50 jours, en hausse sur 1 et 3 mois, et bouge d'au moins 1,5 % par jour."],
            ["Combien", "5 positions au plus, environ 20 % de l'argent chacune. Jamais deux titres de la même entreprise."],
            ["Quand il vend", "Stop-loss à −15 % sous le prix d'achat, stop suiveur à −20 % sous le plus haut atteint, ou tendance cassée (cours 3 % sous sa moyenne 20 jours)."],
            ["Marché dangereux", "Si le S&P 500 et le SMI sont tous les deux sous leur moyenne 50 jours, il n'achète plus rien et garde le cash."],
            ["Frais", "0,2 % par ordre, comme chez un courtier en ligne."],
        ],
    },
    "prudent": {
        "out": ROOT / "data" / "bot-prudent.json",
        "label": "Prudent",
        "universe": ("etfs", "bluechips"),
        "max_pos": 6, "stop": 0.08, "trail": 0.10,
        "break_ma": 50, "break_pct": 0.0,        # vend si le cours passe sous la moyenne 50 jours
        "need_r21": False,                       # une hausse régulière sur 3 mois suffit
        "min_vol": None, "max_vol": 2.0,         # évite ce qui bouge trop
        "w21": 0.3, "w63": 0.7, "bet_bonus": 0.0,
        "rules": [
            ["Quand il décide", "Une fois par jour ouvrable, vers 22 h, après la clôture de Wall Street. Il ne regarde que les chiffres, jamais les news."],
            ["Ce qu'il achète", "Seulement des ETF (paniers d'actions des grandes tendances) et les grandes valeurs suisses. Le cours doit être au-dessus de ses moyennes 20 et 50 jours, en hausse sur 3 mois, et bouger de moins de 2 % par jour en moyenne."],
            ["Combien", "6 positions au plus, environ 1/6 de l'argent chacune. Jamais deux titres de la même entreprise."],
            ["Quand il vend", "Stop-loss à −8 % sous le prix d'achat, stop suiveur à −10 % sous le plus haut atteint, ou tendance cassée (cours sous sa moyenne 50 jours)."],
            ["Marché dangereux", "Si le S&P 500 et le SMI sont tous les deux sous leur moyenne 50 jours, il n'achète plus rien et garde le cash."],
            ["Frais", "0,2 % par ordre, comme chez un courtier en ligne."],
        ],
    },
}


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


def names_and_groups() -> tuple[dict, dict[str, set]]:
    """Noms des actions et groupes d'univers : bets, trend_stocks, spi, watch, etfs, bluechips."""
    names: dict = {}
    g: dict[str, set] = {k: set() for k in ("bets", "trend_stocks", "spi", "watch", "etfs", "bluechips")}
    tr = load(ROOT / "config" / "tendances.json", {"trends": [], "names": {}})
    names.update(tr.get("names", {}))
    for t in tr["trends"]:
        g["trend_stocks"].update(t.get("stocks", []) + t.get("swiss", []))
        g["etfs"].add(t["etf"]["symbol"]); names[t["etf"]["symbol"]] = t["etf"]["name"]
    for f, k in (("actions-suisses.json", "spi"), ("suisse.json", "bluechips"), ("watchlist.json", "watch")):
        for s in load(ROOT / "config" / f, {}).get("stocks", []):
            g[k].add(s["symbol"]); names.setdefault(s["symbol"], s.get("name", s["symbol"]))
    idx = sorted((ROOT / "data" / "briefings").glob("????-??-??.json"))
    if idx:
        b = load(idx[-1], {})
        for x in b.get("bets", {}).get("items", []) + b.get("suisse", {}).get("bets", []):
            g["bets"].add(x["symbol"]); names[x["symbol"]] = x["name"]
    return names, g


def analyse(quotes: dict, uni: set, bets: set, pr: dict) -> list[dict]:
    """Classe les actions en tendance haussière (candidats à l'achat) selon le profil."""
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
        score = pr["w21"] * r21 + pr["w63"] * r63 + (pr["bet_bonus"] if s in bets else 0)
        ok = c[-1] > m20 > m50 and r63 > 0 and (r21 > 0 or not pr["need_r21"])
        ok = ok and (pr["min_vol"] is None or vol >= pr["min_vol"]) and (pr["max_vol"] is None or vol <= pr["max_vol"])
        out.append({"sym": s, "r21": round(r21, 1), "r63": round(r63, 1), "vol": round(vol, 1), "score": round(score, 1), "ok": ok})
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


def run(force: bool = False, now: datetime | None = None, profile: str = "agressif") -> str:
    pr = PROFILES[profile]
    now = now or datetime.now(timezone.utc)
    P = load(PRICES, {"quotes": {}})
    quotes = P.get("quotes", {})
    day = now.date().isoformat()
    st = load(pr["out"], None) or {"start": START, "created": day, "cash": START, "positions": {}, "trades": [], "history": [],
                                  "bench0": {}, "last_run": None}
    if not force and (now.hour < RUN_HOUR_UTC or st["last_run"] == day):
        return "pas encore l'heure" if now.hour < RUN_HOUR_UTC else "déjà fait aujourd'hui"

    names, groups = names_and_groups()
    uni = set().union(*(groups[k] for k in pr["universe"])) | set(st["positions"])
    bets = groups["bets"]
    ranked = analyse(quotes, uni, bets, pr)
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
        if last <= p["entry"] * (1 - pr["stop"]):
            why = f"Stop-loss : {fr(gain)} % depuis l'achat (limite −{pr['stop'] * 100:.0f} %)."
        elif last <= p["peak"] * (1 - pr["trail"]):
            why = f"Stop suiveur : −{(1 - last / p['peak']) * 100:.0f} % sous son plus haut, on sécurise ({fr(gain)} % au total)."
        elif len(c) >= pr["break_ma"] and last < ma(c, pr["break_ma"]) * (1 - pr["break_pct"]):
            why = f"Tendance cassée : cours sous sa moyenne {pr['break_ma']} jours ({fr(gain)} % au total)."
        if why:
            trade("sell", sym, p["qty"], why, gain)
            del st["positions"][sym]

    # 2. achats
    total = value()
    firm = lambda s: names.get(s, s).split(" (")[0].lower()
    if can_buy:
        for x in ranked:
            if len(st["positions"]) >= pr["max_pos"] or st["cash"] < total * 0.05:
                break
            if not x["ok"] or x["sym"] in st["positions"] or px_chf(x["sym"]) is None \
                    or any(firm(x["sym"]) == firm(h) for h in st["positions"]):
                continue
            amt = min(total / pr["max_pos"], st["cash"] / (1 + FEE))
            sym, last = x["sym"], quotes[x["sym"]]["last"]
            qty = amt / px_chf(sym)
            why = (f"Tendance forte : {fr(x['r21'])} % sur 1 mois, {fr(x['r63'])} % sur 3 mois, au-dessus de ses moyennes "
                   f"20 et 50 jours, bouge de {fr(x['vol'], False)} % par jour en moyenne.")
            if sym in bets and pr["bet_bonus"]:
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
    with50 = [s for s in uni if len((quotes.get(s) or {}).get("closes") or []) >= 50]
    up = sum(1 for s in with50 if quotes[s]["closes"][-1] > ma(quotes[s]["closes"], 50))
    held = {firm(s) for s in st["positions"]}
    st["analysis"] = {
        "d": day, "regime": reg, "can_buy": can_buy,
        "breadth": round(up / len(with50) * 100) if with50 else None,
        "radar": [{"sym": x["sym"], "name": names.get(x["sym"], x["sym"]), "r21": x["r21"], "r63": x["r63"], "vol": x["vol"]}
                  for x in ranked if x["ok"] and firm(x["sym"]) not in held][:8],
    }
    st["style"], st["rules"] = pr["label"], pr["rules"]
    st["positions"] = {s: {k: (round(v, 6) if isinstance(v, float) else v) for k, v in p.items()} for s, p in st["positions"].items()}
    st["cash"] = round(st["cash"], 2)
    st["trades"] = st["trades"][-300:]
    st["last_run"] = day
    pr["out"].write_text(json.dumps(st, ensure_ascii=False, indent=1), encoding="utf-8")
    return f"{pr['label']} {day} : valeur {h['v']} CHF, {len(st['positions'])} position(s)"


if __name__ == "__main__":
    for name in PROFILES:
        print(run(force="--force" in sys.argv, profile=name))
