import {firebaseConfig} from './firebase-config.js?v=03';
const $=id=>document.getElementById(id);
const testSession=new URLSearchParams(location.search).get('proba')==='1';
const storage=testSession?sessionStorage:localStorage;
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const arr=x=>Array.isArray(x)?x.filter(v=>v!=null):Object.values(x||{});
let api,db,auth,uid,realUid,room='',host='',members={},pub=null,hand=[],selected=null,rev=-1,handRev=-1,local=false,state=null,waiting=false,unsubs=[],resultRev=-1,hostQueue=Promise.resolve(),connected=false,present={},talks={},lastClips={},voiceQueue=[],playing=false,muted=false,audioReady=false,stream,rec,recording=false,hold=false,voiceTimeout,recordStarted=0;
let hostUnsubs=[],hostEpoch=0,starting=false,accepting=false,handingOff=false;
let pendingMoves={},scheduledMoves=new Set(),moveTimer,moveError='',pendingAdmissions={};
let soundCtx,activeSource,currentAudio,soundGeneration=0,unlocking=false;
let handGesture=null,renderedHandKey='',suppressHandClick=false;

const refAt=p=>api.ref(db,'rooms/'+room+(p?'/'+p:''));
const listen=(path,cb)=>unsubs.push(api.onValue(refAt(path),s=>cb(s.val()),e=>notice(e.message)));
const setAt=(p,v)=>api.set(refAt(p),v);
const updateAt=v=>api.update(refAt(''),v);
const detachHost=()=>{hostEpoch++;hostUnsubs.forEach(f=>f());hostUnsubs=[];state=null;pendingMoves={};scheduledMoves.clear();hostQueue=Promise.resolve();};
const clearEntryCode=()=>{ $('code').value=''; $('resume').hidden=true; const u=new URL(location.href); if(u.searchParams.has('kodea')){u.searchParams.delete('kodea'); history.replaceState(history.state,'',u.href);} };
const clean=()=>{pendingAdmissions={};cancelHandDrag();renderedHandKey='';clearEntryCode();detachHost();starting=false;accepting=false;handingOff=false;unsubs.forEach(f=>f());unsubs=[];stopVoice();room='';members={};pub=null;hand=[];state=null;host='';selected=null;resultRev=-1;waiting=false;rev=-1;handRev=-1;talks={};present={};voiceQueue=[];lastClips={};clearTimeout(moveTimer);moveError='';stopPlayback();};
const show=id=>{for(const x of ['entry','lobby','game'])$(x).hidden=x!==id;document.body.classList.toggle('playing',id==='game')};
const notice=t=>{ $('entryStatus').textContent=t;$('lobbyStatus').textContent=t;$('voiceStatus').textContent=t; };
const myName=(field='name')=>($(field).value.trim().slice(0,24));
const nameOf=id=>members[id]?.name||'Jokalaria';
// A 4-digit public PIN maps to an 8-letter key compatible with existing database rules.
const pinToRoom=pin=>'MILA'+String(pin).replace(/\d/g,d=>'ABCDEFGHIJ'[Number(d)]);
const displayCode=key=>/^MILA[A-J]{4}$/.test(key)?key.slice(4).split('').map(c=>String('ABCDEFGHIJ'.indexOf(c))).join(''):key;
const encodeRoom=()=>pinToRoom(String(crypto.getRandomValues(new Uint32Array(1))[0]%10000).padStart(4,'0'));
let creating=false,joining=false;
const familyRef=()=>api.ref(db,'familyLobby/'+(testSession?'test':'live'));
async function registerFamilyRoom(key){try{await api.set(familyRef(),{room:key,owner:realUid,at:api.serverTimestamp()});}catch(e){console.warn('Amona Mila sarbidea:',e.message);}}
async function clearFamilyRoom(key){try{const ref=familyRef(),v=(await api.get(ref)).val();if(v?.room===key&&v.owner===realUid)await api.runTransaction(ref,p=>p?.room===key&&p.owner===realUid?null:undefined,{applyLocally:false});}catch{}}
$('sample').innerHTML=[cards[0],cards[23],cards[49]].map(c=>cardHTML(c,false)).join('');
$('rules').onclick=()=>$('ruleDialog').showModal();$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen?.():document.documentElement.requestFullscreen?.();
$('name').value=$('hostName').value=storage.getItem('mila-name')||'';$('code').value=(new URLSearchParams(location.search).get('kodea')||'').replace(/\D/g,'').slice(0,4);$('code').addEventListener('input',()=>{$('code').value=$('code').value.replace(/\D/g,'').slice(0,4);});
async function connect(){
 if(!firebaseConfig){notice('Lineako konexioa konfiguratu gabe dago. Tokiko proba erabil dezakezu.');return;}
 try{
 const [app,authApi,database]=await Promise.all([import('https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js'),import('https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js'),import('https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js')]);
 api=database;const a=testSession?app.initializeApp(firebaseConfig,'mila-proba'):app.initializeApp(firebaseConfig);auth=testSession?authApi.initializeAuth(a,{persistence:authApi.browserSessionPersistence}):authApi.getAuth(a);db=api.getDatabase(a);await auth.authStateReady?.();const u=auth.currentUser|| (await authApi.signInAnonymously(auth)).user;uid=realUid=u.uid;connected=true;$('amona').disabled=false;notice('Prest. Sortu partida edo sartu kodea.');$('resume').hidden=!storage.getItem('mila-room');
 }catch(e){notice('Ezin izan da Firebase konektatu: '+e.message);}
}
connect();
async function doCreate(){
 if(!connected)return notice('Lineako zerbitzua ez dago prest.');const n=myName('hostName');if(!n){$('hostName').focus();return notice('Idatzi zure izena.');}if(creating)return;
 creating=true;for(const id of ['create','join','spectate','resume','demo','amona'])$(id).disabled=true;
 local=false;uid=realUid;storage.setItem('mila-name',n);
 try{
  for(let attempt=0;attempt<24;attempt++){
   const candidate=encodeRoom(),candidateRef=api.ref(db,'rooms/'+candidate),hostRef=api.ref(db,'rooms/'+candidate+'/host');
   if((await api.get(hostRef)).exists())continue;
   try{await api.set(candidateRef,{host:uid,created:api.serverTimestamp(),meta:{phase:'lobby'},members:{[uid]:{name:n,joined:Date.now(),organizerOnly:false}}});}
   catch(e){if((await api.get(hostRef)).exists())continue;throw e;}
   room=candidate;host=uid;await registerFamilyRoom(candidate);await enterRoom(candidate);return;
  }
  throw Error('Ez dago kode librerik. Saiatu berriro.');
 }catch(e){notice('Ezin izan da partida sortu: '+e.message);}
 finally{creating=false;for(const id of ['create','join','spectate','resume','demo','amona'])$(id).disabled=false;}
}
async function doJoin(spectator=false){
 if(!connected)return notice('Lineako zerbitzua ez dago prest.');const n=myName(),pin=$('code').value.trim();
 if(!n||!/^\d{4}$/.test(pin))return notice('Idatzi izena eta 4 zifrako kodea.');
 await joinRoom(n,pinToRoom(pin),false,spectator);
}
async function joinRoom(n,c,amona=false,spectator=false){
 if(joining||creating)return; joining=true;for(const id of ['create','join','spectate','resume','demo','amona'])$(id).disabled=true;
 local=false;uid=realUid;room=c;$('audioEnable').disabled=audioReady;$('mute').disabled=false;storage.setItem('mila-name',n);
 try{const h=(await api.get(refAt('host'))).val();if(!h)throw Error('Kodea ez da aurkitu.');host=h;
 const existing=(await api.get(refAt('members/'+uid))).val();
 if(existing){await enterRoom(c);return true;}
 await setAt('requests/'+uid,{name:n,at:Date.now(),...(spectator?{spectator:true}:{})});$('roomcode').textContent=displayCode(c);show('lobby');$('lobbyStatus').textContent='Antolatzailearen baimenaren zain…';$('roster').innerHTML='';$('start').hidden=true;$('requests').innerHTML='';
 let off=api.onValue(refAt('members/'+uid),x=>{if(x.exists()){off();enterRoom(c).catch(e=>notice(e.message));}},e=>notice(e.message));unsubs.push(off);return true;
 }catch(e){room='';host='';notice(amona?'Ez dago sartzeko prest dagoen partidarik. Eskatu senideei joko berria sortzeko.':spectator?'Ezin izan da ikusle gisa sartu. Egiaztatu kodea edo eskatu antolatzaileari laguntza.':'Ezin izan da sartu: kodea edo partida egiaztatu.');return false;}
 finally{joining=false;for(const id of ['create','join','spectate','resume','demo','amona'])$(id).disabled=false;}
}
async function joinAmona(){
 if(!connected){notice('Konektatzen… Itxaron pixka bat.');return;}
 if(joining||creating)return;
 for(const id of ['create','join','spectate','resume','demo','amona'])$(id).disabled=true;notice('Amona Mila, partida bilatzen…');
 try{
  const v=(await api.get(familyRef())).val();
  if(!v||!/^MILA[A-J]{4}$/.test(v.room)){notice('Amona Mila, oraindik ez dago partidarik prest.');return;}
  $('name').value='Amona Mila';$('code').value=displayCode(v.room);
  await joinRoom('Amona Mila',v.room,true);
 }catch(e){notice('Amona Mila, ezin izan da partida aurkitu. Eskatu senideei laguntza.');}
 finally{for(const id of ['create','join','spectate','resume','demo','amona'])$(id).disabled=false;}
}
async function enterRoom(c){
 room=c;$('audioEnable').disabled=audioReady;$('mute').disabled=false;storage.setItem('mila-room',c);$('roomcode').textContent=displayCode(c);$('gamecode').textContent=displayCode(c);show('lobby');$('lobbyStatus').textContent='Jokalariak noiz sartuko zain…';
 host=(await api.get(refAt('host'))).val();if(!host)throw Error('Partida ez dago erabilgarri.');
 listen('host',v=>{
  if(!v&&room){clean();if($('result').open)$('result').close();storage.removeItem('mila-room');show('entry');notice('Antolatzaileak partida amaitu du.');return;}
  if(v!==host){if(host===uid)detachHost();host=v;} 
  if(host===uid&&!hostUnsubs.length)attachHost();
  renderLobby();render();
 });
 listen('members',v=>{members=v||{};renderLobby();render();});
 listen('public',v=>{if(!v||handingOff)return;pub=v;if(pub.phase!=='ended'&&$('result').open)$('result').close();if(pub.rev!==rev){selected=null;rev=pub.rev;waiting=false;moveError='';clearTimeout(moveTimer);}show('game');render();});
 listen('hands/'+uid,v=>{handRev=v?.rev??-1;const ids=arr(v?.cards);hand=hand.filter(x=>ids.includes(x)).concat(ids.filter(x=>!hand.includes(x)));render();});
 listen('presence',v=>{present=v||{};render();renderLobby();});
 const presence=refAt('presence/'+uid);unsubs.push(api.onValue(api.ref(db,'.info/connected'),async snap=>{if(snap.val()){try{await api.onDisconnect(presence).remove();await api.onDisconnect(refAt('talking/'+uid)).remove();await api.onDisconnect(refAt('clips/'+uid)).remove();await api.set(presence,true);}catch{}}}));
 listen('talking',v=>{talks=v||{};updateIndicators();});
 listen('clips',receiveClips);
 if(uid===host&&!hostUnsubs.length)attachHost();
}
function attachHost(){
 const epoch=++hostEpoch,code=room,owner=uid;let movesAttached=false;
 const valid=()=>epoch===hostEpoch&&code===room&&host===owner;
 const watch=(path,cb)=>hostUnsubs.push(api.onValue(refAt(path),s=>{if(valid())cb(s.val());},e=>{if(valid())notice(e.message);}));
 watch('requests',v=>{pendingAdmissions=v||{};renderRequests();});
 // Subscribe to moves only after loading the authoritative handoff/resume state.
 watch('hostState',v=>{
  if(v&&!state){state=v;state.deck=arr(state.deck);state.pile=arr(state.pile);state.ids=arr(state.ids);state.active=arr(state.active);state.winners=arr(state.winners);state.hands=Object.fromEntries(Object.entries(state.hands||{}).map(([id,h])=>[id,arr(h)]));}
  if(v&&state&&!movesAttached){movesAttached=true;watch('moves',v=>{
   pendingMoves=v||{};
   for(const [id,m] of Object.entries(pendingMoves)){
    if(!m?.token||scheduledMoves.has(m.token))continue;
    scheduledMoves.add(m.token);
    hostQueue=hostQueue.then(async()=>{if(valid()&&pendingMoves[id]?.token===m.token)await handleMove(id,m,true);}).catch(e=>{if(valid())showMoveError(e);}).finally(()=>scheduledMoves.delete(m.token));
   }
  });}
 });
}
const playingIds=()=>Object.keys(members).filter(id=>!members[id].organizerOnly&&!members[id].spectator);
const spectatorIds=()=>Object.keys(members).filter(id=>members[id].spectator===true);
const isSpectator=id=>pub? !Object.prototype.hasOwnProperty.call(pub.counts||{},id):members[id]?.spectator===true;

function renderLobby(){
 $('roster').innerHTML=Object.entries(members).map(([id,m])=>'<div class="rosteritem"><span>'+escape(m.name)+(m.spectator?' · Ikuslea':m.organizerOnly?' · Antolatzailea (ez du jokatzen)':id===host?' · Antolatzailea':'')+'</span><span>'+(present[id]?'●':'○')+'</span></div>').join('');
 const ids=playingIds();$('start').hidden=uid!==host;$('start').disabled=starting||ids.length<2||ids.length>4||(members[uid]?.organizerOnly&&!ids.every(id=>present[id]));$('start').textContent=members[uid]?.organizerOnly?'Jokoa hasi eta irten':'Jokoa hasi';renderRequests();
}
function renderRequests(){
 const containers=['requests','gameRequests','resultRequests'].map($);
 for(const box of containers){box.replaceChildren();if(box.id!=='requests')box.hidden=true;}
 if(uid!==host)return;
 for(const [id,r] of Object.entries(pendingAdmissions)){
  if(members[id]||!r?.name)continue;
  const spectator=r.spectator===true;
  if(pub&&!spectator)continue;
  const targets=pub?[$('gameRequests'),$('resultRequests')]:[$('requests')];
  for(const box of targets){
   box.hidden=false;
   const row=document.createElement('div');row.className='rosteritem';
   const t=document.createElement('span');t.textContent=r.name+(spectator?' · Ikuslea':' · Jokalaria');
   const btn=document.createElement('button');btn.textContent='Onartu';btn.disabled=accepting||starting||(!spectator&&playingIds().length>=4);
   btn.onclick=async()=>{
    if(uid!==host||starting||accepting||members[id]||(!spectator&&(pub||playingIds().length>=4)))return;
    accepting=true;renderRequests();
    try{await updateAt({['members/'+id]:{name:String(r.name).slice(0,24),joined:r.at,...(spectator?{spectator:true}:{})},['requests/'+id]:null});}
    catch(e){notice(e.message);}
    finally{accepting=false;renderRequests();}
   };
   row.append(t,btn);box.append(row);
  }
 }
}
function renderPromotions(){
 const box=$('promotions');box.replaceChildren();box.hidden=true;
 if(local||uid!==host||!arr(pub?.winners).length||playingIds().length>=4)return;
 for(const id of spectatorIds().filter(id=>present[id])){
  box.hidden=false;const row=document.createElement('div');row.className='rosteritem';
  const t=document.createElement('span');t.textContent=nameOf(id);
  const btn=document.createElement('button');btn.textContent='Jokalari bihurtu';btn.disabled=accepting||starting;
  btn.onclick=async()=>{
   if(uid!==host||accepting||starting||!arr(pub?.winners).length||playingIds().length>=4||!members[id]?.spectator)return;
   accepting=true;renderPromotions();try{await setAt('members/'+id+'/spectator',false);}catch(e){notice(e.message);}finally{accepting=false;renderPromotions();}
  };
  row.append(t,btn);box.append(row);
 }
}
async function publish(extra={},snapshot=state){
 const changes={hostState:snapshot,public:publicState(snapshot),meta:{phase:'game'},...extra};
 for(const id of snapshot.ids)changes['hands/'+id]={cards:snapshot.hands[id]||[],rev:snapshot.rev};
 await updateAt(changes);
}
function showMoveError(e){moveError='Jokaldia ezin izan da baieztatu. Saiatu berriro.';waiting=false;clearTimeout(moveTimer);if(e)console.warn('Jokaldia:',e.message||e);render();}
async function handleMove(id,m,queued=true){
 if(uid!==host||!state||!m||!members[id])return;
 const code=room,epoch=hostEpoch,previous=state;
 // Process the received event without a second network read. The revision is
 // checked by the engine; publication and queue removal are a single update.
 const next=JSON.parse(JSON.stringify(previous));
 if(!gameMove(next,id,m)){
  if(queued&&pendingMoves[id]?.token===m.token)await setAt('moves/'+id,null);
  if(id===uid)showMoveError();return false;
 }
 try{
  await publish(queued?{['moves/'+id]:null}:{},next);
  if(room===code&&hostEpoch===epoch&&uid===host)state=next;
  return true;
 }catch(e){
  if(room===code&&hostEpoch===epoch&&uid===host){
   if(queued&&pendingMoves[id]?.token===m.token)await setAt('moves/'+id,null).catch(()=>{});
   showMoveError(e);
  }
  return false;
 }
}
$('start').onclick=async()=>{
 if(uid!==host||pub||starting||accepting)return;
 const ids=playingIds().sort((a,b)=>a===host?-1:b===host?1:members[a].joined-members[b].joined);
 if(ids.length<2||ids.length>4)return;
 const organizerOnly=!!members[uid]?.organizerOnly;
 if(organizerOnly&&!ids.every(id=>present[id]))return notice('Jokalari guztiek konektatuta egon behar dute.');
 starting=true;handingOff=organizerOnly;renderLobby();const previousHost=uid;
 try{
  state=beginMatch(ids);
  if(organizerOnly){
   // One atomic update: new host, removal of organiser, and initial game state.
   // Preserve the room code and transfer control only to an admitted connected player.
   const successor=ids[0],successorName=nameOf(successor);
   await publish({host:successor,['members/'+previousHost]:null,['presence/'+previousHost]:null});
   clean();storage.removeItem('mila-room');show('entry');notice('Partida hasi da. '+successorName+' da antolatzaile berria. Lasai irten zaitezke.');
  }else await publish();
 }catch(e){handingOff=false;state=null;notice('Ezin izan da partida hasi: '+e.message);if(host===uid&&!hostUnsubs.length)attachHost();}
 finally{starting=false;renderLobby();}
};
$('create').onclick=()=>doCreate();$('join').onclick=()=>doJoin(false);$('spectate').onclick=()=>doJoin(true);$('amona').onclick=joinAmona;$('resume').onclick=async()=>{try{local=false;uid=realUid;await enterRoom(storage.getItem('mila-room'));}catch(e){notice(e.message);}};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText(displayCode(room));$('lobbyStatus').textContent='Kodea kopiatuta.';}catch{$('lobbyStatus').textContent='Kopiatu kodea eskuz: '+displayCode(room);}};
async function leave(){
 if(!confirm(local?'Tokiko proba amaitu?':uid===host?'Partida denentzat amaitu eta gela ezabatu?':'Partidatik irten? Gero berriro sar zaitezke.'))return;
 if(!local&&room){stopVoice();try{if(uid===host){const oldRoom=room;await clearFamilyRoom(oldRoom);await setAt('',null);}else{await setAt('presence/'+uid,null);if(!members[uid])await setAt('requests/'+uid,null);}}catch(e){notice(e.message);}}
 clean();if($('result').open)$('result').close();storage.removeItem('mila-room');show('entry');notice('Prest.');
}
$('leave').onclick=leave;$('back').onclick=leave;
function render(){
 if(!pub||$('game').hidden)return;
 const watching=isSpectator(uid),active=arr(pub.active),mine=!watching&&pub.turn===uid&&pub.phase!=='ended',synced=local||handRev===pub.rev,draw=mine&&synced&&pub.phase==='draw'&&!waiting,can=mine&&synced&&pub.phase==='discard'&&selected!==null&&!waiting&&hand.includes(selected);
 $('round').textContent=pub.round+'. eskualdia';$('selfname').textContent=nameOf(uid);$('selfscore').textContent=watching?'Ikuslea':(pub.score?.[uid]??0)+' p.';$('hand').hidden=watching;$('handActions').hidden=watching;$('selfbar').parentElement.classList.toggle('watching',watching);$('selfbar').parentElement.classList.toggle('active',mine);
 $('opponents').innerHTML=Object.keys(pub.counts||{}).filter(id=>id!==uid).map(id=>'<div class="seat '+(pub.turn===id&&pub.phase!=='ended'?'active':'')+'"><div class="playerbar"><strong>'+escape(nameOf(id))+'</strong><span class="player-score">'+(pub.score?.[id]??0)+' p.</span><span class="mic remote" data-mic="'+escape(id)+'" aria-label="Mikrofonoa">🎙</span>'+(local||present[id]?'':'<span>○</span>')+'</div><div class="hand">'+Array.from({length:pub.counts?.[id]||0},()=>'<div class="card back"></div>').join('')+'</div>'+(!active.includes(id)&&pub.phase!=='ended'?'<p class="meta">Kanporatuta</p>':'')+'</div>').join('');
 const guests=Object.keys(members).filter(id=>id!==uid&&isSpectator(id));$('spectators').hidden=!guests.length;$('spectators').innerHTML=guests.length?'<strong>IKUSLEAK</strong>'+guests.map(id=>'<span class="spectator-chip">'+escape(nameOf(id))+' <span class="mic remote" data-mic="'+escape(id)+'" aria-label="Mikrofonoa">🎙</span>'+(present[id]?'':' ○')+'</span>').join(''):'';
 renderRequests();
 const handKey=JSON.stringify([uid,hand,selected]);
 if(pub.phase==='ended')cancelHandDrag();
 if(handKey!==renderedHandKey){cancelHandDrag();$('hand').innerHTML=hand.map(x=>cardHTML(cards[x],true,selected===x)).join('');for(const card of $('hand').children)card.draggable=false;renderedHandKey=handKey;}
 $('discard').innerHTML=pub.pile!=null?cardHTML(cards[pub.pile],true):'<button class="card empty" disabled></button>';const d=$('discard').firstElementChild;d.disabled=!draw||pub.pile==null;d.draggable=false;d.onclick=()=>move('pile');
 $('deck').disabled=!draw||(pub.deckCount===0&&pub.pile==null);$('decklabel').textContent='Pila · '+pub.deckCount;$('throw').disabled=!can;$('close').disabled=!can||analyze(hand.filter(x=>x!==selected).map(x=>cards[x])).cost>5;$('sort').disabled=pub.phase==='ended';$('mic').disabled=local;
 $('status').textContent=pub.phase==='ended'?'Eskualdia amaitu da.':watching?(nameOf(pub.turn)+'(r)en txanda · Ikuslea'):!active.includes(uid)?'Kanporatuta zaude.':!mine?nameOf(pub.turn)+'(r)en txanda':waiting?'Itxaron…':moveError||(!synced?'Kartak eguneratzen…':draw?'Zure txanda. Hartu karta bat.':'Aukeratu karta eta sakatu Baztertu edo Itxi.');
 updateIndicators();if(pub.phase==='ended'&&pub.result){if(resultRev!==pub.rev){resultRev=pub.rev;renderResult();}else updateResultActions();}
}
// Visual ordering only: put wildcards in missing rank positions of a revealed run.
function resultMeldOrder(entries){
 const types=meldTypes(entries.map(x=>x.card));
 if(!types.includes('run')||types.includes('set'))return entries.slice().sort((a,b)=>a.card.s-b.card.s);
 const natural=entries.filter(x=>x.card.s>=0),jokers=entries.filter(x=>x.card.s<0);
 const start=Math.max(1,Math.min(...natural.map(x=>x.card.r),12-entries.length+1));
 return Array.from({length:entries.length},(_,i)=>natural.find(x=>x.card.r===start+i)||jokers.shift());
}
function renderResult(){
 const r=pub.result,w=arr(pub.winners),placements=arr(r.placements);
 const addedCard=(card,from)=>{const description='Erantsita: '+(from?nameOf(from):'beste jokalaria')+' · '+label(card);return cardHTML(card,false).replace('class="card ','title="'+escape(description)+'" aria-label="'+escape(description)+'" class="card laid-off ');};
 const meld=(list,owner,index)=>{const received=placements.filter(x=>x.to===owner&&x.group===index);const entries=[...arr(list).map(id=>({card:cards[id]})),...received.map(x=>({card:cards[x.card],from:x.from,added:true}))];return '<div class="group" aria-label="Lotuta">'+resultMeldOrder(entries).map(x=>x.added?addedCard(x.card,x.from):cardHTML(x.card,false)).join('')+'</div>';};
 const group=(list,kind='',title='Lotuta')=>arr(list).length?'<div class="group '+kind+'" aria-label="'+title+'">'+arr(list).map(c=>cardHTML(cards[c],false)).join('')+'</div>':'';
 const resultRows=Object.entries(r.players||{}).sort(([a],[b])=>a===r.closer?-1:b===r.closer?1:0).map(([id,p])=>{
  const delta=Number(p.delta)||0,total=pub.score?.[id]??0;
  return '<section class="resultline"><div class="result-player"><strong>'+escape(nameOf(id))+'</strong><div class="result-points"><span class="round-points">Eskualdia: '+(delta>0?'+':'')+delta+' p.</span><span class="total-points">Guztira: '+total+' p.</span></div></div><div class="hand mini">'+arr(p.groups).map((g,i)=>meld(g,id,i)).join('')+group(p.left,'leftover','Lotu gabe')+(!placements.length&&arr(p.added).length?'<div class="group added" aria-label="Erantsitako kartak">'+arr(p.added).map(x=>addedCard(cards[x],id)).join('')+'</div>':'')+'</div></section>';
 }).join('');
 $('resultbody').innerHTML='<h2>'+(r.chin?'TXINTXONA!':w.length?'Partida amaitu da':'Eskualdia amaitu da')+'</h2><p class="result-summary">'+escape(nameOf(r.closer))+'(e)k itxi du.'+(w.length?' Irabazlea: '+w.map(x=>escape(nameOf(x))).join(', '):'')+'</p><div class="result-players">'+resultRows+'</div>'+((placements.length||Object.values(r.players||{}).some(p=>arr(p.added).length))?'<p class="laid-off-legend">Grisez: erantsitako kartak.</p>':'');
 updateResultActions();if(!$('result').open)$('result').showModal();
}
function updateResultActions(){
 const finished=arr(pub.winners).length>0,canStart=local||uid===host;
 $('next').hidden=!canStart;$('next').disabled=accepting||starting;renderPromotions();
 $('next').textContent=finished?'Partida berria':'Hurrengo eskualdia';
 $('resultWaiting').hidden=canStart||finished;
 $('resultWaiting').textContent='Antolatzailearen zain…';
 $('resultExit').hidden=!finished;
}
$('resultExit').onclick=leave;$('round').onclick=()=>{if(pub?.phase==='ended')renderResult();};$('next').onclick=async()=>{if(!state||(!local&&uid!==host)||accepting||starting)return;starting=true;$('next').disabled=true;const previous=state;try{if(arr(state.winners).length){const oldRev=state.rev;state=beginMatch(local?state.ids:playingIds());state.rev=oldRev+1;}else state=beginRound(state);if(local){$('result').close();syncDemo();}else await publish();}catch(e){state=previous;notice(e.message);}finally{starting=false;if(pub?.phase==='ended')updateResultActions();}};
async function move(kind){
 if(!pub||isSpectator(uid)||pub.turn!==uid||waiting||(!local&&handRev!==pub.rev))return;const m={kind,card:selected??-1,rev:pub.rev,token:crypto.randomUUID()};
 if(local){if(gameMove(state,uid,m)){selected=null;syncDemo();}return;}
 waiting=true;moveError='';render();clearTimeout(moveTimer);
 moveTimer=setTimeout(()=>{if(waiting&&rev===m.rev)showMoveError();},8000);
 try{
  if(uid===host){
   const code=room,epoch=hostEpoch;
   hostQueue=hostQueue.then(()=>room===code&&hostEpoch===epoch?handleMove(uid,m,false):undefined).catch(showMoveError);
   await hostQueue;
  }else await setAt('moves/'+uid,m);
 }catch(e){showMoveError(e);}

}
$('deck').onclick=()=>move('deck');$('throw').onclick=()=>move('discard');$('close').onclick=()=>move('close');$('sort').onclick=()=>{cancelHandDrag();hand.sort((a,b)=>a-b);selected=null;render();};
$('hand').onclick=e=>{if(suppressHandClick&&e.detail!==0){suppressHandClick=false;return;}suppressHandClick=false;const target=e.target.closest('[data-id]');if(!target)return;const id=+target.dataset.id;if(selected===id)selected=null;else if(selected!==null&&pub.phase==='draw'){const i=hand.indexOf(selected),j=hand.indexOf(id);hand.splice(j,0,hand.splice(i,1)[0]);}else selected=id;render();};
// Pointer events: the same gesture works with touch, pen and mouse.
const handEl=$('hand');
function cancelHandDrag(){
 const g=handGesture;if(!g)return;
 handGesture=null;
 if(g.moved)suppressHandClick=true;
 g.ghost?.remove();g.source.classList.remove('drag-source');g.target?.classList.remove('drag-target');
 if(g.source.hasPointerCapture?.(g.pointer))g.source.releasePointerCapture(g.pointer);
}
function handDropTarget(x,y){
 const bounds=handEl.getBoundingClientRect();
 if(x<bounds.left-18||x>bounds.right+18||y<bounds.top-26||y>bounds.bottom+26)return null;
 let nearest=null,best=Infinity;
 for(const el of handEl.querySelectorAll('[data-id]')){
  const r=el.getBoundingClientRect(),dx=(x-(r.left+r.width/2))/Math.max(r.width,1),dy=(y-(r.top+r.height/2))/Math.max(r.height,1),distance=dx*dx+dy*dy*2;
  if(distance<best){best=distance;nearest=el;}
 }
 return nearest;
}
function updateHandDrag(e){
 const g=handGesture;if(!g||e.pointerId!==g.pointer)return;
 if(!g.moved){
  if(Math.hypot(e.clientX-g.x,e.clientY-g.y)<8)return;
  g.moved=true;suppressHandClick=true;
  const r=g.source.getBoundingClientRect();
  g.ghost=g.source.cloneNode(true);g.ghost.classList.remove('selected');g.ghost.classList.add('hand-drag-ghost');g.ghost.removeAttribute('data-id');g.ghost.draggable=false;g.ghost.tabIndex=-1;g.ghost.setAttribute('aria-hidden','true');
  Object.assign(g.ghost.style,{width:r.width+'px',height:r.height+'px'});document.body.appendChild(g.ghost);
  g.source.classList.add('drag-source');
 }
 if(e.cancelable)e.preventDefault();
 g.ghost.style.left=(e.clientX-g.offsetX)+'px';g.ghost.style.top=(e.clientY-g.offsetY)+'px';
 const target=handDropTarget(e.clientX,e.clientY);
 if(target!==g.target){g.target?.classList.remove('drag-target');g.target=target;if(target&&target!==g.source)target.classList.add('drag-target');}
}
handEl.addEventListener('pointerdown',e=>{
 if(handGesture||!e.isPrimary||e.button!==0||!pub||isSpectator(uid)||pub.phase==='ended')return;
 const source=e.target.closest('[data-id]');if(!source)return;
 suppressHandClick=false;
 const r=source.getBoundingClientRect();
 handGesture={pointer:e.pointerId,source,id:+source.dataset.id,x:e.clientX,y:e.clientY,offsetX:e.clientX-r.left,offsetY:e.clientY-r.top,moved:false,target:null,ghost:null};
 source.setPointerCapture(e.pointerId);
});
handEl.addEventListener('pointermove',updateHandDrag);
handEl.addEventListener('pointerup',e=>{
 const g=handGesture;if(!g||e.pointerId!==g.pointer)return;
 if(!g.moved){cancelHandDrag();return;}
 updateHandDrag(e);
 const i=hand.indexOf(g.id),j=g.target?hand.indexOf(+g.target.dataset.id):-1;
 cancelHandDrag();
 if(i>=0&&j>=0&&i!==j&&pub?.phase!=='ended'){hand.splice(j,0,hand.splice(i,1)[0]);selected=null;render();}
});
handEl.addEventListener('pointercancel',e=>{if(handGesture?.pointer===e.pointerId)cancelHandDrag();});
handEl.addEventListener('lostpointercapture',e=>{if(handGesture?.pointer===e.pointerId)cancelHandDrag();});
handEl.addEventListener('dragstart',e=>e.preventDefault());
handEl.addEventListener('contextmenu',e=>e.preventDefault());
window.addEventListener('blur',cancelHandDrag);
function syncDemo(){pub=publicState(state);if(state.turn)uid=state.turn;hand=(state.hands[uid]||[]).slice();selected=null;render();}
$('demo').hidden=!testSession;$('demo').onclick=()=>{const n=Number(prompt('Zenbat jokalari? (2–4)','4'));if(![2,3,4].includes(n))return;local=true;members=Object.fromEntries(Array.from({length:n},(_,i)=>['demo'+i,{name:'Jokalaria '+(i+1),joined:i}]));host='demo0';uid=host;state=beginMatch(Object.keys(members));$('gamecode').textContent='TOKIKO PROBA';$('audioEnable').disabled=true;$('mute').disabled=true;show('game');syncDemo();};
function updateIndicators(){for(const el of document.querySelectorAll('[data-mic]'))el.classList.toggle('speaking',!!talks[el.dataset.mic]&&Date.now()-talks[el.dataset.mic]<20000);$('mic').classList.toggle('speaking',recording);}
function soundStatus(ready){
 audioReady=ready;$('audioEnable').textContent=ready?'🔊 Soinua prest':'🔊 Soinua aktibatu';$('audioEnable').disabled=ready;
 $('playPending').hidden=ready||!voiceQueue.length||muted;
}
const silentWav='data:audio/wav;base64,UklGRiwAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQgAAACAgICAgICAgA==';
function enableSound(){
 if(muted||unlocking)return;
 // Called within the real tap/click (before any await or network call).
 const C=window.AudioContext||window.webkitAudioContext;
 if(C){
  try{
   if(!soundCtx){soundCtx=new C();soundCtx.onstatechange=()=>{if(soundCtx.state==='running'){soundStatus(true);playQueue();}else if(!playing)soundStatus(false);};}
   if(soundCtx.state==='running'){soundStatus(true);playQueue();return;}
   unlocking=true;const res=soundCtx.resume();
   const silent=soundCtx.createBufferSource();silent.buffer=soundCtx.createBuffer(1,1,soundCtx.sampleRate);silent.connect(soundCtx.destination);silent.start();
   Promise.resolve(res).then(()=>{if(soundCtx.state==='running'){soundStatus(true);playQueue();}else soundStatus(false);},()=>soundStatus(false)).finally(()=>{unlocking=false;});
   return;
  }catch{unlocking=false;}
 }
 // Some browsers can play directly through a reused media element.
 if(audioReady){playQueue();return;}
 try{
  currentAudio ||= new Audio();currentAudio.src=silentWav;unlocking=true;
  const p=currentAudio.play();Promise.resolve(p).then(()=>{soundStatus(true);playQueue();},()=>soundStatus(false)).finally(()=>{unlocking=false;});
 }catch{unlocking=false;soundStatus(false);}
}
function stopPlayback(){
 soundGeneration++;if(activeSource){try{activeSource.stop();}catch{}activeSource=null;}
 if(currentAudio){currentAudio.onended=null;currentAudio.onerror=null;currentAudio.pause();}
 playing=false;$('playPending').hidden=true;
}
$('audioEnable').onclick=enableSound;
$('mute').onclick=()=>{muted=!muted;$('mute').setAttribute('aria-pressed',String(muted));$('mute').classList.toggle('muted',muted);if(muted){voiceQueue=[];stopPlayback();}else enableSound();};
document.addEventListener('click',()=>{if(!local&&!muted&&(!audioReady||soundCtx?.state==='suspended'||soundCtx?.state==='interrupted'))enableSound();},true);
async function startVoice(e){
 if(local||!room||hold||recording)return;e.preventDefault();hold=true;try{$('mic').setPointerCapture(e.pointerId);}catch{}
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){hold=false;return notice('Nabigatzaileak ez du mikrofonoa onartzen.');}
 try{
  stream=await navigator.mediaDevices.getUserMedia({audio:true});if(!hold){stream.getTracks().forEach(t=>t.stop());return notice('Mikrofonoa prest. Sakatu berriro.');}
  const mime=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(x=>MediaRecorder.isTypeSupported(x));
  rec=new MediaRecorder(stream,{...(mime?{mimeType:mime}:{}),audioBitsPerSecond:24000});const chunks=[],codeAtStart=room,owner=uid,mimeAtStart=rec.mimeType||'audio/webm',streamAtStart=stream;
  rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
  rec.onstop=async()=>{streamAtStart.getTracks().forEach(t=>t.stop());if(stream===streamAtStart)stream=null;const blob=new Blob(chunks,{type:mimeAtStart});if(room!==codeAtStart||Date.now()-recordStarted<250||!blob.size)return;if(blob.size>350000)return notice('Audioa handiegia da. Saiatu mezu laburrago batekin.');const reader=new FileReader();reader.onload=async()=>{if(room!==codeAtStart)return;try{const token=crypto.randomUUID();await setAt('clips/'+owner,{token,at:api.serverTimestamp(),data:reader.result});notice('Mezua bidalita.');setTimeout(async()=>{if(room===codeAtStart){try{const v=(await api.get(refAt('clips/'+owner))).val();if(v?.token===token)await setAt('clips/'+owner,null);}catch{}}},60000);}catch(e){notice('Audioa ezin izan da bidali.');}};reader.readAsDataURL(blob);};
  rec.start();recordStarted=Date.now();recording=true;updateIndicators();notice('Grabazioa… Askatu bidaltzeko.');await setAt('talking/'+uid,api.serverTimestamp());voiceTimeout=setTimeout(stopVoice,15000);
 }catch(e){hold=false;stopVoice();notice('Mikrofonoa ezin izan da erabili. Eman baimena.');}
}
function stopVoice(){hold=false;clearTimeout(voiceTimeout);if(recording){recording=false;try{if(rec?.state==='recording')rec.stop();}catch{}if(room&&!local)setAt('talking/'+uid,null).catch(()=>{});updateIndicators();}else if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;}}
$('mic').onpointerdown=startVoice;$('mic').onpointerup=stopVoice;$('mic').onpointercancel=stopVoice;$('mic').onlostpointercapture=stopVoice;$('mic').oncontextmenu=e=>e.preventDefault();window.addEventListener('blur',stopVoice);
function receiveClips(v){for(const [id,c] of Object.entries(v||{})){if(id===uid||lastClips[id]===c.token)continue;lastClips[id]=c.token;if(Date.now()-c.at>30000||muted||!/^data:audio\//.test(c.data))continue;voiceQueue.push(c.data);}playQueue();}
async function playQueue(){
 if(playing||muted||!voiceQueue.length)return;
 if(!audioReady){$('playPending').hidden=false;return;}
 const data=voiceQueue[0],generation=soundGeneration;
 playing=true;$('playPending').hidden=true;
 const valid=()=>generation===soundGeneration&&!muted;
 const done=()=>{if(!valid())return;activeSource=null;voiceQueue.shift();playing=false;playQueue();};
 const blocked=()=>{if(!valid())return;playing=false;soundStatus(false);};
 if(soundCtx?.state==='running'){
  try{
   const bytes=Uint8Array.from(atob(data.slice(data.indexOf(',')+1)),c=>c.charCodeAt(0));
   const buffer=await soundCtx.decodeAudioData(bytes.buffer);if(!valid())return;
   if(soundCtx.state==='running'){
    activeSource=soundCtx.createBufferSource();activeSource.buffer=buffer;activeSource.connect(soundCtx.destination);activeSource.onended=done;activeSource.start();return;
   }
  }catch{} // native media element may support a format Web Audio cannot decode
 }
 try{
  currentAudio ||= new Audio();currentAudio.src=data;currentAudio.onended=done;currentAudio.onerror=done;
  await currentAudio.play();
 }catch{blocked();}
}
$('playPending').onclick=enableSound;
setInterval(updateIndicators,1000);

