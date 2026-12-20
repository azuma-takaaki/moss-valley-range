'use strict';
window.duelState=[0,0,0,0,0,0,0];
(()=>{
const d=duelState, panel=$('pair'),video=panel.querySelector('video'),code=$('code');
let pc,ch,host=false,stream,epoch=0,timeout,watch,lastRx,lastTx,solo=false;
function stopCamera(){
 if(stream)stream.getTracks().forEach(t=>t.stop());
 stream=null; video.srcObject=null;video.hidden=true;
}
function screen(title,msg,buttons=[]){
 stopCamera();code.classList.remove("large");code.replaceChildren();panel.hidden=false;d[6]=1;
 document.exitPointerLock?.();
 $('heading').textContent=title;$('message').textContent=msg;
 $('actions').replaceChildren();
 for(const [text,fn] of buttons){
  const b=document.createElement('button');b.className='primary';b.textContent=text;
  b.onclick=()=>run(fn);$('actions').append(b);
 }
}
async function run(fn){
 const id=epoch;
 try{await fn()}catch(e){if(id===epoch)fail(e.name==='NotAllowedError'?'カメラの許可を確認してください。':e.message||'接続できませんでした。')}
}
function close(){
 epoch++;events.length=0;clearTimeout(timeout);clearInterval(watch);stopCamera();
 const old=pc;pc=null;ch=null;old?.close();d.fill(0);last='';cpu=finished=solo=false;$('meters').hidden=true;$('swap').hidden=true;
 document.body.classList.remove('dueling');$('goal').textContent='';
 panel.hidden=true;pad.fill(0,1);canvas.focus();
}
function fail(s){close();$('cancel').textContent='閉じる';screen('接続できません',s,[['やり直す',menu]])}
function action(i){
 panel.hidden=true;d[6]=0;canvas.focus();pad[i]=1;
 if(window.paused&&i!==8)pad[8]=1;
}
function menu(){
 if(finished)return;
 if(d[0]){
  screen(cpu?'CPU対戦':solo?'武器練習':'対戦中',cpu?score()+'　3機先取':solo?'武器に近づいて「交換」。強化は自動取得。':'退出すると相手との接続が切れます。',[['戻る',()=>{panel.hidden=true;d[6]=0;canvas.focus();if(window.paused)pad[8]=1}],[window.muted?'音ON':'消音',()=>action(11)]]);
  $('cancel').textContent='退出';return;
 }
 close();$('cancel').textContent='閉じる';
 screen('対戦メニュー','CPU対戦は3機先取。視界内で自動攻撃。\n通信対戦は親機と参加を選び、QRを交換します。\n接続先の確認にCloudflare STUNを使います。\nQRは対戦相手だけに見せてください。',[['CPU対戦',startCPU],['親機になる',()=>start(true)],['参加する',()=>start(false)],['武器練習',()=>{host=true;solo=true;begin()}],['マップ切替',()=>action(9)],['リセット',()=>action(10)],[window.muted?'音ON':'消音',()=>action(11)]]);
}
$('cancel').onclick=()=>{close();if(window.paused)pad[8]=1};$('battle').onclick=menu;
addEventListener('keydown',e=>{if(!e.repeat&&e.code==='KeyP'&&panel.hidden)menu()});
addEventListener('pagehide',close);
function showQR(desc){
 const lines=desc.sdp.trim().split(/\r?\n/);
 const get=k=>lines.find(l=>l.startsWith(k))?.slice(k.length);
 const fp=get('a=fingerprint:sha-256 ');
 const candidates=lines.filter(l=>l.startsWith('a=candidate:')).map(l=>l.split(' ')).filter(a=>a[2].toLowerCase()==='udp'&&a[1]==='1');
 if(!fp||!candidates.length)throw Error(advice);
 const fields=[get('a=ice-ufrag:'),get('a=ice-pwd:'),btoa(String.fromCharCode(...fp.split(':').map(v=>parseInt(v,16)))),get('a=mid:'),get('a=setup:'),get('a=sctp-port:')||'5000',...candidates.map(a=>[a[4],a[5],a[7]==='srflx'?1:0].join(','))];
 const raw=fflate.deflateSync(fflate.strToU8(fields.join('|')));
 const text=(desc.type==='offer'?'MV5O':'MV5A')+btoa(String.fromCharCode(...raw));
 const qr=qrcode(0,'M');qr.addData(text);qr.make();code.dataset.modules=qr.getModuleCount();
 code.title='タップで拡大';code.onclick=()=>code.classList.toggle('large');code.innerHTML=qr.createSvgTag({cellSize:4,margin:16,scalable:true});
}
async function scan(fn){
 const id=epoch;
 screen(host?'② 返信を読み取る':'① 親機を読み取る','相手のQR全体をカメラに映してください。');
 const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:960}},audio:false});
 if(id!==epoch){media.getTracks().forEach(t=>t.stop());return}
 stream=media;video.hidden=false;video.srcObject=media;await video.play();
 const c=document.createElement('canvas'),ctx=c.getContext('2d',{willReadFrequently:true});
 function tick(){
  if(stream!==media)return;
  if(video.videoWidth&&video.readyState>=2){
   c.width=Math.min(1100,video.videoWidth);c.height=Math.round(c.width*video.videoHeight/video.videoWidth);
   ctx.drawImage(video,0,0,c.width,c.height);
   const hit=jsQR(ctx.getImageData(0,0,c.width,c.height).data,c.width,c.height,{inversionAttempts:'dontInvert'});
   if(hit?.data.startsWith(host?'MV5A':'MV5O')){
    stopCamera();run(()=>fn(hit.data));return;
   }
   if(hit)$('message').textContent='相手の対戦用QRを映してください。';
  }
  setTimeout(tick,160);
 }
 tick();
}
function read(text){
 const bytes=Uint8Array.from(atob(text.slice(4)),x=>x.charCodeAt(0));
 const fields=fflate.strFromU8(fflate.inflateSync(bytes,{out:new Uint8Array(4096)})).split('|');
 const [u,p,fp,mid,role,port,...routes]=fields;
 if(![u,p,mid].every(v=>/^[A-Za-z0-9+\/_-]{1,256}$/.test(v))||!['active','passive','actpass'].includes(role)||!/^\d{1,5}$/.test(port)||atob(fp).length!==32||!routes.length)throw Error('QRの形式が違います');
 const fingerprint=Array.from(atob(fp),x=>x.charCodeAt(0).toString(16).padStart(2,'0')).join(':').toUpperCase();
 const ice=routes.map((v,i)=>{
  const [ip,num,type]=v.split(',');
  if(!/^[a-zA-Z0-9.:-]{1,100}$/.test(ip)||!/^\d{1,5}$/.test(num)||+num>65535)throw Error('QRの形式が違います');
  return 'a=candidate:'+(i+1)+' 1 UDP '+((+type?1694498815:2122260223)-i)+' '+ip+' '+num+' typ '+(+type?'srflx raddr 0.0.0.0 rport 0':'host');
 });
 const sdp=['v=0','o=- 123456 2 IN IP4 127.0.0.1','s=-','t=0 0','a=group:BUNDLE '+mid,'m=application 9 UDP/DTLS/SCTP webrtc-datachannel','c=IN IP4 0.0.0.0',...ice,'a=ice-ufrag:'+u,'a=ice-pwd:'+p,'a=fingerprint:sha-256 '+fingerprint,'a=setup:'+role,'a=mid:'+mid,'a=sctp-port:'+port,'a=max-message-size:65536','a=end-of-candidates',''].join('\r\n');
 if(!sdp.startsWith('v=0')||sdp.length>=16384||!/^m=application /m.test(sdp)||/^m=(?!application )/m.test(sdp))throw Error('QRが正しくありません。');
 return {type:host?'answer':'offer',sdp};
}
const advice='携帯回線の制限で直接接続できないことがあります。同じWi-Fiで再度お試しください。';
function waitConnect(){timeout=setTimeout(()=>fail(advice),26000)}
async function start(isHost){
 host=isHost;
 const peer=pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.cloudflare.com:3478'}]});
 peer.onconnectionstatechange=()=>{if(pc===peer&&peer.connectionState==='failed')fail(advice)};
 if(host){bind(peer.createDataChannel('range'));await make(peer)}
 else{
  peer.ondatachannel=e=>{if(peer===pc&&!ch)bind(e.channel)};
  await scan(async text=>{await peer.setRemoteDescription(read(text));if(pc===peer)await make(peer)});
 }
}
async function make(peer){
 screen('QRを準備中','通信経路を確認しています…');
 await peer.setLocalDescription(host?await peer.createOffer():await peer.createAnswer());
 if(peer.iceGatheringState!=='complete')await new Promise(done=>{
  peer.onicegatheringstatechange=()=>{if(peer.iceGatheringState==='complete')done()};setTimeout(done,6000);
 });
 if(pc!==peer)return;
 if(!peer.localDescription.sdp.includes('a=candidate:'))throw Error(advice);
 if(host)screen('① 親機のQR','QRをタップで拡大・縮小。読み取り後、返信QRを読みます。',[['返信QRを読む',()=>scan(async text=>{
  screen('接続中','相手と直接接続しています…');waitConnect();await peer.setRemoteDescription(read(text));
 })]]);
 else {timeout=setTimeout(()=>fail(advice),90000);screen('② 返信QR','親機にこのQRを読み取ってもらってください。\nつながると自動で開始します。');}
 showQR(peer.localDescription);
}
// Arena coordinates are relative to the centre of the harbour.
const platforms=[],drops=[],events=[],shots=[];
const add=(x,z,w,l,h,depth=h)=>platforms.push([x,h-depth/2,z,w,depth,l]);
for(const i of [-1,1])for(const j of [-1,1]){
 add(i*18,j*17,11,12,4);
 add(i*31,j*25,12,13,8);
 add(i*46,j*32,16,15,13);
 add(i*57,j*13,12,9,6);
 add(i*19,j*49,15,12,6);
 add(i*47,j*51,11,11,8);
}
for(const s of [-1,1]){
 add(0,s*17,25,6,5,1);
 add(s*46,0,7,32,11,1);
 add(s*33,s*49,16,6,9,1);
}
const cores=[];
for(const i of [-1,1])for(const j of [-1,1]){
 add(78*i,23*j,12,22,12);
 add(99*i,44*j,21,13,17);
 add(123*i,24*j,13,14,7);
 add(83*i,71*j,28,12,8);
 add(48*i,85*j,15,27,15);
 add(19*i,106*j,22,13,11);
 add(111*i,103*j,17,21,13);
 add(68*i,112*j,12,9,5);
 add(115*i,72*j,14,23,10);
 add(14*i,74*j,10,16,6);
 add(98*i,84*j,18,7,12,1);
 for(const [type,x,h,z] of [[0,90,0,23],[1,102,0,56],[2,129,0,41],[3,98,0,95],[0,69,0,102],[2,31,0,91],[1,54,0,110],[3,34,0,38],[0,61,0,44],[1,76,0,56],[2,30,0,11],[3,46,13,32]]){
   cores.push([type,x*i,h,z*j]);
 }
}
for(const s of [-1,1])cores.push([0,s*62,0,0],[2,s*109,0,0],[3,0,0,s*89],[1,0,0,s*57]);
const timers=cores.map(()=>0),names=['攻撃','射程','弾速','HP'];
const maxHP=p=>100+25*p.up[3];
const reach=p=>[59,82,11][p.w]*(1+.15*p.up[1]);
const visible=p=>!!p.seen&&time-p.sightAt<.24;
const weapons=['マシンガン','バズーカ','ビームソード'];
let players,time,previous,hudKey,prevHP;
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const delta=(a,b)=>a.map((x,i)=>x-b[i]);
const plus=(a,b,k=1)=>a.map((x,i)=>x+b[i]*k);
const length=v=>Math.hypot(...v);
const centre=p=>plus(p.pos,[0,2.25,0]);
function fighter(i){
 return {pos:[i?72:-72,0,0],yaw:i?270:90,life:1,hp:100,kills:0,w:0,immune:1.6,dead:0,cool:0,vel:[0,0,0],up:[0,0,0,0],pick:0,seen:false,sightAt:-1};
}
function begin(){
 clearTimeout(timeout);stopCamera();panel.hidden=true;code.replaceChildren();canvas.focus();pad.fill(0,1);
 document.body.classList.add('dueling');$('cancel').textContent='退出';$('meters').hidden=false;
 feedback.reset();
 time=0;previous=lastRx=performance.now();lastTx=0;hudKey='';prevHP=100;
 players=[fighter(0),fighter(1)];shots.length=events.length=drops.length=0;
 if(cpu)players[0].life=(d[1]||0)+1;
 for(const s of [-1,1])drops.push([1,s*53,0,0],[2,s*67,0,12*s]);
 if(solo&&!cpu)players[1].pos=[8,0,0];
 timers.fill(0);d[700]=cores.length;cores.flat().forEach((x,i)=>d[701+i]=x);
 lastUp=0;localSight=false;
 d[0]=host?1:2;d[6]=0;d[100]=platforms.length;platforms.flat().forEach((x,i)=>d[101+i]=x);
 sync();
 if(!solo)watch=setInterval(()=>{if(performance.now()-lastRx>15000)fail(advice)},1000);
}
let lastUp=0,localSight=false;
function nearby(p){
 if(p.dead||p.pick>time)return -1;
 return drops.findIndex(([w,x,y,z])=>p.w!==w&&Math.abs(y-p.pos[1])<3&&Math.hypot(x-p.pos[0],z-p.pos[2])<6.5);
}
function swap(p,i){
 if(i<0||nearby(p)!==i)return;
 const old=p.w;p.w=drops[i][0];drops[i][0]=old;p.pick=time+.75;p.cool=time+.18;
}
function requestSwap(){
 if(!d[0]||!panel.hidden||$('swap').hidden)return;
 const i=nearby(players[host?0:1]);if(i<0)return;
 if(host)swap(players[0],i);else send([5,d[1],i,drops[i][0]]);
 canvas.focus();
}
$('swap').onclick=requestSwap;
addEventListener('keydown',e=>{if(!e.repeat&&e.code==='KeyF')requestSwap()});
function sync(){
 const me=players[host?0:1],opp=players[host?1:0];
 if(me.life!==d[1]){
  d[1]=me.life;d[11]=me.pos[0];d[12]=me.pos[2];d[13]=me.yaw;
 }
 [d[2],d[3],d[4]]=opp.pos;d[5]=opp.yaw;
 d[7]=me.w;d[8]=opp.w;d[9]=+(me.dead>0);d[10]=+(opp.dead>0);
 drops.forEach((r,i)=>r.forEach((v,j)=>d[16+i*4+j]=v));
 const dist=length(delta(opp.pos,me.pos));
 const sight=localSight&&!opp.dead&&!me.dead&&obstacle(centre(me),centre(opp))>=1;
 d[14]=+sight;d[15]=+!!opp.seen;
 const pending=nearby(me);
 $('swap').hidden=pending<0||!panel.hidden;
 if(pending>=0)$('swap').textContent=weapons[drops[pending][0]]+' に交換'+(mobile?'':' [F]');
 feedback.update(me,opp,sight,sight&&dist<=reach(me));
 const guide=opp.dead?'撃破':!sight?'LOST':(dist<=reach(me)?'LOCK ':'射程外 ')+Math.round(dist)+'m';
 const info=me.dead>0?'再出撃 '+Math.ceil(me.dead):weapons[me.w]+(me.immune>0?'　保護中':'');
 const key=[guide,info,me.hp,sight?opp.hp:0,me.kills,opp.kills,...me.up].join('|');
 if(hudKey!==key){
  hudKey=key;
  $('goal').textContent=cpu?'CPU '+opp.kills+'/3　'+info:info;
  $('ownHP').style.width=100*me.hp/maxHP(me)+'%';$('foeHP').style.width=(sight?100*opp.hp/maxHP(opp):0)+'%';
  $('ownName').textContent='HP '+me.hp+'/'+maxHP(me)+'　撃破 '+me.kills;
  $('foeName').textContent=(sight?'敵 '+opp.hp+'  ':'')+guide;
  const total=me.up.reduce((a,b)=>a+b,0);
  for(let i=0;i<4;i++){
   const el=$('stat'+i);
   if(total>lastUp&&el.dataset.lv!==String(me.up[i]))el.animate([{transform:'scale(1.5)',color:'white'},{transform:'scale(1)'}],{duration:650});
   el.dataset.lv=me.up[i];el.textContent=names[i]+' +'+me.up[i];
  }
  lastUp=total;
  if(me.hp<prevHP)$('damage').animate([{opacity:.7},{opacity:0}],{duration:250});
  prevHP=me.hp;
 }
}
function send(v){
 if(ch?.readyState==='open'&&ch.bufferedAmount<65536)ch.send(JSON.stringify(v));
}
function event(a){if(events.length<96)events.push(a);if(!solo)send(a)}
window.combatPop=()=>{
 const e=events.shift();if(!e)return 0;
 for(let i=1;i<e.length;i++)d[49+i]=e[i];
 if(!host)d[57]=1-d[57];
 if(e[0]===1&&d[57]===0)feedback.fire();
 return e[0];
};
function packet(){
 const fields=p=>[...p.pos,p.yaw,p.life,p.w,p.hp,p.kills,p.dead,p.immune,...p.up,+visible(p)];
 return [3,...fields(players[0]),...fields(players[1]),...drops.flat(),...timers.map(t=>+(t<=time))];
}
function bind(channel){
 ch=channel;
 channel.onclose=()=>{if(channel===ch)fail('相手との通信が切れました。')};
 channel.onopen=()=>{if(ch===channel)begin()};
 channel.onmessage=e=>{
  if(ch!==channel||typeof e.data!=='string'||e.data.length>1800)return;
  let v;try{v=JSON.parse(e.data)}catch{return}
  if(!Array.isArray(v)||!v.every(n=>Number.isFinite(n)&&Math.abs(n)<1e7))return;
  lastRx=performance.now();
  if(host){
   if(v.length===7&&v[0]===4&&v[1]===players[1].life)move(players[1],...v.slice(2));
   if(v.length===4&&v[0]===5&&v[1]===players[1].life&&drops[v[2]]?.[0]===v[3])swap(players[1],v[2]);
  }else if(v[0]===3&&v.length===47+cores.length){
   for(let i=0;i<2;i++){
    const k=1+i*15,p=players[i];
    p.pos=v.slice(k,k+3);
    [p.yaw,p.life,p.w,p.hp,p.kills,p.dead,p.immune]=v.slice(k+3,k+10);
    p.w=clamp(p.w|0,0,2);p.up=v.slice(k+10,k+14);p.seen=!!v[k+14];
   }
   for(let i=0;i<4;i++)drops[i]=v.slice(31+i*4,35+i*4);
   cores.forEach((_,i)=>d[1100+i]=v[47+i]);
   sync();
  }else if((v[0]===1||v[0]===2)&&v.length===10&&[0,1].includes(v[8])&&events.length<96)events.push(v);
 };
}
function move(p,x,y,z,yaw,seen){
 if(p.dead>0||Math.abs(x)>140.1||Math.abs(z)>130.1||y<0||y>35)return;
 const pos=[x,y,z],dt=Math.max(.025,time-(p.stamp||0));
 p.vel=delta(pos,p.pos).map((v,i)=>.4*p.vel[i]+.6*clamp(v/dt,-44,44));
 p.seen=!!seen;p.sightAt=time;p.stamp=time;p.pos=pos;p.yaw=yaw%360;
}
function collide(a,b,box){
 let lo=0,hi=1;
 for(let k=0;k<3;k++){
  const v=b[k]-a[k],r=box[k+3]/2,o=box[k]-a[k];
  if(Math.abs(v)<1e-6){if(Math.abs(o)>r)return Infinity;continue}
  const t=o/v,s=r/Math.abs(v);
  lo=Math.max(lo,t-s);hi=Math.min(hi,t+s);if(lo>hi)return Infinity;
 }
 return lo;
}
function obstacle(a,b){
 let f=Infinity;
 for(const box of platforms)f=Math.min(f,collide(a,b,box));
 return f;
}
function pickup(p){
 const [x,y,z]=p.pos;
 for(let i=0;i<cores.length;i++){
  const [type,u,h,v]=cores[i];
  if(timers[i]>time||Math.abs(y-h)>3.6||Math.hypot(x-u,z-v)>3.1)continue;
  if(p.up[type]===6&&(type!==3||p.hp===maxHP(p)))continue;
  p.up[type]=Math.min(6,p.up[type]+1);
  if(type===3)p.hp=Math.min(maxHP(p),p.hp+55);
  timers[i]=time+24;
 }
}
function fire(i){
 const p=players[i],o=players[1-i],w=p.w;
 if(p.dead>0||o.dead>0||p.immune>0||o.immune>0||p.cool>time)return;
 const a=centre(p),target=centre(o),dist=length(delta(target,a));
 if(!visible(p)||dist>reach(p)||obstacle(a,target)<1)return;
 const speed=[100,43,235][w]*(1+.22*p.up[2]);
 const lead=plus(target,o.vel,Math.min(w===1?.49:.38,dist/speed)*.84);
 const dir=delta(lead,a),unit=dir.map(n=>n/Math.max(.01,length(dir)));
 const end=plus(a,unit,Math.min(w===1?length(dir):dist+8,reach(p)+1));
 const impact=plus(a,delta(end,a),Math.min(1,obstacle(a,end)));
 const duration=length(delta(impact,a))/speed;
 event([1,w,...a,...impact,i,duration]);
 p.cool=time+[.098,1.95,.49][w]/(w===2?1+.1*p.up[2]:1);
 shots.push({a,b:impact,i,w,power:1+.19*p.up[0],radius:6+.5*p.up[1],duration:Math.max(.02,duration),age:0});
}
function hit(p,n,i){
 if(p.dead>0||p.immune>0)return;
 p.hp=Math.max(0,p.hp-n);
 if(!p.hp){
  p.dead=2.6;players[i].kills++;
  event([2,3,...centre(p),0,0,0,i,0]);
 }
}
let cpu=false,finished=false,decision;
const winScore=3;
function startCPU(){
 host=solo=cpu=true;
 finished=false;
 decision={next:0,lock:null,strafe:1,turn:0,dx:0,dz:0,lift:0};
 begin();
 if(window.paused)pad[8]=1;
}
function score(){
 return '自機 '+players[0].kills+'　–　'+players[1].kills+' CPU';
}
function finishCPU(){
 finished=true;
 const [me,bot]=players;
 const title=me.kills===bot.kills?'引き分け':me.kills>bot.kills?'勝利！':'敗北';
 const id=epoch;
 setTimeout(()=>{
  if(id!==epoch||!finished)return;
  screen(title,score(),[['再戦',startCPU],['メニュー',()=>{close();menu()}]]);
 },1350);
}
// Recompute steering at 8 Hz. Fly above obstacles before crossing their footprint.
const flightBoxes=platforms.map(([x,y,z,w,h,l])=>[x,y,z,w+4,h+4.5,l+4]);
function pilot(dt){
 const [target,bot]=players,b=decision;
 if(bot.dead||target.dead){
  bot.seen=false;b.lock=null;b.next=0;bot.vel.fill(0);return;
 }
 const [x,y,z]=bot.pos;
 const [dx,,dz]=delta(target.pos,bot.pos);
 const range=Math.max(.01,Math.hypot(dx,dz));
 if(time>=b.next){
  b.next=time+.125;
  if(time>=b.turn){b.strafe*=-1;b.turn=time+1.6+Math.random()*1.2}
  const blocked=obstacle(centre(bot),centre(target))<1;
  const forward=blocked||range>39?15:range<22?-8:0;
  const side=b.strafe*(forward>0?3:9);
  b.dx=(forward*dx-side*dz)/range;
  b.dz=(forward*dz+side*dx)/range;
  b.lift=blocked?21:clamp(target.pos[1]+2,0,23);
 }
 const yaw=Math.atan2(dx,dz)*180/Math.PI;
 const diff=(yaw-bot.yaw+540)%360-180;
 bot.yaw=(bot.yaw+clamp(diff,-145*dt,145*dt)+360)%360;
 const nx=clamp(x+b.dx*dt,-136,136),nz=clamp(z+b.dz*dt,-126,126);
 let floor=0;
 for(const [u,h,v,w,height,l] of flightBoxes){
  if(Math.abs(nx-u)<=w/2&&Math.abs(nz-v)<=l/2)floor=Math.max(floor,h+height/2-2.25+.25);
 }
 const ny=y+clamp(Math.max(floor,b.lift)-y,-9*dt,13*dt);
 const pos=y<floor?[x,ny,z]:[nx,ny,nz];
 bot.vel=delta(pos,bot.pos).map(n=>n/Math.max(.001,dt));
 bot.pos=pos;
 bot.seen=Math.abs(diff)<16&&obstacle(centre(bot),centre(target))>=1;
 bot.sightAt=time;
 if(!bot.seen||range>reach(bot)||target.immune>0)b.lock=null;
 else if(b.lock===null)b.lock=time+.55;
}
function advance(dt){
 time+=dt;
 if(cpu)pilot(dt);
 for(let i=0;i<2;i++){
  const p=players[i];
  if(p.dead>0){
   p.dead=Math.max(0,p.dead-dt);
   if(!p.dead){
    const x=players[1-i].pos[0]>=0?-95:95;
    p.up=p.up.map(n=>Math.ceil(n*.5));
    p.pos=[x,0,0];p.yaw=x<0?90:270;p.hp=maxHP(p);p.life++;p.immune=2;p.vel=[0,0,0];p.seen=false;
   }
   continue;
  }
  p.immune=Math.max(0,p.immune-dt);pickup(p);
  if(!solo||!i||(cpu&&decision.lock!==null&&time>=decision.lock&&(time-decision.lock)%1.55<.64))fire(i);
 }
 cores.forEach((_,i)=>d[1100+i]=+(timers[i]<=time));
 for(let j=shots.length-1;j>=0;j--){
  const s=shots[j],o=players[1-s.i],q=delta(s.b,s.a);
  const from=plus(s.a,q,s.age/s.duration);
  s.age=Math.min(s.duration,s.age+dt);
  const to=plus(s.a,q,s.age/s.duration);
  const f=collide(from,to,[...centre(o),3.8,4.7,3.8]);
  if(f===Infinity&&s.age<s.duration)continue;
  const at=f===Infinity?to:plus(from,delta(to,from),f);
  if(f!==Infinity||s.w===1||obstacle(from,s.b)<=1)event([2,s.w,...at,0,0,0,s.i,0]);
  if(f!==Infinity)hit(o,Math.round([5,62,92][s.w]*s.power),s.i);
  else if(s.w===1){
   const dist=length(delta(at,centre(o)));
   if(dist<s.radius&&obstacle(plus(at,q,-.005),centre(o))>=1)hit(o,Math.ceil(38*s.power*(1-dist/s.radius)),s.i);
  }
  shots.splice(j,1);
 }
}
window.duelPose=(x,y,z,a,seen)=>{
 if(!d[0]||finished)return;
 if(cpu&&(!panel.hidden||window.paused)){previous=performance.now();return;}
 localSight=!!seen&&panel.hidden;
 const now=performance.now();
 if(host){
  if(now-lastTx>=35)move(players[0],x,y,z,a,localSight);
  advance(clamp((now-previous)/1000,0,.1));previous=now;sync();
  if(cpu&&players.some(p=>p.kills>=winScore))finishCPU();
 }
 if(now-lastTx<35)return;
 lastTx=now;
 if(!solo)send(host?packet():[4,d[1],x,y,z,a%360,+localSight]);
};
})();


