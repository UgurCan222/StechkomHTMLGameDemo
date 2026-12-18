import * as T from 'three'
import {createWorld,heightAt} from './world.js'
import {createWeapon,preloadWeapon} from './weapon.js'
import {createSoldier,preloadSoldiers} from './soldiers.js'
import {createProps} from './props.js'
import {optics,viewDepth} from './optics.js'
import {effects} from './effects.js'
import {createFleet} from './fleet.js'
import {gunOrigin} from './vehicles.js'
import {guns} from './armory.js'
import {createDistricts} from './districts.js'
import {preloadCompanions} from './companions.js'
import {createCamp} from './camp.js'
import {LIMIT} from './atlas.js'
import {waveName} from './director.js'
import {simulator,radios,crates,dist,clamp,eyeHeight} from './sim.js'
import {audio} from './audio.js'
import {createHUD} from './hud.js'
import {controls} from './input.js'

export function createGame({net,prefs,pause,end,touch}){
  const canvas=document.getElementById('screen')
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
  renderer.shadowMap.type=T.PCFSoftShadowMap
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.05
  const hud=createHUD(heightAt)
  const input=controls(canvas,touch,prefs,pause)
  const vec=new T.Vector3(),to=new T.Vector3()
  let camp,districts,fx,post,land,scene,camera,world,weapon,props,fleet,sim,s,friend,units=[],tracers=[],quality=''
  let role='solo',id=0,playing=false,paused=true,waiting=false,over=false,started=false
  let last=0,frame=0,sendAt=0,lastRemote=0,other={},pack=[],round=0,ads=0,sprint=0,runTime=0,recoil=0,bob=0,aim=false,receivedGuest=false,pressed=false
  const now=()=>performance.now()/1000
  function resize(){
    if(!camera)return
    const cap=prefs.quality==='high'?1.5:prefs.quality==='medium'?1:.8
    const px=Math.min(devicePixelRatio,cap,Math.sqrt(3200000/innerWidth/innerHeight))
    renderer.setPixelRatio(px)
    renderer.setSize(innerWidth,innerHeight,false)
    camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()
  }
  addEventListener('resize',resize)
  function setup(){
    if(scene&&quality===prefs.quality)return
    if(scene){
      scene.traverse(o=>{
        o.geometry?.dispose()
        const materials=Array.isArray(o.material)?o.material:[o.material]
        for(const m of materials)if(m){m.map?.dispose();m.normalMap?.dispose();m.dispose()}
        o.shadow?.dispose()
      })
      scene.environment?.dispose()
    }
    post?.dispose();post=prefs.quality==='high'?optics(renderer):null
    quality=prefs.quality
    scene=new T.Scene();camera=new T.PerspectiveCamera(73,innerWidth/innerHeight,.043,2100)
    scene.add(camera);resize()
    world=createWorld(scene,renderer,quality)
    weapon=createWeapon(camera)
    viewDepth(weapon.root)
    fx=effects(scene,heightAt)
    props=createProps(scene,heightAt,radios,crates)
    districts=createDistricts(scene,heightAt)
    fleet=createFleet(scene,heightAt)
    land={heightAt,camera,colliders:[...world.colliders,...props.colliders,...districts.colliders]}
    sim=simulator(heightAt,land.colliders,event)
    s=sim.s
    camp=createCamp(scene,heightAt,sim,input,prefs)
    friend=createSoldier(true,land);scene.add(friend.root);friend.root.visible=false
    units=[]
    const g=new T.BoxGeometry(1,1,1)
    tracers=Array.from({length:27},()=>{
      const line=new T.Mesh(g,new T.MeshBasicMaterial({color:0xffd07a,transparent:true,toneMapped:false,depthWrite:false}))
      scene.add(line);line.visible=false
      return line
    })
  }
  const lerp=(a,b,f)=>a+(b-a)*f
  function soldier(i){
    while(units.length<=i){
      const model=createSoldier(false,land)
      scene.add(model.root);model.root.visible=false;units.push(model)
    }
    return units[i]
  }
  function streak(e,gun){
    const line=tracers.find(t=>!t.visible)
    if(!line||!gun)return
    const start=gun.muzzle.getWorldPosition(vec)
    to.set(e.x,e.y,e.z)
    const len=vec.distanceTo(to)
    if(len<1)return
    const frac=Math.min(.55,4/len)
    const pos=Math.random()*(1-frac)+frac/2
    line.position.lerpVectors(start,to,pos)
    line.lookAt(to);line.scale.set(.012,.012,frac*len)
    line.visible=true;line.ttl=.095
  }
  function event(e){
    const local=e.id===id
    if(role==='host'&&receivedGuest&&!['step','splash','jump'].includes(e.k))pack.push(e)
    if(e.k==='enemy'||e.k==='shot'||e.k==='cannon'){
      const enemy=e.k==='enemy'||e.enemy,mounted=e.k==='cannon'
      const gun=mounted?fleet.gun(e.vid):enemy?units[e.i]:local?weapon:friend
      const person=mounted?s.vehicles.find(v=>v.id===e.vid):enemy?s.bots[e.i]:s.players[e.id],p=s.players[id]
      if(!p||!person)return
      gun?.fire();streak(e,gun)
      fx.shot(mounted&&!enemy?{...e,k:'shot'}:e,gun,camera,!enemy&&local&&!mounted)
      const d=dist(p,person)
      const side=(person.x-p.x)*Math.cos(p.yaw)-(person.z-p.z)*Math.sin(p.yaw)
      audio.shot(d,clamp(side/(d||1),-1,1))
      if(!mounted&&!enemy&&d<12&&e.slot>1)audio.fx(e.slot===2?'pump':'bolt')
      if(mounted&&d<12)audio.fx('mounted')
      if(!enemy&&local){
        if(!mounted)input.recoil(aim,guns[e.slot||0].kick)
        recoil=mounted?.4:.85
        if(e.i>=0||e.vehicleHit){hud.hit(e.kill);audio.fx(e.kill?'kill':'hit');if(e.kill&&e.head)hud.notice('TAM İSABET',1.1)}
      }
      if(!enemy&&e.i>=0)units[e.i]?.hit(e)
      if(enemy&&e.hit&&local){hud.hurt(person,p);audio.fx('hurt')}
    }else if(e.k==='switch'&&local){
      hud.notice(guns[e.slot].name+'  ·  '+guns[e.slot].mode,.95);audio.fx('click')
    }else if(e.k==='land'&&local){
      hud.notice('İNMEK İÇİN ÖNCE YERE KON')
    }else if(e.k==='depart'){
      hud.notice('BİRLİKLER YAKLAŞIYOR',1.4)
    }else if(e.k==='pellet'){
      if(e.i>=0)units[e.i]?.hit(e)
      if(local&&e.i>=0)hud.hit(e.kill)
    }else if(e.k==='wave'){
      hud.notice('DALGA '+e.wave+'   /   '+waveName(e.wave).toLocaleUpperCase('tr'),2.7)
      audio.fx('radio')
    }else if(e.k==='clear'){
      hud.notice('DALGA TEMİZLENDİ   ·   CAN VE İKMAL +',3.2);audio.fx('heal')
    }else if(e.k==='board'){
      const v=s.vehicles.find(v=>v.id===e.vid)
      if(local&&v){
        input.face(v.yaw,v.type==='heli'?-.16:-.055)
        hud.notice((e.stolen?'ELE GEÇİRİLDİ   /   ':'')+(v.driver===id?v.type==='heli'?'PİLOT':'SÜRÜCÜ':'NİŞANCI'),2)
      }else if(v?.driver===id)hud.notice('ARKADAŞIN SİLAHI DEVRALDI')
      audio.fx('click')
    }else if(e.k==='disabled'){
      hud.notice(s.vehicles.find(v=>v.id===e.vid)?.type==='heli'?'ZORUNLU İNİŞ   ·   E İLE ELE GEÇİR':'ARAÇ DURDU   ·   YAKLAŞ VE E İLE ELE GEÇİR',3)
    }else if(e.k==='ram'&&local){
      audio.fx('kill');hud.hit(true)
    }else if(e.k==='retreat'){
      hud.notice(e.type==='boat'?'DÜŞMAN BOTU ÇEKİLDİ':'DÜŞMAN GERİ ÇEKİLDİ',1.5)
    }else if(e.k==='boom'){
      fx.blast(e,s.players[id])
      if(e.kills&&local){hud.hit(true);hud.notice('PATLAMA  ·  '+e.kills+' DÜŞMAN')}
      if(local&&dist(e,s.players[id])<7)hud.hurt(e,s.players[id])
    }else if(e.k==='ping'){
      audio.fx('ping')
      if(!local)hud.notice('ARKADAŞIN BİR NOKTA İŞARETLEDİ')
    }else if(e.k==='mode'){
      if(local){audio.fx('click');hud.notice(e.semi?'TEKLİ ATIŞ':'TAM OTOMATİK',1)}
    }else if(e.k==='radio'){
      hud.notice(radios[e.i].name.toLocaleUpperCase('tr')+'   /   KARAKOL AÇILDI',2)
      audio.fx('radio')
    }else if(e.k==='revive'){
      hud.notice(local?'ARKADAŞINI KALDIRDIN':'TEKRAR AYAKTASIN');audio.fx('heal')
    }else if(local){
      if(e.k==='pickup')hud.notice(e.box?'+60 MERMİ  ·  +1 KİT  ·  +1 BOMBA':'+60 MERMİ')
      audio.fx(e.k)
    }
  }
  function showSoldier(model,b,dt,lerpPos){
    if(b.uid&&b.uid!==model.uid){
      model.root.visible=false;model.uid=b.uid
      model.update(.016,{dead:false})
    }
    const o=model.root,f=lerpPos&&o.visible&&b.hp>0?1-Math.exp(-dt*19):1
    o.visible=true
    o.position.lerp(vec.set(b.x,b.y,b.z),f)
    o.rotation.y+=Math.atan2(Math.sin(b.yaw-o.rotation.y),Math.cos(b.yaw-o.rotation.y))*f
    model.update(dt,{move:b.move,dead:b.hp<=0,pitch:b.pitch||0,crouch:b.crouch||0,impact:b.impact})
  }
  const direction=new T.Vector3(),focusPoint=new T.Vector3()
  function vehicleCamera(ride,p){
    const origin=gunOrigin(ride)
    const yaw=p.yaw,pitch=clamp(p.pitch,-1.25,1.3)
    const a=Math.sin(yaw),b=Math.cos(yaw),c=Math.cos(pitch)
    direction.set(-a*c,Math.sin(pitch),-b*c)
    const canFire=ride.gunner<0||ride.gunner===id
    const close=aim&&canFire
    let hide=close
    if(close){
      camera.position.copy(origin)
      camera.rotation.set(pitch+.004*recoil,yaw,0,'YXZ')
      camera.fov=43
    }else{
      const reach=ride.type==='heli'?18.5:ride.type==='boat'?10.8:10.2
      const lift=ride.type==='heli'?6.6:3.5
      const cx=a*c*reach,cz=b*c*reach,cy=lift-Math.sin(pitch)*reach
      const length=Math.hypot(cx,cy,cz)
      const r=sim.trace(ride.x,origin.y+.34,ride.z,cx/length,cy/length,cz/length,length)
      const t=r<length?Math.max(.06,(r-.35)/length):1
      camera.position.set(ride.x+cx*t,origin.y+.34+cy*t,ride.z+cz*t)
      camera.position.y=Math.max(heightAt(camera.position.x,camera.position.z)+.5,camera.position.y,1.1)
      hide=t*length<2.75
      focusPoint.copy(origin).addScaledVector(direction,23)
      camera.lookAt(focusPoint)
      camera.fov=68+Math.abs(ride.speed)*.22
    }
    camera.updateProjectionMatrix();camera.updateMatrixWorld()
    // Place the third-person reticle on the first surface reached from the
    // gun rather than from the camera, including targets right by the hull.
    if(canFire&&!close){
      const {x,y,z}=origin,{x:dx,y:dy,z:dz}=direction
      let range=sim.fleet.hit({x,y,z,dx,dy,dz},95,ride.id)?.d||95
      for(const foe of s.bots){
        if(!foe.hp)continue
        const rx=foe.x-x,rz=foe.z-z
        const u=(rx*dx+rz*dz)/Math.max(.001,dx*dx+dz*dz)
        if(u>0&&u<range&&Math.hypot(rx-dx*u,rz-dz*u)<.56&&Math.abs(y+dy*u-foe.y-.94)<1.0)range=u
      }
      range=sim.trace(x,y,z,dx,dy,dz,range)
      focusPoint.copy(origin).addScaledVector(direction,range).project(camera)
      const xPos=clamp(50+focusPoint.x*50,8,92)+'%',yPos=clamp(50-focusPoint.y*50,6,90)+'%'
      for(const el of sights){el.style.left=xPos;el.style.top=yPos}
    }
    return hide
  }
  const sights=['reticle','hit'].map(name=>document.getElementById(name))
  function render(dt,keys){
    const p=s.players[id],mate=s.players[1-id]
    if(!p)return
    const ride=p.vid&&s.vehicles.find(v=>v.id===p.vid)
    const w=guns[p.slot]
    input.equip(p.slot,ride?.type==='heli',!ride&&p.slot===3&&aim)
    const fade=1-Math.exp(-dt*15)
    aim=!!(!s.rest&&keys.aim&&!p.reload&&(!keys.arc||ride)&&!p.throwCd&&p.hp)
    ads=lerp(ads,+aim,fade);sprint=lerp(sprint,+p.run,fade);recoil*=Math.exp(-dt*14)
    runTime+=dt*(p.run?13:9)*p.move
    bob=lerp(bob,p.move*(1-ads),fade)
    for(const el of sights)if(el.style.top){el.style.left='';el.style.top=''}
    let hideRide=false
    if(ride)hideRide=vehicleCamera(ride,p)
    else{
      camera.position.set(p.x,Math.max(.38,p.y+(p.hp?eyeHeight(p):.45)+Math.sin(runTime*2)*.026*bob),p.z)
      const kick=fx.shake*.042
      camera.rotation.set(p.pitch+.009*recoil+kick*Math.sin(s.clock*74),p.yaw+kick*Math.cos(s.clock*58),.006*bob*Math.sin(runTime)+(p.hp?0:.44),'YXZ')
      camera.fov=73-(73-w.aim)*ads+4*sprint
      camera.updateProjectionMatrix();camera.updateMatrixWorld()
    }
    weapon.root.visible=!!p.hp&&!ride&&!s.rest&&!(p.slot===3&&ads>.82)
    if(!ride)weapon.update(dt,{slot:p.slot,ads,reload:p.reload?1-p.reload/w.reload:0,move:bob,sprint:Math.max(sprint,keys.arc?.86:Math.min(1,p.throwCd*2.1)),swayX:keys.swayX||0,swayY:keys.swayY||0})
    if(mate&&!mate.vid)showSoldier(friend,mate,dt,true);else friend.root.visible=false
    for(const [i,b] of s.bots.entries()){
      if((!b.hp&&(b.retired||s.clock-b.fell>7))||dist(p,b)>155){
        if(units[i])units[i].root.visible=false
      }else showSoldier(soldier(i),b,dt,role==='guest')
    }
    for(let i=s.bots.length;i<units.length;i++)units[i].root.visible=false
    for(const o of tracers)if(o.visible){
      o.material.opacity=clamp(o.ttl*10,0,.9);o.ttl-=dt
      if(o.ttl<=-.02)o.visible=false
    }
    fx.update(dt,s,p,!s.rest&&!ride&&keys.arc&&p.hp&&p.frags&&!p.throwCd&&!p.reload?sim.trajectory(p):null)
    world.update(dt,s.clock,camera)
    props.update(dt,s.clock,s.active,s.taken,s.broken,p)
    districts.update(dt,s.clock,camera)
    fleet.update(dt,s,camera)
    if(ride&&hideRide){
      const gun=fleet.gun(ride.id)
      if(gun)gun.root.visible=false
    }
    let heli=0,motor=0,engine
    for(const v of s.vehicles){
      if(v.type==='heli')heli=Math.max(heli,(v.rpm??1)*(1-dist(p,v)/145))
      else if(v.team==='enemy'||v.driver>=0){
        const power=1-dist(p,v)/47
        if(power>motor){motor=power;engine=v}
      }
    }
    audio.rotor(paused?0:heli)
    audio.engine(paused?0:motor,engine?.speed,engine?.type==='boat')
    hud.update(dt,s,id,camera,ads,net.code,waiting,keys)
    camp.update(dt,s,id,camera,keys,paused)
    if(post)post.render(scene,camera,fx.flash)
    else renderer.render(scene,camera)
  }
  function fresh(){
    over=false;ads=sprint=runTime=bob=recoil=0;other={};pack=[];sendAt=0
    for(const model of [...units,friend]){model.root.visible=false;model.update(1,{dead:false})}
    camp.reset();fleet.reset();fx.reset();for(const o of tracers)o.visible=false
    weapon.update(1,{});pressed=false;input.reset();hud.reset()
  }
  function snapshot(){
    if(!receivedGuest||!net.connected)return
    if(net.send({t:'state',s,events:pack,r:round}))pack=[]
    if(pack.length>30)pack.splice(0,pack.length-30)
  }
  function receive(d){
    if(!playing)return
    if(role==='host'){
      if(d.t==='ready'){
        if(!receivedGuest){
          receivedGuest=true
          if(!s.players[1])sim.addPlayer(1)
          hud.notice('ARKADAŞIN GÖREVE KATILDI')
        }
        snapshot()
      }else if(d.t==='move'&&receivedGuest&&!s.outcome&&d.r===round){
        const p=s.players[1],b=d.p
        if(!p||!p.hp||!b||![b.x,b.z,b.y,b.yaw,b.pitch,b.move,b.run].every(Number.isFinite))return
        const t=now()
        if(!p.vid&&!b.vid&&Math.abs(b.x)<LIMIT-1&&Math.abs(b.z)<LIMIT-1&&dist(b,p)<Math.max(3,(t-lastRemote)*12+2)){
          p.x=b.x;p.z=b.z;const base=Math.max(-1.17,heightAt(b.x,b.z));p.y=clamp(b.y,base,base+1.2)
        }
        p.yaw=b.yaw%(2*Math.PI);p.pitch=clamp(b.pitch,-1.4,1.4)
        p.crouch=clamp(Number(b.crouch)||0,0,1)
        p.run=clamp(b.run,0,1);p.move=clamp(b.move,0,1)
        for(const k of ['use','reload','heal','tap','toggle','throwing','ping','next'])other[k]=!!(other[k]||b[k])
        if(Number.isInteger(b.slot)&&b.slot>0&&b.slot<=4)other.slot=b.slot
        other.lift=clamp(Number(b.lift)||0,-1,1)
        other.mx=clamp(Number(b.mx)||0,-1,1)
        other.mz=clamp(Number(b.mz)||0,-1,1)
        other.run=!!b.boost
        other.fire=!!b.fire
        if(other.fire)other.fired=true
        other.aim=!!b.aim;lastRemote=t
      }
    }else if(role==='guest'&&d.t==='state'&&d.s?.players?.[1]&&Array.isArray(d.s?.bots)&&d.s.bots.length<=32&&Array.isArray(d.s.vehicles)&&Array.isArray(d.events)){
      const newRound=waiting||round!==d.r
      const old=s.players[1]
      if(newRound){fresh();round=d.r;waiting=false}
      Object.assign(s,d.s)
      const p=s.players[1]
      if(!newRound&&old?.hp&&p.hp&&old.vid&&p.vid===old.vid){p.yaw=old.yaw;p.pitch=old.pitch}
      if(!newRound&&old?.hp&&p.hp&&!old.vid&&!p.vid&&dist(old,p)<2.9){
        for(const k of ['x','y','z','vy','st','exhausted','step','yaw','pitch','move','run','crouch'])p[k]=old[k]
      }
      for(const e of d.events)if(e&&typeof e.k==='string')event(e)
      if(newRound&&paused&&started)pause()
      if(s.outcome)finish()
    }
  }
  function finish(){
    if(over)return
    over=true;paused=true;input.disable();audio.rotor(0);audio.engine(0);audio.ambience(false);audio.fx(s.outcome)
    end(s,id)
  }
  function update(dt,t){
    if(paused&&role==='solo'||over)return
    const keys=input.read(dt)
    if(role==='guest'&&waiting){
      if(t>=sendAt){net.send({t:'ready'});sendAt=t+.7}
      return keys
    }
    if(!id){
      if(t-lastRemote>.35){other.fire=other.run=false;other.mx=other.mz=other.lift=0}
      if(other.fired)other.fire=true
      other.fired=false
    }
    const count=Math.ceil(dt/.025)
    const p=s.players[id]
    if(p.vid&&p.seat==='driver'&&!paused){
      const v=s.vehicles.find(o=>o.id===p.vid)
      const center=v?.type==='heli'?keys.reload:keys.jump
      if(v&&(center||(!keys.aim&&!keys.fire&&Math.abs(keys.swayX||0)<.12&&(Math.abs(v.speed)>1||v.type==='heli'&&keys.mx)))){
        const angle=Math.atan2(Math.sin(v.yaw-p.yaw),Math.cos(v.yaw-p.yaw))
        keys.yaw+=angle*(center?1:1-Math.exp(-dt*4.5))
        keys.pitch=center?-.055:keys.pitch
        input.face(keys.yaw,keys.pitch)
      }
    }
    for(let j=0;j<count;j++){
      const step=dt/count
      sim.move(p,keys,step)
      if(!id)sim.tick(step,[keys,other])
      keys.jump=false
      if(!id)keys.slot=other.slot=0
      if(!id)for(const k of ['use','heal','reload','toggle','tap','throwing','ping','next'])keys[k]=other[k]=false
    }
    if(id){
      const {x,y,z,yaw,pitch,move,run}=p
      if(t>=sendAt||keys.slot||keys.next||keys.tap||keys.toggle||keys.ping||keys.throwing||keys.use||keys.heal||keys.reload||!!keys.fire!==pressed){
        const {aim,fire,use,heal,reload,tap,toggle,throwing,ping}=keys
        pressed=!!fire
        net.send({t:'move',r:round,p:{x,y,z,yaw,pitch,move,run,vid:p.vid,mx:keys.mx,mz:keys.mz,boost:keys.run,slot:keys.slot,lift:keys.lift,next:keys.next,crouch:p.crouch,aim,fire,use,heal,reload,tap,toggle,throwing,ping}})
        sendAt=t+1/35
      }
    }else if(role==='host'){
      if(t>=sendAt||s.outcome){snapshot();sendAt=t+.05}
    }
    return keys
  }
  function loop(){
    if(!playing)return
    frame=requestAnimationFrame(loop)
    if((paused&&role==='solo')||over||document.hidden)return
    const t=now(),dt=clamp(t-last,.001,.115);last=t
    const keys=update(dt,t)
    if(keys)render(dt,keys)
    if(s.outcome)finish()
  }
  setInterval(()=>{
    if(!playing||over||!document.hidden||role!=='host')return
    const t=now();update(clamp(t-last,.001,.45),t);last=t
    if(s.outcome)finish()
  },125)
  function stop(){
    camp?.reset();playing=started=false;cancelAnimationFrame(frame);paused=true;receivedGuest=false
    input.disable();audio.ambience(false);audio.rotor(0);audio.engine(0)
  }
  function resume(){
    started=true;paused=false;last=now();input.enable()
    audio.ambience(true)
  }
  return {get playing(){return playing},stop,resume,resize,receive,
    pause(){paused=true;input.disable();audio.ambience(false);audio.rotor(0);audio.engine(0)},
    addGuest(){if(playing&&role==='host')hud.notice('ARKADAŞIN ODAYA BAĞLANDI')},
    removeGuest(){if(playing&&role==='host'){sim.fleet.detach(1);s.players.length=1;other={};pack=[];receivedGuest=false;hud.notice('ARKADAŞIN AYRILDI')}},
    goSolo(){this.removeGuest();role='solo';hud.notice('BAĞLANTI KOPTU  //  TEK OYUNCU')},
    async start(mode,restart){
      const keep=restart&&receivedGuest&&net.connected
      stop();role=mode;id=+(role==='guest');receivedGuest=keep
      await Promise.all([preloadSoldiers(),preloadWeapon(),preloadCompanions()])
      setup();fresh()
      round=Math.floor(Math.random()*1e8);sim.reset(id||keep)
      waiting=!!id
      s.players[id].yaw=-.11;s.players[id].pitch=-.035
      render(.016,{})
      playing=true
      if(keep)snapshot()
      last=now();frame=requestAnimationFrame(loop)
    }
  }
}