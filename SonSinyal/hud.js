import {radios,crates,clamp,dist,nearAction} from './sim.js'
import {roads,LIMIT} from './atlas.js'
import {waveName} from './director.js'
import {Vector3} from 'three'
const $=id=>document.getElementById(id)
const point=new Vector3()
const teal='#68ffcd',orange='#ff9548',red='#ff6151',sand='#ffe4a6'
const names={apc:'Zırhlı',boat:'Bot',heli:'Helikopter'},codes={apc:'Z',boat:'B',heli:'H'}
const tone=v=>v.team==='enemy'?red:v.team==='ally'?teal:sand
const size=2*LIMIT

// Shared relief map for the rotating short-range radar and the north-up full chart.
function relief(height){
  const map=document.createElement('canvas')
  map.width=map.height=size
  const c=map.getContext('2d')
  const pixels=c.createImageData(size,size),data=pixels.data
  const heights=new Float32Array(size*size)
  for(let j=0,i=0;j<size;j++)for(let k=0;k<size;k++)heights[i++]=height(k-LIMIT,j-LIMIT)
  for(let i=0;i<heights.length;i++){
    const h=heights[i],other=heights[i-1]??h,above=heights[i-size]??h
    const contour=h>=3&&Math.floor(h/4)!==Math.floor(other/4)
    const shade=h<0?clamp(h*7,-22,0):clamp((2*h-other-above)*25,-21,24)-(contour?20:0)
    let [r,g,b]=h<0?[25,94,109]:h<1.45?[181,159,113]:h<4?[86,116,78]:h<12?[57,99,75]:[51,81,66]
    data[i*4]=r+shade;data[i*4+1]=g+shade;data[i*4+2]=b+shade;data[i*4+3]=255
  }
  c.putImageData(pixels,0,0)
  c.translate(LIMIT,LIMIT)
  c.lineCap='round'
  for(const w of [6,2]){
    c.strokeStyle=w===6?'#132e2888':'#ddc99fa8';c.lineWidth=w;c.beginPath()
    for(const [a,b] of roads){c.moveTo(a.x,a.z);c.lineTo(b.x,b.z)}
    c.stroke()
  }
  c.strokeStyle='#ddffff22';c.lineWidth=1
  for(let x=-350;x<=350;x+=50){
    c.beginPath();c.moveTo(x,-LIMIT);c.lineTo(x,LIMIT);c.moveTo(-LIMIT,x);c.lineTo(LIMIT,x);c.stroke()
  }
  return map
}
function dot(c,x,y,r,col,label='',font=17){
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=col;c.fill()
  c.strokeStyle='#06181b';c.lineWidth=2.5;c.stroke()
  if(label){
    c.fillStyle='#071a19';c.font='bold '+font+'px Arial';c.textAlign='center';c.textBaseline='middle'
    c.fillText(label,x,y+1)
  }
}
function arrow(c,x,z,yaw,color,s=1){
  c.save();c.translate(x,z);c.rotate(-yaw);c.scale(s,s)
  c.beginPath();c.moveTo(0,-18);c.lineTo(13,12);c.lineTo(0,7);c.lineTo(-13,12);c.closePath()
  c.fillStyle=color;c.strokeStyle='#071819';c.lineWidth=3;c.stroke();c.fill();c.restore()
}
export function createHUD(height){
  const ctx=$('radar').getContext('2d'),chart=$('chart').getContext('2d'),map=relief(height)
  let warn=0,damage=0,confirm=0,start=0,lastMap=-1,bearing=0,expanded=false,lastWave=0
  const pins=Array.from({length:13},()=>{
    const div=document.createElement('div')
    div.className='poi';div.innerHTML='<i><b></b></i><span></span>'
    $('waypoints').append(div)
    return div
  })
  function full(s,p,mate){
    const c=chart
    c.save()
    c.drawImage(map,0,0)
    c.translate(LIMIT,LIMIT)
    c.textAlign='center';c.lineWidth=4;c.font='bold 17px Arial'
    for(const [i,o] of radios.entries()){
      const color=s.active[i]?teal:sand
      c.fillStyle=color;c.strokeStyle='#051316'
      c.fillRect(o.x-4.5,o.z-4.5,9,9)
      const x=o.x+(i===0?55:i===1?-27:0),z=o.z+(i===0?3:-11)
      c.strokeText(o.name,x,z);c.fillText(o.name,x,z)
    }
    for(const b of s.bots)if(b.hp)dot(c,b.x,b.z,4,red)
    for(const v of s.vehicles)dot(c,v.x,v.z,11,tone(v),codes[v.type],14)
    if(s.ping)dot(c,s.ping.x,s.ping.z,10,'#7edcff','!',16)
    if(mate)arrow(c,mate.x,mate.z,mate.yaw,teal,.85)
    arrow(c,p.x,p.z,p.yaw,'white')
    c.restore()
  }
  function radar(s,p,mate,ride){
    ctx.clearRect(0,0,320,320)
    ctx.save();ctx.translate(160,160)
    dot(ctx,0,0,154,'#113c44')
    ctx.clip()
    ctx.save();ctx.rotate(p.yaw)
    const scale=ride?1.74:3.37
    ctx.globalAlpha=.79
    ctx.drawImage(map,-(LIMIT+p.x)*scale,-(LIMIT+p.z)*scale,size*scale,size*scale)
    ctx.globalAlpha=1
    function blip(a,r,col,text=''){
      let x=(a.x-p.x)*scale,z=(a.z-p.z)*scale,d=Math.max(1,Math.hypot(x,z)/134)
      ctx.save();ctx.translate(x/d,z/d);ctx.rotate(-p.yaw)
      dot(ctx,0,0,r,col,text,19)
      ctx.restore()
    }
    radios.forEach((a,i)=>{if(dist(a,p)<70)blip(a,10,s.active[i]?teal:orange,'+')})
    crates.forEach((a,i)=>{if(!s.taken[i]&&dist(a,p)<36)blip(a,6,sand)})
    s.bots.forEach(b=>{if(b.hp)blip(b,7,red)})
    for(const v of s.vehicles)if(v!==ride&&(v.team==='enemy'||dist(p,v)<80))blip(v,14,tone(v),codes[v.type])
    if(s.ping)blip(s.ping,12,'#7edcff','!')
    if(mate&&(!ride||mate.vid!==ride.id))blip(mate,11,teal,mate.hp?'':'+')
    if(ride)arrow(ctx,0,0,ride.yaw,teal,1.7)
    ctx.restore()
    ctx.strokeStyle='#edffff91';ctx.lineWidth=3
    ctx.beginPath();ctx.arc(0,0,152,0,Math.PI*2);ctx.stroke()
    ctx.fillStyle='#b5f4ff29';ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,116,-2.23,-.91);ctx.fill()
    arrow(ctx,0,0,0,'white');ctx.restore()
    if(expanded)full(s,p,mate)
  }
  const notice=(v,sec=2.4)=>{$('notice').textContent=v;warn=sec}
  function update(dt,s,id,camera,aim,room,waiting,keys={}){
    const p=s.players[id],mate=s.players[1-id]
    if(!p)return
    const ride=s.vehicles.find(v=>v.id===p.vid),driver=ride?.driver===id,canShoot=!ride||!driver||ride.gunner<0
    warn-=dt;damage=Math.max(0,damage-dt*1.7);confirm-=dt;start+=dt
    if(warn<=0)$('notice').textContent=''
    if(!waiting&&lastWave!==s.wave){
      lastWave=s.wave
      try{if(s.wave>Number(localStorage.sonSinyalWave||0))localStorage.sonSinyalWave=s.wave}catch{}
    }
    if(!!keys.map!==expanded){expanded=!!keys.map;$('atlas').hidden=!expanded;lastMap=-1}
    $('hurt').style.opacity=Math.max(damage,clamp((35-p.hp)/54,0,.7))
    $('bearing').style.opacity=damage
    $('bearing').style.transform='translate(-50%,-50%) rotate('+(bearing+p.yaw)+'rad)'
    $('gear').textContent=ride?(ride.type==='boat'?'BOT':'ZIRHLI')+'  /  '+(driver?'SÜRÜCÜ':'NİŞANCI'):(p.crouch>.5?'ÇÖMELDİN   ·   ':'')+'[G] '+p.frags+' BOMBA'
    $('firemode').textContent=ride?(ride.cooling?'SİLAH SOĞUYOR':canShoot?'AĞIR MAKİNELİ':'NİŞANCI  /  P'+(2-id)):'M4A1  /  '+(p.semi?'TEKLİ':'OTOMATİK')
    $('reticle').style.opacity=p.hp&&canShoot?(ride?1:1-aim):0
    $('reticle').style.setProperty('--gap',(ride?10+ride.heat*8:7+p.move*4)+'px')
    $('hit').style.opacity=clamp(confirm*12,0,1)
    $('stage').textContent=s.rest?'MOLA   /   '+Math.ceil(s.rest)+' sn':'DALGA '+String(s.wave).padStart(2,'0')+'   /   '+s.left+' DÜŞMAN'
    $('goal').textContent=s.rest?(s.wave+1)+'. dalga · '+waveName(s.wave+1):waveName(s.wave)
    $('meter').style.width=100*clamp(s.rest?s.rest/13:1-s.left/Math.max(s.total,1),0,1)+'%'
    $('mate').textContent=mate?'P'+(2-id)+'  '+(mate.hp>0?'✚ '+Math.ceil(mate.hp):'YARALI')+(mate.vid?'  ·  '+(mate.seat==='driver'?'SÜRÜCÜ':'NİŞANCI'):''):room?'ODA  '+room:''
    $('hp').textContent=Math.ceil(p.hp)
    $('hpBar').style.width=p.hp+'%';$('hpBar').style.background=p.hp<35?'#ff614b':teal
    $('stBar').style.width=(ride?100*ride.hp/ride.maxHp:p.st)+'%'
    $('kits').textContent=ride?'ZIRH %'+Math.ceil(100*ride.hp/ride.maxHp):'[H]  '+p.kits+' KİT'
    $('ammo').textContent=ride?Math.round(Math.abs(ride.speed)*3.6):String(p.ammo).padStart(2,'0')
    $('ammo').style.color=ride?ride.cooling?red:'':p.ammo<7?'#ff9153':''
    $('ticks').style.clipPath='inset(0 '+(ride?100*ride.heat:100-p.ammo*100/30)+'% 0 0)'
    $('ticks').style.filter=ride&&ride.heat>.72?'sepia(1) saturate(9) hue-rotate(-40deg)':''
    $('stock').textContent=ride?'km/sa':p.stock
    const a=nearAction(s,id)
    const hint=waiting?'Oda sahibinin oyuna girmesi bekleniyor':!p.hp?'':a&&!ride?'<kbd>E</kbd>'+a.text:ride?ride.cooling?'Silah soğuyor…':'':p.reload?'Şarjör değiştiriliyor…':p.hp<44&&p.kits?'<kbd>H</kbd>İlk yardım kullan':p.ammo<1&&!p.stock?'İkmal bul veya açık telsizden cephane al':p.ammo<6?'<kbd>R</kbd>Şarjör değiştir':''
    if($('prompt').innerHTML!==hint)$('prompt').innerHTML=hint
    $('down').textContent=p.hp||!mate?'':'YARALANDIN · Arkadaşın E ile seni kaldırabilir'
    $('help').textContent=s.rest?'N  Sonraki dalga   ·   M  Harita'+(ride?'   ·   E  İn':''):ride?(driver?'WASD Sür  ·  Shift Hızlan  ·  Boşluk Önüne bak':'Sol tık Ateş  ·  Sağ tık Nişan')+'  ·  E İn':start<6?'WASD Hareket  ·  Shift Koş  ·  E Bin / İkmal  ·  M Harita':start<12?'C Çömel  ·  G Bomba  ·  V Atış  ·  Q İşaretle':''
    if(lastMap>s.clock||lastMap+.059<s.clock){radar(s,p,mate,ride);lastMap=s.clock}
    let n=0
    function label(a,code,color,h,max=140,bar=false){
      if(!a||n>=pins.length||expanded)return
      const d=dist(p,a)
      if(d<2||d>max)return
      point.set(a.x,(a.y??height(a.x,a.z))+h,a.z).project(camera)
      if(Math.abs(point.x)>.89||Math.abs(point.y)>.88||point.z>1||point.z<0)return
      const pin=pins[n++]
      pin.hidden=false
      pin.style.left=50+point.x*50+'%';pin.style.top=50-point.y*50+'%'
      pin.style.setProperty('--pin',color)
      pin.querySelector('b').textContent=code
      pin.lastChild.textContent=(bar&&d<54&&aim<.45?(a.disabled?'Ele geçir':names[a.type])+'  ':'')+Math.round(d)+' m'
      pin.style.setProperty('--bar',bar?Math.round(100*a.hp/a.maxHp)+'%':'0%')
      pin.classList.toggle('armor',bar)
    }
    if(mate&&(!ride||mate.vid!==ride.id))label(mate,mate.hp?'P'+(2-id):'+',teal,2.45,900)
    label(s.ping,'!',teal,.9,900)
    for(const v of s.vehicles)if(v.id!==p.vid&&(aim<.4||v.team==='enemy'&&dist(v,p)<60))
      label(v,codes[v.type],tone(v),v.type==='heli'?5.1:v.type==='boat'?3.7:3.65,v.team==='enemy'?160:74,true)
    if(aim<.45){
      if(s.left<=2)for(const b of s.bots)if(b.hp&&dist(b,p)>10)label(b,'!',red,2.55)
      let nearest=radios.reduce((a,b)=>dist(a,p)<dist(b,p)?a:b)
      if(s.rest||p.stock<=45||s.wave===1&&start<12)label(nearest,'+',s.active[radios.indexOf(nearest)]?teal:orange,3.35)
    }
    while(n<pins.length)pins[n++].hidden=true
  }
  return {update,notice,reset(){start=warn=damage=confirm=lastWave=0;lastMap=-1;expanded=false;$('atlas').hidden=true},hurt(from,p){damage=1;bearing=Math.atan2(from.x-p.x,p.z-from.z)},hit(kill){confirm=.16;$('hit').style.color=kill?'#ff6939':'white'}}
}