/* V3.9 - market filters and distinct multi-game selections. All odds are theoretical. */
(function(root){
"use strict";
const finite=Number.isFinite;
const gameId=x=>x.g.season.code+":"+x.g.gameCode;
function kind(name){
 if(/vincente 1° tempo$/.test(name))return "first";
 if(/vincente 2° tempo$/.test(name))return "second";
 if(/tempo/i.test(name))return "halfPoints";
 if(/^(Over|Under) \d+(?:\.\d+)?$/.test(name))return "total";
 if(/ handicap [+-]?\d/.test(name))return "handicap";
 if(/ vincente$/.test(name))return "winner";
 return "other";
}
const half=k=>k==="first"||k==="second";
function groups(forecasts,opts={}){
 const mode=opts.mode||"mix", minOdds=finite(opts.minOdds)?opts.minOdds:1.25;
 const modes={mix:["winner","handicap","first","second","total"],noTotals:["winner","handicap","first","second"],outcomes:["winner","first","second"],halves:["first","second"],full:["winner","handicap","total"]};
 const allow=new Set(modes[mode]||modes.mix);
 const out=[];
 for(const x of forecasts){
   const id=gameId(x),match=x.g.local.club.name+" – "+x.g.road.club.name;
   let markets=Array.isArray(x.markets)?[...x.markets]:[];
   if(!markets.some(m=>kind(m.name)==="winner")&&finite(x.p))markets.push({name:(x.p>=.5?x.g.local.club.name:x.g.road.club.name)+" vincente",p:Math.max(x.p,1-x.p)});
   let seen=new Set(),picks=[];
   for(let z of markets){if(typeof z.name!=="string"||!finite(z.p)||z.p<.50||z.p>=1||1/z.p+1e-10<minOdds)continue;
     let k=kind(z.name);if(!allow.has(k))continue;
     if(k==="total"){let line=Number(z.name.split(" ")[1]);if(!finite(x.total)||line<154.5||Math.abs(line-x.total)>8.5)continue}
     if(seen.has(z.name))continue;seen.add(z.name);picks.push({...z,id,match,kind:k,key:id+"|"+z.name});
   }
   if(picks.length)out.push(picks.sort((a,b)=>b.p-a.p));
 }
 return out;
}
const signature=a=>a.map(x=>x.key).sort().join(";");
const joint=a=>a.reduce((p,x)=>p*x.p,1);
function select(groups,n,count=3){
 if(!Number.isInteger(n)||n<2||n>14||groups.length<n)return [];
 const selected=[],used=new Map(),usedGames=new Map(),haveHalf=groups.some(g=>g.some(p=>half(p.kind)));
 for(let turn=0;turn<Math.min(3,Math.max(1,count));turn++){
   // Stable beam per event count and presence of a half-winner, with diversity penalties for later cards.
   let states=Array.from({length:n+1},()=>[[],[]]);states[0][0]=[{a:[],score:0}];
   for(const g of groups){
     let next=states.map(row=>row.map(b=>b.slice()));
     for(let k=0;k<n;k++)for(let h=0;h<2;h++)for(let st of states[k][h])for(let z of g){
       let score=st.score+Math.log(z.p)-(used.get(z.key)||0)*.24-(usedGames.get(z.id)||0)*.045;
       if(half(z.kind))score+=turn===1?.26:.025;else if(z.kind==="total")score-=.02;
       next[k+1][h||half(z.kind)?1:0].push({a:[...st.a,z],score});
     }
     for(let k=0;k<=n;k++)for(let h=0;h<2;h++)next[k][h]=next[k][h].sort((a,b)=>b.score-a.score).slice(0,100);
     states=next;
   }
   let pool=turn===1&&haveHalf&&states[n][1].length?states[n][1]:[...states[n][0],...states[n][1]];
   let best=pool.sort((a,b)=>b.score-a.score).find(st=>!selected.some(a=>signature(a)===signature(st.a)));
   if(!best&&turn===1)best=[...states[n][0],...states[n][1]].sort((a,b)=>b.score-a.score).find(st=>!selected.some(a=>signature(a)===signature(st.a)));
   if(!best)break;
   selected.push(best.a);for(let z of best.a){used.set(z.key,(used.get(z.key)||0)+1);usedGames.set(z.id,(usedGames.get(z.id)||0)+1)}
 }
 return selected;
}
function target(groups,t){
 let goal=Math.log(t),states=new Map([["0:0",{v:0,a:[]}]]);
 for(let group of groups){let next=new Map(states);for(let st of states.values())for(let z of group){
   let v=st.v-Math.log(z.p),n=st.a.length+1;if(n>14||v>goal+.15)continue;
   let key=n+":"+Math.round(v*1000),old=next.get(key);
   if(!old||Math.abs(v-goal)<Math.abs(old.v-goal))next.set(key,{v,a:[...st.a,z]})
 }states=next}
 return [...states.values()].filter(z=>z.a.length>=2&&Math.abs(z.v-goal)<=Math.log(1.05)).sort((a,b)=>Math.abs(a.v-goal)-Math.abs(b.v-goal))[0]?.a||null;
}
root.BasketCombos={kind,groups,select,target,joint,signature};if(typeof module!=="undefined"&&module.exports)module.exports=root.BasketCombos;
})(typeof globalThis!=="undefined"?globalThis:this);
