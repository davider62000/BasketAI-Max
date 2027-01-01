// Run in GitHub Actions on the actual archive; no packages required.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..'),data=path.join(root,'data');
const advanced=require('../advanced.js');
const games=fs.readdirSync(data).filter(x=>/^E\d{4}\.json$/.test(x)).flatMap(x=>JSON.parse(fs.readFileSync(path.join(data,x),'utf8')));
const archive=JSON.parse(fs.readFileSync(path.join(data,'advanced.json'),'utf8'));
assert.equal(archive.schema,1);
assert.equal(Object.keys(archive.games).length,archive.count);
assert(archive.count>0 && archive.count<=archive.eligible,'Invalid advanced coverage');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),start=html.indexOf('<script>')+8,end=html.indexOf('function prospective(');
assert(start>7 && end>start);
const evaluate=new Function('games','archive','BasketAdvanced',html.slice(start,end)+';return model(games,archive);');
const m=evaluate(games,archive,advanced);
assert(m.n>0 && Number.isFinite(m.brier) && m.advanced.ready);
const a=m.advanced;
for(const q of m.out){assert(Number.isFinite(q.p)&&q.p>=0&&q.p<=1);assert(Number.isFinite(q.h)&&Number.isFinite(q.v));assert(Math.abs(q.h+q.v-q.total)<1e-8);}
const fallback=evaluate(games,null,advanced);
assert(!fallback.advanced.ready && fallback.hits===m.hits && fallback.n===m.n);
const latest=games.filter(g=>g.played===true && Number.isFinite(Date.parse(g.utcDate||g.date)) && Date.parse(g.utcDate||g.date)<Date.now()).sort((x,y)=>Date.parse(y.utcDate||y.date)-Date.parse(x.utcDate||x.date))[0];
if(latest && archive.games[advanced.id(latest)]){
 const changed={...archive,games:{...archive.games,[advanced.id(latest)]:[[95,125,70,.4,.2,.3,.3],[125,95,70,.6,.1,.4,.2]]}};
 const x=evaluate(games,changed,advanced).advanced;
 // Today's boxes are consumed after all of today's pregame predictions.
 assert.deepEqual(x.validation,a.validation);assert.deepEqual(x.holdout,a.holdout);assert.deepEqual(x.recent,a.recent);
}
const {future,...report}=a;
const out={...report,baseline:{n:m.n,accuracy:m.hits/m.n,brier:m.brier/m.n,marginMAE:m.mae,totalMAE:m.totalMae},futureWithFeatures:Object.keys(future).length};
fs.writeFileSync(path.join(data,'advanced-report.json.tmp'),JSON.stringify(out,null,2));
fs.renameSync(path.join(data,'advanced-report.json.tmp'),path.join(data,'advanced-report.json'));
console.log(JSON.stringify(out,null,2));
