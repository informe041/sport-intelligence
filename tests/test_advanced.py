import unittest
from datetime import datetime, UTC
from intelligence.advanced import evaluate_players, matched_absences, calibration_summary, player_forecasts, shadow_absence, forecast_audit
from intelligence.news import links

NOW=datetime.fromisoformat("2026-12-14T15:00:00+00:00")
TIP="2026-12-15T00:00:00+00:00"
CARD=dict(id="g",tip=TIP,home="Indiana Pacers",away="Detroit Pistons",margin=5,
          home_profiles=[dict(name="Player Example",nba_id="1",values={"pts":{"mean":20,"n":5},"threes":{"mean":2,"n":4}},study=dict(n=5,mean=-6))],away_profiles=[])
REPORT=dict(report="2026-12-14T14:00:00+00:00",observed="2026-12-14T14:05:00+00:00",
            clubs=dict(home=dict(status="listed",players=[dict(name="Example, Player",status="Out")]),away=dict(status="nothing_reported",players=[])))
def event(i,pts=20,dnp=False):
    day=f"2026-11-{i:02d}"
    return dict(date=day,tip=day+"T20:00:00+00:00",home="H",away="A",h=110,a=100,
                players={"home":{"1":dict(name="Player",minutes=0 if dnp else 30,pts=pts,reb=5,ast=4,dnp=dnp)},"away":{}})

class AdvancedTests(unittest.TestCase):
    def test_player_prior_only(self):
        events=[event(i) for i in range(1,6)]+[event(6,30)]
        b=evaluate_players(events)
        self.assertEqual(b["pts"]["n"],1)
        self.assertEqual(b["pts"]["mae"],10)
        self.assertNotIn("threes",b)
    def test_calibration(self):
        bands=calibration_summary([dict(favorite_probability=75,favorite_hit=True),dict(favorite_probability=75,favorite_hit=False)])
        self.assertEqual(bands[0]["actual"],50)
        self.assertEqual(bands[0]["expected"],75)
        self.assertLess(bands[0]["interval"][0],50)
    def test_shadow_guards(self):
        ctx={"games":{"g":dict(tip=TIP,home=CARD["home"],away=CARD["away"],injuries=REPORT)}}
        r=shadow_absence(CARD,ctx,NOW)
        self.assertEqual(r["margin"],3)
        self.assertIsNone(shadow_absence(CARD,ctx,datetime.fromisoformat(TIP)))
        self.assertIsNone(shadow_absence(CARD,{},NOW))
        self.assertEqual(player_forecasts(CARD)[0]["fields"],{"pts":20})
    def test_forecast_audit(self):
        e=dict(tip=TIP,home_name=CARD["home"],away_name=CARD["away"],status="final",h=110,a=107,
               players={"home":{"1":dict(minutes=30,pts=23)},"away":{}})
        pred=dict(tip=TIP,home=CARD["home"],away=CARD["away"],player_forecasts=player_forecasts(CARD),
                  absence_shadow=dict(base=5,margin=3))
        r=forecast_audit({"g":[dict(observed=NOW.isoformat(),prediction=pred)]},{"g":e})
        self.assertEqual(r["players"]["pts"]["mae"],3)
        self.assertEqual(r["shadow"]["scenario_mae"],0)
        self.assertEqual(forecast_audit({"g":[dict(observed=TIP,prediction=pred)]},{"g":e})["players"],{})
    def test_news_links_are_not_injury_claims(self):
        payload={"articles":[dict(url="https://example.org/report",title="Indiana Pacers team update",seendate="20261214T140000Z"),
                            dict(url="http://example.org/report",title="Indiana Pacers",seendate="20261214T140000Z"),
                            dict(url="https://example.org/future",title="Indiana Pacers",seendate="20261215T140000Z")]}
        rows=links(payload,[CARD],NOW)
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0]["matches"][0]["id"],"g")
        self.assertNotIn("title",rows[0])
