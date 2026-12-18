import * as T from 'three'
import {createWorld,heightAt} from './world.js'
import {createWeapon,preloadWeapon} from './weapon.js'
import {createSoldier,preloadSoldiers} from './soldiers.js'
import {createProps} from './props.js'
import {optics,viewDepth} from './optics.js'
import {effects} from './effects.js'
import {createRescue} from './rescue.js'
import {simulator,radios,crates,dist,clamp,RELOAD,eyeHeight} from './sim.js'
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
  let fx,post,land,scene,camera,world,weapon,props,rescue,sim,s,friend,units=[],tracers=[],quality=''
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
    scene=new T.Scene();camera=new T.PerspectiveCamera(73,innerWidth/innerHeight,.035,650)
    scene.add(camera);resize()
    world=createWorld(scene,renderer,quality)
    weapon=createWeapon(camera)
    viewDepth(weapon.root)
    fx=effects(scene,heightAt)
    props=createProps(scene,heightAt,radios,crates)
    rescue=createRescue(scene)
    land={heightAt,camera,colliders:[...world.colliders,...props.colliders]}
    sim=simulator(heightAt,land.colliders,event)
    s=sim.s
    friend=createSoldier(true,land);scene.add(friend.root);friend.root.visible=false
    units=[]
    const g=new T.BoxGeometry(1,1,1)
    tracers=Array.from({length:14},()=>{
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
    if(e.k==='enemy'||e.k==='shot'){
      const enemy=e.k==='enemy'
      const gun=enemy?units[e.i]:local?weapon:friend
      const person=enemy?s.bots[e.i]:s.players[e.id],p=s.players[id]
      if(!p||!person)return
      gun?.fire();streak(e,gun)
      fx.shot(e,gun,camera,!enemy&&local)
      const d=dist(p,person)
      const side=(person.x-p.x)*Math.cos(p.yaw)-(person.z-p.z)*Math.sin(p.yaw)
      audio.shot(d,clamp(side/(d||1),-1,1))
      if(!enemy&&local){
        input.recoil(aim);recoil=.85
        if(e.i>=0){hud.hit(e.kill);audio.fx(e.kill?'kill':'hit');if(e.kill&&e.head)hud.notice('TAM İSABET',1.1)}
      }
      if(!enemy&&e.i>=0)units[e.i]?.hit(e)
      if(enemy&&e.hit&&local){hud.hurt(person,p);audio.fx('hurt')}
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
      hud.notice(s.rescue>=0?'TAHLİYE YOLDA  //  KIYIYA DÖN':('ABC'[e.i]+'  //  SİNYAL ALINDI'),3)
      audio.fx('radio')
    }else if(e.k==='revive'){
      hud.notice(local?'ARKADAŞINI KALDIRDIN':'TEKRAR AYAKTASIN');audio.fx('heal')
    }else if(local){
      if(e.k==='pickup')hud.notice(e.box?'+60 MERMİ  ·  +1 KİT  ·  +1 BOMBA':'+60 MERMİ')
      audio.fx(e.k)
    }
  }
  function showSoldier(model,b,dt,lerpPos){
    const o=model.root,f=lerpPos&&o.visible&&b.hp>0?1-Math.exp(-dt*19):1
    o.visible=true
    o.position.lerp(vec.set(b.x,b.y,b.z),f)
    o.rotation.y+=Math.atan2(Math.sin(b.yaw-o.rotation.y),Math.cos(b.yaw-o.rotation.y))*f
    model.update(dt,{move:b.move,dead:b.hp<=0,pitch:b.pitch||0,crouch:b.crouch||0,impact:b.impact})
  }
  function render(dt,keys){
    const p=s.players[id],mate=s.players[1-id]
    if(!p)return
    const fade=1-Math.exp(-dt*15)
    aim=!!(keys.aim&&!p.reload&&!keys.arc&&!p.throwCd&&p.hp)
    ads=lerp(ads,+aim,fade);sprint=lerp(sprint,+p.run,fade);recoil*=Math.exp(-dt*14)
    runTime+=dt*(p.run?13:9)*p.move
    bob=lerp(bob,p.move*(1-ads),fade)
    camera.position.set(p.x,p.y+(p.hp?eyeHeight(p):.45)+Math.sin(runTime*2)*.026*bob,p.z)
    const kick=fx.shake*.042
    camera.rotation.set(p.pitch+.009*recoil+kick*Math.sin(s.clock*74),p.yaw+kick*Math.cos(s.clock*58),.006*bob*Math.sin(runTime)+(p.hp?0:.44),'YXZ')
    camera.fov=73-21*ads+4*sprint
    camera.updateProjectionMatrix();camera.updateMatrixWorld()
    weapon.root.visible=!!p.hp
    weapon.update(dt,{ads,reload:p.reload?1-p.reload/RELOAD:0,move:bob,sprint:Math.max(sprint,keys.arc?.86:Math.min(1,p.throwCd*2.1)),swayX:keys.swayX||0,swayY:keys.swayY||0})
    if(mate)showSoldier(friend,mate,dt,true);else friend.root.visible=false
    for(const [i,b] of s.bots.entries())showSoldier(soldier(i),b,dt,role==='guest')
    for(let i=s.bots.length;i<units.length;i++)units[i].root.visible=false
    for(const o of tracers)if(o.visible){
      o.material.opacity=clamp(o.ttl*10,0,.9);o.ttl-=dt
      if(o.ttl<=-.02)o.visible=false
    }
    fx.update(dt,s,p,keys.arc&&p.hp&&p.frags&&!p.throwCd&&!p.reload?sim.trajectory(p):null)
    world.update(dt,s.clock,camera)
    props.update(dt,s.clock,s.active,s.taken,s.broken)
    rescue(s.clock,s.rescue,camera)
    audio.rotor(!paused&&s.rescue>=0?clamp((18-s.rescue)/16,0,1)*clamp(1-dist(p,{x:0,z:32})/105,.18,1):0)
    hud.update(dt,s,id,camera,ads,net.code,waiting)
    if(post)post.render(scene,camera,fx.flash)
    else renderer.render(scene,camera)
  }
  function fresh(){
    over=false;ads=sprint=runTime=bob=recoil=0;other={};pack=[];sendAt=0
    for(const model of [...units,friend]){model.root.visible=false;model.update(1,{dead:false})}
    fx.reset();for(const o of tracers)o.visible=false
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
        if(Math.abs(b.x)<108&&Math.abs(b.z)<98&&dist(b,p)<Math.max(3,(t-lastRemote)*12+2)){
          p.x=b.x;p.z=b.z;p.y=clamp(b.y,heightAt(b.x,b.z),heightAt(b.x,b.z)+1.2)
        }
        p.yaw=b.yaw%(2*Math.PI);p.pitch=clamp(b.pitch,-1.4,1.4)
        p.crouch=clamp(Number(b.crouch)||0,0,1)
        p.run=clamp(b.run,0,1);p.move=clamp(b.move,0,1)
        for(const k of ['use','reload','heal','tap','toggle','throwing','ping'])other[k]=!!(other[k]||b[k])
        other.fire=!!b.fire
        if(other.fire)other.fired=true
        other.aim=!!b.aim;lastRemote=t
      }
    }else if(role==='guest'&&d.t==='state'&&d.s?.players?.[1]&&Array.isArray(d.s?.bots)&&d.s.bots.length<32&&Array.isArray(d.events)){
      const newRound=waiting||round!==d.r
      const old=s.players[1]
      if(newRound){fresh();round=d.r;waiting=false}
      Object.assign(s,d.s)
      const p=s.players[1]
      if(!newRound&&old?.hp&&p.hp&&dist(old,p)<2.9){
        for(const k of ['x','y','z','vy','st','exhausted','step','yaw','pitch','move','run','crouch'])p[k]=old[k]
      }
      for(const e of d.events)if(e&&typeof e.k==='string')event(e)
      if(newRound&&paused&&started)pause()
      if(s.outcome)finish()
    }
  }
  function finish(){
    if(over)return
    over=true;paused=true;input.disable();audio.rotor(0);audio.ambience(false);audio.fx(s.outcome)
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
      if(t-lastRemote>.35)other.fire=false
      if(other.fired)other.fire=true
      other.fired=false
    }
    const count=Math.ceil(dt/.025)
    const p=s.players[id]
    for(let j=0;j<count;j++){
      const step=dt/count
      sim.move(p,keys,step)
      if(!id)sim.tick(step,[keys,other])
      keys.jump=false
      if(!id)for(const k of ['use','heal','reload','toggle','tap','throwing','ping'])keys[k]=other[k]=false
    }
    if(id){
      const {x,y,z,yaw,pitch,move,run}=p
      if(t>=sendAt||keys.tap||keys.toggle||keys.ping||keys.throwing||keys.use||keys.heal||keys.reload||!!keys.fire!==pressed){
        const {aim,fire,use,heal,reload,tap,toggle,throwing,ping}=keys
        pressed=!!fire
        net.send({t:'move',r:round,p:{x,y,z,yaw,pitch,move,run,crouch:p.crouch,aim,fire,use,heal,reload,tap,toggle,throwing,ping}})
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
    playing=started=false;cancelAnimationFrame(frame);paused=true;receivedGuest=false
    input.disable();audio.ambience(false);audio.rotor(0)
  }
  function resume(){
    started=true;paused=false;last=now();input.enable()
    audio.ambience(true)
  }
  return {get playing(){return playing},stop,resume,resize,receive,
    pause(){paused=true;input.disable();audio.ambience(false);audio.rotor(0)},
    addGuest(){if(playing&&role==='host')hud.notice('ARKADAŞIN ODAYA BAĞLANDI')},
    removeGuest(){if(playing&&role==='host'){s.players.length=1;other={};pack=[];receivedGuest=false;hud.notice('ARKADAŞIN AYRILDI')}},
    goSolo(){this.removeGuest();role='solo';hud.notice('BAĞLANTI KOPTU  //  TEK OYUNCU')},
    async start(mode,restart){
      const keep=restart&&receivedGuest&&net.connected
      stop();role=mode;id=+(role==='guest');receivedGuest=keep
      await Promise.all([preloadSoldiers(),preloadWeapon()])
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