const suits=['urrea','kopa','ezpata','makila'], symbols=['◉','🏆','⚔','🪵'], names=['Urreak','Kopak','Ezpatak','Makilak'];
const cards=Array.from({length:48},(_,i)=>({id:i,s:Math.floor(i/12),r:i%12+1})).concat([{id:48,s:-1,r:0},{id:49,s:-1,r:0}]);
const value=c=>c.s<0?25:Math.min(c.r,10), label=c=>c.s<0?'Komodina':c.r+' · '+names[c.s];
function shuffle(a){for(let i=a.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function meldTypes(a){if(a.length<3)return [];let n=a.filter(c=>c.s>=0),j=a.length-n.length,types=[];if(!n.length)return types;
if(a.length<=4&&n.every(c=>c.r===n[0].r)&&new Set(n.map(c=>c.s)).size===n.length)types.push('set');
if(n.every(c=>c.s===n[0].s)&&new Set(n.map(c=>c.r)).size===n.length){let r=n.map(c=>c.r);if(Math.max(...r)-Math.min(...r)<a.length&&a.length<=12)types.push('run')}return types}
function subsets(h){let a=[];for(let m=1;m<(1<<h.length);m++){let cs=h.filter((_,i)=>m>>i&1);let t=meldTypes(cs);if(t.length)a.push({m,cs,t})}return a}
function analyze(h){let groups=subsets(h),memo=new Map(),full=(1<<h.length)-1;function solve(m){if(!m)return {cost:0,groups:[],left:[]};if(memo.has(m))return memo.get(m);let bit=m&-m,i=31-Math.clz32(bit),z=solve(m^bit),best={cost:z.cost+value(h[i]),groups:z.groups,left:[h[i],...z.left]};for(let g of groups){if((g.m&bit)&&(g.m&m)===g.m){let x=solve(m^g.m);if(x.cost<best.cost)best={cost:x.cost,groups:[g.cs,...x.groups],left:x.left}}}memo.set(m,best);return best}let best=solve(full);let chin=h.length===7&&meldTypes(h).includes('run');if(chin)best={cost:0,groups:[h],left:[]};return {...best,chin}}
function layoff(h,target){let groups=subsets(h),best={cost:Infinity,groups:[],left:[],added:[]};function apply(left,idx,added,own){if(idx===target.length){let cost=left.reduce((s,c)=>s+value(c),0);if(cost<best.cost)best={cost,groups:own,left,added};return}let g=target[idx];for(let m=0;m<(1<<left.length);m++){let a=left.filter((_,i)=>m>>i&1);if(m&&!meldTypes(g.concat(a)).some(t=>meldTypes(g).includes(t)))continue;apply(left.filter((_,i)=>!(m>>i&1)),idx+1,added.concat([a]),own)}}function own(m,gs){let left=h.filter((_,i)=>m>>i&1);apply(left,0,[],gs);for(let g of groups)if((g.m&m)===g.m)own(m^g.m,gs.concat([g.cs]));}own((1<<h.length)-1,[]);return best}

const photoMap=[[[0,2,2,132,190],[0,136,2,132,190],[0,270,2,132,190],[0,404,2,132,190],[0,538,2,132,190],[0,672,2,132,190],[0,806,2,132,190],[0,940,2,132,190],[0,1074,2,126,190],[0,2,195,132,190],[0,136,195,132,190],[0,270,195,132,190]],[[0,404,195,132,190],[0,538,195,132,190],[0,672,195,132,190],[0,806,195,132,190],[0,940,195,132,190],[0,1074,195,126,190],[0,2,389,132,194],[0,136,389,132,194],[0,270,389,132,194],[0,404,389,132,194],[0,538,389,132,194],[0,672,389,132,194]],[[0,806,389,132,194],[0,940,389,132,194],[0,1074,389,126,194],[1,3,1,132,190],[1,137,1,132,190],[1,271,1,132,190],[1,405,1,132,190],[1,539,1,132,190],[1,673,1,132,190],[1,807,1,132,190],[1,941,1,132,190],[1,1075,1,125,190]],[[1,3,193,132,190],[1,137,193,132,190],[1,271,193,132,190],[1,405,193,132,190],[1,539,193,132,190],[1,673,193,132,190],[1,807,193,132,190],[1,941,193,132,190],[1,1075,193,125,190],[1,352,385,132,195],[1,486,385,132,195],[1,620,385,132,195]]],photoDims=[{"w":1200,"h":585},{"w":1200,"h":593}];
function cardHTML(c,interactive=true,active=false){
 const tag=interactive?'button':'div',cl=c.s<0?'komodina':suits[c.s];
 let body;
 if(c.s>=0){
  const [p,x,y,w,h]=photoMap[c.s][c.r-1],d=photoDims[p];
  body='<span class="photoface photo'+p+'" style="background-size:'+(d.w/w*100)+'% '+(d.h/h*100)+'%;background-position:'+(x/(d.w-w)*100)+'% '+(y/(d.h-h)*100)+'%"></span>';
 }else{
  body='<span class="photoface jokerphoto" style="background-position-x:'+(c.id===48?38/(1050-473)*100:539/(1050-473)*100)+'%"></span>';
 }
 return '<'+tag+' class="card '+cl+(active?' selected':'')+'" '+(interactive?'data-id="'+c.id+'" draggable="true" aria-label="'+label(c)+'"':'')+'>'+body+'</'+tag+'>';
}

function beginMatch(ids){
 if(ids.length<2||ids.length>4||new Set(ids).size!==ids.length)throw Error('2–4 jokalari');
 return beginRound({ids,score:Object.fromEntries(ids.map(id=>[id,0])),active:ids.slice(),round:0,rev:0});
}
function beginRound(s){
 const deck=shuffle(cards.map(c=>c.id)), hands={};
 for(const id of s.active) hands[id]=deck.splice(0,7);
 return {...s,round:s.round+1,rev:s.rev+1,deck,hands,pile:[deck.pop()],turn:s.active[(s.round)%s.active.length],phase:'draw',result:null,winners:[]};
}
function gameMove(s,id,m){
 if(!s||s.phase==='ended'||s.turn!==id||m.rev!==s.rev)return false;
 const h=s.hands[id];
 if(s.phase==='draw'&&(m.kind==='deck'||m.kind==='pile')){
  if(m.kind==='deck'&&!s.deck.length){if(s.pile.length<2)return false;const top=s.pile.pop();s.deck=shuffle(s.pile);s.pile=[top];}
  const from=m.kind==='deck'?s.deck:s.pile;if(!from.length)return false;
  h.push(from.pop());s.phase='discard';s.rev++;return true;
 }
 if(s.phase==='discard'&&(m.kind==='discard'||m.kind==='close')&&h.includes(m.card)){
  const rest=h.filter(x=>x!==m.card), a=analyze(rest.map(x=>cards[x]));
  if(m.kind==='close'&&a.cost>5)return false;
  s.hands[id]=rest;s.pile.push(m.card);s.rev++;
  if(m.kind==='close'){finishRound(s,id,a);return true;}
  s.turn=s.active[(s.active.indexOf(id)+1)%s.active.length];s.phase='draw';return true;
 }
 return false;
}
function finishRound(s,closer,a){
 const order=[closer,...s.active.filter(x=>x!==closer)],table={},results={},placements=[];
 for(const id of order){const r=id===closer?a:analyze(s.hands[id].map(x=>cards[x]));table[id]=r.groups.map(g=>g.slice());results[id]={groups:r.groups.map(g=>g.map(c=>c.id)),left:r.left.map(c=>c.id),added:[],delta:id===closer?(r.cost===0?-10:r.cost):r.cost};}
 if(!a.chin){
  for(const id of order.slice(1)){
   const targetRefs=order.filter(x=>x!==id).flatMap(owner=>table[owner].map((cards,group)=>({owner,group,cards})));const targets=targetRefs.map(x=>x.cards);
   // Keep the initially chosen own melds; append only unmelded cards to other players' melds.
   const r=layoff(results[id].left.map(x=>cards[x]),targets);
   // layoff may detect an alternate own meld among leftovers; include it in the revealed result.
   results[id].groups.push(...r.groups.map(g=>g.map(c=>c.id)));
   table[id].push(...r.groups.map(g=>g.slice()));
   r.added.forEach((g,i)=>{targets[i].push(...g);for(const card of g)placements.push({from:id,to:targetRefs[i].owner,group:targetRefs[i].group,card:card.id});});
   results[id].left=r.left.map(c=>c.id);results[id].added=r.added.flat().map(c=>c.id);results[id].delta=r.cost;
  }
  for(const id of order)s.score[id]+=results[id].delta;
  const survivors=s.active.filter(x=>s.score[x]<100);
  if(survivors.length<=1){const min=Math.min(...order.map(x=>s.score[x]));s.winners=survivors.length?survivors:order.filter(x=>s.score[x]===min);}
  s.active=survivors;
 }else{s.winners=[closer];for(const id of order)results[id].delta=0;}
 s.phase='ended';s.result={closer,chin:a.chin,players:results,placements};s.turn=null;
}
function publicState(s){if(!s)return null;return {round:s.round,rev:s.rev,phase:s.phase,turn:s.turn,score:s.score,active:s.active,counts:Object.fromEntries(s.ids.map(id=>[id,s.hands[id]?.length||0])),pile:s.pile.at(-1)??null,deckCount:s.deck.length,result:s.result,winners:s.winners};}
if(typeof module!=='undefined') module.exports={cards,analyze,layoff,beginMatch,beginRound,gameMove,publicState,finishRound};
