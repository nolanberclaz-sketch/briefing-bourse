"""Tests des scripts : python3 -m unittest discover tests"""
import importlib.util
import json
import shutil
import sys
import tempfile
import types
import unittest
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent


def load(name, root):
    spec = importlib.util.spec_from_file_location(name, root / "scripts" / f"{name}.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class Sandbox(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        for d in ("scripts", "config", "data"):
            shutil.copytree(ROOT / d, self.tmp / d)
        self.brief = self.tmp / "data" / "briefings" / "2026-12-01.json"
        (self.tmp / "data" / "prices.json").write_text('{"quotes": {}, "tracking": {}}')

    def tearDown(self):
        shutil.rmtree(self.tmp)


class ValidateTests(Sandbox):
    def test_current_briefings_are_valid_and_index_is_built(self):
        v = load("validate_briefing", self.tmp)
        self.assertEqual(v.main(), 0)
        idx = json.loads((self.tmp / "data/briefings/index.json").read_text())
        latest = max(p.stem for p in (self.tmp / "data/briefings").glob("????-??-??.json"))
        self.assertEqual(idx["briefings"][0]["date"], latest)
        self.assertTrue(1 <= idx["briefings"][0]["risk"] <= 10)

    def test_rejects_probabilities_not_summing_to_100(self):
        b = json.loads(self.brief.read_text())
        b["scenarios"][0]["prob"] += 5
        self.brief.write_text(json.dumps(b))
        v = load("validate_briefing", self.tmp)
        with self.assertRaises(v.Invalid):
            v.validate(self.brief)

    def test_rejects_bad_risk_and_duplicate_symbol(self):
        v = load("validate_briefing", self.tmp)
        b = json.loads(self.brief.read_text())
        b["bets"]["items"][0]["risk"] = 11
        self.brief.write_text(json.dumps(b))
        with self.assertRaises(v.Invalid):
            v.validate(self.brief)
        b["bets"]["items"][0]["risk"] = 9
        b["bets"]["items"].append(dict(b["bets"]["items"][0]))
        self.brief.write_text(json.dumps(b))
        with self.assertRaises(v.Invalid):
            v.validate(self.brief)

    def test_requires_swiss_section(self):
        v = load("validate_briefing", self.tmp)
        b = json.loads(self.brief.read_text())
        del b["suisse"]["bns"]
        self.brief.write_text(json.dumps(b))
        with self.assertRaises(v.Invalid):
            v.validate(self.brief)

    def test_rejects_filename_date_mismatch(self):
        v = load("validate_briefing", self.tmp)
        other = self.brief.with_name("2026-12-02.json")
        shutil.copy(self.brief, other)
        with self.assertRaises(v.Invalid):
            v.validate(other)


class FetchTests(Sandbox):
    def test_helpers(self):
        f = load("fetch_prices", self.tmp)
        s = [("2026-11-27", 10.0), ("2026-11-30", 12.0)]
        q = f.build_quote("X", "USD", s)
        self.assertEqual(q["change_pct"], 20.0)
        self.assertEqual(q["closes"], [10.0, 12.0])
        # briefing du mardi 1er : la référence est la clôture du lundi 30
        self.assertEqual(f.close_at_signal(s, "2026-12-01"), ("2026-11-30", 12.0))
        self.assertEqual(f.close_at_signal(s, "2026-11-01"), ("2026-11-27", 10.0))

    def test_main_with_fake_yfinance(self):
        f = load("fetch_prices", self.tmp)
        names, first = f.collect()
        syms = sorted(names)
        idx = pd.to_datetime(["2026-11-26", "2026-11-27", "2026-11-30", "2026-12-01"])
        cols = pd.MultiIndex.from_product([syms, ["Open", "Close"]])
        df = pd.DataFrame(100.0, index=idx, columns=cols)
        df[("SMMT", "Close")] = [10.6, 10.6, 20.4, 22.0]
        df.loc[idx[-1], ("^GSPC", "Close")] = float("nan")  # séance pas encore cotée
        df[("PRAX", "Close")] = float("nan")                # symbole sans données

        class FakeTicker:
            def __init__(self, s): self.fast_info = {"currency": "CHF" if s.endswith(".SW") else "USD"}

        fake = types.SimpleNamespace(download=lambda *a, **k: df, Ticker=FakeTicker)
        sys.modules["yfinance"] = fake
        try:
            self.assertEqual(f.main(), 0)
        finally:
            del sys.modules["yfinance"]
        out = json.loads((self.tmp / "data/prices.json").read_text())
        self.assertEqual(out["quotes"]["SMMT"]["last"], 22.0)
        self.assertAlmostEqual(out["quotes"]["SMMT"]["change_pct"], 7.84, places=2)
        self.assertEqual(out["quotes"]["^GSPC"]["date"], "2026-11-30")
        self.assertNotIn("PRAX", out["quotes"])
        self.assertEqual(out["tracking"]["SMMT"]["first_price"], 20.4)
        self.assertEqual(out["quotes"]["NOVN.SW"]["currency"], "CHF")
        self.assertIn("IDIA.SW", out["tracking"])          # pari suisse suivi
        self.assertIn("EURCHF=X", out["quotes"])           # change du franc
        self.assertIn("VACN.SW", out["quotes"])            # toutes les actions suisses
        self.assertIn("SMH", out["quotes"])                # ETF des tendances
        self.assertEqual(out["quotes"]["VRT"]["name"], "Vertiv")
        self.assertEqual(out["quotes"]["VACN.SW"]["currency"], "CHF")
        # le suivi ne doit jamais être réécrit lors d'une mise à jour suivante
        out["tracking"]["SMMT"]["first_price"] = 1.0
        (self.tmp / "data/prices.json").write_text(json.dumps(out))
        sys.modules["yfinance"] = fake
        try:
            f.main()
        finally:
            del sys.modules["yfinance"]
        again = json.loads((self.tmp / "data/prices.json").read_text())
        self.assertEqual(again["tracking"]["SMMT"]["first_price"], 1.0)


if __name__ == "__main__":
    unittest.main()
