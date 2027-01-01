/* V3.8 player model: only earlier UTC days, no assumed injuries or future lineups. */
(function(root){
"use strict";
const id=g=>g.season.code+":"+g.gameCode, date=g=>Date.parse(g.utcDate||g.date),
day=g=>new Date(date(g)).toISOString().slice(0,10), finite=Number.isFinite,
clamp=(v,l,h)=>Math.max(l,Math.min(h,v)), mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const normal=x=>{let t=1/(1+.2316419*Math.abs(x)),p=1-.39894228*Math.exp(-x*x/2)*t*(.31938153+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));return x>=0?p:1-p};
const validRow=r=>Array.isArray(r)&&r.length===18&&typeof r[0]==="string"&&r[0]&&r.slice(1).every(finite)&&r[1]>0;
const valid=b=>Array.isArray(b)&&b.length===2&&b.every(s=>Array.isArray(s)&&s.length>=5&&s.every(validRow));
const blank=()=>({n:0,h:0,b:0,l:0,e:0});
function add(s,p,m,g){let y=+(g.local.score>g.road.score);s.n++;s.h+=+((p>=.5)===Boolean(y));s.b+=(p-y)**2;s.l-=Math.log(y?p:1-p);s.e+=Math.abs(m-g.local.score+g.road.score)}
const metric=s=>s.n?{n:s.n,accuracy:s.h/s.n,brier:s.b/s.n,logLoss:s.l/s.n,marginMAE:s.e/s.n}:null;
function evaluate(history,future,archive,teamAdvanced){
 if(archive?.schema!==1||!archive.games||!archive.names)return {ready:false,reason:"Archivio giocatori in attesa di generazione",future:{}};
 const teams=new Map(),players=new Map();
 const list=(map,key)=>{if(!map.has(key))map.set(key,[]);return map.get(key)};
 const rate=(rows,idx,prior)=>{let r=rows.slice(-10),sec=r.reduce((s,x)=>s+x[1],0);return (r.reduce((s,x)=>s+x[idx],0)+prior*2)/(sec/2400+2)};
 function summarize(code,season){
   let rows=list(teams,code).filter(x=>x.season===season).slice(-10);
   if(rows.length<5)return null;
   let recent=rows.slice(-5),rotation=new Map(),weightSum=0;
   for(let i=0;i<recent.length;i++){let {r}=recent[i],w=1+i*.12,total=r.reduce((s,p)=>s+p[1],0);weightSum+=w;
     for(let p of r){let z=rotation.get(p[0])||{id:p[0],share:0,appear:0,starter:0};z.share+=w*p[1]/total;z.appear++;z.starter+=p[17];rotation.set(p[0],z)}}
   const lineup=[...rotation.values()].map(z=>({...z,share:z.share/weightSum})).sort((a,b)=>b.share-a.share);
   let pir=0,pts=0,plus=0,ast=0,tov=0,form=0,efg=0;
   for(let z of lineup){let rr=list(players,z.id),old=rr.slice(-10,-5),latest=rr.slice(-5),sc=rate(rr,3,14),pv=rate(rr,2,14),pm=rate(rr,16,0),as=rate(rr,11,3),to=rate(rr,13,2);
     let shots=rr.slice(-10).reduce((a,p)=>a+p[5],0),makes=rr.slice(-10).reduce((a,p)=>a+p[4]+.5*p[6],0);
     z.minutes=z.share*200;z.pir=pv;z.points=sc;z.games=z.appear;z.name=archive.names[z.id]||z.id;
     pir+=z.share*pv;pts+=z.share*sc;plus+=z.share*pm;ast+=z.share*as;tov+=z.share*to;
     efg+=z.share*(makes+10*.52)/(shots+10);
     form+=z.share*(old.length>=3?rate(latest,2,14)-rate(old,2,14):0);
   }
   const per=(r,filter,idx)=>{let duration=r.reduce((a,p)=>a+p[1],0)/5;return r.filter(filter).reduce((a,p)=>a+p[idx],0)*2400/duration};
   const benchPts=mean(recent.map(({r})=>per(r,p=>p[17]===0,3)));
   const benchPir=mean(recent.map(({r})=>per(r,p=>p[17]===0,2)));
   let overlap=[];
   for(let i=1;i<recent.length;i++){let a=recent[i-1].r,b=recent[i].r,sa=a.reduce((s,p)=>s+p[1],0),sb=b.reduce((s,p)=>s+p[1],0),m=new Map(a.map(p=>[p[0],p[1]/sa]));overlap.push(b.reduce((s,p)=>s+Math.min(p[1]/sb,m.get(p[0])||0),0))}
   const continuity=mean(overlap),depth=lineup.filter(z=>z.minutes>=10).length,top3=lineup.slice(0,3).reduce((s,z)=>s+z.share,0),
   concentration=mean(recent.map(({r})=>{let p=r.map(x=>x[3]).sort((a,b)=>b-a);return p.slice(0,3).reduce((a,b)=>a+b,0)/Math.max(1,p.reduce((a,b)=>a+b,0))}));
   return {n:rows.length,pir,pts,plus,ast,tov,form,efg,benchPts,benchPir,continuity,depth,top3,concentration,
     lineup:lineup.slice(0,10).map(({id,name,minutes,pir,points,games,starter})=>({id,name,minutes,pir,points,games,starter}))};
 }
 const features=g=>{let h=summarize(g.local.club.code,g.season.code),a=summarize(g.road.club.code,g.season.code);return h&&a?{home:h,away:a}:null};
 const keys=["pir","pts","plus","ast","tov","form","efg","benchPts","benchPir","continuity","depth","top3","concentration"];
 const vector=f=>keys.map(k=>f.home[k]-f.away[k]);
 // Fit margin residual, fixed penalty, training seasons only.
 function fit(rows){
   if(rows.length<300)return null;
   let xs=rows.map(({f})=>vector(f)),ys=rows.map(({q})=>q.g.local.score-q.g.road.score-q.margin),n=xs.length,k=keys.length,
       mu=keys.map((_,i)=>mean(xs.map(x=>x[i]))),sd=mu.map((v,i)=>Math.max(1e-8,Math.sqrt(mean(xs.map(x=>(x[i]-v)**2))))),b=mean(ys);
   let M=Array.from({length:k},(_,i)=>Array.from({length:k+1},(_,j)=>i===j?100:0));
   for(let r=0;r<n;r++){let z=xs[r].map((x,i)=>(x-mu[i])/sd[i]);for(let i=0;i<k;i++){for(let j=0;j<k;j++)M[i][j]+=z[i]*z[j];M[i][k]+=z[i]*(ys[r]-b)}}
   for(let i=0;i<k;i++){let p=i;for(let j=i+1;j<k;j++)if(Math.abs(M[j][i])>Math.abs(M[p][i]))p=j;[M[i],M[p]]=[M[p],M[i]];let div=M[i][i];if(Math.abs(div)<1e-9)return null;for(let j=i;j<=k;j++)M[i][j]/=div;for(let r=0;r<k;r++)if(r!==i){let d=M[r][i];for(let j=i;j<=k;j++)M[r][j]-=d*M[i][j]}}
   let co=M.map(r=>r[k]);return f=>b+vector(f).reduce((s,v,i)=>s+co[i]*(v-mu[i])/sd[i],0);
 }
 const rows=[],sorted=history.filter(q=>finite(date(q.g))).sort((a,b)=>date(a.g)-date(b.g));
 for(let i=0;i<sorted.length;){let j=i+1;while(j<sorted.length&&day(sorted[j].g)===day(sorted[i].g))j++;
   const group=sorted.slice(i,j);
   // All predictions of this day are computed BEFORE ingesting any boxes of this day.
   for(let q of group){let f=features(q.g);if(f&&q.eligible&&finite(q.margin)&&finite(q.sd)&&q.sd>0&&finite(q.p))rows.push({q,f,season:q.g.season.code})}
   for(let {g} of group){let box=archive.games[id(g)];if(!valid(box))continue;for(let i=0;i<2;i++){let code=(i===0?g.local:g.road).club.code,r=box[i],t=list(teams,code);t.push({season:g.season.code,r});if(t.length>20)t.shift();for(let p of r){let pp=list(players,p[0]);pp.push(p);if(pp.length>20)pp.shift()}}}
   i=j;
 }
 let train=rows.filter(x=>["E2021","E2022","E2023"].includes(x.season)),val=rows.filter(x=>x.season==="E2024"),test=rows.filter(x=>x.season==="E2025"),recent=rows.filter(x=>x.season==="E2026");
 const learned=fit(train);
 function calc(q,f,w){let delta=learned?clamp(learned(f),-12,12):0,m=q.margin+w*delta;return {p:w?clamp(normal(m/q.sd),.01,.99):q.p,m,delta}}
 function compare(data,w){let base=blank(),cand=blank();for(let {q,f} of data){let p=calc(q,f,w);add(base,q.p,q.margin,q.g);add(cand,p.p,p.m,q.g)}return {baseline:metric(base),candidate:metric(cand)}}
 let weight=0,candidates=[],best=Infinity;
 if(learned&&val.length>=150){for(let w of [0,.25,.5,.75,1]){let r=compare(val,w).candidate;candidates.push({weight:w,...r});if(r.brier<best-1e-10){best=r.brier;weight=w}}}
 const validation=compare(val,weight),holdout=compare(test,weight),monitor=compare(recent,weight);
 let active=0,reason="Candidato non migliorativo nella validazione";
 // The historical comparison is against the V3.6 winner model retained in V3.7.1.
 // Never combine two separately gated winner models.
 if(teamAdvanced?.activeM){reason="Modello squadre già attivo: nessun cumulo non verificato"}
 else if(weight&&test.length>=150&&holdout.candidate?.brier<holdout.baseline.brier){
   if(recent.length<100)reason="Candidato bloccato: campione della stagione corrente insufficiente";
   else if(monitor.candidate.brier>monitor.baseline.brier)reason="Candidato bloccato: peggioramento nella stagione corrente";
   else{active=weight;reason="Candidato attivo: miglioramento su validazione e verifica"}
 }else if(weight)reason="Candidato non promosso nella verifica indipendente";
 const production={validation:compare(val,active),holdout:compare(test,active),recent:compare(recent,active)},out={};
 for(let q of future){let f=features(q.g);if(f)out[id(q.g)]={features:f,...calc(q,f,active),active}}
 return {ready:true,count:archive.count,eligible:archive.eligible,errors:archive.errors,players:archive.players,appearances:archive.appearances,updated:archive.updated,training:train.length,weight,active,reason,candidates,validation,holdout,recent:monitor,production,future:out};
}
root.BasketPlayers={evaluate,id};if(typeof module!=="undefined"&&module.exports)module.exports=root.BasketPlayers;
})(typeof globalThis!=="undefined"?globalThis:this);
