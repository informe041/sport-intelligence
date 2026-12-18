"""Navigate the match UI in real Chromium; validate the live report or the packaged snapshot."""
import json
from datetime import datetime
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright, expect

def run():
    data=json.loads(Path("site/data.json").read_text())
    report=json.loads(Path("site/ai-report.json").read_text())
    ids={str(r["id"]):r for r in report.get("consolidated",[])}
    games=[g for g in data["games"] if str(g["id"]) in ids]
    # No paid generation or production failure merely because the early daily
    # report has not run yet. Synthetic fixture lives only in this test's browser.
    fixture=report.get("openai",{}).get("status")!="ok" or not ids or len(games)!=len(ids)
    if fixture:
        from datetime import UTC
        now=datetime.now(UTC)
        g=next((g for g in data["games"] if datetime.fromisoformat(g["tip"])>now and "margin" in g),None)
        assert g, "No projected game for synthetic browser regression"
        games=[g]
        report={"date":g["date"],"updated":now.isoformat(),"openai":{"status":"ok"},"researchMode":"openai_web",
                "researchRevision":7,"recommendationSchema":1,"consolidated":[{"id":str(g["id"]),"summary":"DATOS SINTÉTICOS DE PRUEBA: contraste de referencias sin selección confirmada.","coverage":"limited","sources":[],"verdict":{"title":"Sin ganador confirmado","winnerSide":None,"confidence":"baja"}}]}
        print("No live AI report; using browser-only synthetic regression fixture.",flush=True)
    server=ThreadingHTTPServer(("127.0.0.1",0),partial(SimpleHTTPRequestHandler,directory="site"))
    Thread(target=server.serve_forever,daemon=True).start()
    with sync_playwright() as p:
        browser=p.chromium.launch()
        for width,height in [(393,852),(1440,900)]:
            page=browser.new_page(viewport={"width":width,"height":height},service_workers="block")
            errors=[]
            page.on("pageerror",lambda error:errors.append(str(error)))
            # Exercise same-origin production fallback without spending credits.
            page.route("https://sport-intelligence-api.informe041.workers.dev/**",lambda route:route.abort())
            if fixture: page.route("**/ai-report.json",lambda route:route.fulfill(json=report))
            page.goto(f"http://127.0.0.1:{server.server_port}/",wait_until="domcontentloaded")
            page.wait_for_function("data.games.length>0",timeout=45000)
            page.select_option("#day",report["date"])
            # Regression: market and model disagree; only one current IA verdict may be published.
            page.evaluate("""() => {
                const now=Date.now(), stamp=new Date(now-60000).toISOString(), date="2099-01-01", id="regression-si";
                const g={id,date,tip:new Date(now+3600000).toISOString(),home:"Indiana Pacers",away:"Portland Trail Blazers",
                    margin:5,distribution:{home_win:63.7},market:{h2h:{fair:44.7,published:stamp,books:3}},
                    context:{injuries:{report:stamp,clubs:{home:{status:"listed"},away:{status:"nothing_reported"}}}}};
                const row={id,coverage:"supported",summary:"Modelo y mercado discrepan.",sources:["https://nba.com","https://espn.com"],
                    verdict:{winnerSide:"away",title:"Portland Trail Blazers",confidence:"media"},
                    selections:{winner:{side:"away"},total:{side:"under",line:227,published:stamp,book:"test"},spread:null}};
                const report={openai:{status:"ok"},researchMode:"openai_web",researchRevision:7,recommendationSchema:1,
                    updated:stamp,injuryReports:{[id]:stamp},consolidated:[row]};
                const assert=(ok,message)=>{if(!ok)throw Error(message);};
                const evening={date:"2026-12-18",tip:"2026-12-19T00:30:00Z"};
                const cutoff=Date.parse("2026-12-18T22:00:00Z");
                const review={report:{slot:evening.date+":late"},provisional:true};
                const verified={...review,provisional:false,officialSelections:{winner:{},total:{},spread:{}}};
                const probe=document.createElement("div");
                probe.className="app";
                probe.innerHTML=siAnalysisNotice(evening,review,cutoff-1);
                probe.style.cssText="position:fixed;top:0;left:0;visibility:hidden;display:block;padding:0";
                document.body.appendChild(probe);
                const hour=probe.querySelector("time");
                assert(hour.parentNode.textContent.includes("Hoy a las 6:00 p. m."),"Caracas checkpoint");
                for(const size of [320,375,393,430]){
                    probe.style.width=(size-32)+"px";
                    const note=probe.querySelector("[data-review-note]");
                    assert(hour.getClientRects().length===1&&hour.offsetWidth>0,"Split review time");
                    assert(note.scrollWidth<=note.clientWidth+1,"Review overflow");
                    assert(getComputedStyle(note.querySelector(":scope > span")).textAlign==="justify","Review alignment");
                }
                probe.remove();
                assert(siAnalysisNotice(evening,review,cutoff).includes("parcial"),"No automatic validation at deadline");
                assert(siAnalysisNotice(evening,verified,cutoff-1).includes("completo disponible"),"Verified report");
                assert(!siAnalysisNotice(evening,review,Date.parse(evening.tip)),"Archived game");
                assert(!siAnalysisNotice({...evening,tip:"2026-12-18T21:00:00Z"},review,cutoff-7200000).includes("6:00"),"Early tip");
                assert(!siJornadaNotice([evening],cutoff)&&siJornadaNotice([evening],cutoff-1).includes("lesiones"),"Daily notice");
                const basic={...g,market:{},away_points:110,home_points:115,total:225};
                const fixtureCard=(game,valid=true)=>siCompactCard({g:game,index:0,p:{valid},state:"next",score:["—","—"]});
                const example={...basic,home_form:{n:10,pf:116,pa:110},away_form:{n:10,pf:109,pa:105},model_effects:{pf:2.8,pa:-3}};
                const previewOf=x=>siPreview(x,siEditorial(x,now));
                const why=x=>siModelWhy(x,previewOf(x));
                assert(fixtureCard(example).includes("Pacers promedió 116")&&why(example).includes("2,8 pts"),"Home offense explanation");
                const visitor={...example,margin:-4,distribution:{home_win:43}};
                assert(why(visitor).includes("Blazers permitió 105")&&why(visitor).includes("57 %"),"Away defense explanation");
                assert(!why({...example,model_effects:{}}).includes("promedió"),"Unverified effect");
                assert(!why({...example,contextConflict:true})&&!why({...example,tip:stamp}),"Inactive explanation");
                assert(why({...example,distribution:{home_win:50}}).includes("misma frecuencia"),"Tie explanation");
                const html=fixtureCard(basic);
                assert(html.includes("Modelo provisional · Indiana Pacers")&&html.includes("63,7%")&&html.includes("36,3%")&&html.includes("Total 225"),"Missing model percentages or score");
                assert(!siEditorial(basic).officialSide&&!fixtureCard(basic,false).includes("%"),"Unavailable projections must not be promoted");
                assert(!fixtureCard({...basic,distribution:null}).includes("%"),"Missing data is not a probability");
                assert(fixtureCard({...basic,distribution:{home_win:50}}).includes("Equilibrado"),"Tie presented as favorite");
                siAiReports.set(date,{status:"ready",data:{...report,researchRevision:10,recommendationSchema:2,consolidated:[]}});
                const fallback=siEditorial(basic);
                assert(fixtureCard(basic).includes("63,7%")&&!fallback.officialSide,"Missing row hides model");
                const panel=document.createElement("div");
                panel.innerHTML=siAiVerdict(basic,null,false,false,{},false,fallback);
                assert(panel.querySelector("[data-ai-estimate]").textContent.includes("63,7%")&&panel.querySelector("[data-projected-score]").textContent.includes("Total 225"),"Missing detail");
                const early={...row,verdict:{winnerSide:null},selections:{},coverage:"limited",fusion:{winner:{score:null}},reading:{
                    home:g.home,away:g.away,tip:g.tip,side:"home",split:true,explanation:"El descanso favorece al equipo local.",
                    comparison:{homeLeads:4,awayLeads:1,count:5,total:224.3}}};
                siAiReports.get(date).data.consolidated=[early];
                const edition=siEditorial(basic,now);
                panel.innerHTML=siAiVerdict(basic,early,true,false,{},false,edition);
                assert(panel.textContent.includes("ANÁLISIS OPENAI")&&panel.textContent.includes("4 de 5")&&panel.textContent.includes("224,3"),"Morning read without live odds");
                assert(!panel.querySelector("[data-add-pick]")&&!edition.officialSide,"Unverified early selection");
                assert(fixtureCard(basic).includes("5 de 5 modelos"),"Missing daily edition");
                assert(!siInitialReading({...basic,home:"Other"},edition,now),"Mismatched reading");
                assert(!siInitialReading(basic,edition,Date.parse(g.tip)),"Late reading");
                const limited={...row,verdict:{winnerSide:null},selections:{},coverage:"limited",fusion:{winner:{score:null}}};
                siAiReports.get(date).data.consolidated=[limited];
                assert(fixtureCard(basic).includes("Modelo provisional · Indiana Pacers")&&!siEditorial(basic).officialSide,"Missing market hides numeric projection");
                const check=(status,expected,description)=>{
                    siAiReports.set(date,{status,data:report});
                    const d=siEditorial(g,now),el=document.createElement("div");
                    el.innerHTML=siSelectionPanel(g,d);
                    const winner=el.querySelector('[data-si-pick="winner"] strong').textContent;
                    assert(d.officialSide===expected,description+": official side");
                    assert(winner===(expected?g[expected]:"Sin selección confirmada"),description+": rendered winner");
                    if(expected)assert(d.title==="Ganador: "+g[expected],description+": header");
                    else assert(!d.title.startsWith("Ganador:"),description+": no official header");
                    return d;
                };
                try {
                    check("ready","away","validated IA overrides model");
                    check("snapshot",null,"stale snapshot cannot publish model fallback");
                    row.selections.winner={side:"home"};
                    check("ready",null,"contradictory structured selection blocked");
                    row.selections.winner={side:"away"};
                    report.researchRevision=6;
                    check("ready",null,"legacy report cannot publish model fallback");
                    report.researchRevision=7;
                    row.selections.winner=null;
                    check("ready",null,"no forced winner");
                } finally {siAiReports.delete(date);}
            }""")
            for game in games:
                index=data["games"].index(game)
                page.locator(f'[data-open-match="{index}"],button[data-game="{index}"]').first.click()
                panel=page.locator('[data-ai-match="'+str(game["id"])+'"]')
                expect(panel).to_be_visible()
                expect(panel.locator("[data-ai-verdict]")).to_be_visible(timeout=35000)
                # Keep raw inputs in data, not in the user-facing recommendation cards.
                page.evaluate("""() => {
                    const now=Date.now(),stamp=new Date(now-60000).toISOString();
                    const g={id:"clean-picks-test",tip:new Date(now+3600000).toISOString(),
                      away:"Portland",home:"Indiana",total:225.6,margin:5.4,distribution:{home_win:63.7},
                      market:{h2h:{fair:44.73,published:"2026-12-17T17:53:32Z"},
                      totals:{point:227,simulation:[43.33,2.65,54.02]},spreads:{point:2.5,simulation:[70.39,0,29.61]}}};
                    const d={report:{researchRevision:3},officialSelections:{},provisional:true};
                    const assert=(ok,message)=>{if(!ok)throw Error(message);};
                    for(const kind of ["winner","total","spread"]){
                        const html=siPickBlockers(g,d,kind,Date.parse("2026-12-17T20:45:00Z"));
                        assert(html.includes("Informe IA actualizado pendiente")&&html.includes("Mercado desactualizado"),"Missing blocker "+kind);
                    }
                    const el=document.createElement("div");
                    el.innerHTML=siSelectionPanel(g,d);
                    assert(el.querySelectorAll("[data-si-pick]").length===3,"Missing recommendation cards");
                    assert(!el.querySelector("[data-si-pick-evidence]")&&!el.textContent.includes("Referencias originales"),"Raw references visible");
                    assert(el.querySelectorAll("[data-si-pick-blocker]").length===3,"Missing explanation for absent picks");
                    const picks={winner:{side:"home",score:54.7},total:{side:"under",line:227,score:54,published:stamp,book:"test"},spread:{side:"away",line:2.5,score:55,published:stamp,book:"test"}};
                    const fusion=Object.fromEntries(Object.keys(picks).map(k=>[k,{reason:"Fundamento de prueba"}]));
                    for(const official of [false,true]){
                        el.innerHTML=siSelectionPanel(g,{...d,displaySelections:picks,officialSelections:official?picks:{},provisional:!official,fusion});
                        for(const [kind,label] of Object.entries({winner:"Indiana",total:"Baja de 227 pts",spread:"Portland +2,5"})){
                            const card=el.querySelector('[data-si-pick="'+kind+'"]');
                            assert(card.querySelector("strong").textContent===label,"Incorrect selection "+kind);
                            assert(card.textContent.includes("Estimación experimental")&&card.textContent.includes("Fundamento de prueba"),"Missing useful content "+kind);
                            assert(!card.querySelector("[data-si-pick-evidence], [data-si-pick-blocker]")&&!card.textContent.includes("Referencias originales"),"Redundant references "+kind);
                            assert(card.textContent.includes("Pronóstico provisional")===!official,"Incorrect validation status "+kind);
                        }
                    }
                    const q={published:stamp,observed:stamp,books:3,fair:50};
                    const testGame={...g,market:{h2h:q,totals:{...q,point:227},spreads:{...q,point:-2.5}}};
                    const spread={...picks.spread,validated:true,score:61};
                    const testDecision={provisional:false,officialSelections:{spread},fusion:{spread:{validated:true,market:50,line:-2.5,side:"away",score:39,reason:"Prueba de presentación"}}};
                    el.className="app";
                    el.style.cssText="position:fixed;visibility:hidden;top:0;left:0;display:block;padding:0;min-width:0";
                    el.innerHTML=siSelectionPanel(testGame,testDecision);
                    document.body.appendChild(el);
                    assert(el.querySelectorAll(".si-best-tag").length===1,"One recommendation");
                    const btn=el.querySelector(".si-ticket-primary");
                    assert(btn.dataset.addPick==="spread"&&JSON.parse(btn.dataset.leg).target===2.5,"Wrong parlay line");
                    for(const width of [320,375,393,430]){
                        el.style.width=(width-32)+"px";
                        assert(el.scrollWidth<=el.clientWidth+1&&btn.offsetHeight>=44,"Mobile recommendation overflow");
                    }
                    el.remove();
                    assert(g.distribution.home_win===63.7&&g.market.h2h.fair===44.73&&g.market.totals.point===227&&g.market.spreads.point===2.5,"Raw input altered");
                }""")
                expect(panel.locator("[data-ai-verdict-title]")).not_to_have_text("Preparando el análisis",timeout=35000)
                expect(panel.locator(".si-ai-verdict-body")).not_to_have_attribute("open","")
                panel.locator(".si-ai-verdict-body summary").click()
                panel.locator(".si-ai-detail summary").click()
                expect(panel.locator("[data-ai-summary]")).to_be_visible(timeout=35000)
                assert "https://" not in panel.locator("[data-ai-summary]").inner_text()
                full_summary=panel.locator("[data-ai-summary]").inner_text()
                assert " ".join(full_summary.split()) in " ".join(panel.locator("[data-ai-verdict-reason]").inner_text().split()), "Full research must be visible in the primary foundation, not only in details"
                assert "https://" not in panel.locator("[data-ai-verdict]").inner_text()
                expect(panel.locator(".si-ai-verdict-header")).to_have_css("color","rgb(255, 255, 255)")
                expect(panel.locator(".si-ai-verdict-header")).to_have_css("background-image","linear-gradient(115deg, rgb(8, 123, 199), rgb(79, 53, 217), rgb(161, 24, 178))")
                expect(panel.locator(".si-ai-verdict-body")).to_have_css("background-color","rgb(255, 255, 255)")
                expect(panel.locator("[data-ai-verdict-reason]")).to_have_css("color","rgb(51, 65, 85)")
                assert panel.locator(".si-ai-bar").count()>=2 or panel.locator(".si-ai-metric").count()>=2
                assert "Esperar confirmación" != panel.locator("[data-ai-verdict-title]").inner_text()
                expect(panel.locator("[data-si-visual]")).to_be_visible()
                assert panel.locator("[data-si-tactical] svg").count()==2
                assert panel.locator("[data-si-picks] [data-si-pick]").count()==3
                assert panel.locator("[data-si-picks] [data-si-pick-evidence]").count()==0
                assert "Referencias originales" not in panel.locator("[data-si-picks]").inner_text()
                assert panel.locator("[data-si-stat]").count()==5
                expect(panel.locator("[data-si-spotlights]")).to_be_visible()
                assert panel.locator("[data-si-player]").count()==2
                expect(panel.locator("[data-ai-verdict-reason] p").first).to_have_css("text-align","justify")
                estimate=panel.locator("[data-ai-estimate]")
                expect(estimate).to_be_visible()
                chart_required=page.evaluate("""() => {const g=overlayContext(data.games[selected],contextData); const d=siEditorial(g); return Date.now()<Date.parse(g.tip)&&(d.estimate.value!==null||(!d.side&&Number.isFinite(g.distribution?.home_win)));}""")
                if page.evaluate("""() => {const g=overlayContext(data.games[selected],contextData);return Date.now()<Date.parse(g.tip)&&!g.contextConflict&&siPreview(g,siEditorial(g)).model;}"""):
                    expect(panel.locator("[data-ai-verdict-title] + [data-model-why]")).to_be_visible()
                    expect(panel.locator("[data-model-why]")).to_have_css("text-align","justify")
                if chart_required:
                    expect(estimate.locator(".si-ai-bar")).to_be_visible()
                    expect(estimate.locator("[data-ai-estimate-note]")).to_have_css("text-align","justify")
                if estimate.locator(".si-ai-bar").count():
                    values=estimate.locator(".si-ai-values strong").all_inner_texts()
                    assert len(values)==2 and all(v.endswith("%") for v in values)
                    assert abs(sum(float(v.rstrip("%").replace(",",".")) for v in values)-100)<0.11
                    assert "podrían variar" in estimate.inner_text()
                assert page.locator(".si-highlights").count() == 0 or not page.locator(".si-highlights").first.is_visible()
                assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),"Horizontal overflow"
                page.locator("[data-back-slate]").click()
                print(width,game["id"],"graphs and individual report OK",flush=True)
            assert not errors, errors
            page.close()
        browser.close()
    server.shutdown()

if __name__=="__main__":
    run()
