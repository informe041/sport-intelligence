import unittest
from datetime import datetime
from intelligence.context import report_links, parse_report, injury_snapshot, parse_final, changes, box_url

STAMP = datetime.fromisoformat("2026-12-13T09:45:00-05:00")
NOW = datetime.fromisoformat("2026-12-13T10:00:00-05:00")
GAME = dict(id="22600351",date="2026-12-13",tip="2026-12-13T17:00:00-05:00",
            home="Indiana Pacers",away="Detroit Pistons",
            players=[dict(name="Cade Cunningham",minutes=33,split={})])
REPORT = """Injury Report: 12/13/26 09:45 AM
Game Date   Game Time   Matchup   Team   Player Name   Current Status   Reason
12/13/2026   05:00 (ET)   DET@IND   Detroit Pistons   Cunningham, Cade   Out   Injury
                         Duren, Jalen   Out   Injury
                         Indiana Pacers   Haliburton, Tyrese   Questionable   Injury
12/14/2026   07:00 (ET)   BKN@DET   Brooklyn Nets   NOT YET SUBMITTED
                         Detroit Pistons   NOT YET SUBMITTED
"""
class ContextTests(unittest.TestCase):
    def test_discovery_filters_future(self):
        root="https://ak-static.cms.nba.com/referee/injury/"
        a=root+"Injury-Report_2026-12-13_09_45AM.pdf"
        b=root+"Injury-Report_2026-12-13_10_15AM.pdf"
        self.assertEqual(report_links(a+" "+b,NOW),[(STAMP,a)])

    def test_team_and_date_scope(self):
        rows=parse_report(REPORT,STAMP)
        s=injury_snapshot(GAME,(STAMP,"test",rows),NOW)
        self.assertEqual(s["key_players"][0]["name"],"Cunningham, Cade")
        self.assertEqual(len(s["clubs"]["away"]["players"]),2)
        self.assertEqual(s["clubs"]["home"]["players"][0]["status"],"Questionable")
        self.assertIsNone(injury_snapshot(GAME,(STAMP,"test",rows),datetime.fromisoformat(GAME["tip"])))

    def test_invalid_timestamp(self):
        with self.assertRaises(ValueError):
            parse_report(REPORT,NOW)

    def test_changes(self):
        rows=parse_report(REPORT,STAMP)
        a=injury_snapshot(GAME,(STAMP,"test",rows),NOW)
        rows2=parse_report(REPORT.replace("Cunningham, Cade   Out","Cunningham, Cade   Available"),STAMP)
        b=injury_snapshot(GAME,(STAMP,"test",rows2),NOW)
        self.assertEqual(changes(a,b)[0]["after"],"Available")

    def test_final(self):
        now=datetime.fromisoformat("2026-12-13T21:00:00-05:00")
        game=dict(gameId="0022600351",gameStatus=3,gameStatusText="Final",gameTimeUTC="2026-12-13T22:00:00Z",
                  homeTeam=dict(teamTricode="IND",score=122,players=[]),
                  awayTeam=dict(teamTricode="DET",score=108,players=[]))
        self.assertEqual(parse_final(dict(game=game),GAME,now)["home"],122)
        self.assertTrue(box_url(GAME).endswith("0022600351.json"))
        self.assertIsNone(parse_final(dict(game=dict(game,gameStatus=2)),GAME,now))
        with self.assertRaises(ValueError):
            parse_final(dict(game=dict(game,awayTeam=dict(teamTricode="BOS",score=108))),GAME,now)

    def test_market_movement_same_book_and_line(self):
        from intelligence.market import observed_movement
        q = dict(book="A",published="2026-12-13T11:00:00Z",point=220,prices=[1.90,1.92])
        prior = [dict(q,published="2026-12-13T10:00:00Z",prices=[1.80,2.01]),
                 dict(q,published="2026-12-13T09:00:00Z",point=218),
                 dict(q,book="B",point=240)]
        out = observed_movement(q,prior)
        self.assertEqual(out["n"],3)
        self.assertEqual(out["line_span"],2)
        self.assertEqual(out["price_span"],[0.1,0.09])

    def test_public_slate(self):
        from intelligence.context import parse_slate
        now = datetime.fromisoformat("2026-12-14T03:00:00+00:00")
        event = dict(start=GAME["tip"],state="post",detail="Final",
                     home=dict(abbr="IND",score=122),away=dict(abbr="DET",score=108))
        payload = dict(league="nba",date="20261213",generated_at="2026-12-14T02:59:00Z",
                       stale=False,games=[event])
        self.assertEqual(parse_slate(payload,[GAME],GAME["date"],now)[GAME["id"]]["away"],108)
        self.assertEqual(parse_slate(dict(payload,games=[dict(event,state="in")]),[GAME],GAME["date"],now),{})
        self.assertEqual(parse_slate(dict(payload,games=[event,event]),[GAME],GAME["date"],now),{})
        self.assertEqual(parse_slate(dict(payload,games=[dict(event,detail="Canceled")]),[GAME],GAME["date"],now),{})
        with self.assertRaises(ValueError):
            parse_slate(dict(payload,stale=True),[GAME],GAME["date"],now)

    def test_period_scores_must_match_final(self):
        from intelligence.context import parse_periods
        raw = b"league,event_id,seq,period,away_score,home_score\nnba,123,10,1,25,26\nnba,123,20,2,50,52\nnba,123,30,3,75,78\nnba,123,40,4,100,100\nnba,123,50,5,106,111\n"
        final=dict(away=106,home=111)
        periods=parse_periods(raw,"123",final)
        self.assertEqual(periods[-1],dict(period=5,away=6,home=11))
        with self.assertRaises(ValueError):
            parse_periods(raw,"124",final)
        with self.assertRaises(ValueError):
            parse_periods(raw,"123",dict(away=107,home=111))
        with self.assertRaises(ValueError):
            parse_periods(raw.replace(b",30,3,75,78\n",b",30,2,75,78\n"),"123",final)
