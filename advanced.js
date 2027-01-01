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
 let learnedM=null,learnedT=null;
 function vector(q,f,type){
   let H=f.home,A=f.away;
   return type==="margin"?[q.margin,f.margin,H[0]-A[0],A[1]-H[1],H[3]-A[3],A[4]-H[4],H[5]-A[5],H[6]-A[6],H[2]-A[2]]:[q.total,f.total,(H[2]+A[2])/2,H[0]+A[0],H[1]+A[1],H[3]+A[3],H[4]+A[4],H[5]+A[5],H[6]+A[6]];
 }
 // Predeclared ridge penalty (100) and training seasons; no fitting on validation or holdout.
 function fit(rows,type){
   if(rows.length<300)return null;
   let xs=rows.map(({q,f})=>vector(q,f,type)),ys=rows.map(({q})=>type==="margin"?q.g.local.score-q.g.road.score-q.margin:q.g.local.score+q.g.road.score-q.total);
   let k=xs[0].length,n=xs.length,avg=xs[0].map((_,i)=>xs.reduce((a,x)=>a+x[i],0)/n),sd=avg.map((v,i)=>Math.max(1e-8,Math.sqrt(xs.reduce((a,x)=>a+(x[i]-v)**2,0)/n))),intercept=ys.reduce((a,b)=>a+b,0)/n;
   let mat=Array.from({length:k},(_,i)=>Array.from({length:k+1},(_,j)=>i===j?100:0));
   for(let r=0;r<n;r++){let z=xs[r].map((x,i)=>(x-avg[i])/sd[i]);for(let i=0;i<k;i++){for(let j=0;j<k;j++)mat[i][j]+=z[i]*z[j];mat[i][k]+=z[i]*(ys[r]-intercept)}}
   for(let i=0;i<k;i++){let p=i;for(let j=i+1;j<k;j++)if(Math.abs(mat[j][i])>Math.abs(mat[p][i]))p=j;[mat[i],mat[p]]=[mat[p],mat[i]];let div=mat[i][i];if(Math.abs(div)<1e-9)return null;for(let j=i;j<=k;j++)mat[i][j]/=div;for(let r=0;r<k;r++)if(r!==i){let d=mat[r][i];for(let j=i;j<=k;j++)mat[r][j]-=d*mat[i][j]}}
   let coef=mat.map(row=>row[k]);
   return (q,f)=>intercept+vector(q,f,type).reduce((a,v,i)=>a+coef[i]*(v-avg[i])/sd[i],0);
 }
 function predict(q,f,wM,wT,kindM="direct",kindT="direct"){
   if(!f||!finite(q.margin)||!finite(q.total)||!finite(q.sd)||q.sd<=0)return {p:q.p,m:q.margin,t:q.total};
   const cm=kindM==="ridge"&&learnedM?q.margin+clamp(learnedM(q,f),-15,15):f.margin;
   const ct=kindT==="ridge"&&learnedT?q.total+clamp(learnedT(q,f),-20,20):f.total;
   const m=(1-wM)*q.margin+wM*cm,t=(1-wT)*q.total+wT*ct;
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
 function compare(rows,wM,wT,kindM='direct',kindT='direct'){let baseline=zero(),candidate=zero();for(let {q,f} of rows){let p=predict(q,f,wM,wT,kindM,kindT);add(baseline,q.p,q.margin,q.total,q.g);add(candidate,p.p,p.m,p.t,q.g)}return {baseline:metrics(baseline),candidate:metrics(candidate)}}
 const val=records.filter(r=>r.season==="E2024"),test=records.filter(r=>r.season==="E2025"),monitor=records.filter(r=>r.season==="E2026");
 const train=records.filter(r=>["E2021","E2022","E2023"].includes(r.season));
 learnedM=fit(train,"margin");learnedT=fit(train,"total");
 let wM=0,wT=0,kindM="direct",kindT="direct",candidates=[];
 if(val.length>=150){let bestM=Infinity,bestT=Infinity;for(let kind of ["direct","ridge"]){if(kind==="ridge"&&(!learnedM||!learnedT))continue;for(let w of weights){let c=compare(val,w,w,kind,kind).candidate;candidates.push({kind,w,brier:c.brier,totalMAE:c.totalMAE});if(c.brier<bestM-1e-10){bestM=c.brier;wM=w;kindM=kind}if(c.totalMAE<bestT-1e-10){bestT=c.totalMAE;wT=w;kindT=kind}}}}
 const validation=compare(val,wM,wT,kindM,kindT),holdout=compare(test,wM,wT,kindM,kindT),recent=compare(monitor,wM,wT,kindM,kindT);
 // A fixed held-out season is a one-time promotion guard, not a tuning set.
 let activeM=0,activeT=0;
 if(test.length>=150&&validation.candidate&&holdout.candidate){
   if(wM&&validation.candidate.brier<validation.baseline.brier&&holdout.candidate.brier<holdout.baseline.brier)activeM=wM;
   if(wT&&validation.candidate.totalMAE<validation.baseline.totalMAE&&holdout.candidate.totalMAE<holdout.baseline.totalMAE)activeT=wT;
 }
 // Current-season drift is a conservative deployment brake only, never used to fit or choose weights.
 if(monitor.length>=150&&recent.candidate){
   if(activeM&&recent.candidate.brier>recent.baseline.brier)activeM=0;
   if(activeT&&recent.candidate.totalMAE>recent.baseline.totalMAE)activeT=0;
 }
 const production={validation:compare(val,activeM,activeT,kindM,kindT),holdout:compare(test,activeM,activeT,kindM,kindT),recent:compare(monitor,activeM,activeT,kindM,kindT)};
 for(let q of future){let f=features(q.g);if(f)snapshots[id(q.g)]={...predict(q,f,activeM,activeT,kindM,kindT),features:f,activeM,activeT,kindM,kindT}}
 return {ready:true,count:archive.count,eligible:archive.eligible,errors:archive.errors,updated:archive.updated,trainingCount:train.length,candidates,production,validation,holdout,recent,wM,wT,kindM,kindT,activeM,activeT,future:snapshots};
}
root.BasketAdvanced={evaluate,id};
if(typeof module!=="undefined"&&module.exports)module.exports=root.BasketAdvanced;
})(typeof globalThis!=="undefined"?globalThis:this);
