import {clamp} from './sim.js'
export function controls(canvas,touch,prefs,onPause){
  const keys=new Set(),trigger=new Set()
  let slot=0,armed=0,fly=false,zoom=1,map=false,crouch=0,horiz=0,vert=0,enabled=false,drag=false,pending=false
  let yaw=-.11,pitch=-.035,swayX=0,swayY=0
  function look(dx,dy){
    const scale=zoom*.00205*prefs.sensitivity*(keys.has('aim')?.56:1)*(touch?1.82:1)
    yaw-=clamp(dx,-350,350)*scale;pitch=clamp(pitch-dy*scale,-1.39,1.39)
    swayX=clamp(swayX+dx*.023,-1,1);swayY=clamp(swayY+dy*.023,-1,1)
  }
  function clear(){keys.clear();trigger.clear();horiz=vert=0;drag=false}
  function press(k){
    if(k==='KeyM')map=!map
    if(k==='KeyC'&&!fly)crouch=1-crouch
    if(/^Digit[1-4]$/.test(k))slot=+k.slice(-1)
    if(k==='change')slot=(armed+1)%4+1
    if(k.startsWith('Shift')||k==='Space')crouch=0
    keys.add(k);trigger.add(k)
  }
  function release(k){
    if(enabled&&k==='KeyG'&&keys.has(k))trigger.add('throw')
    keys.delete(k)
  }
  async function lock(){
    if(document.pointerLockElement||touch||!enabled||!canvas.requestPointerLock||pending)return
    pending=true
    try{await canvas.requestPointerLock()}catch{}finally{pending=false}
  }
  function disable(){
    enabled=false;clear()
    if(document.pointerLockElement)document.exitPointerLock()
  }
  document.addEventListener('pointerlockchange',()=>{
    const locked=document.pointerLockElement===canvas
    document.body.classList.toggle('lock',locked)
    if(!locked&&enabled)onPause()
    if(locked&&!enabled)document.exitPointerLock()
  })
  addEventListener('blur',()=>{clear();if(enabled)onPause()})
  addEventListener('keydown',e=>{
    if(!enabled||e.repeat||e.target?.id==='say')return
    if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault()
    press(e.code)
  })
  addEventListener('keyup',e=>release(e.code))
  canvas.addEventListener('wheel',e=>{if(enabled&&!fly&&e.deltaY){e.preventDefault();slot=(armed+(e.deltaY>0?1:3))%4+1}},{passive:false})
  canvas.addEventListener('contextmenu',e=>e.preventDefault())
  canvas.addEventListener('mousedown',e=>{
    if(!enabled||touch)return
    if(!document.pointerLockElement){lock();drag=true}
    if(e.button===0)press('fire')
    if(e.button===2)press('aim')
  })
  addEventListener('mouseup',e=>{drag=false;keys.delete(e.button===2?'aim':'fire')})
  addEventListener('mousemove',e=>{
    if(enabled&&(document.pointerLockElement===canvas||drag))look(e.movementX,e.movementY)
  })
  let pointer,last
  canvas.addEventListener('pointerdown',e=>{
    if(!touch||!enabled)return
    canvas.setPointerCapture(e.pointerId);pointer=e.pointerId;last=e
  })
  canvas.addEventListener('pointermove',e=>{
    if(!touch||!enabled||pointer!==e.pointerId||!last)return
    look(e.clientX-last.clientX,e.clientY-last.clientY);last=e
  })
  canvas.addEventListener('pointerup',()=>{last=null})
  const stick=document.getElementById('stick')
  function joy(e){
    const r=stick.getBoundingClientRect()
    const dx=e.clientX-r.left-r.width/2,dy=e.clientY-r.top-r.height/2
    const m=Math.max(38,Math.hypot(dx,dy))
    horiz=dx/m;vert=dy/m
    stick.firstElementChild.style.transform='translate('+horiz*37+'px,'+vert*37+'px)'
  }
  stick.onpointerdown=e=>{stick.setPointerCapture(e.pointerId);joy(e)}
  stick.onpointermove=e=>{if(stick.hasPointerCapture(e.pointerId))joy(e)}
  stick.onlostpointercapture=()=>{horiz=vert=0;stick.firstElementChild.style.transform=''}
  for(const button of document.querySelectorAll('[data-key]')){
    const k=button.dataset.key
    button.onpointerdown=e=>{
      e.preventDefault();button.setPointerCapture(e.pointerId)
      if(k==='aim'&&keys.has(k))keys.delete(k);else press(k)
    }
    button.onlostpointercapture=()=>{if(k!=='aim')release(k)}
    button.oncontextmenu=e=>e.preventDefault()
  }
  const held=k=>+keys.has(k)
  function read(dt){
    const pick=slot;slot=0
    if(document.activeElement?.id==='say'){clear();return {mx:0,mz:0,yaw,pitch}}
    const once=k=>trigger.delete(k)
    if(!enabled)return {mx:0,mz:0,yaw,pitch}
    yaw+=dt*1.85*(held('ArrowLeft')-held('ArrowRight'))
    pitch=clamp(pitch+dt*1.4*(held('ArrowUp')-held('ArrowDown')),-1.39,1.39)
    swayX*=Math.exp(-dt*12);swayY*=Math.exp(-dt*12)
    const tap=once('fire')
    return {tap,map,slot:pick,lift:held('Space')-held('KeyC'),next:once("KeyN"),crouch,throwing:once('throw'),arc:held('KeyG'),toggle:once('KeyV'),ping:once('KeyQ'),mx:horiz+held('KeyD')-held('KeyA'),mz:vert+held('KeyS')-held('KeyW'),yaw,pitch,
      aim:held('aim'),fire:!held('KeyG')&&(tap||held('fire')),run:held('ShiftLeft')||held('ShiftRight')||Math.hypot(horiz,vert)>.9,
      jump:once('Space'),use:once('KeyE'),heal:once('KeyH'),reload:once('KeyR'),swayX,swayY}
  }
  return {read,disable,clear,stand(){crouch=0},equip(i,helicopter,scope){armed=i;fly=helicopter;zoom=scope?.29:1;if(fly)crouch=0},enable(){enabled=true;lock()},face(y,a=-.055){yaw=y;pitch=a},reset(){clear();slot=0;map=false;crouch=0;yaw=-.11;pitch=-.035},recoil(aim,kick=1){pitch=Math.min(1.38,pitch+(aim?.0025:.005)*kick);yaw+=(Math.random()-.5)*.004}}
}