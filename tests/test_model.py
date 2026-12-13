import unittest
import datetime as dt
from update import features,predict,distribution

def game(i, home=1, visitor=2):
    return {'date':str(dt.date(2026,1,1)+dt.timedelta(days=i)), 'home_team':{'id':home},'visitor_team':{'id':visitor},'home_team_score':110,'visitor_team_score':100,'status':'Final'}
class ModelTest(unittest.TestCase):
    def test_no_future_leakage(self):
        hist=[game(i) for i in range(20)]; target=game(10); expected=predict(hist[:10],target); self.assertEqual(predict(hist,target),expected)
    def test_small_sample(self):
        self.assertIsNone(predict([game(i) for i in range(4)],game(4)))
        self.assertIsNone(distribution(110,100,[(0,0)]*99))
    def test_distribution(self):
        d=distribution(110,100,[(0,0)]*100,209.5,-3.5); self.assertEqual(d['home_win'],100);self.assertEqual(d['over'],100);self.assertEqual(d['home_cover'],100)
if __name__=='__main__':unittest.main()
