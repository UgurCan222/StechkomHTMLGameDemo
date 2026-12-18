// First-person rig. Model sources and licenses: assets/gun/CREDITS.txt.
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

let parts
export async function preloadWeapon(){
 const loader=new GLTFLoader()
 parts??=await Promise.all(['carbine','mp5','m870','awm','holo'].map(async key=>(await loader.loadAsync(new URL('./assets/gun/'+key+'.glb',import.meta.url).href)).scene))
}

const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
const Q=()=>new T.Quaternion()
const {sin,cos,PI}=Math
const smooth=T.MathUtils.smoothstep
function adjustArms(rig,slot){
 rig.updateMatrixWorld(true)
 const joint=name=>rig.getObjectByName(name)
 const snap=name=>{
   const bone=joint(name)
   return {bone,p:bone.getWorldPosition(V()),q:bone.getWorldQuaternion(Q()),local:bone.parent.matrixWorld.clone().invert(),invQ:bone.parent.getWorldQuaternion(Q()).invert()}
 }
 const hand=snap('IK_Hand_Cntrl_L'),elbow=snap('Forearm_L'),shoulder=snap('UpArm_L')
 const forearm=hand.p.clone().sub(elbow.p).normalize(),upper=elbow.p.clone().sub(shoulder.p).normalize()
 function place(joint,p,q){
   const bone=joint.bone
   bone.position.copy(p).applyMatrix4(joint.local)
   bone.quaternion.copy(joint.invQ).multiply(q)
 }
 // Lay the support thumb alongside the left rail.
 const thumb=snap('Bone_L020')
 if(!slot)place(thumb,thumb.p,Q().setFromEuler(new T.Euler(-.96,0,-.18)).multiply(thumb.q))
 const vec=V(),w=V(),e=V(),upperP=V(),rotation=Q(),delta=Q(),turn=new T.Euler()
 return (grip,out,slide,tilt)=>{
   const transit=sin(PI*grip)
   w.set(-.006*grip-.076*transit,-.182*grip-.064*transit,.275*grip).add(hand.p).add(slide)
   e.set(-.342-.144*grip-.106*out,-.215-.175*grip+slide.y*.88,.094+.315*grip+.125*out)
   upperP.set(-.44,-.23,.658)
   rotation.setFromEuler(turn.set(.28*grip+tilt,-.34*grip,-.19*grip)).multiply(hand.q)
   place(hand,w,rotation)
   delta.setFromUnitVectors(upper,vec.copy(e).sub(upperP).normalize())
   place(shoulder,upperP,delta.multiply(shoulder.q))
   shoulder.bone.updateMatrix()
   elbow.local.copy(shoulder.bone.matrix).invert().multiply(shoulder.local)
   elbow.invQ.copy(shoulder.bone.quaternion).invert().multiply(shoulder.invQ)
   delta.setFromUnitVectors(forearm,vec.copy(w).sub(e).normalize())
   place(elbow,e,delta.multiply(elbow.q))
   elbow.bone.scale.y=w.distanceTo(e)/.41564
 }
}
function surfaces(rig,sight,intensity){
 const seen=new Set()
 const patina=texture(512,g=>{
   let seed=37219
   const rand=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296
   const image=g.createImageData(512,512)
   for(let y=0;y<512;y++)for(let x=0;x<512;x++){
     const k=(512*y+x)*4
     const v=127+101*(rand()-.5)+11*sin(PI*x/16+sin(y*PI/64))+16*sin(PI*y/64+cos(x*PI/128))
     image.data[k]=image.data[k+1]=image.data[k+2]=v
     image.data[k+3]=255
   }
   g.putImageData(image,0,0)
   for(let i=0;i<440;i++){
     const x=rand()*512-256,y=rand()*512-256,len=rand()**4*43
     g.beginPath();g.moveTo(x,y);g.lineTo(x+len,y+(rand()-.5)*len*.38)
     g.strokeStyle=rand()>.36?'#eee8d5bc':'#171e1ccb'
     g.lineWidth=.3+rand()*1.3;g.stroke()
   }
 })
 patina.colorSpace=T.NoColorSpace
 patina.wrapS=patina.wrapT=T.RepeatWrapping
 for(const group of [rig,sight])group.traverse(o=>{
   if(!o.isMesh)return
   if(!o.material.map){o.material.color.set(0x244150);o.material.roughness=.13;o.material.metalness=.74;return}
   o.frustumCulled=false;o.receiveShadow=true
   const m=o.material
   if(seen.has(m))return
   seen.add(m)
   const arm=m.name==='arms',optic=group===sight
   for(const t of [m.map,m.normalMap,m.metalnessMap,m.roughnessMap,m.aoMap])if(t)t.anisotropy=8
   m.metalness=arm?.04:optic?.69:.70
   m.roughness=arm?1.11:1.13
   m.envMapIntensity=1.3
   m.aoMapIntensity=.92
   if(arm)m.color.setRGB(1.37,1.49,1.28)
   if(optic)m.color.setRGB(4.75,5.05,5.2)
   m.customProgramCacheKey=()=>arm?'cuff-v1':optic?'optic-v1':'rifle-v1'
   m.onBeforeCompile=s=>{
     s.uniforms.fireBounce=intensity
     if(!arm){
       s.uniforms.patina={value:patina}
       s.fragmentShader='uniform sampler2D patina;\n'+s.fragmentShader
         .replace('#include <map_fragment>',`#include <map_fragment>
           float grain = texture2D(patina,vMapUv * 6.3).r - .5;
           float rub = texture2D(patina,vMapUv * 1.65).r - .5;
           diffuseColor.rgb *= 1. + grain*.78 + rub*.44;`)
         .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
           roughnessFactor = clamp(roughnessFactor + grain*.33 + rub*.17,.28,.88);`)
     }
     s.fragmentShader='uniform float fireBounce;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
       vec3 skyN = inverseTransformDirection(normal,viewMatrix);
       vec3 facing = normal;
       float hemi = clamp(0.58 + skyN.y*.42,0.,1.);
       float fres = pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
       vec3 wrapLight = mix(vec3(1.13,.95,.75),vec3(.79,.92,1.14),hemi);
       vec3 bounce = diffuseColor.rgb*wrapLight*(.19+.42*hemi);
       outgoingLight += (bounce*${arm?'0.64':optic?'0.85':'0.36'} + wrapLight*(.0035+.017*fres)) * (.5+.5*ambientOcclusion);
       float softKey = max(0., dot(normal, normalize(vec3(-.54,.74,.58))));
       vec3 skyReflection = reflect(normalize(-vViewPosition), normal);
       float glare = max(0., dot(skyReflection, normalize(vec3(-.24,.47,.85))));
       float sun = max(0., dot(skyReflection, normalize(vec3(.6,.77,-.2))));
       outgoingLight += (${arm?'0.1':'1.'}) * (vec3(.025,.036,.047)*pow(glare,3.) + vec3(.24,.26,.28)*pow(sun,8.) + diffuseColor.rgb * (.18*softKey)) * ambientOcclusion;
       outgoingLight += fireBounce * vec3(1.,.48,.14)*(.035+diffuseColor.rgb)*pow(max(.0,1.-facing.z),2.8);
       #include <opaque_fragment>
     `)
   }
 })
}


function copyRig(template){
 const rig=template.clone(true), links=new Map(), mats=new Map()
 function register(a,b){
   links.set(a,b)
   if(b.material){
     if(!mats.has(a.material))mats.set(a.material,a.material.clone())
     b.material=mats.get(a.material)
   }
   for(let i=0;i<a.children.length;i++)register(a.children[i],b.children[i])
 }
 register(template,rig)
 for(const [a,b] of links)if(a.isSkinnedMesh){
   b.skeleton=a.skeleton.clone()
   b.skeleton.bones=a.skeleton.bones.map(j=>links.get(j))
   b.bind(b.skeleton,a.bindMatrix)
 }
 return rig
}

function texture(n,paint){
 const c=document.createElement('canvas')
 c.width=c.height=n
 const ctx=c.getContext('2d')
 ctx.translate(n/2,n/2)
 paint(ctx,n)
 const tex=new T.CanvasTexture(c)
 tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4
 return tex
}
function lens(sight){
 const pane=(w,h,z,map)=>{
   const glass=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false}))
   sight.add(glass);glass.position.set(0,0,z)
   return glass
 }
 const glass=pane(.064,.049,0,texture(256,g=>{
   const wash=g.createLinearGradient(-10,-124,27,125)
   wash.addColorStop(0,'#83cddd72');wash.addColorStop(.39,'#328cae35');wash.addColorStop(.66,'#4079961e');wash.addColorStop(1,'#ebb47050')
   g.fillStyle=wash;g.fillRect(-128,-128,256,256)
   for(let i=0;i<150;i++){
     g.fillStyle='rgba(255,246,200,'+Math.random()*.14+')'
     g.fillRect(Math.random()*256-128,Math.random()*256-128,Math.random()*2,Math.random()*2)
   }
 }))
 glass.renderOrder=10
 const dot=pane(.015,.015,.076,texture(256,g=>{
   const halo=g.createRadialGradient(0,0,0,0,0,103)
   halo.addColorStop(0,'#fff');halo.addColorStop(.13,'#ff2c00');halo.addColorStop(.21,'#ff180090');halo.addColorStop(.4,'#d5140022');halo.addColorStop(1,'#b8140000')
   g.fillStyle=halo;g.fillRect(-120,-120,240,240)
   g.lineWidth=8;g.strokeStyle='#ff2e16';g.shadowColor='#ff0803';g.shadowBlur=9
   g.beginPath();g.arc(0,0,86,0,2*PI);g.stroke()
   for(let j=0;j<4;j++){
     g.rotate(PI*.5);g.beginPath();g.moveTo(76,0);g.lineTo(113,0);g.stroke()
   }
 }))
 dot.renderOrder=11
 return dot
}

// Stencilled markings sit on the receiver's two flat side panels.
function markings(rig){
 function add(x,y,z,w,h,paint){
   const map=texture(384,g=>{
     paint(g)
     g.globalCompositeOperation='destination-out'
     for(let i=0;i<9200;i++)g.fillRect(Math.random()*384-192,Math.random()*384-192,Math.random()*11,Math.random()*5)
   })
   const mat=new T.MeshStandardMaterial({map,transparent:true,depthWrite:false,roughness:.78,metalness:.23})
   const plane=new T.Mesh(new T.PlaneGeometry(w,h),mat)
   plane.position.set(x,y,z);plane.rotation.y=-PI/2
   rig.add(plane)
 }
 add(-.0285,.028,.015,.067,.048,g=>{
   g.textAlign='center';g.fillStyle='#c9c2a7'
   g.font='900 148px Arial';g.fillText('04',0,-8)
   g.font='bold 66px monospace';g.fillText('K / 2071',0,83)
   for(let i=0;i<49;i++)g.fillRect(-135+i*5.5,100,1+Math.random()*3.6,31)
 })
 add(-.02255,.044,.173,.077,.041,g=>{
   g.textAlign='left';g.fillStyle='#c3c0b2'
   g.font='bold 75px monospace';g.fillText('M4A1',-155,-50)
   g.font='bold 61px monospace';g.fillText('5.56 MM',-155,33)
   g.fillStyle='#ff7a31';g.fillRect(-155,77,81,16)
 })
}
function muzzleLight(origin){
 const burst=texture(256,g=>{
   const hot=g.createRadialGradient(0,0,2,0,0,128)
   hot.addColorStop(0,'white');hot.addColorStop(.125,'#fff4b9');hot.addColorStop(.27,'#ffbf4ace');hot.addColorStop(.45,'#fc642695');hot.addColorStop(1,'#f5580000')
   g.fillStyle=hot
   g.globalAlpha=.58;g.fillRect(-128,-128,256,256)
   g.globalAlpha=1;g.beginPath()
   for(let i=0;i<184;i++){
     const r=i*2*PI/184
     const p=(.27+.73*Math.pow(Math.abs(cos(2.5*r)),8))*(65+Math.random()*63)
     g.lineTo(p*sin(r),p*cos(r))
   }
   g.fill()
   for(let i=0;i<180;i++){
     g.rotate(Math.random()*PI);g.fillRect(Math.random()*98,Math.random()*6,2+Math.random()*21,.6+Math.random()*2)
   }
 })
 const jet=new T.Sprite(new T.SpriteMaterial({map:burst,depthWrite:false,blending:T.AdditiveBlending,transparent:true,toneMapped:false}))
 jet.visible=false;jet.position.z=-.075;origin.add(jet)
 const vapor=texture(128,g=>{
   for(let j=0;j<60;j++){
     const x=(Math.random()-.5)*63,y=(Math.random()-.5)*63,r=9+Math.random()*24
     const cloud=g.createRadialGradient(x,y,0,x,y,r)
     cloud.addColorStop(0,'#b6c3c33c');cloud.addColorStop(1,'#b2bac000')
     g.fillStyle=cloud;g.fillRect(-64,-64,128,128)
   }
 })
 const smoke=new T.Sprite(new T.SpriteMaterial({map:vapor,depthWrite:false,transparent:true,opacity:0}))
 origin.add(smoke);smoke.visible=false
 let age=1
 return (dt,shot)=>{
   age=shot?0:age+dt
   if(shot){
     jet.material.rotation=Math.random()*PI
     jet.scale.setScalar(.49+Math.random()*.18)
     smoke.material.rotation=Math.random()*PI
   }
   jet.visible=age<.052
   jet.material.opacity=Math.max(0,1-age*20)
   smoke.visible=age<.32
   if(smoke.visible){
     smoke.material.rotation+=dt*.78
     smoke.position.set(-.12*age,.48*age,-.18-.63*age)
     smoke.material.opacity=.22*(1-smooth(age,.034,.32))
     smoke.scale.setScalar(.15+age*1.86)
   }
   return jet.material.opacity
 }
}

export function createWeapon(camera){
 const root=new T.Group()
 camera.add(root)
 const rigs=[0,1,2,3].map(i=>buildWeapon(root,i,camera))
 let slot=0,swap=0
 for(const [i,rig] of rigs.entries())rig.root.visible=!i
 return {root,get muzzle(){return rigs[slot].muzzle},get port(){return rigs[slot].port},
   fire(){rigs[slot].fire()},
   update(dt,options){
     const index=options.slot||0
     if(slot!==index){
       rigs[slot].root.visible=false;slot=index;rigs[slot].root.visible=true
       rigs[slot].update(1,{});swap=1
     }
     swap=Math.max(0,swap-dt*4.25)
     root.position.y=-.16*swap**2;root.rotation.x=-.32*swap
     rigs[slot].update(dt,options)
   }}
}
function buildWeapon(parent,slot,camera){
 const root=new T.Group(),gun=new T.Group()
 parent.add(root);root.add(gun)
 const rig=copyRig(parts[slot]),sight=slot<2?copyRig(parts[4]):new T.Group()
 gun.add(rig,sight)
 const h=[.255,.246,.195,.24][slot]
 sight.position.set(0,h,slot===1?.024:.161)
 sight.visible=slot<2
 const grab=k=>rig.getObjectByName(k)
 const port=grab('EjectionPort'),muzzle=grab('MuzzleSocket')
 if(!slot)grab('RearIronSight').visible=false
 const leftArm=adjustArms(rig,slot)
 root.scale.setScalar(.3)
 const pump=grab('Pump'),pumpZ=pump?.position.z,bolt=grab('ChargingHandle'),boltZ=bolt?.position.z
 const mag=grab('Magazine')||new T.Group(),socket=mag.position.clone(),offset=V()
 const intensity={value:0}
 surfaces(rig,sight,intensity)
 if(!slot)markings(rig)
 const dot=lens(sight),fx=muzzleLight(muzzle)
 const sightInv=new T.Matrix4(),direction=V(),invRotation=Q()
 let cycle=3,recoil=0,lateral=0,pending=false,phase=0,clock=0
 function fire(){pending=true}
 function update(dt,{ads=0,reload=0,sprint=0,move=0,swayX=0,swayY=0}={}){
   const a=1-ads
   clock+=dt
   phase+=dt*move*(8.1+4.2*sprint)
   if(dt>.25){pending=false;recoil=lateral=0}
   recoil*=Math.exp(-dt*22);lateral*=Math.exp(-dt*20)
   cycle+=dt;if(pending){cycle=0;recoil=Math.min(1.85,recoil+(slot>1?1.75:.86));lateral=Math.random()-.5}
   intensity.value=fx(dt,pending);pending=false
   const grasp=smooth(reload,.04,.23)-smooth(reload,.735,.955)
   const out=smooth(reload,.226,.43)-smooth(reload,.514,.72)
   const load=sin(smooth(reload,0,.97)*PI)
   // The magazine moves straight down until fully clear of the receiver.
   // Both hand and magazine use the same displacement throughout the swap.
   const clear=smooth(out,.25,.94)
   offset.set(-.075*clear,-.57*out,.086*clear)
   mag.position.copy(socket).add(offset)
   mag.rotation.x=.18*clear
   if(pump){
     const rack=smooth(cycle,.14,.32)-smooth(cycle,.36,.55)
     pump.position.z=pumpZ+rack*.165
     offset.set(-.12*load,-.14*load,rack*.165+.12*load)
   }
   if(slot===3&&bolt)bolt.position.z=boltZ+.15*(smooth(cycle,.23,.43)-smooth(cycle,.5,.73))
   leftArm(grasp,out,offset,mag.rotation.x)
   const breath=.0038*sin(clock*1.72),walk=move*.013*sin(phase),step=move*.010*sin(phase*2)
   const width=Math.min(1,.21+camera.aspect*.57)
   const flutter=.005*sin(clock*1.09)+.022*swayX
   const tap=.019*Math.exp(-Math.pow((reload-.73)/.033,2))
   gun.position.set(
     (.34*width+walk+flutter)*a-.031*load,
     -h+(-.165+breath+step-.018*swayY)*a-.077*sprint+.118*load+tap-.004*recoil,
     -.734-(slot===3?.27:slot===2?.13:slot===1?-.02:0)+.168*ads-.083*load+.063*recoil
   )
   gun.rotation.set(
     (.111+breath+.017*swayY+step*.63)*a-.207*sprint+.14*load+recoil*(.015+.035*a)-tap,
     (.23*width+flutter*.7+walk*.86)*a+.652*sprint-.09*load+.021*lateral,
     (-.066-.029*swayX+walk)*a-.19*sprint-.68*load+.012*lateral,'YXZ'
   )
   dot.visible=ads>.91
   dot.material.opacity=smooth(ads,.91,.99)
   if(dot.visible){
     // A collimated reticle stays on the sight line during the last part of ADS.
     const q=dot.position
     gun.updateMatrix()
     q.set(0,0,-.33).applyMatrix4(sightInv.copy(gun.matrix).invert())
     const dir=direction.set(0,0,-1).applyQuaternion(invRotation.copy(gun.quaternion).invert())
     q.addScaledVector(dir,(sight.position.z+.076-q.z)/dir.z).sub(sight.position)
     dot.visible=Math.abs(q.x)<.025&&Math.abs(q.y)<.021
   }
 }
 update(0)
 return {root,muzzle,port,update,fire}
}