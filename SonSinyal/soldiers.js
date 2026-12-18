// The compact skinned rig is in metres, with +Y up and -Z forward.
// Model credits and details of the re-rig are in assets/soldiers/CREDITS.txt.
import * as T from 'three'
const V=(...a)=>new T.Vector3(...a),Q=()=>new T.Quaternion(),axisY=V(0,1,0),axisZ=V(0,0,1)
const {sin,cos,sqrt,abs,min,max,PI}=Math
const clamp=(x,a,b)=>max(a,min(x,b)),eps=1e-6
const sides=['R','L'],names=['P','S','C','H','RA','RE','RW','RU','RK','RF','LA','LE','LW','LU','LK','LF']
const rootURL=new URL('./assets/soldiers/',import.meta.url)
let ready,rest,geometry,allied,weaponGeometry,suit,metal,mask,flame
async function geometryFrom(name){
 const response=await fetch(new URL(name+'.bin',rootURL))
 if(!response.ok)throw Error('Asker modeli yüklenemedi.')
 const buffer=await response.arrayBuffer()
 const meta=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,0,2048)).split('\0')[0])
 let offset=2048
 function take(type,length){
   const a=offset%type.BYTES_PER_ELEMENT?new type(buffer.slice(offset,offset+length*type.BYTES_PER_ELEMENT)):new type(buffer,offset,length)
   offset+=a.byteLength;return a
 }
 const g=new T.BufferGeometry()
 const attr=(key,type,size)=>g.setAttribute(key,new T.BufferAttribute(take(type,meta.v*size),size))
 attr('position',Float32Array,3);attr('uv',Float32Array,2)
 g.setIndex(new T.BufferAttribute(take(Uint16Array,meta.t*3),1))
 if(name==='body'){
  rest=Object.fromEntries(names.map(k=>[k,V(...meta.rest[k])]))
  attr('skinIndex',Uint16Array,4);attr('skinWeight',Float32Array,4)
  g.userData.cap=take(Uint8Array,meta.v)
 }
 g.computeVertexNormals()
 g.farIndex=new T.BufferAttribute(take(Uint16Array,meta.far),1)
 return g
}
async function textureSet(name){
 const loader=new T.TextureLoader()
 const [map,normalMap,rm]=await Promise.all([0,1,2].map(i=>loader.loadAsync(new URL(name+i+'.webp',rootURL).href)))
 map.colorSpace=T.SRGBColorSpace
 for(const a of [map,normalMap,rm]){a.anisotropy=4;a.flipY=false}
 return new T.MeshStandardMaterial({map,normalMap,normalScale:new T.Vector2(.82,-.82),metalnessMap:rm,roughnessMap:rm,metalness:name==='rifle'?.8:.22,roughness:1,vertexColors:name==='suit',side:T.FrontSide})
}
function sprite(stops){
 const c=document.createElement('canvas');c.width=c.height=96
 const ctx=c.getContext('2d'),grad=ctx.createRadialGradient(48,48,1,48,48,47)
 for(const [s,v] of stops)grad.addColorStop(s,v)
 ctx.fillStyle=grad;ctx.fillRect(0,0,96,96)
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace
 return t
}
function lod(g){
 const far=new T.BufferGeometry()
 for(const [k,a] of Object.entries(g.attributes))far.setAttribute(k,a)
 far.setIndex(g.farIndex);g.far=far
}
function tint(g,friend){
 const a=g.attributes.position, colors=new Float32Array(a.count*3)
 for(let j=0;j<a.count;j++){
  const band=a.getY(j)>1.333&&a.getY(j)<1.413&&abs(a.getX(j))>.19&&a.getZ(j)>-.07
  let col=friend?[.95,1.25,1.35]:[1.24,1.12,.95]
  if(g.userData.cap[j])col=friend?[.23,1.85,1.8]:[1.48,.33,.24]
  if(band)col=friend?[.32,2.25,2.15]:[2.10,.56,.40]
  colors.set(col,j*3)
 }
 g.setAttribute('color',new T.BufferAttribute(colors,3))
}
export function preloadSoldiers(){
 return ready??=Promise.all([geometryFrom('body'),geometryFrom('rifle'),textureSet('suit'),textureSet('rifle')]).then(res=>{
  ;[geometry,weaponGeometry,suit,metal]=res
  allied=new T.BufferGeometry()
  for(const [k,a] of Object.entries(geometry.attributes))allied.setAttribute(k,a)
  allied.setIndex(geometry.index);allied.userData.cap=geometry.userData.cap
  tint(geometry,false);tint(allied,true)
  allied.farIndex=geometry.farIndex
  lod(geometry);lod(allied);lod(weaponGeometry)
  mask=sprite([[0,'#000c'],[.42,'#0007'],[1,'#0000']])
  flame=sprite([[0,'#fffff3'],[.2,'#fff4c6'],[.4,'#ffbd55bf'],[1,'#ef601700']])
 })
}
const sub=(a,b)=>V().subVectors(a,b)
const aim=(a,b)=>Q().setFromUnitVectors(a.normalize(),b.normalize())
const frame=(x,y)=>{
 x.normalize()
 const z=V().crossVectors(x,y).normalize()
 return Q().setFromRotationMatrix(new T.Matrix4().makeBasis(x,V().crossVectors(z,x),z))
}
function hinge(a,b,len1,len2,pole){
 // Analytic two-link inverse kinematics. Shorten the stride if a foot
 // would require hyperextension on a steep slope.
 const d=sub(b,a),l=clamp(d.length(),abs(len1-len2)+.001,len1+len2-.0001)
 d.normalize()
 const along=(len1*len1-len2*len2+l*l)/(2*l)
 pole.addScaledVector(d,-pole.dot(d)).normalize()
 b.copy(a).addScaledVector(d,l)
 return a.clone().addScaledVector(d,along).addScaledVector(pole,sqrt(max(0,len1*len1-along*along)))
}
const rotation=(x,y,z)=>Q().setFromEuler(new T.Euler(x,y,z,'YXZ'))
const distance=(i,j)=>rest[i].distanceTo(rest[j])
function shadow(root,sx,sz){
 const m=new T.Mesh(new T.PlaneGeometry(sx,sz),new T.MeshBasicMaterial({map:mask,depthWrite:false,transparent:true,opacity:.58,polygonOffset:true,polygonOffsetFactor:-2}))
 m.rotation.x=-PI/2;root.add(m);return m
}
// Back-facing shell uses the animated skeleton and the same depth buffer as
// the body. Cover therefore hides the outline along with the soldier.
const edgeMaterial=new T.ShaderMaterial({
 side:T.BackSide,depthWrite:false,toneMapped:false,
 vertexShader:`
 #include <common>
 #include <skinning_pars_vertex>
 void main(){
   #include <beginnormal_vertex>
   #include <skinbase_vertex>
   #include <skinnormal_vertex>
   #include <begin_vertex>
   #include <skinning_vertex>
   vec4 pos=modelViewMatrix*vec4(transformed,1.);
   vec3 n=normalize(normalMatrix*objectNormal);
   vec4 clip=projectionMatrix*pos;
   vec2 dir=n.xy/max(.25,length(n.xy));
   float r=clamp(.0048*clip.w/projectionMatrix[1][1],.006,.09);
   clip.xy+=dir*r*vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
   clip.z+=.0000018*clip.w;
   gl_Position=clip;
 }`,
 fragmentShader:`void main(){
   gl_FragColor=vec4(1.8,.012,.015,1.);
   #include <colorspace_fragment>
 }`
})
export function createSoldier(friendly=false,{heightAt=()=>0,colliders=[],camera=null}={}){
 const root=new T.Group()
 const body=new T.SkinnedMesh(friendly?allied:geometry,suit)
 const bones={},p={},rot={}
 for(const k of names){
   const b=bones[k]=new T.Bone();b.name=k;b.position.copy(rest[k]);p[k]=rest[k].clone();rot[k]=Q()
   root.add(b)
 }
 root.updateMatrixWorld(true);body.bind(new T.Skeleton(Object.values(bones)),new T.Matrix4())
 body.castShadow=body.receiveShadow=true
 body.boundingSphere=new T.Sphere(V(0,.93,0),1.23)
 root.add(body)
 const edge=friendly?null:new T.SkinnedMesh(geometry,edgeMaterial)
 if(edge){
   edge.bind(body.skeleton,body.bindMatrix);edge.boundingSphere=body.boundingSphere
   edge.renderOrder=2;root.add(edge)
 }
 const gun=new T.Mesh(weaponGeometry,metal);root.add(gun);gun.castShadow=gun.receiveShadow=true
 const muzzle=new T.Sprite(new T.SpriteMaterial({map:flame,transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}))
 muzzle.position.set(0,.022,-.605);muzzle.scale.setScalar(.28);muzzle.visible=false;gun.add(muzzle)
 const blob=shadow(root,1.14,.83),feet=[shadow(root,.5,.52),shadow(root,.5,.52)]
 const last=V(),delta=V(),velocity=V(),hitDir=V()
 const worldY=V()
 function floor(x,z){
   const q=root.rotation.y
   return heightAt(root.position.x+x*cos(q)+z*sin(q),root.position.z-x*sin(q)+z*cos(q))-root.position.y
 }
 let phase=Math.random()*6,clock=phase,walk=0,low=0,flinch=0,kick=0,flash=0,aimAngle=0,doll=null,initial=true
 const handRot={R:rotation(0,-1.49,.5),L:rotation(0,1.54,-.43)}
 const stances={R:V(.031,-.12,.15),L:V(-.025,-.099,-.16)}
 function orient(k,b){
  rot[k].copy(aim(sub(rest[b],rest[k]),sub(p[b],p[k])))
 }
 function live(dt,move,pitch,crouch){
  clock+=dt;flinch*=Math.exp(-dt*10);kick*=Math.exp(-dt*17)
  const smooth=1-Math.exp(-dt*14)
  walk+=(move-walk)*smooth;low+=(crouch-low)*smooth
  aimAngle+=(clamp(pitch,-.88,.88)-aimAngle)*smooth
  const speed=velocity.length()
  phase+=dt*clamp(speed*4.8+2.4,6.6,14)
  const stride=clamp(.13+speed*.072,.19,.38)*walk*(1-.33*low)
  const side=clamp(velocity.x/max(.15,speed),-1,1)
  const forward=velocity.z/max(.15,speed)
  const pivot=sin(phase)*walk
  const dy=.005*sin(2.7*clock)-.024*walk*cos(phase*2)
  p.P.set(.028*pivot,.999+dy-.405*low-.034*walk,.048*low)
  rot.P.copy(rotation(.04,.095*pivot,-.026*pivot))
  const bend=-.16-.19*low-.075*walk+aimAngle*.56+flinch*.11
  rot.C.copy(rotation(bend,-.46+sin(phase+.4)*.035*walk-.12*flinch,-.038+.021*pivot+flinch*.1*hitDir.x))
  rot.S.copy(rot.P).slerp(rot.C,.55)
  p.S.copy(sub(rest.S,rest.P).applyQuaternion(rot.S)).add(p.P)
  p.C.copy(sub(rest.C,rest.S).applyQuaternion(rot.C)).add(p.S)
  p.H.copy(sub(rest.H,rest.C).applyQuaternion(rot.C)).add(p.C)
  rot.H.copy(rotation(-.17+aimAngle*.84+flinch*.21,.093+.018*sin(clock*1.1),-.23+.03*pivot))
  const gp=gun.position.copy(p.H)
  gun.quaternion.copy(rotation(aimAngle+.009*sin(2*clock)+kick*.071+.021*pivot,.013*pivot,-.032+.019*pivot))
  gp.add(V(.107,.045-.023*walk+kick*.013,-.255+kick*.045).applyQuaternion(gun.quaternion))
  for(const key of sides){
   let r=key==='R'?1:-1
   const a=key+'A',e=key+'E',w=key+'W',u=key+'U',k=key+'K',f=key+'F'
   p[a].copy(sub(rest[a],rest.C).applyQuaternion(rot.C)).add(p.C)
   p[w].copy(stances[key]).applyQuaternion(gun.quaternion).add(gp)
   p[e].copy(hinge(p[a],p[w],distance(a,e),distance(e,w),V(r*.65,-1,.48)))
   orient(a,e);orient(e,w)
   rot[w].copy(gun.quaternion).multiply(handRot[key])
   p[u].copy(sub(rest[u],rest.P).applyQuaternion(rot.P)).add(p.P)
   const lift=max(0,r*cos(phase))*walk,travel=r*sin(phase)*stride
   p[f].set(r*(.178+.058*low-.046*walk)+travel*side*.66,0,r*.12*(1-walk)-.033+travel*forward)
   p[f].y=.124+lift**1.4*(.12+.05*walk)+clamp(floor(p[f].x,p[f].z),-.11,.13)
   p[k].copy(hinge(p[u],p[f],distance(u,k),distance(k,f),V(r*(.21+.18*low),.05,-1)))
   orient(u,k);orient(k,f)
   rot[f].copy(rotation(-lift*.39,r*.22-.23*side*walk,0))
  }
 }
 function placeShadow(obj,at,opacity){
  let x=at.x,z=at.z,h=floor(x,z)
  obj.position.set(x,h+.029,z)
  obj.material.opacity=opacity
  if(opacity>0){
   worldY.set(h-floor(x+.16,z),.16,h-floor(x,z+.16)).normalize()
   obj.quaternion.setFromUnitVectors(axisZ,worldY)
  }
 }
 function update(dt,{move=0,pitch=0,dead=false,impact=null,crouch=0}={}){
  dt=clamp(dt,0,.15)
  const far=camera&&camera.position.distanceToSquared(root.position)>24**2
  const main=friendly?allied:geometry
  body.geometry=far?main.far:main
  if(edge){edge.geometry=body.geometry;edge.visible=!dead}
  gun.geometry=far?weaponGeometry.far:weaponGeometry
  gun.castShadow=!far
  for(const foot of feet)foot.visible=!far
  const yaw=root.rotation.y
  if(initial||dt>.13||root.position.distanceToSquared(last)>4){last.copy(root.position);velocity.set(0,0,0);initial=false}
  if(dt>.0001){
   delta.subVectors(root.position,last).applyAxisAngle(axisY,-yaw);delta.y=0
   velocity.lerp(delta.multiplyScalar(1/dt).clampLength(0,8),1-Math.exp(-dt*12))
  }
  last.copy(root.position)
  if(dead){
   if(!doll){
    doll=ragdoll(root,p,rot,gun,impact,velocity,floor,colliders)
    body.frustumCulled=false
    blob.scale.set(1.55,2.05,1)
   }
   if(!doll(dt))return
  }else{
   if(doll){doll=null;body.frustumCulled=true;blob.scale.set(1,1,1);kick=flinch=walk=low=0}
   live(dt,move,pitch,+crouch||0)
  }
  for(const k of names){bones[k].position.copy(p[k]);bones[k].quaternion.copy(rot[k])}
  muzzle.visible=flash>0&&!dead
  flash-=dt
  placeShadow(blob,p.P,dead?.73:.49)
  if(!far){placeShadow(feet[0],p.RF,.69);placeShadow(feet[1],p.LF,.69)}
 }
 update(.1,{})
 return {root,muzzle,update,fire(){kick=1;flash=.047;muzzle.material.rotation=Math.random()*6},
   hit(v){flinch=1;hitDir.set(v?.dx||.1,v?.dy||0,v?.dz||0).applyAxisAngle(axisY,-root.rotation.y)}}
}


// Position-based ragdoll. The torso and loose rifle are separate
// constellations of particles, reconstructed into rigid frames after each step.
// Limb joint positions drive the very same skin as the living character.
function ragdoll(root,p,rot,gun,impact,velocity,floor,colliders){
 const h=1/90, yaw=root.rotation.y
 const t=impact||{}, power=clamp(t.power||1,.75,5)
 const local=q=>q.applyAxisAngle(axisY,-yaw)
 const at=local(V(t.x??root.position.x,t.y??root.position.y+1.45,t.z??root.position.z).sub(root.position))
 const dir=local(V(t.dx||0,t.dy||0,t.dz||0))
 if(dir.lengthSq()<.01)dir.set(0,.025,1)
 dir.normalize()
 const radius={P:.141,C:.174,H:.113,N:.134,A:.093,E:.091,W:.083,U:.096,K:.091,F:.084,T:.069}
 const mass={P:12,C:15,H:5,N:5,A:4,E:2,W:1.65,U:7,K:4,F:2,T:1}
 const points={},list=[],links=[]
 const armFrame=()=>frame(sub(p.RA,p.LA),sub(p.H,p.P))
 const hipFrame=()=>frame(sub(p.RU,p.LU),sub(p.C,p.P))
 const armOffset=armFrame().invert().multiply(rot.C)
 const hipOffset=hipFrame().invert().multiply(rot.P)
 const rel=sub(p.S,p.P).applyQuaternion(rot.P.clone().invert())
 const wrist={},orig={},feet={}
 const inverseUpper=rot.C.clone().invert(),inverseLower=rot.P.clone().invert()
 const seed=sin(root.position.x*6.38+root.position.z*1.81+at.y*8.2)
 const twist=sin(root.position.x*1.93+root.position.z*.611+at.y*6.81+yaw*5.1)
 const impactSide=clamp(at.x*4,-.9,.9)
 const spin=(twist*.85+impactSide*.64)*min(1.8,power)
 const sweep=sin(yaw*2.14+at.x*32+root.position.z*.904+root.position.x*18.118)
 const buckle=at.y<1.12||sweep<-.66
 function particle(k,pos,r=radius[k.at(-1)],m=mass[k.at(-1)],drop=false){
  p[k]=pos
  const d=pos.distanceTo(at)
  const push=dir.clone().multiplyScalar((.25+min(1.4,pos.y)*.51+Math.exp(-d*d*8)*2.55)*power)
  push.addScaledVector(velocity,.72)
  push.y+=power>1.5?power*.94:.16
  const side=k[0]==='R'?1:-1
  const upper=clamp((pos.y-.83)*1.4,0,1)
  // An off-centre blow imparts angular momentum about the torso.
  // The legs carry the remaining momentum when the knees give way.
  push.x+=seed*.53*pos.y+spin*(pos.z*2.9+upper*.76)
  push.z-=spin*pos.x*4.8
  if(!drop){
   if(buckle){
    push.addScaledVector(dir,(1-upper)*.47-upper*.43)
    push.y-=1.13*(1-upper)
    push.x+=upper*sweep*1.22
   }
   if(k.endsWith('F')||k.endsWith('T')){
    push.x+=side*.52+twist*.81
    push.z+=side*sweep*.96+(buckle?.71:-.22)
   }
  }
  if(k.endsWith('K')){
   push.z-=.54+(buckle?.97:0)+sweep*side*.44
   push.x+=side*.52
  }
  if(k.endsWith('E')||k.endsWith('W')){
    push.x+=side*(1.85+side*sweep*1.16)
    push.z+=.78*seed-1.1+side*twist*.78
    push.y-=1.64+side*seed*1.32
  }
  if(drop)push.add(V((seed<0?-1:1)*1.25+sin(pos.y*17)*.39,.26+1.23*pos.z,-1.04)).addScaledVector(dir,-.65*power)
  const b={pos,prev:pos.clone().addScaledVector(push,-h),r,inv:1/m}
  list.push(b);points[k]=b
 }
 function link(a,b,lo,hi,weight=1){
   const A=points[a],B=points[b],rest=A.pos.distanceTo(B.pos)
   const ratio=A.inv/(A.inv+B.inv)
   links.push({a:A.pos,b:B.pos,lo:lo??rest,hi:hi??rest,wa:ratio*weight,wb:(1-ratio)*weight})
 }
 for(const k of names)if(k!=='S')particle(k,p[k])
 const head=V(0,.175,-.031).applyQuaternion(rot.H)
 particle('N',p.H.clone().add(head))
 const body=['P','C','H','RA','LA','RU','LU']
 for(let i=0;i<body.length;i++)for(let j=0;j<i;j++)link(body[i],body[j])
 link('H','N');link('C','N',.291,.372,.75)
 link('RA','N',.194,.363,.54);link('LA','N',.194,.363,.54)
 for(const s of sides){
   const a=s+'A',e=s+'E',w=s+'W',u=s+'U',k=s+'K',f=s+'F',toe=s+'T'
   wrist[s]=rot[w].clone();orig[s]=sub(p[w],p[e])
   feet[s]=V(0,-.051,-.155).applyQuaternion(rot[f])
   particle(toe,p[f].clone().add(feet[s]))
   link(a,e);link(e,w);link(a,w,.115,.504)
   link(u,k);link(k,f);link(f,toe);link(u,f,.325,.824)
   link(k,toe,.391,.554)
   link('H',e,.233,.53,.45);link('C',e,.168,.57,.36);link('C',w,.193,.718,.45)
   link('P',e,.18,.85,.25);link('P',w,.181,1.04,.22)
   link('P',k,.32,.62,.32);link('H',k,.53,1.09,.22)
   link('C',k,.377,.995,.24)
 }
 link('LK','RK',.221,.78);link('LF','RF',.197,1.1)
 link('LK','RF',.23,1.21,.44);link('RK','LF',.23,1.21,.44)
 link('LE','N',.212,.66,.53);link('RE','N',.212,.66,.53)
 link('RW','LW',.13,1.22)
 const gunPts=[['G',0,.055],['Rear',.30,.036],['Barrel',-.548,.036]]
 for(const [n,z,r] of gunPts)particle(n,V(0,0,z).applyQuaternion(gun.quaternion).add(gun.position),r,1.35,true)
 particle('Grip',V(0,-.177,-.063).applyQuaternion(gun.quaternion).add(gun.position),.039,1,true)
 particle('Rail',V(.033,.067,0).applyQuaternion(gun.quaternion).add(gun.position),.035,.8,true)
 const gunNames=['G','Rear','Barrel','Grip','Rail']
 for(let i=0;i<gunNames.length;i++)for(let j=0;j<i;j++)link(gunNames[i],gunNames[j])
 const near=colliders.filter(c=>Math.hypot(c.x-root.position.x,c.z-root.position.z)<10+max(c.r||0,c.w||0,c.d||0)&&c.crateIndex===undefined)
 const cx=cos(yaw),sz=sin(yaw),vx=root.position.x,vz=root.position.z,vy=root.position.y
 function contact(b){
   const a=b.pos,r=b.r
   let base=floor(a.x,a.z)
   let X=vx+a.x*cx+a.z*sz,Z=vz-a.x*sz+a.z*cx
   for(const c of near){
    const top=c.y+c.h-vy
    if(a.y>top+r||a.y<c.y-vy-r)continue
    let dx=X-c.x,dz=Z-c.z
    if(c.r==null){dx-=clamp(dx,-c.w*.5,c.w*.5);dz-=clamp(dz,-c.d*.5,c.d*.5)}
    const limit=(c.r||0)+r
    if(dx*dx+dz*dz>=limit*limit)continue
    if(a.y>top-.031||b.prev.y>top||dx*dx+dz*dz<eps){base=max(base,top);continue}
    const corr=limit/sqrt(dx*dx+dz*dz)-1
    a.x+=(cx*dx-sz*dz)*corr;a.z+=(sz*dx+cx*dz)*corr
   }
   if(a.y<base+r){
    const change=base+r-a.y
    a.y=base+r
    const drag=clamp(.2+change*26,.2,.86)
    b.prev.x+=(a.x-b.prev.x)*drag
    b.prev.z+=(a.z-b.prev.z)*drag
    b.prev.y=a.y-min(.006,change*.095)
   }
 }
 // Keep the kneecap on the flexion side of the hip-to-foot axis.
 // Preserve freedom to roll about the thigh when lying on a slope.
 const thigh=V(),shank=V(),normal=V(),abduct=V(),joint=V()
 function limitKnees(){
   thigh.subVectors(p.RU,p.LU).normalize()
   shank.subVectors(p.C,p.P)
   normal.crossVectors(shank,thigh).normalize()
   for(const s of sides){
    const hip=p[s+'U'],knee=p[s+'K'],ankle=p[s+'F']
    abduct.copy(normal).addScaledVector(thigh,s==='R'?.4:-.4)
    joint.subVectors(ankle,hip).normalize()
    abduct.addScaledVector(joint,-abduct.dot(joint)).normalize()
    const bend=shank.subVectors(knee,hip).dot(abduct)
    if(bend<.016){
      const push=(.016-bend)*.66
      knee.addScaledVector(abduct,push)
      ankle.addScaledVector(abduct,-push*.42)
    }
   }
 }
 function step(){
   for(const b of list){
     const a=b.pos,m=b.prev,x=a.x,y=a.y,z=a.z
     a.x+=(x-m.x)*.995
     a.z+=(z-m.z)*.995
     a.y+=(y-m.y)*.995-9.81*h*h
     m.set(x,y,z)
   }
   for(let j=0;j<7;j++){
    for(const c of links){
      const {a,b,wa,wb}=c,x=b.x-a.x,y=b.y-a.y,z=b.z-a.z
      const d=sqrt(x*x+y*y+1e-14+z*z)
      const k=1-clamp(d,c.lo,c.hi)/d
      a.x+=x*k*wa;a.y+=y*k*wa;a.z+=z*k*wa
      b.x-=x*k*wb;b.y-=y*k*wb;b.z-=z*k*wb
    }
    if(j===1||j===4)limitKnees()
    if(j===2||j===6)for(const b of list)contact(b)
   }
 }
 const headStart=rot.H.clone(),footStart={R:rot.RF.clone(),L:rot.LF.clone()}
 let remaining=0,elapsed=0
 return dt=>{
  if(elapsed>4.5)return false
  remaining+=dt
  while(remaining>=h){step();remaining-=h;elapsed+=h}
  rot.C.copy(armFrame()).multiply(armOffset)
  rot.P.copy(hipFrame()).multiply(hipOffset)
  rot.S.copy(rot.P).slerp(rot.C,.52)
  p.S.copy(rel).applyQuaternion(rot.P).add(p.P)
  const upper=rot.C.clone().multiply(inverseUpper),lower=rot.P.clone().multiply(inverseLower)
  function transport(q,d,newD,start){
    return aim(d.clone().applyQuaternion(q),newD).multiply(q).multiply(start)
  }
  rot.H.copy(transport(upper,head,sub(p.N,p.H),headStart))
  for(const s of sides){
    const a=s+'A',e=s+'E',w=s+'W',u=s+'U',k=s+'K',f=s+'F'
    for(const [b,n] of [[a,e],[e,w],[u,k],[k,f]])rot[b].copy(transport(b===a||b===e?rot.C:rot.P,sub(rest[n],rest[b]),sub(p[n],p[b]),Q()))
    rot[w].copy(transport(upper,orig[s],sub(p[w],p[e]),wrist[s]))
    rot[f].copy(transport(lower,feet[s],sub(p[s+'T'],p[f]),footStart[s]))
  }
  gun.position.copy(p.G)
  const z=sub(p.Rear,p.Barrel).normalize(),x=V().crossVectors(sub(p.G,p.Grip),z).normalize()
  gun.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x,V().crossVectors(z,x),z))
  return true
 }
}