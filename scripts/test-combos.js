// Actual-model and edge-case checks for the V3.9 combination generator.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const root=path.join(__dirname,".."),data=path.join(root,"data"),C=require("../combos.js"),A=require("../advanced.js"),P=require("../players.js");
const games=fs.readdirSync(data).filter(x=>/^E\d{4}\.json$/.test(x)).flatMap(x=>JSON.parse(fs.readFileSync(path.join(data,x),"utf8")));
const team=JSON.parse(fs.readFileSync(path.join(data,"advanced.json"),"utf8")),players=JSON.parse(fs.readFileSync(path.join(data,"players.json"),"utf8"));
const html=fs.readFileSync(path.join(root,"index.html"),"utf8"),start=html.indexOf("<script>")+8,end=html.indexOf("function prospective(");
new Function(html.slice(start,html.lastIndexOf("</script>")));
const run=new Function("games","team","players","BasketAdvanced","BasketPlayers",html.slice(start,end)+";return model(games,team,players);");
const m=run(games,team,players,A,P);
const check=(cards,n,expectedCount)=>{assert(cards.length<=expectedCount);assert.equal(new Set(cards.map(C.signature)).size,cards.length);for(let a of cards){assert.equal(a.length,n);assert.equal(new Set(a.map(x=>x.id)).size,n);assert(a.every(x=>x.kind!=="halfPoints"&&1/x.p>=1.25-1e-10));}};
const byDay=new Map();for(let x of m.out){let d=new Date(x.g.utcDate||x.g.date).toLocaleDateString("sv-SE",{timeZone:"Europe/Rome"});if(!byDay.has(d))byDay.set(d,[]);byDay.get(d).push(x);}
let eligibleDays=0,three=0,halfCount=0;
for(let [d,x] of byDay){
 let gs=C.groups(x,{minOdds:1.25}),cards=C.select(gs,2,3);
 check(cards,2,3);if(gs.length>=2){eligibleDays++;assert(cards.length>0)}if(cards.length===3)three++;
 for(let a of cards){for(let z of a){if(z.kind==="first"||z.kind==="second")halfCount++;if(z.kind==="total"){let line=Number(z.name.split(" ")[1]),q=x.find(y=>y.g.season.code+":"+y.g.gameCode===z.id);assert(line>=154.5&&Math.abs(line-q.total)<=8.5)}}}
 let halves=C.groups(x,{mode:"halves",minOdds:1.25});assert(halves.flat().every(z=>z.kind==="first"||z.kind==="second"));
 let noTotals=C.groups(x,{mode:"noTotals",minOdds:1.25});assert(noTotals.flat().every(z=>z.kind!=="total"));
 for(let t of [2,3,5]){let a=C.target(gs,t);if(a){assert.equal(new Set(a.map(z=>z.id)).size,a.length);assert(Math.abs(Math.log(1/C.joint(a))-Math.log(t))<=Math.log(1.05)+1e-10)}}
}
const fixture=[1,2,3].map(i=>({g:{season:{code:"E"},gameCode:i,local:{club:{name:"Home"+i}},road:{club:{name:"Away"+i}}},total:165,p:.65,markets:[{name:"Over 69.5 1° tempo",p:.79},{name:"Over 149.5",p:.78},{name:"Over 164.5",p:.60},{name:"Home"+i+" vincente",p:.69},{name:"Home"+i+" vincente 1° tempo",p:.58},{name:"Away"+i+" vincente 2° tempo",p:.55}]}));
const gs=C.groups(fixture,{minOdds:1.25}),cards=C.select(gs,2,3);assert.equal(cards.length,3);check(cards,2,3);
assert(cards[1].some(z=>z.kind==="first"||z.kind==="second"));assert(gs.flat().every(z=>z.name!=="Over 149.5"));
assert.equal(C.select(gs,4,3).length,0);assert.equal(C.select(gs,2,1).length,1);assert.equal(C.select(gs,2,2).length,2);
assert.equal(C.select(C.groups(fixture,{minOdds:2.1}),2,3).length,0);
console.log(JSON.stringify({futureMatches:m.out.length,eligibleDays,daysWithThreeDistinct:three,halfWinnerSelections:halfCount},null,2));
