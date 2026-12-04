# Briefing Bourse — instructions pour Claude

App web statique (HTML/CSS/JS sans dépendance) qui affiche un briefing bourse quotidien en français pour Nolan, étudiant en Valais (Suisse). Ton : clair, direct, sans détour. Ce n'est jamais un conseil financier.

## Structure

- `index.html`, `style.css`, `app.js` : l'app, design inspiré des apps Apple (police système, listes groupées, barre d'onglets en bas, mode sombre). Onglets : Aujourd'hui, Suisse, Investir (Tendances | Paris risqués | Bot), Watchlist (+ Portefeuille fictif 10 000 CHF, stocké sur l'appareil), Plus (→ Secteurs, Historique, Lexique). Toucher une action ouvre sa fiche (graphique 1/3 mois, achat fictif, suivre). Les cours se rechargent quand l'app revient au premier plan. Garder ce style pour toute modification.
- `sw.js` : service worker (démarrage instantané, hors ligne, mises à jour auto). **À chaque modification de l'app (HTML/CSS/JS), incrémenter `VERSION` dans `sw.js`**, sinon les téléphones gardent l'ancienne version.
- `data/briefings/AAAA-MM-JJ.json` : un briefing par jour. **Ne jamais modifier ceux des jours passés**, ils forment l'historique.
- `data/briefings/index.json` : généré par `scripts/validate_briefing.py`, ne pas éditer à la main.
- `data/prices.json` : généré par `scripts/fetch_prices.py` (GitHub Action toutes les 30 min), ne pas éditer à la main.
- `config/watchlist.json` : la watchlist de base (symboles Yahoo Finance : `NESN.SW`, `RHM.DE`, `AAPL`…).
- `config/actions-suisses.json` : les ~205 actions du SPI (toute la bourse suisse), cherchables par nom dans la watchlist ; leurs cours sont récupérés et l'onglet Suisse en tire les plus fortes hausses/baisses.
- `config/suisse.json` : grandes valeurs suisses et paires de change du franc suivies dans l'onglet Suisse (hausses/baisses calculées automatiquement).
- `config/tendances.json` : les grandes tendances d'investissement (onglet Investir > Tendances) avec ETF, actions liées (dont suisses), risque, horizon. L'élan 1/3 mois est calculé sur le cours de l'ETF. À mettre à jour quand le contexte d'une tendance change vraiment.
- `data/glossary.json` : le lexique pour débutant.
- **Deux bots de trading fictifs** (onglet Investir > Bot, bascule Agressif | Prudent) : `scripts/bot.py` les fait décider seuls une fois par jour ouvrable après la clôture de Wall Street (lancé par l'Action des cours) et écrit `data/bot.json` (agressif) et `data/bot-prudent.json` (prudent), 10 000 CHF fictifs chacun ; règles dans `PROFILES` du script, recopiées dans le JSON et affichées dans l'app. Ne jamais éditer ces JSON à la main ni les remettre à zéro sans demande de Nolan. Aucun ordre réel : pas de courtier branché.

## Rédiger le briefing du jour

1. Recherche sur le web (sources datées et récentes uniquement) : clôtures S&P 500, Nasdaq, Dow, Russell 2000, SMI ; taux 10 ans US, VIX, Bitcoin, or, Brent ; taux de la Fed et probabilités (CME FedWatch) ; 4 à 6 news ; performance des secteurs depuis le 1er janvier ; état des 12 thèmes (Tech & IA, Énergie & pétrole, Santé & biotech, Consommation de base, Finance & banques, Nucléaire & uranium, Quantique, Espace, Défense européenne, Or & métaux, Crypto, Suisse) ; 10 à 14 paris risqués de niche répartis sur plusieurs thèmes ; nouvelles sur les actions de `config/watchlist.json` ; agenda des 2 prochaines semaines en heure suisse.
   **Suisse (priorité, Nolan est suisse)** : BNS (taux, prochaine décision, ce qu'on attend), franc (USD/CHF, EUR/CHF), clôture et actu du SMI, 3 à 5 news suisses, 3 à 6 paris risqués suisses (petites et moyennes capitalisations SIX : biotech, semi-conducteurs, fintech…) avec symbole `.SW`.
2. Copie le dernier briefing vers `data/briefings/<date du jour>.json` et remplace tout son contenu, même structure. **Si le fichier du jour existe déjà** (préparé la veille au soir), remplace-le par ta version fraîche : seuls les jours passés sont figés. Règles :
   - `label` : « <Jour> <date> · analyse de la séance d'hier (<jour> JJ.MM) » (le lundi : « de vendredi »), pour qu'on comprenne que la séance du jour n'est pas encore finie.
   - `risk.score` entier de 1 à 10 ; `scenarios[].prob` entiers qui totalisent 100 (présentés comme une estimation).
   - `trend` vaut `up`, `dn` ou `fl`.
   - `bets.items[]` : `symbol` = symbole Yahoo exact (sinon pas de cours), `risk` entier 1–10, `fact` chiffré et daté, `upside` et `downside` concrets. Garde un pari tant que son histoire est d'actualité ; remplace les autres ; ajoute les grosses surprises du jour.
   - `suisse` : `intro`, `bns` {`rate`, `next`, `text`}, `fx_note`, `news[]`, `bets[]` (même format que `bets.items`, symboles jamais en double avec les paris généraux), `note`.
   - `tendances_notes` : {id de tendance → 1 phrase datée sur ce qui a bougé la veille}, seulement pour les tendances concernées par l'actu (ids dans `config/tendances.json`).
   - `watchlist_notes` : seulement pour les actions de la watchlist dont il y a vraiment une nouvelle.
   - `agenda[]` : `when` (« Ven 4.12 · 14h30 », format lu par l'app pour le compte à rebours), `what`, et pour chaque événement important : `detail` (ce qui se passe, ce que ça change selon le résultat), `impact` [{`sector`, `prob` entier 0–100 = chance estimée d'influencer ce secteur, `why` facultatif}], `live` {`label`, `url` https officielle pour suivre en direct}, `symbols` facultatif (actions Yahoo concernées, ex. décision FDA). Quand un événement de l'agenda d'hier a eu lieu et reste dans la liste, ajoute `result` (ce qui est sorti, chiffré, et la réaction du marché).
   - Aucun chiffre inventé : si une donnée manque, dis-le dans la note correspondante.
3. `python3 scripts/validate_briefing.py` doit afficher `OK`. Corrige jusqu'à ce que ce soit le cas.
4. Commit (`Briefing du AAAA-MM-JJ`) et push sur `main`. L'Action met les cours à jour et GitHub Pages republie le site.
5. **Obsidian** : le coffre « Cerveau » de Nolan est le dépôt privé `nolanberclaz-sketch/obsidian-vault` (cloné dans `/home/claude/obsidian-vault`, sinon `add_repo` puis clone). `git pull`, puis `python3 scripts/obsidian_note.py /home/claude/obsidian-vault` (écrit `Perso/Bourse/Briefings/AAAA-MM-JJ.md`, met à jour `Perso/Bourse/Bourse.md` et `Perso/Bourse/Bots de trading.md`), commit (`Briefing du AAAA-MM-JJ`) et push. Ne touche à rien d'autre dans le coffre sauf demande ; son rangement est décrit dans le `CLAUDE.md` du coffre.

## Modifier la watchlist

Ajoute ou retire une ligne dans `config/watchlist.json` (`symbol` Yahoo + `name`), puis commit et push.

## Tester en local

```
python3 -m http.server 8000
```
puis ouvrir http://localhost:8000. Pour tester avec des cours factices : `python3 tests/make_fixture.py` (écrit dans `tests/fixture/`, jamais dans `data/`).
