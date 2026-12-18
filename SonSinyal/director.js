import {resupply} from './armory.js'
import {shore, roads, LIMIT, pads} from './atlas.js'

// Count reserves instead of allocating an army up front. The number of
// concurrent characters stays bounded even in long-running co-op games.
const {random,sin,cos,hypot,min,max,floor,abs}=Math
const distance=(a,b)=>hypot(a.x-b.x,a.z-b.z)
const kinds=['heli','boat','apc']
export const titles=['Piyade çıkarması','Zırhlı birlik','Kıyı baskını','Hava saldırısı']
export const waveName=w=>titles[w-1]||(['Kuşatma','Kıskaç','Sahil harekâtı','Karşı taarruz','Tam abluka'][(w-5)%5])
export function wavePlan(w,duo){
  return {
    foot:4+w+floor((w-1)/2)+(duo?2+floor(w/3):0),
    apc:w<2?0:1+floor((w-2)/4),
    boat:w<3?0:1+floor((w-3)/5),
    heli:w<4?0:1+floor((w-4)/6)
  }
}
export function waveDirector({s,spawn,fleet,height,clear,emit,revive}){
  let pool,nextFoot,nextHeavy,focus=0,run=0,serial=0
  const fresh=new WeakMap()
  const alive=b=>b.hp>0
  const hostile=v=>v.hp>0&&v.team==='enemy'
  const inland=p=>height(p.x,p.z)>.15
  function player(){
    const p=s.players[focus++%2]
    return p?.hp?p:s.players.find(p=>p?.hp)
  }
  function runway(){
    for(const pad of pads){
      if(!s.vehicles.some(v=>v.hp&&distance(v,pad)<10)&&!s.players.some(p=>p?.hp&&distance(p,pad)<6))
        fleet.spawn('heli',pad.x,pad.z,Math.PI,'empty')
    }
  }
  function firstVehicle(){
    fleet.spawn('boat',shore.x,shore.z,-.47,'empty')
  }
  function reset(){
    serial=run=focus=0
    s.wave=s.total=s.left=s.rest=0
    s.eliminated=s.captures=0
    firstVehicle();runway()
    start()
  }
  function trimParked(limit){
    if(s.vehicles.length<=limit)return
    const players=s.players.filter(p=>p?.hp)
    const parked=s.vehicles.filter(v=>!hostile(v)&&!v.baseCraft&&v.driver<0&&v.gunner<0)
    if(parked.length<=limit)return
    const score=v=>min(...players.map(p=>distance(p,v)))+(v.team==='ally'?-50:0)
    parked.sort((a,b)=>score(a)-score(b)||b.id-a.id)
    const excess=new Set(parked.slice(limit))
    for(let i=s.vehicles.length-1;i>=0;i--)if(excess.has(s.vehicles[i]))s.vehicles.splice(i,1)
  }
  function start(){
    s.wave++;s.rest=0;s.leaving=0;run=0
    pool=wavePlan(s.wave,!!s.players[1])
    s.total=s.left=Object.values(pool).reduce((a,b)=>a+b,0)
    nextFoot=0;nextHeavy=.6
    // Remove only old, unoccupied vehicles. Retain nearby prizes and both players' seats.
    trimParked(5)
    if(s.wave===1){
      for(const [x,z] of [[2,5],[-6,8],[-15,10]]){
        if(spawn(x,z,true))pool.foot--
      }
      nextFoot=3.4
    }
    emit({k:'wave',wave:s.wave})
  }
  function next(){
    s.rest=1;s.restAt=s.clock;s.leaving=0
    runway()
    s.taken.fill(false)
    if(s.wave%3===0)s.broken.fill(false)
    for(const [id,p] of s.players.entries()){
      if(!p)continue
      if(!p.hp)revive(id,true)
      p.hp=min(100,p.hp+28)
      resupply(p,'rest')
      p.frags=min(4,p.frags+1)
      p.kits=min(6,max(1,p.kits))
    }
    for(const v of s.vehicles)if(v.team==='ally')v.hp=min(v.maxHp,v.hp+v.maxHp*.22)
    emit({k:'clear',wave:s.wave})
  }
  function deploy(p,type){
    const vehicle=type!=='foot',naval=type==='boat'
    const dir=random()*6.283
    let option=null,best=-Infinity
    const test=(x,z,bonus=0)=>{
      if(abs(x)>LIMIT-7||abs(z)>LIMIT-7)return
      const d=hypot(x-p.x,z-p.z)
      if(d<(vehicle?29:17)||s.players.some(q=>q?.hp&&hypot(x-q.x,z-q.z)<16))return
      if(type!=='heli'){
        const g=height(x,z)
        if(naval?g>-.7:g<.16||!clear(x,z,vehicle?1.4:.53))return
        if(vehicle&&s.vehicles.some(v=>hypot(v.x-x,v.z-z)<8))return
      }
      const n=bonus+random()*9-abs(d-(type==='heli'?85:vehicle?48:28))
      if(n>best){option={x,z};best=n}
    }
    if(type==='apc'){
      for(const [a,b] of roads){
        if(distance(p,a)>92)continue
        const t=random()
        test(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t,12)
      }
    }
    const target=type==='heli'?84:vehicle?47:27
    for(let k=0;k<48;k++){
      const a=dir+k*2.4,r=target+random()*16-6+max(0,k-19)*4.2
      test(p.x+r*sin(a),p.z+r*cos(a))
      if(k>=6&&option)break
    }
    if(!option&&vehicle&&type!=='heli'){
      // On an inland ridge or the open sea, send reinforcements from the closest coast.
      for(let k=0;k<22;k++){
        const a=dir+k*.2856
        for(let r=36;r<315;r+=17){
          const x=p.x+sin(a)*r,z=p.z+cos(a)*r
          if(abs(x)>LIMIT-7||abs(z)>LIMIT-7)break
          if(naval?height(x,z)<-.85:height(x,z)>.2){test(x,z);break}
        }
      }
    }
    if(!option)return false
    const {x,z}=option
    if(!vehicle)return !!spawn(x,z,true)
    return !!fleet.spawn(type,x,z,Math.atan2(x-p.x,z-p.z))
  }
  function update(dt,skip){
    if(s.rest>0){
      if(skip&&!s.leaving){s.leaving=s.clock+1.6;emit({k:'depart'})}
      if(s.leaving&&s.clock>=s.leaving)start()
      return
    }
    trimParked(8)
    run+=dt
    let count=s.bots.filter(alive).length
    if(pool.foot>0&&run>=nextFoot&&count<min(25,6+s.wave*2)){
      const p=player()
      if(!p)return
      // In open water assault craft replace land squads instead of spawning swimmers at sea.
      const air=p.vid&&s.vehicles.some(v=>v.id===p.vid&&v.type==='heli'&&v.alt>26)
      const force=s.wave>=3&&!inland(p)&&height(p.x+24,p.z)<0&&height(p.x-24,p.z)<0&&height(p.x,p.z+24)<0&&height(p.x,p.z-24)<0
      if(air&&pool.foot>2&&pool.heli<2){
        const n=min(3,pool.foot)
        pool.foot-=n;pool.heli++;s.total-=n-1
      }else if(force){
        const n=min(3,pool.foot)
        pool.foot-=n;pool.boat++;s.total-=n-1
      }else if(deploy(p,'foot'))pool.foot--
      else if(!inland(p)){pool.foot--;pool.boat++}
      nextFoot=run+(count<4?.42:max(.54,2.35-s.wave*.115))*(.75+random()*.5)
    }
    if(run>=nextHeavy&&s.vehicles.filter(hostile).length<min(8,2+floor(s.wave/2))){
      const p=player()
      if(!p)return
      const choices=kinds.filter(k=>pool[k]>0)
      if(choices.length){
        const k=choices[(serial++)%choices.length]
        if(deploy(p,k))pool[k]--
        else{pool[k]--;pool[k==='boat'?'foot':'boat']++}
        nextHeavy=run+max(2,5-s.wave*.15)
      }
    }
    for(const b of s.bots)if(b.hp){
      let m=fresh.get(b)
      if(!m){m={x:b.x,z:b.z,check:run+6,stuck:0};fresh.set(b,m)}
      if(run<m.check)continue
      const d=min(...s.players.map(p=>p?.hp?distance(p,b):Infinity))
      if(d<4||b.sees)m.stuck=0
      else m.stuck=distance(m,b)<4||m.dist&&d>m.dist-2?m.stuck+1:0
      Object.assign(m,{x:b.x,z:b.z,dist:d,check:run+5})
      // Replace isolated units with a fresh approach. Never move one under the player's sights.
      if(!b.sees&&(d>112||m.stuck>=3)){
        b.retired=true;b.hp=0;b.fell=s.clock-12
        if(d>112&&s.wave>=3&&s.players.every(p=>!p?.hp||!inland(p)))pool.boat++
        else pool.foot++
      }
    }
    s.left=pool.foot+pool.boat+pool.apc+pool.heli+s.bots.filter(alive).length+s.vehicles.filter(hostile).length
    if(s.left===0&&s.players.some(p=>p?.hp))next()
  }
  return {reset,update}
}