// Real archive integration check; no external dependencies.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..'),data=path.join(root,'data'),advanced=require('../advanced.js'),players=require('../players.js');
const games=fs.readdirSync(data).filter(x=>/^E\d{4}\.json$/.test(x)).flatMap(x=>JSON.parse(fs.readFileSync(path.join(data,x),'utf8')));
const archive=JSON.parse(fs.readFileSync(path.join(data,'players.json'),'utf8'));
const team=JSON.parse(fs.readFileSync(path.join(data,'advanced.json'),'utf8'));
assert.equal(archive.schema,1);assert.equal(Object.keys(archive.games).length,archive.count);
assert(archive.count>0&&archive.count<=archive.eligible&&archive.players>0&&archive.appearances>0);
const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),start=html.indexOf('<script>')+8,end=html.indexOf('function prospective(');
assert(start>7&&end>start);new Function(html.slice(start,html.lastIndexOf('</script>')));
const evaluate=new Function('games','team','archive','BasketAdvanced','BasketPlayers',html.slice(start,end)+';return model(games,team,archive);');
const m=evaluate(games,team,archive,advanced,players),p=m.playerReport;
assert(p.ready&&p.training>0&&m.n>0);
const fallback=evaluate(games,team,null,advanced,players);
assert(!fallback.playerReport.ready&&fallback.n===m.n&&fallback.hits===m.hits);
for(let i=0;i<m.out.length;i++){let q=m.out[i],b=fallback.out[i];assert(Number.isFinite(q.p)&&q.p>=0&&q.p<=1&&Number.isFinite(q.h)&&Number.isFinite(q.v));assert(Math.abs(q.h+q.v-q.total)<1e-8);assert.equal(q.total,b.total);if(!p.active)assert.equal(q.p,b.p);}
const last=games.filter(g=>g.played===true&&Number.isFinite(Date.parse(g.utcDate||g.date))&&Date.parse(g.utcDate||g.date)<Date.now()).sort((a,b)=>Date.parse(b.utcDate||b.date)-Date.parse(a.utcDate||a.date))[0];
if(last&&archive.games[players.id(last)]){
 let key=players.id(last),box=archive.games[key].map(side=>side.map(row=>{let r=[...row];r[2]+=100;return r}));
 let changed={...archive,games:{...archive.games,[key]:box}};
 let q=evaluate(games,team,changed,advanced,players).playerReport;
 assert.deepEqual(q.validation,p.validation);assert.deepEqual(q.holdout,p.holdout);assert.deepEqual(q.recent,p.recent);
}
const {future,...report}=p;
const out={...report,futureWithFeatures:Object.keys(future).length,counts:archive.counts,excludedExamples:archive.examples};
fs.writeFileSync(path.join(data,'players-report.json.tmp'),JSON.stringify(out,null,2));
fs.renameSync(path.join(data,'players-report.json.tmp'),path.join(data,'players-report.json'));
console.log(JSON.stringify(out,null,2));
