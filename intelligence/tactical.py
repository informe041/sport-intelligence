"""Pre-game matchup statistics from paired, observed team box scores.
No social prediction is treated as a measured statistic.
"""
from statistics import mean

def matchup(past, team):
    last = past[-10:]
    pairs = []
    for event in last:
        side = "home" if event["home"] == team else "away"
        other = "away" if side == "home" else "home"
        box = event.get("boxscores", {})
        a, b = box.get(side), box.get(other)
        if a and b:
            pairs.append((a,b))
    if not pairs:
        return {"n":0,"window":len(last)}
    def avg(i, key, scale=1):
        v = [p[i].get(key) for p in pairs]
        return round(scale*mean(v),1) if all(type(x) in (int,float) and x>=0 for x in v) else None
    def ratio(i, keys, denominator):
        vals = [(p[i].get(keys),p[i].get(denominator)) for p in pairs]
        if not all(type(x) in (int,float) and type(y) in (int,float) and 0<=x<=y for x,y in vals):
            return None
        den = sum(y for x,y in vals)
        return round(100*sum(x for x,y in vals)/den,1) if den else None
    def paint(i):
        v = [p[i].get("paint") for p in pairs]
        return round(mean(v),1) if all(type(x) is int and x>=0 for x in v) else None
    def rebounds(i):
        vals = [(p[i].get("orb"),p[i].get("drb")) for p in pairs]
        return round(mean(a+b for a,b in vals),1) if all(type(a) in (int,float) and type(b) in (int,float) and a>=0 and b>=0 for a,b in vals) else None
    return {"n":len(pairs),"window":len(last),"through":last[-1]["date"],
            "paint_for":paint(0),"paint_against":paint(1),
            "three_pct":ratio(0,"threes","tpa"),"opp_three_pct":ratio(1,"threes","tpa"),
            "three_points":avg(0,"threes",3),"opp_three_points":avg(1,"threes",3),
            "three_attempts":avg(0,"tpa"),"opp_three_attempts":avg(1,"tpa"),
            "rebounds":rebounds(0),"opp_rebounds":rebounds(1),
            "off_rebounds":avg(0,"orb"),"opp_off_rebounds":avg(1,"orb"),
            "turnovers":avg(0,"tov"),"opp_turnovers":avg(1,"tov")}
