"""Sport Intelligence: baseline score model, chronological residual validation and data collection."""
import os, json, time, math, statistics as st, datetime as dt
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.parse import urlencode
from urllib.error import HTTPError
from zoneinfo import ZoneInfo
ROOT=Path(__file__).parent; SITE=ROOT/'site'; ET=ZoneInfo('America/New_York')
KEY=os.getenv('BALLDONTLIE_API_KEY'); ODDS=os.getenv('ODDS_API_KEY'); WAIT=float(os.getenv('BDL_INTERVAL','12.5'))
NOW=dt.datetime.now(dt.timezone.utc); TODAY=NOW.astimezone(ET).date(); last=0

def get(url, params, key=None):
    global last
    if key:
        time.sleep(max(0,WAIT-(time.monotonic()-last))); last=time.monotonic()
    req=Request(url+'?'+urlencode(params,doseq=True),headers={'Authorization':key} if key else {})
    with urlopen(req,timeout=45) as r: return json.load(r)

def bdl(path,params):
    items=[]; cursor=None
    while True:
        p={**params,'per_page':100}
        if cursor is not None:p['cursor']=cursor
        raw=get('https://api.balldontlie.io'+path,p,KEY); items.extend(raw['data']); cursor=raw.get('meta',{}).get('next_cursor')
        if cursor is None:return items

def completed(g):return str(g.get('status','')).lower().startswith('final') and g.get('home_team_score',0)>0 and g.get('visitor_team_score',0)>0

def day(g):return dt.date.fromisoformat(g['date'][:10])
def tid(g,side):return g[side+'_team']['id']
def scores(g,t):
    home=tid(g,'home')==t; h=g['home_team_score']; a=g['visitor_team_score']; return (h,a) if home else (a,h)
def mean(xs):return st.mean(xs)
def features(hist,t,home,d):
    gs=[g for g in hist if t in (tid(g,'home'),tid(g,'visitor')) and day(g)<d]
    gs.sort(key=day); recent=gs[-10:]; broad=gs[-30:]; venue=[g for g in broad if (tid(g,'home')==t)==home]
    if len(recent)<5:return None
    def avg(group,i):return mean([scores(g,t)[i] for g in group])
    def blend(i):
        base=.55*avg(recent,i)+.45*avg(broad,i)
        return .80*base+.20*avg(venue,i) if len(venue)>=5 else base
    return {'pf':round(avg(recent,0),1),'pa':round(avg(recent,1),1),'attack':blend(0),'defense':blend(1),'games':len(recent),'wins':sum(scores(g,t)[0]>scores(g,t)[1] for g in recent),'rest':(d-day(gs[-1])).days-1,'venue_games':len(venue)}

def predict(hist,g):
    d=day(g); h=features(hist,tid(g,'home'),True,d); a=features(hist,tid(g,'visitor'),False,d)
    if not h or not a:return None
    # No additional home/rest/injury adjustments: weights are untrained baseline choices.
    hp=(h['attack']+a['defense'])/2; ap=(a['attack']+h['defense'])/2
    return hp,ap,h,a

def residuals(hist):
    out=[]
    for g in hist:
        p=predict(hist,g)
        if p:
            h,a,*_=p; out.append((g['home_team_score']-h,g['visitor_team_score']-a))
    return out

def quant(xs,p):
    xs=sorted(xs); return round(xs[round((len(xs)-1)*p)],1)
def distribution(h,a,res,line=None,spread=None):
    if len(res)<100:return None
    margins=[h+x-a-y for x,y in res]; totals=[h+x+a+y for x,y in res]; n=len(res)
    def rate(test):return round(100*sum(test(x) for x in margins)/n,1)
    return {'n':n,'home_win':rate(lambda x:x>0),'away_win':rate(lambda x:x<0),'tie_sim':rate(lambda x:x==0),'total_range80':[quant(totals,.1),quant(totals,.9)],'margin_range80':[quant(margins,.1),quant(margins,.9)],'over':round(100*sum(x>line for x in totals)/n,1) if line is not None else None,'under':round(100*sum(x<line for x in totals)/n,1) if line is not None else None,'home_cover':rate(lambda x:x+spread>0) if spread is not None else None,'away_cover':rate(lambda x:x+spread<0) if spread is not None else None}

def injuries():
    if os.getenv('ENABLE_INJURIES')!='1':return None,'No conectado: verificar reporte oficial manualmente.'
    try:
        raw=bdl('/v1/player_injuries',{}); out={}
        for r in raw:
            p=r['player']; out.setdefault(p['team_id'],[]).append({'name':p['first_name']+' '+p['last_name'],'status':r.get('status','Sin estado'),'description':r.get('description','')})
        return out,'Disponible; no confirma titulares ni aplica ajuste numérico.'
    except Exception as e:return None,'No disponible: acceso o error del proveedor ('+type(e).__name__+').'

def market():
    if not ODDS:return [],'Sin clave ODDS_API_KEY; no se calcula alta/baja contra línea.'
    try:return get('https://api.the-odds-api.com/v4/sports/basketball_nba/odds',{'apiKey':ODDS,'regions':'us','markets':'spreads,totals,h2h','oddsFormat':'decimal'}),'Disponible; mediana de líneas visibles.'
    except Exception as e:return [],'Error de fuente ('+type(e).__name__+').'

def norm(s):return ''.join(c.lower() for c in s if c.isalnum())
def lines(g,odds):
    h=g['home_team']['full_name']; a=g['visitor_team']['full_name']; event=next((x for x in odds if norm(x['home_team'])==norm(h) and norm(x['away_team'])==norm(a) and dt.datetime.fromisoformat(x['commence_time'].replace('Z','+00:00')).astimezone(ET).date()==day(g)),None)
    if not event:return {}
    totals=[]; spreads=[]
    for book in event.get('bookmakers',[]):
        for m in book['markets']:
            for o in m['outcomes']:
                if m['key']=='totals' and o['name']=='Over':totals.append(o['point'])
                if m['key']=='spreads' and norm(o['name'])==norm(h):spreads.append(o['point'])
    return {'total':st.median(totals) if totals else None,'home_spread':st.median(spreads) if spreads else None,'n_books':len(event.get('bookmakers',[])),'commence':event['commence_time']}

def main():
    if not KEY:raise SystemExit('Configura BALLDONTLIE_API_KEY como secreto del servidor.')
    raw=bdl('/nba/v1/games',{'start_date':str(TODAY-dt.timedelta(days=150)),'end_date':str(TODAY+dt.timedelta(days=3))})
    hist=sorted([g for g in raw if completed(g) and day(g)<TODAY],key=day); res=residuals(hist)
    ins,istatus=injuries(); odds,ostatus=market(); cards=[]
    ledger_path=SITE/'ledger.json'; ledger=json.loads(ledger_path.read_text()) if ledger_path.exists() else {}
    for g in raw:
        gid=str(g['id']); old=ledger.get(gid)
        if old and completed(g):old['actual']={'home':g['home_team_score'],'away':g['visitor_team_score']}
        if not TODAY<=day(g)<=TODAY+dt.timedelta(days=3) or completed(g):continue
        # Only publish pregame if an ISO tipoff can be verified as future.
        mk=lines(g,odds); stamp=g.get('datetime') or mk.get('commence')
        try: tip=dt.datetime.fromisoformat(stamp.replace('Z','+00:00')); assert tip.tzinfo and tip>NOW
        except (AttributeError,ValueError,AssertionError):continue
        p=predict(hist,g); hname=g['home_team']['full_name']; aname=g['visitor_team']['full_name']
        c={'id':gid,'home':hname,'away':aname,'date':str(day(g)),'tip':stamp,'market':mk,'injuries':None if ins is None else {'home':ins.get(tid(g,'home'),[]),'away':ins.get(tid(g,'visitor'),[])}}
        if p:
            h,a,hf,af=p; c.update({'home_points':round(h,1),'away_points':round(a,1),'total':round(h+a,1),'margin':round(h-a,1),'home_form':hf,'away_form':af,'distribution':distribution(h,a,res,mk.get('total'),mk.get('home_spread')),'summary':f'{hname}: {hf["pf"]} a favor y {hf["pa"]} en contra en sus últimos {hf["games"]}. {aname}: {af["pf"]} a favor y {af["pa"]} en contra. El modelo combina forma reciente, últimos 30 y localía/visita. No ajusta todavía por lesiones, ritmo o calidad del rival.'})
            if gid not in ledger:
                ledger[gid]={'prediction':c,'timestamp':NOW.isoformat(),'actual':None,'revisions':[]}
            else:
                ledger[gid].setdefault('revisions',[]).append({'prediction':c,'timestamp':NOW.isoformat()})
        else:c['summary']='Muestra insuficiente: sin pronóstico.'
        cards.append(c)
    evaluated=[v for v in ledger.values() if v.get('actual')]; wins=[]; errors=[]
    for v in evaluated:
        p=v['prediction']; ac=v['actual']; pm=p['margin']; am=ac['home']-ac['away']; wins.append((pm>0)==(am>0)); errors.append(abs(p['total']-ac['home']-ac['away']))
    payload={'demo':False,'updated':NOW.isoformat(),'games':sorted(cards,key=lambda x:x['tip']),'sources':{'games':'BALLDONTLIE','injuries':istatus,'market':ostatus,'advanced':'Pendiente de integración y validación: ratings, ritmo, quintetos y matchup.'},'audit':{'n':len(evaluated),'winner_accuracy':round(100*mean(wins),1) if wins else None,'total_mae':round(mean(errors),1) if errors else None,'residual_n':len(res)}}
    SITE.mkdir(exist_ok=True); ledger_path.write_text(json.dumps(ledger,ensure_ascii=False,indent=2)); (SITE/'data.json').write_text(json.dumps(payload,ensure_ascii=False,indent=2)); print('Partidos:',len(cards),'residuos:',len(res))
if __name__=='__main__':main()
