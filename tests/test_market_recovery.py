import json
import os
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch
from intelligence import market

class MarketRecoveryTests(unittest.TestCase):
    def test_single_recovery_within_existing_monthly_cap(self):
        now=datetime(2026,12,17,21,5,tzinfo=timezone.utc)
        with tempfile.TemporaryDirectory() as d, patch.dict(os.environ, {"ODDS_API_KEY":"test"}):
            path=Path(d)/"quota.json"
            path.write_text(json.dumps({"month":"2026-12","spent":21,"remaining":479,"day":"2026-12-17","calls":3}))
            calls=[]
            def fetch(key):
                calls.append(key)
                return [],476
            market.request(now,path,fetch)
            self.assertEqual(len(calls),0)
            market.request(now,path,fetch,recovery=True)
            market.request(now,path,fetch,recovery=True)
            self.assertEqual(len(calls),1)
            self.assertEqual(json.loads(path.read_text())["spent"],24)
            self.assertEqual(json.loads(path.read_text())["calls"],4)

    def test_recovery_respects_monthly_cap(self):
        now=datetime(2026,12,17,21,5,tzinfo=timezone.utc)
        with tempfile.TemporaryDirectory() as d, patch.dict(os.environ, {"ODDS_API_KEY":"test"}):
            path=Path(d)/"quota.json"
            path.write_text(json.dumps({"month":"2026-12","spent":279,"remaining":221,"day":"2026-12-17","calls":3}))
            def fetch(key):
                self.fail("monthly limit exceeded")
            market.request(now,path,fetch,recovery=True)
