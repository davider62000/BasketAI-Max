/* BasketAI Max v3.7: past-only boxscore features and fixed validation protocol. */
(function(root){
"use strict";
const id=g=>g.season.code+":"+g.gameCode;
const date=g=>Date.parse(g.utcDate||g.date);
const day=g=>new Date(date(g)).toISOString().slice(0,10);
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const finite=Number.isFinite;
const normal=x=>{let t=1/(1+.2316419*Math.abs(x)),p=1-.39894228*Math.exp(-x*x/2)*t*(.31938153+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));return x>=0?p:1-p};
const weights=[0,.25,.5,.75,1];
const valid=v=>Array.isArray(v)&&v.length===2&&v.every(s=>Array.isArray(s)&&s.length===7&&s.every(finite)&&s[0]>0&&s[1]>0&&s[2]>=40&&s[2]<=110);
const zero=()=>({n:0,hits:0,brier:0,log:0,margin:0,total:0});
function add(s,p,m,t,g){let y=+(g.local.score>g.road.score);s.n++;s.hits+=+((p>=.5)===Boolean(y));s.brier+=(p-y)**2;s.log-=Math.log(y?p:1-p);s.margin+=Math.abs(m-g.local.score+g.road.score);s.total+=Math.abs(t-g.local.score-g.road.score)}
function metrics(s){return s.n?{n:s.n,accuracy:s.hits/s.n,brier:s.brier/s.n,logLoss:s.log/s.n,marginMAE:s.margin/s.n,totalMAE:s.total/s.n}:null}
function evaluate(history,future,archive){
 const empty={ready:false,reason:"Archivio avanzato in attesa di generazione",future:{},count:0};
 if(archive?.schema!==1||!archive.games||typeof archive.games!=="object")return empty;
 const teams=new Map(), league=[], snapshots={};
 const team=k=>{if(!teams.has(k))teams.set(k,[]);return teams.get(k)};
 const prior=[115,115,70,.52,.18,.27,.25];
 function average(rows,limit,base,shrink){
   let r=rows.slice(-limit), out=base.map((v,i)=>(r.reduce((a,x)=>a+x[i],0)+v*shrink)/(r.length+shrink));
   return out;
 }
 function view(rows,base){let r10=average(rows,10,base,5),r5=average(rows,5,base,5);return r10.map((v,i)=>.7*v+.3*r5[i])}
 function features(g){
   let h=team(g.local.club.code),a=team(g.road.club.code);
   let base=average(league,600,prior,40);
   let H=view(h,base),A=view(a,base);
   if(h.length<5||a.length<5)return null;
   let pace=(H[2]+A[2])/2,eff=(base[0]+base[1])/2;
   let ha=g.isNeutralVenue?0:1.5;
   let hp=pace*(H[0]+A[1]-eff)/100+ha;
   let ap=pace*(A[0]+H[1]-eff)/100-ha;
   return {home:H,away:A,nHome:h.length,nAway:a.length,margin:clamp(hp-ap,-35,35),total:clamp(hp+ap,115,215)};
 }
 function predict(q,f,wM,wT){
   if(!f||!finite(q.margin)||!finite(q.total)||!finite(q.sd)||q.sd<=0)return {p:q.p,m:q.margin,t:q.total};
   const m=(1-wM)*q.margin+wM*f.margin,t=(1-wT)*q.total+wT*f.total;
   return {p:wM?clamp(normal(m/q.sd),.01,.99):q.p,m,t};
 }
 const records=[];
 const sorted=history.filter(q=>finite(date(q.g))).sort((a,b)=>date(a.g)-date(b.g));
 let lastSeason=null;
 for(let i=0;i<sorted.length;){
   let j=i+1;while(j<sorted.length&&day(sorted[j].g)===day(sorted[i].g))j++;
   const group=sorted.slice(i,j),season=group[0].g.season.code;
   if(season!==lastSeason){for(let [k,v] of teams)teams.set(k,v.slice(-5));lastSeason=season}
   for(let q of group){
     let f=features(q.g);
     if(f&&q.eligible&&finite(q.p)&&finite(q.margin)&&finite(q.total)&&finite(q.sd))records.push({q,f,season:q.g.season.code});
   }
   for(let q of group){let g=q.g,box=archive.games[id(g)];if(!valid(box))continue;
     let h=team(g.local.club.code),a=team(g.road.club.code);
     h.push(box[0]);a.push(box[1]);league.push(...box);
     if(h.length>30)h.shift();if(a.length>30)a.shift();if(league.length>600)league.splice(0,league.length-600);
   }i=j;
 }
 function compare(rows,wM,wT){let baseline=zero(),candidate=zero();for(let {q,f} of rows){let p=predict(q,f,wM,wT);add(baseline,q.p,q.margin,q.total,q.g);add(candidate,p.p,p.m,p.t,q.g)}return {baseline:metrics(baseline),candidate:metrics(candidate)}}
 const val=records.filter(r=>r.season==="E2024"),test=records.filter(r=>r.season==="E2025"),monitor=records.filter(r=>r.season==="E2026");
 let wM=0,wT=0;
 if(val.length>=150){let bestM=Infinity,bestT=Infinity;for(let w of weights){let c=compare(val,w,w).candidate;if(c.brier<bestM-1e-10){bestM=c.brier;wM=w}if(c.totalMAE<bestT-1e-10){bestT=c.totalMAE;wT=w}}}
 const validation=compare(val,wM,wT),holdout=compare(test,wM,wT),recent=compare(monitor,wM,wT);
 // A fixed held-out season is a one-time promotion guard, not a tuning set.
 let activeM=0,activeT=0;
 if(test.length>=150&&validation.candidate&&holdout.candidate){
   if(wM&&validation.candidate.brier<validation.baseline.brier&&holdout.candidate.brier<holdout.baseline.brier)activeM=wM;
   if(wT&&validation.candidate.totalMAE<validation.baseline.totalMAE&&holdout.candidate.totalMAE<holdout.baseline.totalMAE)activeT=wT;
 }
 for(let q of future){let f=features(q.g);if(f)snapshots[id(q.g)]={...predict(q,f,activeM,activeT),features:f,activeM,activeT}}
 return {ready:true,count:archive.count,eligible:archive.eligible,errors:archive.errors,updated:archive.updated,validation,holdout,recent,wM,wT,activeM,activeT,future:snapshots};
}
root.BasketAdvanced={evaluate,id};
if(typeof module!=="undefined"&&module.exports)module.exports=root.BasketAdvanced;
})(typeof globalThis!=="undefined"?globalThis:this);
