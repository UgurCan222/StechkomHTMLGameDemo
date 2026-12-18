// The host resolves combat, boarding, enemy movement and the progression of each wave.
import {outposts as radios,LIMIT} from './atlas.js'
import {createVehicles,vehicleAction,gunOrigin} from './vehicles.js'
import {arsenal,guns,resupply,selectGun} from './armory.js'
import {waveDirector} from './director.js'
export {radios}
export const crates=[{x:-3,z:29.5},{x:-5,z:8},{x:-46,z:-15},{x:21,z:-35},{x:-15,z:-23},
  ...radios.slice(3).map(a=>({x:a.x+3,z:a.z+3}))]
export const beach={x:0,z:32}
export const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
export const clamp=(a,b,c)=>Math.min(c,Math.max(b,a))
const {sin,cos,random,abs}=Math
export const eyeHeight=p=>1.58-.47*(p.crouch||0)
export const barrelSites=radios.map((p,i)=>({x:p.x+(i===1?.232:-4.95),z:p.z+(i===1?4.77:-.33)}))
export function nearAction(s,id){
  const p=s.players[id],mate=s.players[1-id]
  if(!p||p.hp<=0)return null
  if(!p.vid&&mate&&mate.hp<=0&&dist(p,mate)<3)return {action:'revive',text:'Arkadaşını kaldır'}
  const ride=vehicleAction(s,id)
  if(ride)return ride
  if(p.vid)return null
  const i=radios.findIndex((a,i)=>!s.active[i]&&dist(a,p)<3)
  if(i!==-1)return {action:'radio',i,text:'Karakolu aç · Can ve ikmal'}
  const j=crates.findIndex((a,i)=>!s.taken[i]&&dist(a,p)<2.7)
  if(j!==-1)return {action:'crate',i:j,text:'İkmal al'}
  if(p.stock<=90&&radios.some((a,i)=>s.active[i]&&dist(a,p)<3))return {action:'ammo',text:'Mühimmat al'}
  return null
}
export function simulator(height,colliders,emit){
  let uid=0
  const surface=(x,z)=>Math.max(-1.17,height(x,z))
  const sectors=new Map(), minds=new WeakMap()
  const floor=(x,z)=>Math.max(-.04,height(x,z))
  const idx=(x,z)=>Math.floor(x/5)*2048+Math.floor(z/5)
  for(const c of colliders){
    let r=(c.r??Math.max(c.w,c.d)/2)+3
    for(let x=Math.floor((c.x-r)/5);x<=Math.floor((c.x+r)/5);x++){
      for(let z=Math.floor((c.z-r)/5);z<=Math.floor((c.z+r)/5);z++){
        const k=2048*x+z
        if(!sectors.has(k))sectors.set(k,[])
        sectors.get(k).push(c)
      }
    }
  }
  const state={grenades:[],vehicles:[],broken:radios.map(()=>false),players:[],bots:[],active:radios.map(()=>false),taken:crates.map(()=>false),clock:0,outcome:'',wave:0,rest:0,left:0,total:0,captures:0}
  const s=state
  const fleet=createVehicles({s,height,collision,trace,emit,fireGun,damagePlayer,ram})
  const director=waveDirector({s,spawn,fleet,height,clear,emit,revive})
  function collision(x,y,z,r,h){
    const area=sectors.get(idx(x,z))
    if(!area)return false
    for(const c of area){
      if(s.broken[c.barrel]||s.taken[c.crateIndex]||y>c.y+c.h||y+h<c.y)continue
      const dx=abs(x-c.x), dz=abs(z-c.z)
      if(c.r!=null ? dx*dx+dz*dz<(r+c.r)**2 : dx<c.w*.5+r&&dz<c.d*.5+r)return true
    }
    return false
  }
  function clear(x,z,r=.37){
    const y=height(x,z)
    return y>-.88&&!collision(x,y+.22,z,r,1.56)
  }
  function addPlayer(id){
    let x=id*1.55,z=32
    if(s.clock>0&&s.players[1-id]?.hp){
      const p=s.players[1-id]
      for(let j=0;j<24;j++){
        let X=p.x+sin(j)*(2+j*.18),Z=p.z+cos(j)*(2+j*.18)
        if(abs(X)<LIMIT&&abs(Z)<LIMIT&&!collision(X,surface(X,Z)+.22,Z,.38,1.56)&&!fleet.blocked(X,surface(X,Z),Z,.38)){x=X;z=Z;break}
      }
    }
    return s.players[id]={x,z,vid:0,seat:'',slot:0,inventory:arsenal(),captures:0,y:surface(x,z),yaw:0,pitch:0,vy:0,hp:100,st:100,ammo:30,stock:120,kits:2,
      crouch:0,frags:2,throwCd:0,semi:false,shots:0,hits:0,heads:0,reload:0,cool:0,hurt:0,kills:0,move:0,run:0,step:0,inv:3,exhausted:false}
  }
  function spawn(x,z,alert=false){
    let idx=s.bots.findIndex(b=>b.hp<=0&&s.clock-b.fell>7)
    if(idx<0&&s.bots.length>=32)idx=s.bots.findIndex(b=>b.hp<=0&&s.clock-b.fell>.7)
    if(idx<0&&s.bots.length>=32)return false
    for(let j=0;j<105;j++){
      let X=x+sin(j*2.4)*j*.063,Z=z+cos(j*2.4)*j*.063
      if(!clear(X,Z,.56)||height(X,Z)<.1||fleet.blocked(X,height(X,Z),Z,.56)||s.bots.some(b=>b.hp>0&&dist({x:X,z:Z},b)<1.25))continue
      const hp=100+Math.min(48,Math.floor((s.wave-1)/3)*6)
      const b={uid:++uid,x:X,z:Z,y:height(X,Z),yaw:Math.PI,hp,move:0,alert:alert?45:0,cool:1.3+random()*1.4,burst:0,side:random()<.5?1:-1}
      s.bots[idx<0?s.bots.length:idx]=b
      return b
    }
    return false
  }
  function reset(duo=false){
    s.clock=uid=0;s.ping=null;s.grenades=[];s.broken.fill(false);s.active.fill(false);s.taken.fill(false);s.outcome='';s.bots=[];s.players=[]
    fleet.reset()
    addPlayer(0)
    if(duo)addPlayer(1)
    director.reset()
  }
  function revive(id,auto=false){
    const p=s.players[id]
    if(!p)return
    if(auto&&s.players[1-id]?.hp){
      const old={kills:p.kills,heads:p.heads,shots:p.shots,hits:p.hits,captures:p.captures}
      Object.assign(addPlayer(id),old,{hp:54,inv:5})
    }else{
      delete p.impact;p.hp=65;p.inv=4;p.hurt=0
      emit({k:'revive',id:1-id})
    }
  }
  function damagePlayer(id,dmg,from){
    const p=s.players[id]
    if(!p?.hp||p.inv>0)return false
    if(p.vid){
      const v=s.vehicles.find(v=>v.id===p.vid)
      if(v){fleet.damage(v,dmg,-1);return true}
    }
    p.hp=Math.max(0,p.hp-dmg);p.hurt=6
    if(!p.hp){
      const d=dist(p,from)||1
      p.impact={x:p.x,y:p.y+1.2,z:p.z,dx:(p.x-from.x)/d,dy:0,dz:(p.z-from.z)/d,power:1}
      p.move=p.run=0
    }
    return true
  }
  function walk(p,dx,dz,dt,bot=false){
    const x=p.x,z=p.z
    const tryStep=(X,Z)=>{
      if(abs(X)>LIMIT-2||abs(Z)>LIMIT-2)return false
      const g=surface(X,Z)
      if(fleet.blocked(X,g+.15,Z,.34)||g-p.y>.26+dt*5||collision(X,Math.max(g,p.y)+.23,Z,.34,1.54))return false
      p.x=X;p.z=Z;return true
    }
    if(!tryStep(x+dx,z+dz)){
      if(bot){
        if(!tryStep(x+dz*p.side,z-dx*p.side))p.side*=-1
      }else{tryStep(x+dx,z);tryStep(p.x,z+dz)}
    }
    return Math.hypot(p.x-x,p.z-z)
  }
  function move(p,input,dt){
    if(!p||p.hp<=0)return
    const {mx=0,mz=0,yaw=p.yaw,pitch=p.pitch}=input
    p.yaw=yaw;p.pitch=pitch
    if(p.vid)return
    const mag=Math.hypot(mx,mz), g=surface(p.x,p.z)
    const ground=p.y<=g+.04
    p.exhausted=p.st<1||p.exhausted&&p.st<24
    p.crouch=clamp(p.crouch+dt*(input.crouch&&g>-.45&&ground&&!input.jump?7:-7),0,1)
    p.run=+(p.crouch<.1&&!!input.run&&!input.aim&&!input.fire&&!p.reload&&mag>.25&&!p.exhausted)
    if(input.jump&&g>-.45&&ground&&p.st>10){p.vy=5.55;p.st-=10;emit({k:'jump',id:s.players.indexOf(p)})}
    p.st=clamp(p.st+dt*(p.run?-14:10),0,100)
    const speed=(p.run?8.15:p.crouch>.3?2.08:input.aim?2.65:4.65)*(g<0?.67:1)/Math.max(mag,1)
    const len=mag?walk(p,(cos(yaw)*mx+sin(yaw)*mz)*speed*dt,(cos(yaw)*mz-sin(yaw)*mx)*speed*dt,dt):0
    p.vy-=dt*16
    p.y+=p.vy*dt
    const h=surface(p.x,p.z)
    if(p.y<=h){p.y=h;p.vy=0}
    p.move=ground?clamp(len/(dt*3),0,1):0
    if(ground)p.step+=len
    if(p.step>1.85){p.step-=1.85;emit({k:g<.08?'splash':'step',id:s.players.indexOf(p)})}
  }
  // Sweep a ray against actual solid cover and terrain at sub-metre intervals.
  function trace(x,y,z,dx,dy,dz,len){
    for(let u=.1;u<len;u+=.19){
      const X=x+u*dx,Y=y+u*dy,Z=z+u*dz
      if(Y<Math.max(0,height(X,Z))||collision(X,Y,Z,.05,0))return u
    }
    return len
  }
  function hurt(b,attacker,dmg,impact,head=false){
    b.hp=Math.max(0,b.hp-dmg)
    b.alert=12
    if(b.hp){
      b.stagger=.15
      b.cool=Math.max(b.cool,.2)
      const m=minds.get(b)
      if(m){m.suppress=2;m.rethink=0}
      return false
    }
    b.impact=impact
    b.move=0
    b.fell=s.clock;s.eliminated++
    if(attacker){attacker.kills++;if(head)attacker.heads++}
    return true
  }
  function projectile(p,id){
    const a=clamp(p.pitch+.335,-1.16,1.46),speed=16.3+(p.run?2.6:0)
    return {id,x:p.x,y:p.y+eyeHeight(p)-.09,z:p.z,vx:-sin(p.yaw)*cos(a)*speed,
      vy:sin(a)*speed,vz:-cos(p.yaw)*cos(a)*speed,life:2.25,landed:false}
  }
  function advance(g,dt){
    if(g.landed)return
    g.vy-=dt*12
    const x=g.x+g.vx*dt,z=g.z+g.vz*dt
    if(collision(x,g.y,g.z,.067,.11))g.vx*=-.42
    else g.x=x
    if(collision(g.x,g.y,z,.067,.11))g.vz*=-.42
    else g.z=z
    const y=g.y+g.vy*dt
    const ground=floor(g.x,g.z)+.072
    if(y<ground||collision(g.x,y,g.z,.067,.11)){
      g.y=Math.max(ground,g.y)
      if(g.vy<0){
        g.vx*=.48;g.vz*=.48;g.vy*=-.31
        if(g.vy<.72||ground<.08)g.landed=true
      }else g.vy*=-.32
    }else g.y=y
  }
  function trajectory(p){
    const g=projectile(p,0),path=[]
    for(let j=0;j<112&&!g.landed;j++){
      advance(g,.02)
      if(j%3===0||g.landed)path.push([g.x,g.y,g.z])
    }
    return path
  }
  function blow(g,barrel=-1){
    const shooter=s.players[g.id]
    const {x,y,z}=g
    if(barrel>=0)s.broken[barrel]=true
    let kills=0
    const strength=b=>{
      const dx=b.x-x,dy=b.y+1-y,dz=b.z-z
      const d=Math.hypot(dx,dy,dz)||.01
      if(d>9)return 0
      const wall=trace(x,y+.16,z,dx/d,dy/d,dz/d,d)
      return (1-d/9)*(wall<d-.42?.19:1)
    }
    for(const b of s.bots)if(b.hp){
      const power=strength(b)
      if(power>0){
        const d=dist(b,g)||1
        const dir={x:b.x,y:b.y+.84,z:b.z,dx:(b.x-x)/d,dy:.42,dz:(b.z-z)/d,power:1.7+power*3.4}
        if(hurt(b,shooter,power*238,dir))kills++
      }
      if(dist(g,b)<45)b.alert=16
    }
    for(const v of [...s.vehicles])if(v.hp&&v.team!=='ally'){
      const d=Math.hypot(v.x-x,v.z-z,v.y+.7-y)
      if(d<11&&fleet.damage(v,Math.round(480*(1-d/11)),g.id))kills++
    }
    if(shooter?.hp>0&&!shooter.inv&&!shooter.vid){
      const damage=Math.round(strength(shooter)*86)
      if(damage){shooter.hp=Math.max(0,shooter.hp-damage);shooter.hurt=6}
    }
    emit({k:'boom',id:g.id,x,y,z,kills,barrel})
    for(const [i,a] of barrelSites.entries())if(!s.broken[i]&&dist(a,g)<5)blow({...a,y:height(a.x,a.z)+.55,id:g.id},i)
  }
  function ram(v,id,b){
    if(!b.hp)return
    if(hurt(b,s.players[id],300,{x:b.x,y:b.y+.87,z:b.z,dx:-sin(v.yaw)*Math.sign(v.speed),dy:.45,dz:-cos(v.yaw)*Math.sign(v.speed),power:3.6})){
      emit({k:'ram',id})
    }
  }
  function shoot(p,id,aim){
    const w=guns[p.slot],pump=p.slot===2,scope=p.slot===3
    const spread=((aim?(pump?.076:scope?.0004:w.spread*.34):w.spread)+(p.move&&!aim?.012:0))*(p.semi?.53:1)*(1-p.crouch*.24)
    p.cool=Math.max(p.cool+(p.semi?.157:w.cycle),.052);p.ammo--
    const n=pump?9:1
    for(let j=0;j<n;j++)fire(p,id,p,p.y+eyeHeight(p),p.yaw,p.pitch,j===0&&pump?.015:spread,0,j)
  }
  function fireGun(v,id){
    const p=s.players[id],g=gunOrigin(v)
    if(!p?.hp)return
    fire(p,id,g,g.y,v.aim,v.pitch,.006,v.id)
  }
  function fire(p,id,o,y,yaw,pitch,spread,vid,pellet=0){
    const w=guns[p.slot]
    const rot=yaw+(random()-.5)*spread, ang=pitch+(random()-.5)*spread
    const dx=-sin(rot)*cos(ang),dz=-cos(rot)*cos(ang),dy=sin(ang)
    p.shots++
    let nearest=vid?290:w.range,idx=-1,head=false
    for(const [i,b] of s.bots.entries()){
      if(b.hp<=0)continue
      const x=b.x-o.x,z=b.z-o.z,u=(x*dx+z*dz)/Math.max(.0001,dx*dx+dz*dz)
      if(u<0||u>=nearest)continue
      const d=Math.hypot(x-u*dx,z-u*dz),h=y+u*dy-b.y+(b.crouch||0)*.42
      if(h<0||h>1.94||d>(vid?.56:h>1.54?.243:.375))continue
      idx=i;nearest=u;head=h>1.48
    }
    const contact=fleet.hit({x:o.x,y,z:o.z,dx,dy,dz},nearest,vid)
    if(contact){idx=-1;head=false;nearest=contact.d}
    const range=trace(o.x,y,o.z,dx,dy,dz,nearest)
    const hit={x:o.x+dx*range,y:y+dy*range,z:o.z+dz*range}
    let kill=false,vehicleHit=false
    if(contact&&range===nearest){
      const v=contact.v
      if(v.team!=='ally'){
        p.hits++;vehicleHit=true
        kill=fleet.damage(v,vid?64:Math.round(w.hull*(v.type==='apc'?.9:1.28)),id)
      }
    }else if(idx>=0&&range===nearest){
      p.hits++
      const impact={...hit,dx,dy,dz,power:vid?2.4:head?1.35:1}
      kill=hurt(s.bots[idx],p,head?(p.slot===2&&!vid?50:200):vid?93:p.semi?w.damage*1.4:w.damage,impact,head)
    }else{
      idx=-1
      if(range<nearest){
        const c=barrelSites.findIndex((a,j)=>!s.broken[j]&&dist(hit,a)<.98&&abs(hit.y-height(a.x,a.z)-.5)<.56)
        if(c!==-1)blow({...barrelSites[c],y:height(hit.x,hit.z)+.55,id},c)
      }
    }
    if(pellet){if(kill||idx>=0)emit({k:'pellet',id,i:idx,kill,dx,dy,dz,...hit});return}
    emit({k:vid?'cannon':'shot',id,vid,slot:p.slot,i:idx,vehicleHit,kill,head,dx,dy,dz,solid:range<nearest||vehicleHit,...hit})
  }
  function updatePlayer(p,id,input,dt){
    if(!p||p.hp<=0)return
    if(input.slot&&selectGun(p,input.slot-1))emit({k:'switch',id,slot:p.slot})
    const w=guns[p.slot]
    p.throwCd=Math.max(0,p.throwCd-dt)
    p.inv=Math.max(0,p.inv-dt);p.hurt=Math.max(0,p.hurt-dt)
    if(input.use){
      const a=nearAction(s,id)
      if(a?.action==='vehicle'){
        const before=s.vehicles.find(v=>v.id===a.vid)
        const captured=before?.team==='enemy'||before?.disabled
        fleet.use(id)
        if(p.vid&&captured){s.captures++;p.captures++}
        p.reload=0;p.cool=.25
        return
      }
      if(a?.action==='radio'){
        s.active[a.i]=true
        p.hp=Math.min(100,p.hp+45);resupply(p,'post')
        p.frags=Math.min(4,p.frags+1)
        emit({k:'radio',id,i:a.i})
      }
      if(a?.action==='revive')revive(1-id)
      if(a?.action==='crate'||a?.action==='ammo'){
        if(a.action==='crate'){s.taken[a.i]=true;p.kits=Math.min(6,p.kits+1);p.frags=Math.min(4,p.frags+1)}
        resupply(p,'box')
        emit({k:'pickup',id,box:a.action==='crate'})
      }
    }
    if(input.toggle&&!p.vid&&p.slot<2){p.semi=!p.semi;emit({k:'mode',id,semi:p.semi})}
    if(input.ping){
      const dx=-sin(p.yaw)*cos(p.pitch),dz=-cos(p.yaw)*cos(p.pitch),dy=sin(p.pitch)
      const y=p.y+eyeHeight(p)
      const range=trace(p.x,y,p.z,dx,dy,dz,62)
      const x=p.x+dx*range,z=p.z+dz*range
      s.ping={id,x,y:range<62?y+dy*range:floor(x,z),z,until:s.clock+12}
      emit({k:'ping',id})
    }
    if(p.vid)return
    if(!s.rest&&input.throwing&&p.frags&&!p.throwCd&&!p.reload){
      p.frags--;p.throwCd=.82;p.cool=.5
      s.grenades.push(projectile(p,id))
      emit({k:'throw',id})
    }
    if(p.hurt===0&&p.hp<35)p.hp=Math.min(35,p.hp+dt*3)
    if(p.reload>0){
      p.reload=Math.max(0,p.reload-dt)
      if(p.reload===0){const n=Math.min(w.mag-p.ammo,p.stock);p.ammo+=n;p.stock-=n}
    }
    if(input.heal&&p.kits&&p.hp<100){
      p.hp=Math.min(100,p.hp+65);p.kits--;emit({k:'heal',id})
    }
    p.cool=Math.max(-dt,p.cool-dt)
    if(!p.reload){
      if((!p.ammo||input.reload)&&p.stock&&p.ammo<w.mag){
        p.reload=w.reload;emit({k:'reload',id})
      }else if(!s.rest&&((p.semi||p.slot>=2)?input.tap:input.fire)&&p.cool<=0&&p.ammo)shoot(p,id,input.aim)
    }
  }
  // Each patrol remembers its own line of sight, last contact and firing lane.
  // Keep decision state out of network snapshots.
  function ai(b,i,dt){
    if(!b.hp)return
    let m=minds.get(b)
    if(!m){
      m={home:{x:b.x,z:b.z},seen:null,focus:-1,aim:0,delay:0,check:0,cover:null,
        suppress:0,rethink:0,bold:i%3===0,phase:random()*6.28,stance:0}
      minds.set(b,m)
    }
    b.cool=Math.max(-.05,b.cool-dt)
    b.stagger=Math.max(0,(b.stagger||0)-dt)
    b.alert=14
    b.crouch=clamp((b.crouch||0)+dt*(m.stance?4:-5),0,1)
    m.suppress=Math.max(0,m.suppress-dt)
    m.rethink-=dt
    if(s.clock>=m.check){
      m.check=s.clock+.13+random()*.12
      let best=Infinity,candidate=-1,closest=Infinity,heard=-1
      for(const [id,p] of s.players.entries()){
        if(!(p?.hp>0))continue
        const d=dist(p,b)
        if(d<closest){closest=d;heard=id}
        const facing=((b.x-p.x)*sin(b.yaw)+(b.z-p.z)*cos(b.yaw))/(d||1)
        if(Math.abs(p.y-b.y)>44||d>(b.alert?42:(facing>-.14?24:9)-p.crouch*5))continue
        const top=b.y+1.47-.42*b.crouch
        const dx=(p.x-b.x)/(d||1),dz=(p.z-b.z)/(d||1)
        const dy=(p.y+eyeHeight(p)-.19-top)/(d||1)
        if(trace(b.x,top,b.z,dx,dy,dz,d)<d-.24)continue
        const shield=fleet.hit({x:b.x,y:top,z:b.z,dx,dy,dz},d,p.vid)
        if(shield)continue
        const priority=d*(id===m.focus?.77:1)
        if(priority<best){best=priority;candidate=id}
      }
      if(candidate>=0){
        const target=s.players[candidate]
        if(m.focus!==candidate||!b.sees){
          b.cool=Math.max(b.cool,.52+random()*.56)
          b.burst=0
        }
        m.focus=candidate;m.seen={x:target.x,z:target.z}
        b.alert=Math.max(b.alert,7)
        b.sees=true
      }else{
        b.sees=false
        // Gunfire, a close sprint or a reinforcement order gives a rough location.
        if(heard>=0&&(b.alert&&(!m.seen||b.alert>9)||closest<5||(s.players[heard].run&&closest<14))){
          const p=s.players[heard];m.seen={x:p.x,z:p.z};b.alert=Math.max(b.alert,4)
        }
      }
    }
    const p=s.players[m.focus]
    if(!p?.hp)b.sees=false
    let target=b.alert&&m.seen?m.seen:m.home
    let x=target.x-b.x,z=target.z-b.z,d=Math.hypot(x,z)||.001
    let ux=x/d,uz=z/d,vx=0,vz=0,speed=2.55+Math.min(1.45,s.wave*.075)
    let escape=s.grenades.find(g=>g.life<1.1&&dist(b,g)<7)
    if(escape){
      vx=b.x-escape.x;vz=b.z-escape.z;speed=4.25;m.stance=0
    }else if(!b.alert){
      b.sees=false;m.seen=null;m.stance=0
      const t=s.clock*.39+m.phase
      vx=x+sin(t)*2.25;vz=z+cos(t*1.34)*1.8;speed=.8
      if(Math.hypot(vx,vz)>.14){ux=vx;uz=vz}
    }else{
      if(m.rethink<=0){
        m.rethink=1.55+random()*1.1
        m.cover=null;m.stance=0
        if(b.sees&&!m.bold&&d>7&&(m.suppress||b.hp<70||random()<.46)){
          // Seek a nearby obstacle with a firing position behind it.
          let score=8
          const nearby=[]
          for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){
            const cell=sectors.get(idx(b.x,b.z)+dx*2048+dz)
            if(cell)nearby.push(...cell)
          }
          for(const c of nearby){
            if(s.broken[c.barrel]||c.h<.69||c.h>2.8||dist(b,c)>6)continue
            const gap=(c.r??Math.max(c.w,c.d)*.4)+.61
            const X=c.x-ux*gap,Z=c.z-uz*gap,cost=Math.hypot(b.x-X,b.z-Z)
            if(cost<score&&clear(X,Z)){m.cover={x:X,z:Z};score=cost}
          }
        }
      }
      if(m.cover&&dist(m.cover,b)>.7){
        vx=m.cover.x-b.x;vz=m.cover.z-b.z;speed=3.2
      }else if(m.cover&&m.rethink>.6){
        m.stance=+(m.rethink>1)
      }else{
        m.stance=0
        const approach=b.sees?(d>(m.bold?8:15)?1:d<4?-.75:0):(d>1.5?1:0)
        const side=b.sees?.58*sin(i*7+s.clock*.98)+(m.bold?.5*b.side:0):0
        vx=ux*approach+uz*side;vz=uz*approach-ux*side
        if(!b.sees&&d<=1.5)m.seen=null
      }
    }
    let a=Math.atan2(-ux,-uz)-b.yaw
    a=Math.atan2(sin(a),cos(a))
    b.yaw+=clamp(a,-dt*6,dt*6)
    if(!escape&&!b.stagger&&b.sees&&b.cool<=0&&abs(a)<.35&&p?.hp){
      if(!b.burst)b.burst=2+Math.floor(random()*3)
      b.cool=--b.burst?.155:(1.94+random()*1.3)*Math.max(.63,1-s.wave*.017)
      const chance=(d>18?.17:d>9?.28:.39)*(p.run?.74:1)*(1-p.crouch*.24)
      const hit=p.inv<=0&&random()<chance*Math.min(1.37,.8+s.wave*.04)
      if(hit)damagePlayer(m.focus,(s.players[1]?7:6)+Math.min(9,Math.floor(s.wave/4)),b)
      emit({k:'enemy',i,id:m.focus,hit,x:p.x+(hit?0:random()*4-2),y:p.y+eyeHeight(p)+(hit?-.29:random()*2.1-1.5),z:p.z+(hit?0:random()*4-2)})
    }
    for(const other of s.bots){
      if(other===b||!other.hp)continue
      const sep=dist(b,other)
      if(sep<1.25){vx+=(b.x-other.x)*(1.25-sep)*1.75;vz+=(b.z-other.z)*(1.25-sep)*1.75}
    }
    const r=Math.max(1,Math.hypot(vx,vz)),k=speed*dt*(1-b.crouch*.5)*(b.stagger?.15:1)/r
    // Follow the edge of cover when the direct approach is blocked.
    let advance=walk(b,vx*k,vz*k,dt,true)
    if(!b.sees&&advance<dt*.4&&d>1.5&&!b.stagger){
      m.stalled=(m.stalled||0)+dt
      if(m.stalled>.6){b.side*=-1;m.stalled=0}
      advance+=walk(b,uz*b.side*dt*2,-ux*b.side*dt*2,dt)
    }
    b.move=clamp(advance/(dt*1.45),0,1)
    b.y=surface(b.x,b.z)
  }
  function tick(dt,inputs){
    if(s.outcome)return
    s.clock+=dt
    if(s.ping&&s.clock>s.ping.until)s.ping=null
    for(const [id,p] of s.players.entries())updatePlayer(p,id,inputs[id]||{},dt)
    for(let j=s.grenades.length-1;j>=0;j--){
      const g=s.grenades[j]
      advance(g,dt);g.life-=dt
      if(g.life<=0){s.grenades.splice(j,1);blow(g)}
    }
    fleet.tick(dt,inputs)
    s.bots.forEach((b,i)=>ai(b,i,dt))
    if(!s.players.some(p=>p?.hp>0))s.outcome='lose'
    else director.update(dt,!!inputs[0]?.next)
  }
  return {s,reset,addPlayer,move,tick,clear,trajectory,fleet,trace,collision}
}