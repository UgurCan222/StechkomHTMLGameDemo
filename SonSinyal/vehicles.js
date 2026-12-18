import {LIMIT} from './atlas.js'

// The host runs the motors, targeting and seat transitions. Only the hulls and
// riders are replicated, so paths, steering history and fire timers stay local.
const {sin,cos,hypot,atan2,abs,min,max,random,PI}=Math
const clamp=(x,a,b)=>max(a,min(b,x))
const angle=a=>atan2(sin(a),cos(a))
const approach=(v,t,d)=>v+clamp(t-v,-d,d)
const turn=(v,t,d)=>angle(v+clamp(angle(t-v),-d,d))
const range=(a,b)=>hypot(a.x-b.x,a.z-b.z)
const bearing=(a,b)=>atan2(a.x-b.x,a.z-b.z)
const bound=LIMIT-4
const spec={
  apc:{hp:360,reach:4.6,nose:0,gun:2.35,radius:1.12,base:1.32,top:16,boost:22,burst:3,damage:10,interval:.125},
  boat:{hp:280,reach:5.5,nose:1.4,gun:1.65,radius:1.22,base:1.65,top:20,boost:28,burst:4,damage:8,interval:.112},
  heli:{hp:390,nose:2.4,gun:.68,burst:5,damage:7,reach:5.6,interval:.096,base:1.85,radius:1.32}
}
// Local-space collision volumes: half width, bottom, top, front and rear.
const hulls={
  apc:[[1.2,.04,1.35,-2.5,2.5],[1.12,1.35,2.05,-1.55,2.36],[.73,2,2.7,-.82,.82]],
  boat:[[1.3,-.28,.62,-2.94,3],[.86,.62,1.89,-.66,1.1],[.56,.62,1.83,-1.95,-.76]],
  heli:[[1.16,.43,2.92,-3.04,2.25],[.45,1.6,2.44,2.2,6.1],[.33,2.08,3.55,5.33,6.1],[.51,2.9,3.46,-.7,.54]]
}
export function gunOrigin(v){
  const {nose,gun}=spec[v.type]
  return {x:v.x-sin(v.yaw)*nose,y:v.y+gun,z:v.z-cos(v.yaw)*nose}
}
export function vehicleAction(s,id){
  const p=s.players[id]
  if(!p||p.hp<=0)return null
  let nearest=null,distance=Infinity
  for(const v of s.vehicles||[]){
    if(v.hp<=0)continue
    if(v.id===p.vid)return {action:'vehicle',vid:v.id,text:v.type==='boat'?'Bottan in':v.type==='heli'?'Helikopterden in':'Araçtan in'}
    if(v.type==='heli'&&(!v.grounded||v.team==='enemy'))continue
    if(p.vid||v.gunner!==-1||abs(v.y-p.y)>3.1)continue
    const d=range(p,v)
    if(d<distance&&d<=spec[v.type].reach){nearest=v;distance=d}
  }
  if(!nearest)return null
  const v=nearest,boat=v.type==='boat',steal=v.team==='enemy'||v.disabled
  const text=v.type==='heli'?(steal?'Helikopteri ele geçir':v.driver>=0?'Makineli tüfeğe geç':'Helikoptere bin'):steal?(boat?'Botu ele geçir':'Zırhlıyı ele geçir'):
    v.driver>=0?'Nişancı koltuğuna geç':boat?'Bota bin':'Zırhlıya bin'
  return {action:'vehicle',vid:v.id,text}
}

// Ray/slab intersections in the hull's frame keep a side hit or a shot just
// over the bonnet consistent with the vehicle's heading, including from above.
function intersect(v,ray,limit){
  const a=sin(v.yaw),b=cos(v.yaw),x=ray.x-v.x,z=ray.z-v.z
  const pos=[b*x-a*z,ray.y-v.y,a*x+b*z]
  const dir=[b*ray.dx-a*ray.dz,ray.dy,a*ray.dx+b*ray.dz]
  for(const box of hulls[v.type]){
    let near=0,far=limit
    for(let i=0;i<3;i++){
      const lo=i?box[i*2-1]:-box[0],hi=box[i*2]
      if(abs(dir[i])<1e-8){
        if(pos[i]<lo||pos[i]>hi){far=-1;break}
      }else{
        const A=(lo-pos[i])/dir[i],B=(hi-pos[i])/dir[i]
        near=max(near,min(A,B));far=min(far,max(A,B))
        if(near>far)break
      }
    }
    if(near<=far)limit=near
  }
  return limit
}
function inHull(v,x,z,r){
  const {radius,base}=spec[v.type],dx=x-v.x,dz=z-v.z
  const a=sin(v.yaw),b=cos(v.yaw)
  const offset=clamp(dx*a+dz*b,-base,base)
  return (dx-a*offset)**2+(dz-b*offset)**2<(radius+r)**2
}

export function createVehicles({s,height,collision,trace,emit,fireGun,damagePlayer,ram}){
  let serial=0
  const minds=new WeakMap()
  s.vehicles=[];s.wrecks=[]
  function reset(){
    serial=0
    s.vehicles=[];s.wrecks=[]
    for(const p of s.players)if(p){p.vid=0;p.seat=''}
  }
  const get=vid=>s.vehicles.find(v=>v.id===vid)
  const action=id=>vehicleAction(s,id)
  function hit(ray,maxDist,skipId=0){
    let target=null
    for(const v of s.vehicles){
      if(v.hp<=0||v.id===skipId)continue
      const d=intersect(v,ray,maxDist)
      if(d<maxDist){target={v,d};maxDist=d}
    }
    return target
  }
  function blocked(x,y,z,r=.34,skipId=0){
    for(const v of s.vehicles){
      if(v.id===skipId||v.hp<=0||(v.type==='heli'&&!v.grounded)||abs(v.x-x)>4+r||abs(v.z-z)>4+r)continue
      if(y<v.y+1.87&&y>v.y-1.7&&inHull(v,x,z,r))return true
    }
    return false
  }
  // A capsule under each chassis tests its centre and both ends, allowing
  // boats to run their bow into the shallows while the stern stays afloat.
  function fits(v,x,z,yaw){
    const boat=v.type==='boat',{base,radius}=spec[v.type]
    const dx=sin(yaw)*base,dz=cos(yaw)*base
    if(!boat&&abs(height(x+cos(yaw),z-sin(yaw))-height(x-cos(yaw),z+sin(yaw)))>1.36)return false
    let ground
    for(let i=0;i<3;i++){
      const side=i===2?-1:i,X=x+dx*side,Z=z+dz*side
      if(abs(X)>bound||abs(Z)>bound)return false
      const h=height(X,Z)
      if(!i)ground=h
      if(boat?h>(i?.16:-.06):h<-.36||abs(h-ground)>base*.58)return false
      const y=boat?0:h
      if(collision(X,y+.16,Z,radius,1.75)||blocked(X,y,Z,radius,v.id))return false
    }
    // Keep a moving hull from pinning a teammate or a swimmer inside it.
    // A player stepping off a moving boat can still turn and board it again.
    for(const p of s.players){
      if(!p?.hp||p.vid||abs(p.x-x)>4||abs(p.z-z)>4)continue
      if(inHull({x,z,yaw,type:v.type},p.x,p.z,.34)&&!inHull(v,p.x,p.z,.34))return false
    }
    return true
  }
  function spawn(type,x,z,yaw=0,team='enemy'){
    const t=spec[type]
    if(!t||![x,z,yaw].every(Number.isFinite))return null
    const maxHp=Math.round(t.hp*(1+clamp((s.wave||1)-1,0,20)*.025))
    const v={id:serial+1,type,team,x,y:0,z,yaw,aim:yaw,pitch:0,speed:0,hp:maxHp,maxHp,
      driver:-1,gunner:-1,disabled:false,heat:0,cooling:false}
    if(type==='heli'){
      v.x=clamp(x,-bound,bound);v.z=clamp(z,-bound,bound)
      v.grounded=team!=='enemy';v.rpm=v.grounded?0:1;v.alt=v.grounded?0:18+random()*4
      v.y=floorAt(v)+v.alt
      if(v.grounded){v.disabled=true;v.baseCraft=true}
    }else{
      let ok=false
      for(let j=0;j<110;j++){
        const a=j*2.4,r=.142*j
        v.x=x+sin(a)*r;v.z=z+cos(a)*r
        if(fits(v,v.x,v.z,yaw)){ok=true;break}
      }
      if(!ok)return null
      v.y=type==='boat'?0:height(v.x,v.z)
    }
    serial++
    s.vehicles.push(v)
    minds.set(v,{side:random()<.5?1:-1,focus:-1,check:0,seen:false,idle:0,
      burst:0,cool:1.6+random(),grace:0,phase:random()*2*PI,turn:0,
      path:[],replan:0,stuck:0,reverse:0,rammed:new WeakMap()})
    return v
  }
  function ride(p,v){
    p.x=v.x;p.z=v.z;p.y=v.y
    p.vy=p.move=p.run=p.crouch=p.step=0
  }
  function dismount(p,v,id){
    // Prefer the rider's own side. Try both sides, then the rear, then a
    // wider ring if stopped between a wall and another occupied vehicle.
    const side=p.seat==='driver'?-1:1
    p.vid=0;p.seat=''
    for(let j=0;j<48;j++){
      const a=v.yaw+side*(PI/2+(j%12)*PI*5/6)
      const r=2.07+Math.floor(j/12)*.85
      const x=v.x+sin(a)*r,z=v.z+cos(a)*r
      if(abs(x)>LIMIT-1||abs(z)>LIMIT-1)continue
      const y=max(-1.17,height(x,z))
      if(collision(x,y+.19,z,.36,1.54)||blocked(x,y,z,.38))continue
      const mate=s.players[1-id]
      if(mate&&hypot(mate.x-x,mate.z-z)<.85)continue
      p.x=x;p.z=z;p.y=y;p.vy=0
      return
    }
    p.y=max(-1.17,height(v.x,v.z),v.y+1.95)
  }
  function detach(id){
    const p=s.players[id],v=p?.vid?get(p.vid):s.vehicles.find(v=>v.driver===id||v.gunner===id)
    if(!v){if(p){p.vid=0;p.seat=''}return}
    if(v.driver===id){
      v.driver=v.gunner;v.gunner=-1
      if(v.driver>=0&&s.players[v.driver])s.players[v.driver].seat='driver'
    }else if(v.gunner===id)v.gunner=-1
    if(p)dismount(p,v,id)
    if(v.driver<0)v.speed*=.35
  }
  function use(id){
    const a=action(id)
    if(!a)return false
    const p=s.players[id],v=get(a.vid)
    if(p.vid){
      if(v.type==='heli'&&!v.grounded){emit({k:'land',id});return false}
      detach(id)
      emit({k:'exit',id,vid:v.id})
      return true
    }
    const m=minds.get(v),stolen=v.team==='enemy'||v.disabled
    if(v.driver<0){
      v.driver=id;p.seat='driver'
      v.team='ally';v.speed=0;m.turn=0;m.cool=.18;m.burst=0
      if(stolen){
        v.hp=max(v.hp,Math.ceil(v.maxHp*.55))
        v.disabled=false;v.baseCraft=false;m.grace=1.5
      }
    }else{v.gunner=id;p.seat='gunner'}
    p.vid=v.id;p.reload=0
    ride(p,v)
    v.aim=p.yaw;v.pitch=p.pitch
    emit({k:'board',id,vid:v.id,stolen})
    return true
  }
  function damage(v,amount,attackerId=-1){
    if(!v||v.hp<=0||!(amount>0))return false
    const m=minds.get(v)
    if(m.grace>0||v.team==='ally'&&attackerId>=0)return false
    v.hp=max(0,v.hp-amount)
    if(v.hp){
      if(v.team==='enemy'&&v.hp<=v.maxHp*.22){
        v.disabled=true;v.team='empty';v.speed*=.12;m.grace=.55;m.stuck=0
        emit({k:'disabled',id:attackerId,vid:v.id})
      }
      return false
    }
    const attacker=s.players[attackerId]
    if(attacker&&!v.baseCraft&&(v.team==='enemy'||v.disabled))attacker.kills++
    for(const id of [v.gunner,v.driver])if(id>=0){
      detach(id)
      if(s.players[id]?.hp>0)damagePlayer(id,25,v)
    }
    if(v.type==='heli'&&!v.grounded){
      const m=minds.get(v)
      s.wrecks.push({...v,hp:1,fall:.01,vy:1.4,vx:-sin(v.yaw)*4+cos(v.yaw)*m.side*6,
        vz:-cos(v.yaw)*4-sin(v.yaw)*m.side*6,spin:m.side*1.8})
    }
    emit({k:'boom',id:attackerId,x:v.x,y:v.y+.95,z:v.z,kills:0,barrel:-1})
    return true
  }
  // A bounded local search around trees, buildings and inlets. When the
  // target stands on the opposite surface, keep the nearest reachable point.
  function route(v,p){
    const boat=v.type==='boat',cell=2.25,start={x:v.x,z:v.z,y:v.y,i:0,j:0,g:0,f:0}
    const d=range(v,p),goal=max(3,d-27)
    const open=[start],visited=new Map([[0,start]])
    let best=start,closest=d
    for(let n=0;n<180&&open.length;n++){
      const a=open.pop(),da=range(a,p)
      if(da<closest){best=a;closest=da;if(da<=goal)break}
      for(let i=a.i-1;i<=a.i+1;i++)for(let j=a.j-1;j<=a.j+1;j++){
        const key=i*512+j
        if(visited.has(key))continue
        const x=v.x+i*cell,z=v.z+j*cell
        if(abs(x)>bound||abs(z)>bound)continue
        const h=height(x,z),y=boat?0:h
        if(abs(a.y-y)>1.21)continue
        visited.set(key,true)
        if(boat?h>-.19:h<-.21)continue
        if(collision(x,y+.16,z,1.52,1.8)||blocked(x,y,z,1.44,v.id))continue
        const g=a.g+(a.i===i||a.j===j?cell:cell*1.414)+abs(a.y-y)
        const f=g+1.38*hypot(p.x-x,p.z-z)
        let lo=0,hi=open.length
        while(lo<hi){
          const mid=(lo+hi)>>1
          if(open[mid].f>f)lo=mid+1
          else hi=mid
        }
        open.splice(lo,0,{x,y,z,i,j,g,f,parent:a})
      }
    }
    const path=[]
    for(let node=best;node!==start;node=node.parent)path.push({x:node.x,z:node.z})
    return path
  }
  function motor(v,m,target,heading,dt){
    const boat=v.type==='boat'
    const braking=v.speed*target<0||abs(target)<abs(v.speed)
    v.speed=approach(v.speed,target,dt*(braking?(target?18:10):(boat?10:8)))
    if(abs(v.speed)<.01&&heading===v.yaw)return
    const step=v.speed*dt
    const x=v.x-sin(heading)*step,z=v.z-cos(heading)*step
    if(fits(v,x,z,heading)){
      v.x=x;v.z=z;v.yaw=heading
      v.y=boat?0:height(x,z)
      m.stuck=0
    }else{
      // Allow a turn without translation against a wall or a sandbank.
      if(heading!==v.yaw&&fits(v,v.x,v.z,heading))v.yaw=heading
      v.speed=0;m.stuck+=dt
    }
  }
  function chase(v,m,p,dt){
    const boat=v.type==='boat',d=range(v,p)
    const hold=m.seen?(boat?8:10):4
    m.replan-=dt
    if(d<hold){
      v.speed=approach(v.speed,0,dt*13)
      motor(v,m,0,v.yaw,dt)
      return
    }
    if(m.stuck>.24&&m.reverse<=0){
      m.reverse=.75;m.stuck=0;m.side*=-1
    }
    if(m.reverse>0){
      m.reverse-=dt
      motor(v,m,-4,m.reverse>.31?v.yaw:angle(v.yaw+m.side*dt*1.3),dt);m.replan=0
      return
    }
    if(m.replan<=0){
      m.path=route(v,p)
      m.replan=1.1+random()*.49
    }
    while(m.path.length>1&&range(v,m.path.at(-1))<2.1)m.path.pop()
    const waypoint=m.path.at(-1)
    if(!waypoint||range(v,waypoint)<.95){
      motor(v,m,0,v.yaw,dt)
      return
    }
    const desired=bearing(v,waypoint)
    const speed=(boat?12:9)+min(3,(s.wave||1)*.16)
    const rate=abs(angle(desired-v.yaw))
    // Track a target even while changing direction, braking for bends.
    const target=min(speed,(d-hold)*1.2+1)*clamp(1.4-rate*1.28,0,1)
    motor(v,m,target,turn(v.yaw,desired,dt*1.86),dt)
  }
  function fly(v,m,p,dt){
    // Orbit in a banked firing pass. Sample ahead so climbs begin before
    // crossing a ridge, and vary the orbit direction between helicopters.
    const d=max(.1,range(v,p)),dx=(p.x-v.x)/d,dz=(p.z-v.z)/d
    const orbit=29+6*sin(m.phase+s.clock*.36)
    const radial=clamp((d-orbit)*.9,-9,17)
    const side=m.side*(7.4+min(3,(s.wave||1)*.12))
    const vx=radial*dx+side*dz,vz=radial*dz-side*dx
    v.speed=hypot(vx,vz)
    v.x=clamp(v.x+vx*dt,-bound,bound);v.z=clamp(v.z+vz*dt,-bound,bound)
    v.yaw=turn(v.yaw,bearing(v,p),dt*1.55)
    const here=max(0,height(v.x,v.z))
    const next=max(here,height(v.x+vx*.8,v.z+vz*.8))
    const objective=max(p.y,next)+17+sin(m.phase+s.clock*.89)*2.1+min(8,m.idle*.74)
    v.y=max(here+9,approach(v.y,objective,dt*(v.y<objective?11:5)))
  }
  function exposed(v,p){
    const o=gunOrigin(v),dx=p.x-o.x,dy=p.y+(p.vid?1:1.38-p.crouch*.44)-o.y,dz=p.z-o.z
    const d=hypot(dx,dy,dz)||.01
    if(d>(v.type==='heli'?90:76))return false
    const blocker=hit({...o,dx:dx/d,dy:dy/d,dz:dz/d},d,v.id)
    if(blocker&&blocker.v.id!==p.vid)return false
    return trace(o.x,o.y,o.z,dx/d,dy/d,dz/d,d)>=d-.16
  }
  function target(v,m){
    let id=-1,best=Infinity,view=false
    for(let i=0;i<s.players.length;i++){
      const p=s.players[i]
      if(!p||p.hp<=0)continue
      const seen=exposed(v,p)
      const score=range(v,p)*(m.focus===i?.78:1)+(seen?0:92)
      if(score<best){best=score;id=i;view=seen}
    }
    if(id!==m.focus||!m.seen&&view){
      m.cool=max(m.cool,.85+random()*.48)
      m.burst=0
      if(id!==m.focus)m.replan=0
    }
    m.focus=id;m.seen=view;m.check=.18+random()*.12
  }
  function cannon(v,m,p){
    const t=spec[v.type],o=gunOrigin(v),d=range(v,p)
    const difficulty=clamp((s.wave||1)*.008,0,.13)
    const accuracy=p.vid?.74:(d>45?.18:d>22?.26:.37)*(p.run?.69:1)*(p.crouch?.83:1)
    const onTarget=random()<accuracy+difficulty
    const a=random()*PI*2,r=onTarget?0:1.14+random()*1.8
    const dx=p.x+sin(a)*r-o.x,dz=p.z+cos(a)*r-o.z
    const dy=p.y+(p.vid?1:1.38-.44*p.crouch)-o.y+(onTarget?0:random()*2-1.5)
    const length=hypot(dx,dy,dz)||.01
    const ray={...o,dx:dx/length,dy:dy/length,dz:dz/length}
    let stop=trace(o.x,o.y,o.z,ray.dx,ray.dy,ray.dz,length)
    let landed=onTarget&&stop>=length-.11
    const obstacle=hit(ray,stop,v.id)
    if(obstacle){
      stop=obstacle.d
      landed=obstacle.v.id===p.vid
    }
    if(landed&&p.inv>0)landed=false
    if(landed)damagePlayer(m.focus,t.damage+(p.vid?6:0),o)
    emit({k:'cannon',vid:v.id,id:m.focus,enemy:true,hit:landed,
      x:o.x+ray.dx*stop,y:o.y+ray.dy*stop,z:o.z+ray.dz*stop})
    if(!m.burst)m.burst=t.burst
    m.cool=--m.burst?.171:2.2+random()*1.24-difficulty*4
    m.idle=0
  }
  function enemy(v,m,dt){
    m.check-=dt;m.idle+=dt
    if(m.check<=0||!s.players[m.focus]?.hp)target(v,m)
    const p=s.players[m.focus]
    if(!p)return
    const heli=v.type==='heli'
    if(heli)fly(v,m,p,dt)
    else chase(v,m,p,dt)
    const o=gunOrigin(v),dir=bearing(o,p),d=range(o,p)
    v.aim=turn(v.aim,dir,dt*(heli?2.6:1.95))
    v.pitch=atan2(p.y+(p.vid?1:1.38-.44*p.crouch)-o.y,d)
    if(m.seen&&m.cool<=0&&abs(angle(v.aim-dir))<.13&&d>1.9)cannon(v,m,p)
    // Do not strand the run if a boat is separated from the squad by a
    // mountain or the last armoured unit cannot reach an offshore player.
    if(m.idle>(v.type==='boat'?(d>80?25:34):47)){
      v.hp=0
      emit({k:'retreat',vid:v.id,type:v.type,x:v.x,z:v.z})
    }
  }
  function floorAt(v,x=v.x,z=v.z,yaw=v.yaw){
    const dx=sin(yaw)*2,dz=cos(yaw)*2
    return max(.04,height(x,z),height(x-dx,z-dz),height(x+dx,z+dz))+.07
  }
  function safeAir(v,x,y,z,yaw){
    for(const k of [-1.85,0,1.85,3.8]){
      const a=x+sin(yaw)*k,b=z+cos(yaw)*k
      if(collision(a,y+(k>2?1.68:.2),b,k>2?.47:1.26,k>2?1:2.15))return false
    }
    for(const o of s.vehicles)if(v!==o&&o.hp>0&&abs(o.y-y)<3.4&&hypot(o.x-x,o.z-z)<(o.type==='heli'?8.5:4))return false
    return true
  }
  function pilot(v,m,key,dt){
    const lift=clamp(key.lift||0,-1,1),yaw=clamp(key.mx||0,-1,1)
    const power=clamp(-(key.mz||0),-1,1)
    const ground=floorAt(v)
    v.rpm=approach(v.rpm??0,1,dt*.88)
    const ready=v.rpm>.65
    const thrust=ready&&v.y-ground>.42
    const nextYaw=angle(v.yaw-yaw*dt*1.34)
    if(ready&&safeAir(v,v.x,v.y,v.z,nextYaw))v.yaw=nextYaw
    const f=thrust?power*(power<0?15:key.run?49:32):0
    v.speed=approach(v.speed,f,dt*(thrust?16:30))
    v.vy=approach(v.vy||0,ready?lift*(lift>0?13:v.y-ground<5?4:10):0,dt*22)
    const y=clamp(v.y+v.vy*dt,ground,154)
    if(safeAir(v,v.x,y,v.z,v.yaw))v.y=y
    else v.vy=0
    if(v.y<=ground+.03&&v.vy<0)v.vy=0
    const x=clamp(v.x-sin(v.yaw)*v.speed*dt,-bound,bound)
    const z=clamp(v.z-cos(v.yaw)*v.speed*dt,-bound,bound)
    const h=floorAt(v,x,z)
    if(h<=v.y+.2&&safeAir(v,x,max(h,v.y),z,v.yaw)){
      v.x=x;v.z=z;v.y=max(v.y,h)
    }else v.speed=0
    v.alt=max(0,v.y-floorAt(v));v.grounded=v.alt<.6
  }
  function autorotate(v,m,dt){
    v.rpm=approach(v.rpm??1,v.grounded?0:.66,dt*.52)
    v.speed=approach(v.speed,0,dt*12)
    v.vy=approach(v.vy||0,-5.8,dt*8)
    const y=max(floorAt(v),v.y+v.vy*dt)
    if(safeAir(v,v.x,y,v.z,v.yaw)){
      v.y=y;v.alt=v.y-floorAt(v);v.grounded=v.alt<.06
      if(v.grounded){v.vy=0;v.speed=0}
    }else if(!v.grounded){
      m.stuck+=dt
      const a=m.stuck*1.3
      for(let k=0;k<12;k++){
        const b=a+2.4*k,x=v.x+cos(b)*dt*5,z=v.z+sin(b)*dt*5
        if(!safeAir(v,x,v.y,z,v.yaw))continue
        v.x=x;v.z=z;break
      }
      if(m.stuck>4)damage(v,v.hp,-1)
    }
  }
  function crew(v,m,dt,inputs){
    const t=spec[v.type],driver=inputs[v.driver]||{}
    if(v.type==='heli')pilot(v,m,driver,dt)
    else{
    const power=clamp(-(driver.mz||0),-1,1)
    const speed=power*(power<0?t.top*.46:driver.run?t.boost:t.top)
    const steer=clamp(driver.mx||0,-1,1)*(v.speed<-.5?1:-1)
    m.turn=approach(m.turn,steer,dt*5.7)
    const rate=(v.type==='apc'?1.72:1.46)*(1-.41*clamp(abs(v.speed)/t.top,0,1))
    motor(v,m,speed,angle(v.yaw+rate*m.turn*dt),dt)
    }
    ride(s.players[v.driver],v)
    if(v.gunner>=0)ride(s.players[v.gunner],v)
    const id=v.gunner>=0?v.gunner:v.driver,p=s.players[id],input=inputs[id]||{}
    v.aim=p.yaw;v.pitch=p.pitch
    if(!s.rest&&input.fire&&!v.cooling&&m.cool<=0){
      m.cool=max(.05,m.cool+t.interval)
      v.heat=min(1,v.heat+1/35)
      if(v.heat>.999){v.heat=1;v.cooling=true}
      fireGun(v,id)
    }else if(!input.fire&&!v.cooling)v.heat=max(0,v.heat-dt*.28)
    if(ram&&v.type!=='heli'&&abs(v.speed)>6.3){
      for(const b of s.bots)if(b.hp>0&&abs(b.y-v.y)<1.8&&inHull(v,b.x,b.z,.43)){
        if((m.rammed.get(b)||0)>s.clock)continue
        m.rammed.set(b,s.clock+.72)
        ram(v,v.driver,b)
      }
    }
  }
  function tick(dt,inputs=[]){
    for(const v of s.vehicles){
      if(v.hp<=0)continue
      const m=minds.get(v)
      m.cool=max(-dt,m.cool-dt)
      m.grace=max(0,m.grace-dt)
      if(v.cooling){
        v.heat=max(0,v.heat-dt/2.1)
        if(!v.heat)v.cooling=false
      }
      for(const id of [v.gunner,v.driver]){
        if(id>=0&&(!s.players[id]?.hp||s.players[id].vid!==v.id))detach(id)
      }
      if(v.team==='enemy')enemy(v,m,dt)
      else if(v.driver>=0)crew(v,m,dt,inputs)
      else{
        if(!v.cooling)v.heat=max(0,v.heat-dt*.28)
        if(v.type==='heli'){if(!v.grounded||v.rpm)autorotate(v,m,dt)}else if(v.speed)motor(v,m,0,v.yaw,dt)
      }
    }
    for(let j=s.wrecks.length-1;j>=0;j--){
      const w=s.wrecks[j]
      w.fall+=dt;w.vy-=dt*11.5;w.y+=w.vy*dt
      w.x+=w.vx*dt;w.z+=w.vz*dt;w.yaw+=w.spin*dt
      const floor=max(0,height(w.x,w.z))
      if(w.y<=floor+.7){
        emit({k:'boom',id:-1,x:w.x,y:floor+.75,z:w.z,kills:0,barrel:-1})
        s.wrecks.splice(j,1)
      }
    }
    for(let i=s.vehicles.length-1;i>=0;i--)if(s.vehicles[i].hp<=0)s.vehicles.splice(i,1)
  }
  return {reset,spawn,tick,action,use,detach,hit,damage,blocked}
}