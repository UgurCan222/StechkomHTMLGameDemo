import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

// Two independently rigged adult islanders. Sources and MIT notices in assets/companions/.
const models=['ada','deniz']
const {sin,cos,max,min,PI}=Math
const v=(...xyz)=>new T.Vector3(...xyz),q=()=>new T.Quaternion()
const sat=x=>min(1,max(0,x))
let ready
const templates=[]
const neutral=q().setFromRotationMatrix(new T.Matrix4().makeBasis(
  v(0,cos(.259),sin(.259)),v(0,-sin(.259),cos(.259)),v(1,0,0)))
function cloth(part){
  // Select only textile panels (torso and sleeve hems). The same material
  // also covers hands, boots and leather, which keep their authored color.
  const geo=part.geometry,pos=geo.attributes.position,tri=geo.index.array
  const ids=Array.from({length:pos.count},(_,n)=>n)
  const find=n=>ids[n]===n?n:(ids[n]=find(ids[n]))
  for(let n=0;n<tri.length;n+=3){
    const a=find(tri[n]);ids[find(tri[n+1])]=a;ids[find(tri[n+2])]=a
  }
  const bounds=new Map()
  for(let n=0;n<pos.count;n++){
    const k=find(n),b=bounds.get(k)||[0,0]
    b[0]=max(b[0],Math.abs(pos.getX(n)));b[1]=max(b[1],pos.getY(n))
    bounds.set(k,b)
  }
  const colors=new Float32Array(pos.count*3).fill(1)
  for(let n=0;n<pos.count;n++){
    const [width,height]=bounds.get(find(n))
    if(width<.24&&height>1.31)colors.set([.31,1.26,1.28],3*n)
  }
  geo.setAttribute('color',new T.BufferAttribute(colors,3))
  part.material=part.material.clone()
  part.material.vertexColors=true
}
let blob
function contact(){
  if(!blob){
    const c=document.createElement('canvas');c.width=c.height=128
    const ctx=c.getContext('2d'),gradient=ctx.createRadialGradient(64,64,0,64,64,64)
    gradient.addColorStop(0,'#172017a6');gradient.addColorStop(.58,'#08131055');gradient.addColorStop(1,'#00140900')
    ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128)
    blob=new T.MeshBasicMaterial({map:new T.CanvasTexture(c),transparent:true,depthWrite:false,opacity:.69,polygonOffset:true,polygonOffsetFactor:-1})
  }
  const m=new T.Mesh(new T.PlaneGeometry(.92,.64),blob)
  m.rotation.x=-PI/2;m.position.y=.023
  return m
}
export function preloadCompanions(){
  const loader=new GLTFLoader()
  return ready??=Promise.all(models.map(async(model,i)=>{
    const url=new URL('./assets/companions/'+model+'.glb',import.meta.url)
    const gltf=await loader.loadAsync(url.href)
    const scene=gltf.scene
    scene.traverse(part=>{
      if(!part.isMesh)return
      part.castShadow=part.receiveShadow=true
      part.frustumCulled=false
      const m=part.material
      if(m.map)m.map.anisotropy=4
      if(part.name==='Hair'){
        m.transparent=false;m.alphaTest=.46;m.depthWrite=true;m.alphaToCoverage=true
        m.side=T.DoubleSide;m.roughness=.78
      }else if(part.name==='Body'){
        m.normalScale?.set(.57,.57)
        m.roughness=.83;m.emissiveMap=m.map;m.emissive.setRGB(.11,.09,.078)
       }else if(!i&&part.name==='Outfit_original')cloth(part)
    })
    templates[i]={scene,clips:gltf.animations}
  }))
}
function copySkeleton(source){
  const target=source.clone(true),refs=new Map()
  function bind(a,b){
    refs.set(a,b)
    for(let i=0;i<a.children.length;i++)bind(a.children[i],b.children[i])
  }
  bind(source,target)
  for(const [a,b] of refs)if(a.isSkinnedMesh){
    b.skeleton=a.skeleton.clone()
    b.skeleton.bones=a.skeleton.bones.map(bone=>refs.get(bone))
    b.bind(b.skeleton,a.bindMatrix)
  }
  return target
}

export function createCompanion(index=0){
  const {scene,clips}=templates[index%2],rig=copySkeleton(scene)
  const root=new T.Group()
  root.add(rig,contact())
  const mixer=new T.AnimationMixer(rig)
  const clipsByName=Object.fromEntries(clips.map(c=>[c.name,mixer.clipAction(c).play().setEffectiveWeight(c.name==='Idle'?1:0)]))
  const {Idle,Walk,Wave,Talk}=clipsByName
  const bone=name=>rig.getObjectByName('mixamorig'+name)
  const face=rig.getObjectByName('Body')
  const head=bone('Head'),chest=bone('Spine2')
  const arms=['Left','Right'].map((s,i)=>({s:i?-1:1,arm:bone(s+'Arm'),fore:bone(s+'ForeArm'),hand:bone(s+'Hand'),finger:bone(s+'HandMiddle1')}))
  const morph=(name,n)=>face.morphTargetInfluences[face.morphTargetDictionary[name]]=n

  Idle.time=index*2.7;Talk.time=index*5.1
  mixer.update(0)
  const eye=bone('LeftEye')
  rig.updateMatrixWorld(true)
  const scale=1.55/eye.getWorldPosition(v()).y
  rig.scale.setScalar(scale)
  let t=0,w=0,u=0,r=0,b=0
  let prevWave=0

  const orient=(from,to,direction,blend)=>{
    if(blend<=.001)return
    const parent=from.parent.getWorldQuaternion(q()).invert()
    const initial=to.position.clone().applyQuaternion(from.quaternion).normalize()
    const target=direction.normalize().applyQuaternion(root.getWorldQuaternion(q())).applyQuaternion(parent)
    const desired=q().setFromUnitVectors(initial,target).multiply(from.quaternion)
    from.quaternion.slerp(desired,blend)
    from.updateMatrixWorld(true)
  }
  function embrace(amount){
    root.updateWorldMatrix(true,true)
    for(const {s,arm,fore,hand,finger} of arms){
      const upper=v(s*(.088+.12*sin(PI*amount)),-.026+s*.046,.26)
      orient(arm,fore,upper,amount)
      const lower=v(-s*.06,.014+s*.03,.25)
      orient(fore,hand,lower,amount)
      orient(hand,finger,v(-s*.13,-.048,.049),amount)
    }

  }
  function update(dt,{walk=0,hug=0,talk=0,wave=0,mouth=null}={}){
    dt=min(dt,.12)
    t+=dt
    const f=1-Math.exp(-dt*11)
    w+=(sat(walk)-w)*f;u+=(sat(hug)-u)*f;r+=(sat(talk)-r)*f;b+=(sat(wave)-b)*f
    if(wave>.2&&prevWave<=.2)Wave.time=1.52
    prevWave=wave
    const waving=b*(1-u),walking=w*(1-u)*(1-waving),talking=r*(1-u)*(1-waving)*(1-w)
    Walk.setEffectiveWeight(walking).setEffectiveTimeScale(1.45)
    Wave.setEffectiveWeight(waving)
    Talk.setEffectiveWeight(talking)
    Idle.setEffectiveWeight(max(0,1-walking-waving-talking))
    mixer.update(dt)
    const phase=t*1.43+index*3
    chest.rotateY(.01*sin(phase)+.126*u)
    // Blend recorded head motion toward the player; the +Z axis of the
    // group is the direction of the listener, even on a rotated slope.
    head.parent.updateWorldMatrix(true,false)
    const nod=.023*cos(phase*.7)+.036*r*sin(t*6.3)+.145*u
    const turn=.035*sin(phase*1.32)-.21*u
    const tilt=.04*cos(phase*.74)+.22*u
    const desired=head.parent.getWorldQuaternion(q()).invert()
      .multiply(root.getWorldQuaternion(q()))
      .multiply(q().setFromEuler(new T.Euler(nod,turn,tilt,'YXZ')))
      .multiply(neutral)
    head.quaternion.slerp(desired,.86+.14*u)
    if(u>.001)embrace(u)
    const blink=max(sat(1-Math.abs((t+index*1.9)%3.48-2.14)*9),u*.94)
    const smile=.64+.08*sin(phase)+.15*u+.12*b
    const speech=(mouth??(r*max(0,.5+.42*sin(t*24.7)+.24*cos(t*36.2))))*(1-u*.68)
    for(const side of ['Left','Right']){
      morph('eyeBlink'+side,blink)
      morph('cheekSquint'+side,.16+.14*u)
      morph('mouthSmile'+side,smile-.18*speech)
      morph('mouthDimple'+side,.09)
      morph('mouthUpperUp'+side,.06+.06*speech)
    }
    morph('browInnerUp',.085+.075*r*(1+cos(t*3.8)))
    morph('jawOpen',.018+.35*speech)
    morph('mouthFunnel',speech*.19)
    morph('mouthPucker',speech*.11)
  }
  update(.001)
  return {root,update}
}