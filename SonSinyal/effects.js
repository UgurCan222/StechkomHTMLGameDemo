import * as T from 'three'
import {audio} from './audio.js'
import {clamp,dist} from './sim.js'
const {sin,cos,random}=Math
const rnd=()=>Math.random()*2-1
function smokeMap(){
  const c=document.createElement('canvas')
  c.width=c.height=128
  const ctx=c.getContext('2d')
  for(let i=0;i<88;i++){
    const a=random()*6.28,r=random()*39,x=64+cos(a)*r,y=64+sin(a)*r,d=14+random()*18-r*.26
    const g=ctx.createRadialGradient(x,y,0,x,y,d)
    g.addColorStop(0,'#ffffff2a');g.addColorStop(1,'#ffffff00')
    ctx.fillStyle=g;ctx.fillRect(0,0,128,128)
  }
  return new T.CanvasTexture(c)
}
export function effects(scene,terrain){
  const v=new T.Vector3(),winds=new T.Vector3(1,0,-.32)
  const light=new T.PointLight(0xffb15c,0,13,1.7)
  scene.add(light)
  const arc=new T.Line(new T.BufferGeometry().setFromPoints(Array.from({length:41},()=>new T.Vector3())),new T.LineDashedMaterial({color:0xffcf85,dashSize:.26,gapSize:.12,opacity:.86,transparent:true,depthWrite:false}))
  arc.frustumCulled=false;arc.visible=false;scene.add(arc)
  const ring=new T.Mesh(new T.RingGeometry(.36,.4,36),new T.MeshBasicMaterial({color:0xffcb74,transparent:true,opacity:.88,side:T.DoubleSide}))
  ring.rotation.x=-Math.PI/2;ring.visible=false;scene.add(ring)
  const brass=new T.MeshStandardMaterial({color:0xc98c45,metalness:.68,roughness:.34})
  const grain=new T.MeshStandardMaterial({color:0x41503a,roughness:.72})
  const pin=new T.MeshStandardMaterial({color:0x888477,metalness:.75})
  const casing=new T.CylinderGeometry(.006,.0068,.043,10)
  const shell=new T.SphereGeometry(.078,12,10)
  const shells=Array.from({length:18},()=>{
    const o=new T.Mesh(casing,brass)
    scene.add(o);o.visible=false;o.vel=new T.Vector3()
    return o
  })
  const grenades=Array.from({length:6},()=>{
    const g=new T.Mesh(shell,grain)
    const cap=new T.Mesh(new T.BoxGeometry(.059,.09,.033),pin);cap.position.y=.066
    g.add(cap);g.visible=false;scene.add(g)
    return g
  })
  const map=smokeMap()
  const smoke=Array.from({length:64},()=>{
    const mat=new T.SpriteMaterial({map,transparent:true,opacity:0,depthWrite:false})
    const o=new T.Sprite(mat);o.vel=new T.Vector3();scene.add(o);o.visible=false
    return o
  })
  const stone=new T.IcosahedronGeometry(.029,0)
  const sand=new T.MeshStandardMaterial({color:0x695341})
  const ember=new T.MeshBasicMaterial({color:new T.Color(6,1.4,.24)})
  const bits=Array.from({length:90},()=>{
    const o=new T.Mesh(stone,sand);scene.add(o);o.visible=false;o.vel=new T.Vector3()
    return o
  })
  const marks=Array.from({length:18},()=>{
    const o=new T.Mesh(new T.CircleGeometry(1,16),new T.MeshBasicMaterial({map,transparent:true,color:0x211c14,opacity:.74,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4}))
    o.rotation.order='YXZ';scene.add(o);o.visible=false;return o
  })
  let si=0,mi=0,bi=0,ci=0,shake=0,flash=0
  function setup(o,pt,life){
    o.visible=true;o.position.copy(pt);o.t=0;o.life=life
    return o
  }
  function puff(pos,color,size,age,rise,alpha,glow=false){
    const o=setup(smoke[si++%smoke.length],pos,age)
    o.base=size;o.alpha=alpha
    o.material.color.set(color)
    o.material.blending=glow?T.AdditiveBlending:T.NormalBlending
    o.material.rotation=random()*6.28
    o.vel.set(rnd()*.34,rise,rnd()*.34)
    return o
  }
  function debris(pos,n,speed,fire){
    for(let i=0;i<n;i++){
      const o=setup(bits[bi++%bits.length],pos,.19+random()*(fire?1.15:.47))
      o.vel.set(rnd()*.68,random()*.87+.25,rnd()*.68).multiplyScalar(speed)
      o.material=fire&&i%2===0?ember:sand
      o.scale.setScalar(.38+random()*(fire?1.3:.45))
      if(o.material===ember)o.scale.y=2.5
    }
  }
  function crater(e,size){
    const h=terrain(e.x,e.z)
    if(h<0||Math.abs(h-e.y)>1.2)return
    const o=setup(marks[mi++%marks.length],e,34)
    o.position.y=h+.028
    const a=(terrain(e.x+.22,e.z)-terrain(e.x-.22,e.z))/.44
    const b=(terrain(e.x,e.z+.22)-terrain(e.x,e.z-.22))/.44
    o.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),v.set(-a,1,-b).normalize())
    o.scale.setScalar(size)
  }
  function shot(e,gun,camera,own){
    if(own&&gun?.port){
      gun.port.getWorldPosition(v)
      const o=setup(shells[ci++%shells.length],v,2.7)
      o.vel.set(1.82+random(),1.26+random(),rnd()*.69).applyQuaternion(camera.quaternion)
      o.first=true;o.scale.setScalar(.86)
    }
    if(own&&gun?.muzzle){
      const pt=gun.muzzle.getWorldPosition(v)
      puff(pt,0xbfc3b7,.082,.46,.19,.125)
    }
    if(e.k==='shot'&&e.i<0&&e.solid){
      const water=e.y<.07&&terrain(e.x,e.z)<0
      if(!water){debris(e,6,2.1,false);crater(e,.097)}
      for(let i=0;i<(water?6:3);i++){
        const o=puff(e,water?0xd2f2ed:0xb9a98c,water?.22:.34,.37+random()*.63,water?random()*1.95:random()*.68,.4)
        o.position.addScaledVector(v.set(-e.dx,-e.dy,-e.dz),.13)
      }
    }
  }
  function blast(e,p){
    const distance=dist(e,p)
    shake=Math.max(shake,clamp(1-distance/32,.05,1))
    flash=shake*.31
    light.position.copy(e);light.position.y+=.94;light.intensity=180
    audio.fx('boom')
    crater(e,2.65)
    debris(e,58,9.5,true)
    for(let i=0;i<27;i++){
      const fire=i<12
      const o=puff(e,fire?0xffa13a:i%3?0x38312a:0x857158,1.3+random()*2.2,fire?.21+random()*.52:2.4+random()*2,2+random()*3,fire?.97:.76,fire)
      if(fire)o.material.color.multiplyScalar(4.7)
      o.position.add(v.set(rnd()*.73,random()*.65,rnd()*.73))
      o.vel.x+=rnd()*2.6;o.vel.z+=rnd()*2.6
    }
  }
  function update(dt,s,p,path){
    arc.visible=ring.visible=!!path?.length
    if(path?.length){
      const geo=arc.geometry
      path.forEach((a,i)=>geo.attributes.position.setXYZ(i,...a))
      geo.attributes.position.needsUpdate=true;geo.setDrawRange(0,path.length)
      arc.computeLineDistances()
      ring.position.set(...path[path.length-1])
      ring.position.y+=.05
    }
    for(let j=0;j<grenades.length;j++){
      const o=grenades[j],g=s.grenades[j]
      o.visible=!!g
      if(g){o.position.copy(g);o.rotation.x=g.life*9}
    }
    light.intensity*=Math.exp(-dt*16);shake*=Math.exp(-dt*7);flash*=Math.exp(-dt*15)
    for(const list of [smoke,bits,shells,marks])for(const o of list){
      if(!o.visible)continue
      o.t+=dt
      if(o.t>o.life){o.visible=false;continue}
      if(list===marks){o.material.opacity=clamp(o.life-o.t,0,.9);continue}
      const f=o.t/o.life
      if(list===smoke){
        o.position.addScaledVector(o.vel,dt);o.position.addScaledVector(winds,dt*.52)
        o.vel.multiplyScalar(Math.exp(-dt*1.8))
        o.scale.setScalar(o.base*(.5+f*1.9));o.material.opacity=o.alpha*(1-f)**1.45
        o.material.rotation+=dt*.38
      }else{
        o.vel.y-=dt*10.5
        o.position.addScaledVector(o.vel,dt)
        const floor=terrain(o.position.x,o.position.z)+.012
        if(o.position.y<=floor&&o.vel.y<0){
          if(list===bits){o.visible=false;continue}
          if(o.first){o.first=false;audio.fx('brass')}
          o.position.y=floor;o.vel.y*=-.28;o.vel.x*=.68;o.vel.z*=.68
          if(o.vel.y<.45){o.vel.set(0,0,0);o.rotation.z=Math.PI/2}
        }else{o.rotation.x+=dt*14;o.rotation.z+=dt*23}
      }
    }
  }
  function reset(){
    for(const list of [smoke,bits,shells,marks,grenades])for(const o of list)o.visible=false
    arc.visible=ring.visible=false;light.intensity=shake=flash=0
  }
  return {shot,blast,update,reset,get flash(){return flash},get shake(){return shake}}
}