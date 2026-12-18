import {radios,crates,beach,clamp,dist,nearAction} from './sim.js'
import {Vector3} from 'three'
const $=id=>document.getElementById(id)
const pt=new Vector3()
const marks='ABC'
const teal='#67ffce', orange='#ff893b'
export function createHUD(height){
  const ctx=$('radar').getContext('2d')
  const map=document.createElement('canvas')
  map.width=map.height=360
  const m=map.getContext('2d')
  for(let j=0;j<360;j++)for(let i=0;i<360;i++){
    let h=height((i-180)/2,(j-180)/2)
    m.fillStyle=h<0?'#155360':h<1.6?'#817d5d':h<3?'#49654e':h>9?'#162f2b':'#284b38'
    m.fillRect(i,j,1,1)
  }
  m.strokeStyle='#d7fcf31a'
  for(let x=0;x<360;x+=20){
    m.beginPath();m.moveTo(x,0);m.lineTo(x,360);m.moveTo(0,x);m.lineTo(360,x);m.stroke()
  }
  let warn=0,damage=0,confirm=0,start=0,lastMap=-1,bearing=0
  const pins=Array.from({length:6},(_,i)=>{
    const div=document.createElement('div')
    div.className='poi'+(i>=4?' friend':'')
    div.innerHTML='<i><b>'+('ABCH◆!'[i])+'</b></i><span></span>'
    $('waypoints').append(div)
    return div
  })
  function radar(s,p,mate){
    ctx.clearRect(0,0,320,320)
    ctx.save();ctx.translate(160,160)
    const circle=(x,z,r,color)=>{
      ctx.beginPath();ctx.arc(x,z,r,0,Math.PI*2)
      ctx.fillStyle=color;ctx.fill()
    }
    circle(0,0,153,'#011b20bf')
    ctx.clip()
    ctx.save()
    ctx.rotate(p.yaw)
    ctx.globalAlpha=.82
    ctx.drawImage(map,-360-p.x*4,-360-p.z*4,720,720)
    ctx.globalAlpha=1
    function dot(a,r,col,text=''){
      let x=(a.x-p.x)*4,z=(a.z-p.z)*4,d=Math.max(1,Math.hypot(x,z)/132)
      x/=d;z/=d
      ctx.save();ctx.translate(x,z);ctx.rotate(-p.yaw)
      circle(0,0,r+2,'#051818');circle(0,0,r,col)
      if(text){
        ctx.textAlign='center';ctx.fillStyle='#061415';ctx.font='bold 20px Arial'
        ctx.fillText(text,0,7)
      }
      ctx.restore()
    }
    if(s.rescue<0)radios.forEach((a,i)=>{if(!s.active[i])dot(a,15,orange,marks[i])})
    else dot(beach,16,teal,'H')
    crates.forEach((a,i)=>{if(!s.taken[i]&&dist(a,p)<28)dot(a,8,'#ffda8d')})
    s.bots.forEach(b=>{if(b.hp&&b.alert&&dist(b,p)<25)dot(b,7,'#ff5248')})
    if(s.ping)dot(s.ping,12,'#7edcff','!')
    if(mate)dot(mate,11,teal,mate.hp?'':'+')
    ctx.restore()
    ctx.strokeStyle='#edffff91';ctx.lineWidth=3
    ctx.beginPath();ctx.arc(0,0,152,0,Math.PI*2);ctx.stroke()
    ctx.fillStyle='#b5f4ff29';ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,116,-2.23,-.91);ctx.fill()
    ctx.beginPath();ctx.moveTo(0,-18);ctx.lineTo(13,12);ctx.lineTo(0,7);ctx.lineTo(-13,12);ctx.closePath()
    ctx.fillStyle='#fff';ctx.strokeStyle='#071819';ctx.stroke();ctx.fill()
    ctx.restore()
  }
  const notice=(v,sec=2.4)=>{$('notice').textContent=v;warn=sec}
  function update(dt,s,id,camera,aim,room,waiting){
    const p=s.players[id],mate=s.players[1-id]
    if(!p)return
    warn-=dt;damage=Math.max(0,damage-dt*1.7);confirm-=dt;start+=dt
    if(warn<=0)$('notice').textContent=''
    $('hurt').style.opacity=Math.max(damage,clamp((35-p.hp)/54,0,.7))
    $('bearing').style.opacity=damage
    $('bearing').style.transform='translate(-50%,-50%) rotate('+(bearing+p.yaw)+'rad)'
    $('gear').textContent=(p.crouch>.5?'ÇÖMELDİN   ·   ':'')+'[G] '+p.frags+' BOMBA'
    $('firemode').textContent='M4A1  /  '+(p.semi?'TEKLİ':'OTOMATİK')
    $('reticle').style.opacity=p.hp?(1-aim):0
    $('reticle').style.setProperty('--gap',7+p.move*4+'px')
    $('hit').style.opacity=clamp(confirm*12,0,1)
    $('stage').textContent=s.rescue<0?'TELSİZLER   '+s.active.filter(Boolean).length+' / 3':'TAHLİYE   '+(s.rescue?Math.ceil(s.rescue)+' sn':'HAZIR')
    $('goal').textContent=s.rescue<0?'Telsizleri çalıştır':dist(p,beach)>=8?'Kıyıya dön':mate&&dist(mate,beach)>=8?'Arkadaşını bekle':'Bölgeyi koru'
    $('mate').textContent=mate?'P'+(2-id)+'  '+(mate.hp>0?'✚ '+Math.ceil(mate.hp):'YARALI'):room?'ODA  '+room:''
    $('hp').textContent=Math.ceil(p.hp)
    $('hpBar').style.width=p.hp+'%';$('hpBar').style.background=p.hp<35?'#ff614b':teal
    $('stBar').style.width=p.st+'%'
    $('kits').textContent='[H]  '+p.kits+' KİT'
    $('ammo').textContent=String(p.ammo).padStart(2,'0');$('ammo').style.color=p.ammo<7?'#ff9153':''
    $('ticks').style.clipPath='inset(0 '+(100-p.ammo*100/30)+'% 0 0)'
    $('stock').textContent=p.stock
    const a=nearAction(s,id)
    const hint=waiting?'Oda sahibinin oyuna girmesi bekleniyor':!p.hp?'':a?'<kbd>E</kbd>'+a.text:p.reload?'Şarjör değiştiriliyor…':p.hp<44&&p.kits?'<kbd>H</kbd>İlk yardım kullan':p.ammo<1&&!p.stock?'İkmal bul veya açık telsizden cephane al':p.ammo<6?'<kbd>R</kbd>Şarjör değiştir':''
    if($('prompt').innerHTML!==hint)$('prompt').innerHTML=hint
    $('down').textContent=p.hp||!mate?'':'YARALANDIN · Arkadaşın E ile seni kaldırabilir'
    $('help').textContent=start<6?'WASD Hareket  ·  Shift Koş  ·  E Etkileşim  ·  Esc Menü':start<11?'C Çömel  ·  G Bomba  ·  V Atış  ·  Q İşaretle':''
    if(lastMap>s.clock||lastMap+.059<s.clock){radar(s,p,mate);lastMap=s.clock}
    pins.forEach((pin,i)=>{
      const a=i<3?radios[i]:i===3?beach:i===4?mate:s.ping
      const d=a?dist(p,a):0
      if(!a||i<3&&s.active[i]||i===3&&s.rescue<0||d<2||aim>.58&&i!==4){pin.hidden=true;return}
      pt.set(a.x,(a.y??height(a.x,a.z))+(i<3?3:i===5?.85:2.4),a.z).project(camera)
      if(Math.abs(pt.x)>.93||Math.abs(pt.y)>.9||pt.z>1){pin.hidden=true;return}
      pin.hidden=false
      pin.style.left=50+pt.x*50+'%';pin.style.top=50-pt.y*50+'%'
      if(i===4)pin.querySelector('b').textContent=mate.hp?'P'+(2-id):'+'
      pin.lastChild.textContent=Math.round(d)+' m'
    })
  }
  return {update,notice,reset(){start=warn=damage=confirm=0;lastMap=-1},hurt(from,p){damage=1;bearing=Math.atan2(from.x-p.x,p.z-from.z)},hit(kill){confirm=.16;$('hit').style.color=kill?'#ff6939':'white'}}
}