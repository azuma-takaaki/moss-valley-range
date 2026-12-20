'use strict';
// Limit frame callbacks only after Unity has finished loading.
let freezeUntil=0;
function configureFrames(){
 const frame=window.requestAnimationFrame.bind(window);
 const cancel=window.cancelAnimationFrame.bind(window);
 let next=0,id=0,scheduled=false;
 const queue=new Map();
 function tick(t){
  if(t<freezeUntil||t<next-1){frame(tick);return}
  if(mobile)next=t-next>30?t+1000/30:next+1000/30;
  scheduled=false;
  for(const key of [...queue.keys()]){
   const callback=queue.get(key);
   queue.delete(key);
   if(callback)try{callback(t)}catch(error){console.error(error)}
  }
 }
 window.requestAnimationFrame=callback=>{
  queue.set(--id,callback);
  if(!scheduled){scheduled=true;frame(tick)}
  return id;
 };
 window.cancelAnimationFrame=key=>key<0?queue.delete(key):cancel(key);
}
const feedback=(()=>{
 const box=document.createElement('div');
 box.id='combat';
 box.innerHTML='<div id="bearing"></div><div id="aim"></div><div id="flash"></div><div id="hit"></div><div id="result"></div>';
 $('play').append(box);
 let audio,prior,lockAt,shotAt;
 function unlock(){
  if(!window.AudioContext)return;
  audio??=new AudioContext();
  if(audio.state==='suspended')audio.resume().catch(()=>{});
 }
 for(const name of ['pointerdown','keydown'])addEventListener(name,unlock,true);
 function tone(start,end,duration,delay=0,type='sine'){
  if(window.muted||audio?.state!=='running')return;
  const t=audio.currentTime+delay,o=audio.createOscillator(),g=audio.createGain();
  o.type=type;o.frequency.setValueAtTime(start,t);
  o.frequency.exponentialRampToValueAtTime(end,t+duration);
  g.gain.setValueAtTime(.055,t);g.gain.exponentialRampToValueAtTime(.0001,t+duration);
  o.connect(g).connect(audio.destination);o.start(t);o.stop(t+duration);
 }
 function pulse(el,frames,duration){
  el.getAnimations().forEach(a=>a.cancel());
  el.animate(frames,duration);
 }
 function reset(){
  prior=null;lockAt=shotAt=-Infinity;
  box.getAnimations({subtree:true}).forEach(a=>a.cancel());
  $('aim').hidden=true;
 }
 function fire(){
  const now=performance.now();
  if(now-shotAt<85)return;
  shotAt=now;
  pulse($('flash'),[{opacity:.85,transform:'scale(.45)'},{opacity:0,transform:'scale(1.3)'}],105);
  if(!matchMedia("(prefers-reduced-motion: reduce)").matches)pulse(canvas,[{transform:'scale(1.012) translateY(2px)'},{transform:'none'}],95);
 }
 function update(me,opp,sight,inRange){
  const angle=Math.atan2(opp.pos[0]-me.pos[0],opp.pos[2]-me.pos[2])*180/Math.PI-me.yaw;
  const direction=['↑ 前','↗ 右前','→ 右','↘ 右後','↓ 後','↙ 左後','← 左','↖ 左前'][(Math.round(angle/45)+16)%8];
  const label=opp.dead?'敵機撃破':me.dead?'再出撃待ち':'敵機  '+direction;
  if($('bearing').textContent!==label)$('bearing').textContent=label;
  const aim=$('aim');
  aim.hidden=!sight;
  aim.classList.toggle('ready',inRange);
  const text=inRange?'LOCK':'視認';
  if(aim.textContent!==text)aim.textContent=text;
  const now=performance.now();
  if(sight&&!prior?.sight&&now-lockAt>850){
   lockAt=now;
   pulse(aim,[{transform:'scale(1.85)',opacity:0},{transform:'scale(1)',opacity:1}],210);
   tone(870,1100,.09);tone(1200,1500,.12,.09);
  }
  if(prior&&prior.life===opp.life&&prior.hp>opp.hp){
   $('hit').textContent='×  −'+(prior.hp-opp.hp);
   pulse($('hit'),[{opacity:1},{opacity:1,offset:.5},{opacity:0,transform:'translateY(-16px)'}],350);
   tone(2450,680,.09,0,'triangle');
  }
  if(prior&&me.kills>prior.kills){
   if(!matchMedia("(prefers-reduced-motion: reduce)").matches)freezeUntil=now+65;
   $('result').textContent='DESTROYED  /  '+me.kills+' 機撃破';
   pulse($('result'),[{opacity:0,transform:'scale(1.4)'},{opacity:1,transform:'scale(1)',offset:.1},{opacity:1,offset:.75},{opacity:0}],1550);
   pulse($('flash'),[{opacity:1},{opacity:0,transform:'scale(5)'}],370);
   tone(155,32,.58,0,'triangle');tone(530,1060,.36,.11);
  }
  prior={life:opp.life,hp:opp.hp,kills:me.kills,sight};
 }
 return {reset,fire,update};
})();
