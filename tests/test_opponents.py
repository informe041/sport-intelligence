from unittest import TestCase
from datetime import datetime, timedelta
from intelligence import opponents as o


class OpponentTests(TestCase):
    def test_strength_of_opposition(self):
        rows = [dict(home=h,away=a,h=110+m,a=110) for h,a,m in
                [("H","X",3),("A","Y",3),("X","Z",20),("Y","Z",-20)]]
        _,_,plain,adjusted=o.ratings(rows)
        self.assertEqual(plain["H"],plain["A"])
        self.assertGreater(adjusted["H"],adjusted["A"])

    def test_history_excludes_today_and_future(self):
        games=[dict(id=str(i),home="H",away="A",h=110,a=100,date=i) for i in range(14)]
        model={"errors":[[0,-20],[0,2],[0,5]]}
        p={"10":.6}
        expected=o.replay(games,p,model)
        self.assertEqual(expected["n"],1)
        self.assertEqual(o.replay(games,{"9":.5},model)["n"],0)
        games[10]["h"]=200
        games[11].update(date=10,a=240)
        games[12]["h"]=300
        self.assertEqual(o.replay(games[::-1],p,model),expected)

    def test_scoring_and_interval(self):
        rows=[(day,1,dict(base=.5,season=.6,adjusted=.7)) for day in range(12)]
        report=o.summarize(rows)
        self.assertEqual(report["base"]["decisions"],0)
        self.assertEqual(report["adjusted"]["brier"],.09)
        self.assertEqual(report["vs_base"],[-.16,-.16])
        self.assertEqual(report["vs_season"],[-.07,-.07])

    def test_first_only(self):
        stamp=datetime.fromisoformat("2026-12-18T19:00:00-05:00")
        game=dict(status="final",home_name="H",away_name="A",tip=stamp.isoformat(),h=101,a=100,date="2026-12-18")
        def record(minutes,p):
            return dict(observed=(stamp-timedelta(minutes=minutes)).isoformat(),
                        prediction=dict(tip=game["tip"],home="H",away="A",distribution=dict(home_win=60),
                                        schedule_trial=dict(version=o.VERSION,base=.6,season=.7,adjusted=p)))
        entries=[record(-1,.95),record(1,.9),record(30,.4)]
        def score():
            return o.prospective({"x":entries},{"x":game})
        self.assertEqual(score()["adjusted"]["wins"],0)
        self.assertEqual(score()["n"],1)
        game.update(contextConflict=True)
        self.assertEqual(score()["n"],0)
        game.update(contextConflict=False,home_name="B")
        self.assertEqual(score()["n"],0)
