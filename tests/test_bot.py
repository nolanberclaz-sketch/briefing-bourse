"""Tests du bot fictif : python3 -m unittest tests/test_bot.py"""
import json
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import bot  # noqa: E402


def rising(n=66, start=100, step=1.0):
    return [start + i * step for i in range(n)]


def wiggle(c, amp=0.03):
    """Ajoute des zigzags pour que la volatilité dépasse le minimum du style agressif."""
    return [v * (1 + (amp if i % 2 else -amp)) for i, v in enumerate(c)]


def q(closes, cur="USD"):
    return {"currency": cur, "last": closes[-1], "closes": closes, "date": "2026-12-02"}


class BotTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        d = Path(self.tmp.name)
        bot.PRICES = d / "prices.json"
        for k in bot.PROFILES:
            bot.PROFILES[k]["out"] = d / f"{k}.json"
        bot.OUT = bot.PROFILES["agressif"]["out"]
        self.names = {"AAA": "Alpha", "BBB": "Beta", "CCC": "Gamma (porteur)", "CCD": "Gamma (nominative)"}
        grp = {k: set() for k in ("bets", "trend_stocks", "spi", "watch", "etfs", "bluechips")}
        grp["spi"] = set(self.names); grp["etfs"] = set(self.names)
        bot.names_and_groups = lambda: (self.names, grp)
        self.now = datetime(2026, 12, 2, 21, 10, tzinfo=timezone.utc)

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, quotes, bull=True):
        idx = rising(66) if bull else rising(66, 200, -1)
        quotes = {"CHF=X": q([0.8], "CHF"), "^GSPC": q(idx), "^SSMI": q(idx, "CHF"), **quotes}
        bot.PRICES.write_text(json.dumps({"quotes": quotes}))

    def state(self):
        return json.loads(bot.OUT.read_text())

    def test_buys_trending_and_skips_same_company(self):
        up = wiggle(rising())
        self.write({"AAA": q(up), "CCC": q(up, "CHF"), "CCD": q(up, "CHF"), "BBB": q(rising(66, 200, -1))})
        bot.run(now=self.now)
        st = self.state()
        self.assertIn("AAA", st["positions"])
        self.assertNotIn("BBB", st["positions"])  # en baisse
        self.assertEqual(len({"CCC", "CCD"} & set(st["positions"])), 1)  # une seule Gamma
        self.assertAlmostEqual(st["history"][-1]["v"], 10_000, delta=50)  # frais seulement

    def test_calm_stock_not_bought(self):
        self.write({"AAA": q(rising())})  # monte sans bouger : pas assez volatile pour le style agressif
        bot.run(now=self.now)
        self.assertEqual(self.state()["positions"], {})

    def test_no_buy_in_bear_market(self):
        self.write({"AAA": q(wiggle(rising()))}, bull=False)
        bot.run(now=self.now)
        st = self.state()
        self.assertEqual(st["positions"], {})
        self.assertFalse(st["analysis"]["can_buy"])

    def test_stop_loss_sells(self):
        up = wiggle(rising())
        self.write({"AAA": q(up)})
        bot.run(now=self.now)
        crash = up[:-1] + [up[-1] * 0.8]
        self.write({"AAA": q(crash)})
        bot.run(force=True, now=self.now.replace(day=3))
        st = self.state()
        self.assertNotIn("AAA", st["positions"])
        sell = [t for t in st["trades"] if t["side"] == "sell"][0]
        self.assertTrue(sell["why"].startswith("Stop-loss"))
        self.assertLess(sell["pnl"], -15)

    def test_prudent_skips_wild_stock_and_keeps_calm_one(self):
        self.write({"AAA": q(wiggle(rising())), "BBB": q(rising())})
        bot.run(now=self.now, profile="prudent")
        st = json.loads(bot.PROFILES["prudent"]["out"].read_text())
        self.assertEqual(set(st["positions"]), {"BBB"})  # AAA bouge trop pour le prudent
        self.assertEqual(st["style"], "Prudent")

    def test_prudent_tighter_stop(self):
        self.write({"BBB": q(rising())})
        bot.run(now=self.now, profile="prudent")
        c = rising(); self.write({"BBB": q(c[:-1] + [c[-1] * 0.91])})
        bot.run(force=True, now=self.now.replace(day=3), profile="prudent")
        st = json.loads(bot.PROFILES["prudent"]["out"].read_text())
        self.assertEqual(st["positions"], {})
        self.assertIn("−8 %", st["trades"][-1]["why"])

    def test_once_per_day_and_waits_for_close(self):
        self.write({"AAA": q(wiggle(rising()))})
        self.assertEqual(bot.run(now=self.now.replace(hour=12)), "pas encore l'heure")
        self.assertFalse(bot.OUT.exists())
        bot.run(now=self.now)
        self.assertEqual(bot.run(now=self.now.replace(minute=40)), "déjà fait aujourd'hui")


if __name__ == "__main__":
    unittest.main()
