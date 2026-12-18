'use strict';
window.duelState=[0,0,0,0,0,0,0];
(()=>{
const d=duelState, panel=$('pair'),video=panel.querySelector('video'),code=$('code');
let countdown,pc,ch,host=false,stream,epoch=0,timeout,watch,score=[0,0],mine,other,lastRx,lastTx,ready,finish=false;
function stopCamera(){
 if(stream)stream.getTracks().forEach(t=>t.stop());
 stream=null; video.srcObject=null;video.hidden=true;
}
function screen(title,msg,buttons=[]){
 stopCamera();code.replaceChildren();panel.hidden=false;d[6]=1;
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
 epoch++;clearTimeout(countdown);clearTimeout(timeout);clearInterval(watch);stopCamera();
 const old=pc;pc=null;ch=null;old?.close();d.fill(0);last='';finish=false;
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
  screen('対戦中','退出すると相手との接続が切れます。',[['戻る',()=>{panel.hidden=true;d[6]=0;canvas.focus();if(window.paused)pad[8]=1}],[window.muted?'音ON':'消音',()=>action(11)]]);
  $('cancel').textContent='退出';return;
 }
 close();$('cancel').textContent='閉じる';
 screen('QRで対戦','体当たり・踏みつけで先に3点！\n片方が親機、もう片方が参加を選びます。\n接続先の確認にCloudflare STUNを使います。\nQRは対戦相手だけに見せてください。',[['親機になる',()=>start(true)],['参加する',()=>start(false)],['マップ切替',()=>action(9)],['リセット',()=>action(10)],[window.muted?'音ON':'消音',()=>action(11)]]);
}
$('cancel').onclick=()=>{close();if(window.paused)pad[8]=1};$('battle').onclick=menu;
addEventListener('keydown',e=>{if(!e.repeat&&e.code==='KeyP'&&panel.hidden)menu()});
addEventListener('pagehide',close);
function showQR(desc){
 const raw=fflate.deflateSync(fflate.strToU8(desc.sdp));
 const text=(desc.type==='offer'?'MV3O':'MV3A')+btoa(String.fromCharCode(...raw));
 const qr=qrcode(0,'M');qr.addData(text);qr.make();
 code.innerHTML=qr.createSvgTag({cellSize:4,margin:16,scalable:true});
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
   if(hit?.data.startsWith(host?'MV3A':'MV3O')){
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
 const sdp=fflate.strFromU8(fflate.inflateSync(bytes,{out:new Uint8Array(16384)}));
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
 if(host)screen('① 親機のQR','相手が読み取ったら、下のボタンを押します。',[['返信QRを読む',()=>scan(async text=>{
  screen('接続中','相手と直接接続しています…');waitConnect();await peer.setRemoteDescription(read(text));
 })]]);
 else {timeout=setTimeout(()=>fail(advice),90000);screen('② 返信QR','親機にこのQRを読み取ってもらってください。\nつながると自動で開始します。');}
 showQR(peer.localDescription);
}
function label(){
 const a=score[host?0:1],b=score[host?1:0];
 $('goal').textContent='自分 '+a+'  −  '+b+' 相手　'+(a>=3?'勝利！':b>=3?'敗北':'体当たりで3点先取');
}
function resetRound(id){
 d[1]=id;d[2]=host?10:-10;d[3]=0;d[4]=-26;d[5]=host?270:90;
 mine=other=null;ready=performance.now()+1450;label();
 if(Math.max(...score)<3){
  d[6]=1;pad.fill(0,1);
  $('goal').textContent+='　READY';
  clearTimeout(countdown);
  countdown=setTimeout(()=>{if(panel.hidden)d[6]=0;label()},1200);
 }
 if(Math.max(...score)>=3){
  finish=true;clearInterval(watch);
  screen(score[host?0:1]===3?'勝利！':'敗北',score[host?0:1]+'  −  '+score[host?1:0]+'　対戦終了');
  $('cancel').textContent='ひとりに戻る';
 }
}
function bind(channel){
 ch=channel;
 channel.onclose=()=>{if(channel===ch&&!finish)fail('相手との通信が切れました。')};
 channel.onopen=()=>{
  if(ch!==channel)return;
  clearTimeout(timeout);stopCamera();panel.hidden=true;code.replaceChildren();canvas.focus();pad.fill(0,1);
  document.body.classList.add('dueling');$('cancel').textContent='退出';
  score=[0,0];d[0]=host?1:2;d[6]=0;lastTx=0;lastRx=performance.now();resetRound(1);
  watch=setInterval(()=>{if(performance.now()-lastRx>12000)fail(advice)},1000);
 };
 channel.onmessage=e=>{
  if(ch!==channel||finish||typeof e.data!=='string'||e.data.length>180)return;
  let v;try{v=JSON.parse(e.data)}catch{return}
  if(!Array.isArray(v)||!v.every(Number.isFinite))return;
  const [id,x,y,z,a]=v;
  if(!host&&v.length===3&&id===d[1]+1&&[x,y].every(n=>Number.isInteger(n)&&n>=0&&n<=3)){
   score=[x,y];resetRound(id);return;
  }
  if(v.length!==5||id!==d[1]||Math.abs(x)>14.1||y<0||y>35||z< -35.1||z> -16.9)return;
  lastRx=performance.now();d[2]=x;d[3]=y;d[4]=z;d[5]=a;
  other=track(other,x,y,z);check();
 };
}
function track(prev,x,y,z){
 const t=performance.now(),dt=prev?Math.max(.018,(t-prev.t)/1000):1;
 return {x,y,z,t,vx:prev?(x-prev.x)/dt:0,vz:prev?(z-prev.z)/dt:0};
}
function check(){
 if(!host||!mine||!other||performance.now()<ready||finish)return;
 const x=other.x-mine.x,z=other.z-mine.z,h=mine.y-other.y,r=Math.hypot(x,z);
 if(r>3.5||Math.abs(h)>4.1)return;
 const a=(mine.vx*x+mine.vz*z)/Math.max(.1,r),b=-(other.vx*x+other.vz*z)/Math.max(.1,r);
 if(Math.abs(h)<1.6&&Math.max(a,b)<4)return;
 if(Math.abs(h)<1.6&&Math.abs(a-b)<2){ch.send(JSON.stringify([d[1]+1,...score]));resetRound(d[1]+1);return}
 score[Math.abs(h)>=1.6?(h>0?0:1):(a>b?0:1)]++;
 ch.send(JSON.stringify([d[1]+1,...score]));resetRound(d[1]+1);
}
window.duelPose=(x,y,z,a)=>{
 const now=performance.now();
 if(!ch||ch.readyState!=='open'||finish||now-lastTx<40||ch.bufferedAmount>4096)return;
 lastTx=now;mine=track(mine,x,y,z);ch.send(JSON.stringify([d[1],x,y,z,a]));check();
};
})();
