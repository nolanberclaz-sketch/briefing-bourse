#!/usr/bin/env python3
"""Transforme les briefings JSON en notes Markdown pour le coffre Obsidian de Nolan.

    python3 scripts/obsidian_note.py <dossier du coffre>

Écrit <coffre>/Perso/Bourse/Briefings/AAAA-MM-JJ.md pour chaque briefing de data/briefings/
(ne réécrit que si le contenu change) et met à jour la note d'accueil <coffre>/Perso/Bourse/Bourse.md.
"""
from __future__ import annotations

import json
import re
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APP = "https://nolanberclaz-sketch.github.io/briefing-bourse/"
JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"]
MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"]


def date_fr(iso: str) -> str:
    d = date.fromisoformat(iso)
    jour = "1er" if d.day == 1 else str(d.day)
    return f"{JOURS[d.weekday()]} {jour} {MOIS[d.month - 1]} {d.year}"


def pct(v: float) -> str:
    s = f"{abs(v):.2f}".replace(".", ",")
    return ("+" if v >= 0 else "−") + s + " %"


def cell(s: str) -> str:
    return str(s).replace("|", "/").replace("\n", " ")


def note(b: dict, trends: dict) -> str:
    L = []
    w = L.append
    w("---")
    w(f"date: {b['date']}")
    w(f"risque: {b['risk']['score']}")
    w("tags: [bourse, briefing]")
    w("---")
    w(f"# Briefing bourse du {date_fr(b['date'])}")
    w("")
    w(f"> [!summary] {b['headline']}")
    w(f"> {b['lede']}")
    w("")
    w(f"**Risque du marché : {b['risk']['score']}/10 ({b['risk']['label']})**. {b['risk']['why']}")
    w("")
    w(f"*{b.get('label', '')}* · [Ouvrir l'app]({APP}) · [[Bourse|Toutes les notes bourse]]")
    w("")
    w("## Indices")
    w("| Indice | Niveau | Variation |")
    w("| --- | ---: | ---: |")
    for i in b["indices"]:
        w(f"| {cell(i['name'])} | {cell(i['level'])} | {pct(i['change'])} |")
    w("")
    w("## Chiffres clés")
    for k in b["kpis"]:
        w(f"- **{k['name']}** : {k['value']} ({k['change']})")
    if b.get("kpi_note"):
        w(f"- *{b['kpi_note']}*")
    w("")
    w("## Ce qui s'est passé")
    for n in b["news"]:
        w(f"- **{n['title']}**. {n['text']}")
    w("")
    ch = b.get("suisse")
    if ch:
        w("## Suisse")
        w(ch["intro"])
        w("")
        w(f"- **BNS** : taux {ch['bns']['rate']}, prochaine décision {ch['bns']['next']}. {ch['bns']['text']}")
        if ch.get("fx_note"):
            w(f"- **Franc** : {ch['fx_note']}")
        for n in ch["news"]:
            w(f"- **{n['title']}**. {n['text']}")
        w("")
    tn = b.get("tendances_notes") or {}
    if tn:
        w("## Tendances du jour")
        for tid, txt in tn.items():
            w(f"- **{trends.get(tid, tid)}** : {txt}")
        w("")
    w("## Comment ça peut évoluer")
    for s in b["scenarios"]:
        w(f"- **{s['title']} ({s['prob']} %)** : {s['text']}")
    w(f"- *{b.get('scen_note', '')}*")
    w("")
    w("## Paris risqués")
    items = sorted(b["bets"]["items"] + (ch or {}).get("bets", []), key=lambda x: -x["risk"])
    for x in items:
        w(f"### {x['name']} ({x['symbol']}) · risque {x['risk']}/10")
        w(f"- {x['fact']}")
        w(f"- 🟢 **Si ça explose** : {x['upside']}")
        w(f"- 🔴 **Si ça rate** : {x['downside']}")
    w("")
    w("## Agenda (heure suisse)")
    for a in b["agenda"]:
        w(f"- **{a['when']}** : {a['what']}")
    w("")
    w(f"*Information, pas conseil financier. Sources : {', '.join(b.get('sources', []))}.*")
    return "\n".join(L) + "\n"


HUB_START, HUB_END = "<!-- briefings:debut -->", "<!-- briefings:fin -->"


def hub(existing: str | None, dates: list[str], risks: dict) -> str:
    rows = "\n".join(f"- [[Briefings/{d}|{date_fr(d).capitalize()}]] · risque {risks[d]}/10" for d in dates)
    block = f"{HUB_START}\n{rows}\n{HUB_END}"
    if existing and HUB_START in existing and HUB_END in existing:
        return re.sub(re.escape(HUB_START) + r".*?" + re.escape(HUB_END), lambda _: block, existing, flags=re.S)
    return (
        "---\ntags: [bourse]\n---\n# Bourse\n\n"
        f"Mon briefing bourse du matin, ajouté automatiquement chaque jour ouvrable. App : [Briefing Bourse]({APP})\n\n"
        "Tu peux écrire tes propres notes ici (idées d'investissement, actions à surveiller) : Claude ne modifie que la liste ci-dessous.\n\n"
        "## Briefings\n" + block + "\n"
    )


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__, file=sys.stderr)
        return 1
    vault = Path(sys.argv[1])
    out = vault / "Perso" / "Bourse" / "Briefings"
    out.mkdir(parents=True, exist_ok=True)
    trends = {t["id"]: t["name"] for t in json.loads((ROOT / "config" / "tendances.json").read_text(encoding="utf-8"))["trends"]}
    dates, risks, written = [], {}, 0
    for p in sorted((ROOT / "data" / "briefings").glob("????-??-??.json")):
        b = json.loads(p.read_text(encoding="utf-8"))
        dates.append(b["date"]); risks[b["date"]] = b["risk"]["score"]
        target, md = out / f"{b['date']}.md", note(b, trends)
        if not target.exists() or target.read_text(encoding="utf-8") != md:
            target.write_text(md, encoding="utf-8"); written += 1
    h = vault / "Perso" / "Bourse" / "Bourse.md"
    h.write_text(hub(h.read_text(encoding="utf-8") if h.exists() else None, sorted(dates, reverse=True), risks), encoding="utf-8")
    print(f"{written} note(s) écrite(s), {len(dates)} briefing(s) dans {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
