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
 const old=pc;pc=null;ch=null;old?.close();d.fill(0);last='';solo=false;$('meters').hidden=true;
 document.body.classList.remove('dueling');$('goal').textContent='';
 panel.hidden=true;pad.fill(0,1);canvas.focus();
}
function fail(s){close();$('cancel').textContent='閉じる';screen('接続できません',s,[['やり直す',menu]])}
function action(i){
 panel.hidden=true;d[6]=0;canvas.focus();pad[i]=1;
 if(window.paused&&i!==8)pad[8]=1;
}
function menu(){
 if(d[0]){
  screen(solo?'武器練習':'対戦中',solo?'武器に触れて交換。相手は自動で復活します。':'退出すると相手との接続が切れます。',[['戻る',()=>{panel.hidden=true;d[6]=0;canvas.focus();if(window.paused)pad[8]=1}],[window.muted?'音ON':'消音',()=>action(11)]]);
  $('cancel').textContent='退出';return;
 }
 close();$('cancel').textContent='閉じる';
 screen('QRで対戦','武器を拾って自動攻撃。HPゼロで再出撃。\n片方が親機、もう片方が参加を選びます。\n接続先の確認にCloudflare STUNを使います。\nQRは対戦相手だけに見せてください。',[['親機になる',()=>start(true)],['参加する',()=>start(false)],['武器練習',()=>{host=true;solo=true;begin()}],['マップ切替',()=>action(9)],['リセット',()=>action(10)],[window.muted?'音ON':'消音',()=>action(11)]]);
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
 const text=(desc.type==='offer'?'MV4O':'MV4A')+btoa(String.fromCharCode(...raw));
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
   if(hit?.data.startsWith(host?'MV4A':'MV4O')){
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
const weapons=['マシンガン','バズーカ','ビームソード'];
let players,time,previous,hudKey,prevHP;
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const delta=(a,b)=>a.map((x,i)=>x-b[i]);
const plus=(a,b,k=1)=>a.map((x,i)=>x+b[i]*k);
const length=v=>Math.hypot(...v);
const centre=p=>plus(p.pos,[0,2.25,0]);
function fighter(i){
 return {pos:[i?30:-30,0,0],yaw:i?270:90,life:1,hp:100,kills:0,w:0,immune:1.6,dead:0,cool:0,vel:[0,0,0],blocked:-1,pick:0};
}
function begin(){
 clearTimeout(timeout);stopCamera();panel.hidden=true;code.replaceChildren();canvas.focus();pad.fill(0,1);
 document.body.classList.add('dueling');$('cancel').textContent='退出';$('meters').hidden=false;
 time=0;previous=lastRx=performance.now();lastTx=0;hudKey='';prevHP=100;
 players=[fighter(0),fighter(1)];shots.length=events.length=drops.length=0;
 for(const s of [-1,1])drops.push([1,s*16,0,0],[2,0,0,s*10],[0,s*18,4,s*17],[1,s*46,13,-s*32]);
 d[0]=host?1:2;d[6]=0;d[100]=platforms.length;platforms.flat().forEach((x,i)=>d[101+i]=x);
 sync();
 if(!solo)watch=setInterval(()=>{if(performance.now()-lastRx>15000)fail(advice)},1000);
}
function sync(){
 const me=players[host?0:1],opp=players[host?1:0];
 if(me.life!==d[1]){
  d[1]=me.life;d[11]=me.pos[0];d[12]=me.pos[2];d[13]=me.yaw;
 }
 [d[2],d[3],d[4]]=opp.pos;d[5]=opp.yaw;
 d[7]=me.w;d[8]=opp.w;d[9]=+(me.dead>0);d[10]=+(opp.dead>0);
 drops.forEach((r,i)=>r.forEach((v,j)=>d[16+i*4+j]=v));
 const dx=opp.pos[0]-me.pos[0],dz=opp.pos[2]-me.pos[2];
 const turn=(Math.atan2(dx,dz)*180/Math.PI-me.yaw+3600+180)%360-180;
 const guide=opp.dead>0?'撃破':(Math.abs(turn)<30?'':turn>0?'▶ ':'◀ ')+Math.round(Math.hypot(dx,dz))+'m';
 const info=me.dead>0?'再出撃 '+Math.ceil(me.dead):weapons[me.w]+(me.immune>0?'　保護中':'');
 const key=[guide,info,me.hp,opp.hp,me.kills,opp.kills].join('|');
 if(hudKey!==key){
  hudKey=key;
  $('goal').textContent=info;
  $('ownHP').style.width=me.hp+'%';$('foeHP').style.width=opp.hp+'%';
  $('ownName').textContent='HP '+me.hp+'　撃破 '+me.kills;
  $('foeName').textContent=(solo?'標的 ':'敵 ')+opp.hp+'  /  '+opp.kills+'　'+guide;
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
 if(!host)d[57]=1-d[57];return e[0];
};
function packet(){
 const fields=p=>[...p.pos,p.yaw,p.life,p.w,p.hp,p.kills,p.dead,p.immune];
 return [3,...fields(players[0]),...fields(players[1]),...drops.flat()];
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
   if(v.length===6&&v[0]===4&&v[1]===players[1].life)move(players[1],...v.slice(2));
  }else if(v[0]===3&&v.length===53){
   for(let i=0;i<2;i++){
    const k=1+i*10,p=players[i];
    p.pos=v.slice(k,k+3);
    [p.yaw,p.life,p.w,p.hp,p.kills,p.dead,p.immune]=v.slice(k+3,k+10);
    p.w=clamp(p.w|0,0,2);
   }
   for(let i=0;i<8;i++)drops[i]=v.slice(21+i*4,25+i*4);
   sync();
  }else if((v[0]===1||v[0]===2)&&v.length===10&&[0,1].includes(v[8])&&events.length<96)events.push(v);
 };
}
function move(p,x,y,z,yaw){
 if(p.dead>0||Math.abs(x)>70.1||Math.abs(z)>65.1||y<0||y>35)return;
 const pos=[x,y,z],dt=Math.max(.025,time-(p.stamp||0));
 p.vel=delta(pos,p.pos).map((v,i)=>.4*p.vel[i]+.6*clamp(v/dt,-44,44));
 p.stamp=time;p.pos=pos;p.yaw=yaw%360;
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
 if(p.blocked>=0&&length(delta(p.pos,drops[p.blocked].slice(1)))>4.5)p.blocked=-1;
 if(p.pick>time)return;
 for(let i=0;i<drops.length;i++){
  const [w,u,h,v]=drops[i];
  if(i===p.blocked||p.w===w||Math.abs(y-h)>2.3||Math.hypot(x-u,z-v)>2.9)continue;
  drops[i]=[p.w,u,h,v];p.w=w;p.blocked=i;p.pick=time+.4;p.cool=time+.12;break;
 }
}
function fire(i){
 const p=players[i],o=players[1-i],w=p.w;
 if(p.dead>0||o.dead>0||p.immune>0||o.immune>0||p.cool>time)return;
 const a=centre(p),target=centre(o),dist=length(delta(target,a));
 if(dist>[56,78,7.6][w]||obstacle(a,target)<1)return;
 const speed=[102,29,140][w];
 const lead=plus(target,o.vel,Math.min(.38,dist/speed)*.84);
 const dir=delta(lead,a),unit=dir.map(n=>n/Math.max(.01,length(dir)));
 const end=plus(a,unit,Math.min(dist+(w===1?5:10),[63,83,8][w]));
 const impact=plus(a,delta(end,a),Math.min(1,obstacle(a,end)));
 const duration=length(delta(impact,a))/speed;
 event([1,w,...a,...impact,i,duration]);
 p.cool=time+[.105,1.72,.54][w];
 shots.push({a,b:impact,i,w,duration:Math.max(.02,duration),age:0});
}
function hit(p,n,i){
 if(p.dead>0||p.immune>0)return;
 p.hp=Math.max(0,p.hp-n);
 if(!p.hp){
  p.dead=2.6;players[i].kills++;
  event([2,3,...centre(p),0,0,0,i,0]);
 }
}
function advance(dt){
 time+=dt;
 for(let i=0;i<2;i++){
  const p=players[i];
  if(p.dead>0){
   p.dead=Math.max(0,p.dead-dt);
   if(!p.dead){
    const x=players[1-i].pos[0]>=0?-53:53;
    p.pos=[x,0,0];p.yaw=x<0?90:270;p.hp=100;p.life++;p.immune=2;p.vel=[0,0,0];p.blocked=-1;
   }
   continue;
  }
  p.immune=Math.max(0,p.immune-dt);pickup(p);
  if(!solo||!i)fire(i);
 }
 for(let j=shots.length-1;j>=0;j--){
  const s=shots[j],o=players[1-s.i],q=delta(s.b,s.a);
  const from=plus(s.a,q,s.age/s.duration);
  s.age=Math.min(s.duration,s.age+dt);
  const to=plus(s.a,q,s.age/s.duration);
  const f=collide(from,to,[...centre(o),3.8,4.7,3.8]);
  if(f===Infinity&&s.age<s.duration)continue;
  const at=f===Infinity?to:plus(from,delta(to,from),f);
  if(f!==Infinity||s.w===1||obstacle(from,s.b)<=1)event([2,s.w,...at,0,0,0,s.i,0]);
  if(f!==Infinity)hit(o,[5,64,82][s.w],s.i);
  else if(s.w===1){
   const dist=length(delta(at,centre(o)));
   if(dist<8&&obstacle(plus(at,q,-.005),centre(o))>=1)hit(o,Math.ceil(44*(1-dist/8)),s.i);
  }
  shots.splice(j,1);
 }
}
window.duelPose=(x,y,z,a)=>{
 if(!d[0])return;
 const now=performance.now();
 if(host){
  if(now-lastTx>=35)move(players[0],x,y,z,a);
  advance(clamp((now-previous)/1000,0,.1));previous=now;sync();
 }
 if(now-lastTx<35)return;
 lastTx=now;
 if(!solo)send(host?packet():[4,d[1],x,y,z,a%360]);
};
})();
