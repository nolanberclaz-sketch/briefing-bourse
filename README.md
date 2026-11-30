# Briefing Bourse

Ton briefing bourse du matin, en français : ce qui s'est passé, le niveau de risque du marché, les secteurs, des paris risqués notés de 1 à 10, ta watchlist avec les cours, l'historique et un lexique pour débuter.

> Information, pas conseil financier. Les paris risqués peuvent perdre presque toute leur valeur.

## Comment ça marche

| Quoi | Qui | Quand |
| --- | --- | --- |
| Le briefing (news, secteurs, paris, agenda) | Claude, via une tâche planifiée | Chaque jour de semaine, 7h17 |
| Les cours (watchlist, paris, indices) | GitHub Action `prices.yml` (Yahoo Finance) | Toutes les 30 min, 8h–22h30 |
| Le site | GitHub Pages | À chaque mise à jour |

## Sur ton téléphone

Ouvre l'adresse GitHub Pages du dépôt, puis :
- **iPhone** : Partager → « Sur l'écran d'accueil ».
- **Android** : menu ⋮ → « Installer l'application ».

L'app s'ouvre alors en plein écran comme une vraie app.

## Personnaliser

- **Watchlist** : modifie `config/watchlist.json`, ou ajoute une action directement dans l'app (elle reste alors sur ton appareil).
- **Avec Claude Code** : ouvre le dossier et demande par exemple « ajoute Nestlé à ma watchlist » ou « fais le briefing d'aujourd'hui ». Les règles sont dans `CLAUDE.md`.

## Développement

```
python3 -m http.server 8000          # ouvrir http://localhost:8000
python3 scripts/validate_briefing.py # vérifie les briefings et reconstruit l'index
pip install yfinance && python3 scripts/fetch_prices.py   # cours réels
python3 -m unittest discover tests   # tests
```
