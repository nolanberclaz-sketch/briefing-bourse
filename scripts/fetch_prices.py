#!/usr/bin/env python3
"""Récupère les cours (Yahoo Finance via yfinance) et écrit data/prices.json.

Symboles suivis : les marchés de référence, ta watchlist (config/watchlist.json)
et toutes les actions citées dans les « paris risqués » de tous les briefings.

Pour chaque pari, le script garde aussi le cours de clôture du jour où il a été
signalé pour la première fois (« tracking »), afin que l'app montre sa performance depuis.

    pip install yfinance
    python3 scripts/fetch_prices.py
"""
from __future__ import annotations

import json
import math
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BRIEF_DIR = ROOT / "data" / "briefings"
OUT = ROOT / "data" / "prices.json"

MARKETS = {
    "^GSPC": "S&P 500", "^IXIC": "Nasdaq", "^DJI": "Dow Jones", "^RUT": "Russell 2000",
    "^SSMI": "SMI", "^VIX": "VIX", "^TNX": "Taux 10 ans US", "BTC-USD": "Bitcoin",
    "GC=F": "Or", "BZ=F": "Pétrole Brent", "CHF=X": "USD/CHF",
}
SPARK_DAYS = 66  # environ trois mois de bourse (l'app en tire 1 mois et 3 mois)


def load_json(p: Path, default):
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return default


def collect() -> tuple[dict[str, str], dict[str, str]]:
    """Retourne (symbole → nom) et (symbole de pari → date de première apparition)."""
    names = dict(MARKETS)
    for s in load_json(ROOT / "config" / "watchlist.json", {}).get("stocks", []):
        names[s["symbol"]] = s.get("name", s["symbol"])
    ch = load_json(ROOT / "config" / "suisse.json", {})
    allch = load_json(ROOT / "config" / "actions-suisses.json", {})
    tr = load_json(ROOT / "config" / "tendances.json", {})
    for t in tr.get("trends", []):
        names.setdefault(t["etf"]["symbol"], t["etf"]["name"])
        for sym in t.get("stocks", []) + t.get("swiss", []):
            names.setdefault(sym, tr.get("names", {}).get(sym, sym))
    for s in ch.get("stocks", []) + ch.get("fx", []) + allch.get("stocks", []):
        names.setdefault(s["symbol"], s.get("name", s["symbol"]))
    for f in ("bot.json", "bot-prudent.json"):
        for sym in load_json(ROOT / "data" / f, {}).get("positions", {}):
            names.setdefault(sym, sym)  # actions détenues par le bot fictif : toujours suivies
    first_seen: dict[str, str] = {}
    for p in sorted(BRIEF_DIR.glob("????-??-??.json")):
        b = load_json(p, {})
        for x in b.get("bets", {}).get("items", []) + b.get("suisse", {}).get("bets", []):
            names.setdefault(x["symbol"], x.get("name", x["symbol"]))
            first_seen.setdefault(x["symbol"], b.get("date", p.stem))
        for i in b.get("indices", []):
            names.setdefault(i["symbol"], i.get("name", i["symbol"]))
    latest = sorted(BRIEF_DIR.glob("????-??-??.json"))
    for a in (load_json(latest[-1], {}).get("agenda", []) if latest else []):
        for sym in a.get("symbols", []):
            names.setdefault(sym, sym)  # actions liées à un événement de l'agenda
    return names, first_seen


def clean(values) -> list[tuple[str, float]]:
    """Paires (date ISO, clôture) sans valeurs manquantes."""
    out = []
    for ts, v in values:
        if v is None or (isinstance(v, float) and math.isnan(v)):
            continue
        out.append((ts.date().isoformat() if hasattr(ts, "date") else str(ts)[:10], float(v)))
    return out


def build_quote(name: str, currency: str | None, series: list[tuple[str, float]]) -> dict | None:
    if len(series) < 1:
        return None
    last = series[-1][1]
    prev = series[-2][1] if len(series) > 1 else None
    return {
        "name": name,
        "currency": currency,
        "last": round(last, 4),
        "prev": round(prev, 4) if prev is not None else None,
        "change_pct": round((last / prev - 1) * 100, 2) if prev else None,
        "date": series[-1][0],
        "closes": [round(v, 4) for _, v in series[-SPARK_DAYS:]],
    }


def close_at_signal(series: list[tuple[str, float]], day: str) -> tuple[str, float] | None:
    """Le briefing sort le matin : la référence est la dernière clôture AVANT le jour du briefing."""
    before = [s for s in series if s[0] < day]
    if before:
        return before[-1]
    after = [s for s in series if s[0] > day]
    return after[0] if after else None


def main() -> int:
    try:
        import yfinance as yf
    except ImportError:
        print("yfinance manquant : pip install yfinance", file=sys.stderr)
        return 1

    names, first_seen = collect()
    old = load_json(OUT, {"quotes": {}, "tracking": {}})
    tracking: dict = old.get("tracking", {}) or {}

    earliest = min([date.fromisoformat(d) for d in first_seen.values()] + [date.today() - timedelta(days=100)])
    start = (earliest - timedelta(days=7)).isoformat()
    symbols = sorted(names)
    data = yf.download(symbols, start=start, interval="1d", group_by="ticker",
                       auto_adjust=False, progress=False, threads=True)

    quotes, missing = {}, []
    for sym in symbols:
        try:
            col = data[sym]["Close"] if len(symbols) > 1 else data["Close"]
            series = clean(col.items())
        except (KeyError, TypeError):
            series = []
        if not series:
            missing.append(sym)
            continue
        # devise : déjà connue, ou franc pour les actions cotées à Zurich, sinon on la demande à Yahoo
        currency = (old.get("quotes", {}).get(sym) or {}).get("currency")
        if not currency and (sym.endswith(".SW") or sym.endswith("CHF=X")):
            currency = "CHF"
        if not currency:
            try:
                currency = yf.Ticker(sym).fast_info.get("currency")
            except Exception:  # noqa: BLE001 — la devise est un bonus
                pass
        q = build_quote(names[sym], currency, series)
        if q:
            quotes[sym] = q
        if sym in first_seen and sym not in tracking:
            fc = close_at_signal(series, first_seen[sym])
            if fc:
                tracking[sym] = {"first_date": first_seen[sym], "first_price": round(fc[1], 4), "currency": currency}

    out = {
        "updated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "quotes": quotes,
        "tracking": tracking,
    }
    # JSON compact : ~270 symboles × 3 mois de cours, le fichier doit rester léger pour le téléphone
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(quotes)} cours écrits, {len(tracking)} paris suivis.")
    if missing:
        print("Sans données :", ", ".join(missing), file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
