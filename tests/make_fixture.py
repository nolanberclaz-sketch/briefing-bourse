#!/usr/bin/env python3
"""Construit une copie du site avec des cours FACTICES dans tests/fixture/site, pour tester l'affichage.
Ne touche jamais aux vraies données de data/."""
import json
import random
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "tests" / "fixture" / "site"

shutil.rmtree(SITE, ignore_errors=True)
SITE.mkdir(parents=True)
for f in ("index.html", "style.css", "app.js", "sw.js", "manifest.webmanifest", "icon.svg"):
    shutil.copy(ROOT / f, SITE / f)
for d in ("config", "data"):
    shutil.copytree(ROOT / d, SITE / d)

# un briefing plus ancien pour l'historique
b = json.loads((SITE / "data/briefings/2026-12-01.json").read_text())
for i, (d, r) in enumerate([("2026-11-26", 8), ("2026-11-27", 6), ("2026-11-30", 7)]):
    old = dict(b, date=d, label=d, headline=f"Briefing de test n°{i + 1}", risk=dict(b["risk"], score=r))
    (SITE / f"data/briefings/{d}.json").write_text(json.dumps(old, ensure_ascii=False))
index = [{"date": d, "headline": f"Briefing de test n°{i + 1}", "risk": r} for i, (d, r) in enumerate([("2026-11-26", 8), ("2026-11-27", 6), ("2026-11-30", 7)])]
index.append({"date": b["date"], "headline": b["headline"], "risk": b["risk"]["score"]})
(SITE / "data/briefings/index.json").write_text(json.dumps({"briefings": sorted(index, key=lambda x: x["date"], reverse=True)}, ensure_ascii=False))

random.seed(4)
wl = json.loads((SITE / "config/watchlist.json").read_text())["stocks"]
ch = json.loads((SITE / "config/suisse.json").read_text())
syms = ({s["symbol"]: s["name"] for s in wl} | {x["symbol"]: x["name"] for x in b["bets"]["items"]} | {i["symbol"]: i["name"] for i in b["indices"]}
        | {s["symbol"]: s["name"] for s in ch["stocks"] + ch["fx"]} | {x["symbol"]: x["name"] for x in b["suisse"]["bets"]}
        | {s["symbol"]: s["name"] for s in json.loads((SITE / "config/actions-suisses.json").read_text())["stocks"]})
tr = json.loads((SITE / "config/tendances.json").read_text())
for t in tr["trends"]:
    syms[t["etf"]["symbol"]] = t["etf"]["name"]
    for x in t["stocks"] + t["swiss"]: syms.setdefault(x, tr["names"].get(x, x))
quotes, tracking = {}, {}
for s, n in syms.items():
    p = random.uniform(2000, 25000) if s.startswith("^") else random.uniform(0.8, 1.0) if s.endswith("=X") else random.uniform(5, 300)
    closes = []
    for _ in range(66):
        p *= 1 + random.uniform(-0.04, 0.04)
        closes.append(round(p, 2))
    cur = "CHF" if s.endswith(".SW") or s.endswith("=X") else "EUR" if s.endswith(".DE") else "USD"
    quotes[s] = {"name": n, "currency": cur, "last": closes[-1], "prev": closes[-2],
                 "change_pct": round((closes[-1] / closes[-2] - 1) * 100, 2), "date": "2026-12-01", "closes": closes}
for x in b["bets"]["items"][:6] + b["suisse"]["bets"][:2]:
    tracking[x["symbol"]] = {"first_date": "2026-11-26", "first_price": quotes[x["symbol"]]["closes"][15], "currency": quotes[x["symbol"]]["currency"]}
(SITE / "data/prices.json").write_text(json.dumps({"updated": "2026-12-01T14:30:00+00:00", "quotes": quotes, "tracking": tracking}))
print("Site de test :", SITE)
