import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=name=>readFileSync(new URL('../site/'+name+'.js',import.meta.url),'utf8');
const app=src('app'),quality=src('quality');
test('One active selection per new game with exact lines, ranked by estimate',()=>{
 const now=Date.now(),stamp=new Date(now-1000).toISOString(),day=stamp.slice(0,10);
 const ctx=vm.createContext({siParlay:[{game:'existing'}],stale:false,numberES:String,short:String,
  overlayContext:g=>g,siEditorial:g=>g.decision});
 vm.runInContext(app.slice(app.indexOf('function siPickLabel'),app.indexOf('function siPreferred'))+
 quality.slice(quality.indexOf('function siTopLegs'),quality.indexOf('function siSuggestions')),ctx);
 const quote={published:stamp,observed:stamp,books:4,fair:50};
 function game(id,score){
  const winner={side:'home',score,validated:true,market:50};
  return {id,home:'A',away:'B',date:day,tip:new Date(now+3600000).toISOString(),
   market:{h2h:quote,spreads:{...quote,point:-3.5},totals:{...quote,point:215.5}},
   decision:{fusion:{winner},officialSelections:{winner}}};
 }
 const a=game('a',57),b=game('b',55),c=game('c',63);
 a.decision.fusion.spread={side:'away',score:27,validated:true,market:50,line:-3.5};
 a.decision.officialSelections.spread={side:'away',score:73,validated:true,line:3.5,published:stamp};
 b.decision.fusion.total={side:'under',score:33,validated:true,market:50,line:215.5};
 b.decision.officialSelections.total={side:'under',score:67,validated:true,line:215.5,published:stamp};
 const data={origin:{published:stamp},games:[c,b,a,game('existing',98),{...game('started',99),tip:stamp}]};
 const top=(n=6)=>ctx.siTopLegs(data,{},day,now,false,n,false);
 assert.equal(top().map(x=>x.leg.kind).join(','),'spread,totalUnder,winner');
 assert.equal(top(1)[0].leg.target,3.5);
 ctx.siSuggest={n:2,size:1,skip:new Set(["a"])};
 const draft=ctx.siDraftOptions(data,{},day,now,false);
 assert.equal(draft.rows.length,1);
 assert.equal(draft.rows[0].leg.game,"b");
 assert.equal(draft.next.leg.game,"c");
 a.market.spreads.point=-4;
 assert.equal(top()[0].leg.game,'b');
 quote.observed=new Date(now-7200001).toISOString();
 assert.equal(top().length,1);
 b.market.totals.observed=quote.observed;
 assert.equal(top().length,0);
});
