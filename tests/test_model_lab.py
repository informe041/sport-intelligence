from datetime import date, timedelta
from unittest import TestCase
from intelligence import model_lab as lab


def fixture(i):
    def box(pts):
        return dict(fgm=40, fga=85, threes=10, tpa=30, fta=20, ftm=pts-90, orb=9,
                    drb=35, tov=10, pts=pts, minutes=240, poss=94.8)
    return dict(id=str(i), home="H", away="A", h=110, a=100, neutral=False,
                date=date(2025, 1, 1)+timedelta(days=i), boxes=dict(home=box(110), away=box(100)))


class LabTests(TestCase):
    def test_double_pace(self):
        rate = dict(n=10, pace_n=10, pace=95, off=110/0.95, defense=110/0.95,
                    efg=50, three=30, tov=12, orb=25)
        result = lab.compare([110,110], [rate,rate], [1,1], [110,109], [[110]+[0]*16]*2)
        self.assertEqual(result["A"], [104.5,104.5])
        self.assertEqual(result["B"], [110,110])
        self.assertEqual(result["C"], [110,110])
        self.assertEqual(result["D"], [110,109])
        self.assertIsNone(lab.compare([110,110], [None,rate], [1,1], [110,109], [[1]]))
        self.assertIsNone(lab.current(dict(home_advanced_stale=True), [[1]]))

    def test_prior_only(self):
        games=[fixture(i) for i in range(12)]
        s, rates=next(lab.samples(games))
        games[10]["boxes"]["home"]["pts"]=150
        games[10]["h"]=150
        altered, new=next(lab.samples(games[::-1]))
        self.assertEqual(s["x"], altered["x"])
        self.assertEqual(rates, new)
        games[5]["boxes"]={}
        self.assertEqual(list(lab.samples(games)), [])

    def test_cancellation_and_pushes(self):
        row={k:[114,110] for k in lab.KEYS}
        out=lab.summary([(row,123,101,dict(spread=-5,total=224))])["models"]["B"]
        self.assertEqual((out["total"],out["margin"],out["team"]),(0,18,9))
        self.assertEqual(out["lines"]["spread"]["loss"],1)
        self.assertEqual(out["lines"]["total"]["push"],1)

    def test_first_available(self):
        stamp="2026-12-18T19:00:00Z"
        g=dict(status="final",home_name="H",away_name="A",tip="2026-12-18T20:00:00Z",h=123,a=101)
        p=dict(home="H",away="A",tip=g["tip"],lab_v1={k:[112,110] for k in lab.KEYS},
               market=dict(totals=dict(point=220,books=3,observed=stamp,published=stamp),
                           spreads=dict(point=-3,books=3,observed=stamp,published=g["tip"])))
        entries=[dict(observed=g["tip"],prediction=p),dict(observed=stamp,prediction=p)]
        rows=list(lab.frozen({"1":entries},{"1":g}))
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0][-1],{"total":220})
        self.assertFalse(list(lab.frozen({"1":entries[:1]},{"1":g})))
        self.assertFalse(list(lab.frozen({"1":entries},{"1":dict(g,home_name="C")})))
