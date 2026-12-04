#!/usr/bin/env python3
"""Vérifie tous les briefings de data/briefings/ et reconstruit data/briefings/index.json.

À lancer après avoir ajouté ou modifié un briefing :
    python3 scripts/validate_briefing.py
Sort avec un code d'erreur et un message clair si un fichier ne respecte pas le format,
pour que l'app ne casse jamais à cause d'un briefing mal formé.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BRIEF_DIR = ROOT / "data" / "briefings"
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
TRENDS = {"up", "dn", "fl"}


class Invalid(Exception):
    pass


def need(obj: dict, key: str, typ, where: str):
    if key not in obj:
        raise Invalid(f"{where}: champ « {key} » manquant")
    if not isinstance(obj[key], typ):
        raise Invalid(f"{where}.{key}: type attendu {typ}, reçu {type(obj[key]).__name__}")
    return obj[key]


def check_list(obj: dict, key: str, where: str, fields: dict, min_len: int = 1) -> list:
    items = need(obj, key, list, where)
    if len(items) < min_len:
        raise Invalid(f"{where}.{key}: au moins {min_len} élément(s) requis")
    for i, it in enumerate(items):
        w = f"{where}.{key}[{i}]"
        if not isinstance(it, dict):
            raise Invalid(f"{w}: doit être un objet")
        for f, t in fields.items():
            need(it, f, t, w)
    return items


def validate(path: Path) -> dict:
    where = path.name
    try:
        b = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        raise Invalid(f"{where}: JSON invalide ({e})") from e
    date = need(b, "date", str, where)
    if not DATE_RE.match(date) or path.stem != date:
        raise Invalid(f"{where}: « date » doit être AAAA-MM-JJ et égale au nom du fichier")
    for k in ("headline", "lede"):
        if not need(b, k, str, where).strip():
            raise Invalid(f"{where}.{k}: vide")
    risk = need(b, "risk", dict, where)
    score = need(risk, "score", int, where + ".risk")
    if not 1 <= score <= 10:
        raise Invalid(f"{where}.risk.score: doit être entre 1 et 10")
    need(risk, "label", str, where + ".risk")
    need(risk, "why", str, where + ".risk")
    check_list(b, "indices", where, {"name": str, "symbol": str, "change": (int, float), "level": str})
    for i, k in enumerate(check_list(b, "kpis", where, {"name": str, "value": str, "change": str, "trend": str})):
        if k["trend"] not in TRENDS:
            raise Invalid(f"{where}.kpis[{i}].trend: doit être up, dn ou fl")
    check_list(b, "news", where, {"title": str, "text": str})
    scen = check_list(b, "scenarios", where, {"title": str, "prob": int, "text": str})
    total = sum(s["prob"] for s in scen)
    if total != 100:
        raise Invalid(f"{where}.scenarios: les probabilités totalisent {total} %, pas 100 %")
    sec = need(b, "sectors", dict, where)
    need(sec, "intro", str, where + ".sectors")
    check_list(sec, "ytd", where + ".sectors", {"name": str, "pct": (int, float)})
    for i, t in enumerate(check_list(sec, "themes", where + ".sectors", {"name": str, "trend": str, "status": str, "text": str, "watch": str})):
        if t["trend"] not in TRENDS:
            raise Invalid(f"{where}.sectors.themes[{i}].trend: doit être up, dn ou fl")
    bets = need(b, "bets", dict, where)
    need(bets, "intro", str, where + ".bets")
    seen = set()
    for i, x in enumerate(check_list(bets, "items", where + ".bets", {
        "name": str, "symbol": str, "exchange": str, "theme": str, "risk": int,
        "fact": str, "upside": str, "downside": str})):
        if not 1 <= x["risk"] <= 10:
            raise Invalid(f"{where}.bets.items[{i}].risk: doit être entre 1 et 10")
        if x["symbol"] in seen:
            raise Invalid(f"{where}.bets.items[{i}]: symbole {x['symbol']} en double")
        seen.add(x["symbol"])
    ch = need(b, "suisse", dict, where)
    w = where + ".suisse"
    need(ch, "intro", str, w)
    bns = need(ch, "bns", dict, w)
    for k in ("rate", "next", "text"):
        need(bns, k, str, w + ".bns")
    check_list(ch, "news", w, {"title": str, "text": str})
    for i, x in enumerate(check_list(ch, "bets", w, {
        "name": str, "symbol": str, "exchange": str, "theme": str, "risk": int,
        "fact": str, "upside": str, "downside": str})):
        if not 1 <= x["risk"] <= 10:
            raise Invalid(f"{w}.bets[{i}].risk: doit être entre 1 et 10")
        if x["symbol"] in seen:
            raise Invalid(f"{w}.bets[{i}]: symbole {x['symbol']} déjà présent dans les paris")
        seen.add(x["symbol"])
    if "watchlist_notes" in b and not isinstance(b["watchlist_notes"], dict):
        raise Invalid(f"{where}.watchlist_notes: doit être un objet symbole → texte")
    for i, a in enumerate(check_list(b, "agenda", where, {"when": str, "what": str})):
        w = f"{where}.agenda[{i}]"
        if "result" in a and not isinstance(a["result"], str):
            raise Invalid(f"{w}.result: doit être un texte")
        if "detail" in a and not isinstance(a["detail"], str):
            raise Invalid(f"{w}.detail: doit être un texte")
        if "live" in a:
            live = need(a, "live", dict, w)
            if not str(need(live, "url", str, w + ".live")).startswith("https://"):
                raise Invalid(f"{w}.live.url: doit commencer par https://")
        if "symbols" in a and not (isinstance(a["symbols"], list) and all(isinstance(x, str) for x in a["symbols"])):
            raise Invalid(f"{w}.symbols: liste de symboles Yahoo")
        for j, x in enumerate(a.get("impact", []) if "impact" in a else []):
            if not isinstance(x, dict):
                raise Invalid(f"{w}.impact[{j}]: doit être un objet")
            need(x, "sector", str, f"{w}.impact[{j}]")
            if not 0 <= need(x, "prob", int, f"{w}.impact[{j}]") <= 100:
                raise Invalid(f"{w}.impact[{j}].prob: entier entre 0 et 100")
    need(b, "sources", list, where)
    return b


def main() -> int:
    files = sorted(p for p in BRIEF_DIR.glob("*.json") if DATE_RE.match(p.stem))
    if not files:
        print("Aucun briefing trouvé dans data/briefings/", file=sys.stderr)
        return 1
    entries, errors = [], []
    for p in files:
        try:
            b = validate(p)
            entries.append({"date": b["date"], "headline": b["headline"], "risk": b["risk"]["score"]})
        except Invalid as e:
            errors.append(str(e))
    if errors:
        print("Briefing(s) invalide(s) :", *errors, sep="\n  - ", file=sys.stderr)
        return 1
    entries.sort(key=lambda e: e["date"], reverse=True)
    (BRIEF_DIR / "index.json").write_text(
        json.dumps({"briefings": entries}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"OK : {len(entries)} briefing(s) valides, dernier : {entries[0]['date']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
