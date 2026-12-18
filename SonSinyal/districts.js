// The island districts are authored in local metres. Each rigid material batch
// becomes one buffer and structures keep separate, walkable collision volumes.
import * as T from 'three'
import {zones,pads} from './atlas.js'
const {sin,cos,PI,min,max,hypot}=Math, H=PI/2
const white=0xe4e1ca,dark=0x252d2e,steel=0x58625c,grey=0x8c8a80,amber=0xf1b339,
  red=0xc74736,teal=0x316064,sage=0x737c65,black=0x191f21,cream=0xc6b89a,
  blue=0x25444e,silver=0xabb1aa,timber=0xaa8357,brick=0xb56443,glass=0x286278
const signs=['KARTAL  /  HAVA ÜSSÜ','HANGAR   01','HANGAR   02','KONTROL','YAKIT  •  03','MERCAN  /  LİMAN','KARGO   06','PALMİYE','PAZAR','TERSANE   08','İNCİ  SAHİLİ','MARİNA','H  01','H  02','KARANTİNA','KULE  7','TAMİR','GİRİŞ','DEPO  09','O2 • 71','KAFE','A-14','YELKEN','KURTARMA']
function signTexture(){
  const c=document.createElement('canvas')
  c.width=2048;c.height=768
  const g=c.getContext('2d')
  g.fillStyle='white';g.textAlign='center';g.textBaseline='middle';g.font='bold 92px Arial'
  signs.forEach((s,i)=>g.fillText(s,512*(i%4)+256,Math.floor(i/4)*128+68,475))
  const a=new T.CanvasTexture(c)
  a.anisotropy=4;a.colorSpace=T.SRGBColorSpace
  return a
}
function finishes(){
  const basic=(options={})=>new T.MeshStandardMaterial({vertexColors:true,roughness:.78,...options})
  const texture=(folder,source,bump,multiplier,metalness)=>{
    const load=tag=>{
      const t=new T.TextureLoader().load(new URL('./assets/'+folder+'/'+source+'_'+tag+'.jpg',import.meta.url).href)
      t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4
      if(tag==='diff')t.colorSpace=T.SRGBColorSpace
      return t
    }
    const mat=basic({map:load('diff'),normalMap:load('nor_gl'),metalness,roughness:metalness?.57:.87})
    mat.color.setScalar(multiplier);mat.normalScale.setScalar(bump)
    // Painted metal only exposes the rust map where the coating has faded.
    if(metalness>.2){
      mat.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
          vec3 stain=texture2D(map,vMapUv).rgb;
          float dust=texture2D(map,vMapUv*.258).g;
          diffuseColor.rgb*=mix(vec3(.35),stain,.28)*(.81+.41*dust);
        `)
      }
    }else if(!metalness){
      mat.color.set(0xffffff).multiplyScalar(multiplier)
      mat.color.b*=1.73;mat.color.g*=1.16
    }
    return mat
  }
  const shadowCanvas=document.createElement('canvas')
  shadowCanvas.width=shadowCanvas.height=96
  const g=shadowCanvas.getContext('2d')
  const gradient=g.createRadialGradient(48,48,0,48,48,48)
  gradient.addColorStop(0,'#000000aa');gradient.addColorStop(.64,'#00000040');gradient.addColorStop(1,'#00000000')
  g.fillStyle=gradient;g.fillRect(0,0,96,96)
  return {
    shadow:new T.MeshBasicMaterial({map:new T.CanvasTexture(shadowCanvas),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}),
    metal:texture('outpost','rusty_metal_02',.29,2.08,.25),
    wood:texture('outpost','weathered_planks',.66,5.3,.025),
    wall:texture('world','sand_03',.17,3.22,0),
    trim:basic({roughness:.56,metalness:.16}),
    window:basic({roughness:.12,metalness:.42,envMapIntensity:1.3}),
    glow:new T.MeshBasicMaterial({vertexColors:true,toneMapped:false}),
    decal:new T.MeshBasicMaterial({vertexColors:true,map:signTexture(),alphaTest:.38,polygonOffset:true,polygonOffsetFactor:-1}),
    stripe:basic({polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2})
  }
}

const v=(...p)=>new T.Vector3(...p)
const boxShape=new T.BoxGeometry(),planeShape=new T.PlaneGeometry(),shapes=new Map()
const up=v(0,1,0)
function cached(key,create){
  if(!shapes.has(key))shapes.set(key,create())
  return shapes.get(key)
}
class Batch{
  constructor(kind){
    this.kind=kind;this.p=[];this.n=[];this.u=[];this.c=[];this.i=[]
  }
  add(shape,color,x,y,z,w,h,d,rot=0,mark=-1){
    const q=rot?.isQuaternion?rot:new T.Quaternion().setFromEuler(new T.Euler(...(Array.isArray(rot)?rot:[0,rot,0])))
    const m=new T.Matrix4().compose(v(x,y,z),q,v(w,h,d)),nm=new T.Matrix3().getNormalMatrix(m)
    const p=v(),n=v(),col=new T.Color(color),a=shape.attributes,base=this.p.length/3
    const wood=this.kind==='wood',freq=this.kind==='metal'?.35:.217
    for(let i=0;i<a.position.count;i++){
      p.fromBufferAttribute(a.position,i).applyMatrix4(m)
      n.fromBufferAttribute(a.normal,i).applyNormalMatrix(nm)
      this.p.push(p.x,p.y,p.z);this.n.push(n.x,n.y,n.z)
      const shade=mark>=0?1:(.91+n.y*.12+n.x*.055+n.z*.04)*(.69+.31*min(1,max(0,p.y/1.42)))
      this.c.push(col.r*shade,col.g*shade,col.b*shade)
      if(this.kind==='shadow')this.u.push(a.uv.getX(i),a.uv.getY(i))
      else if(mark>=0)this.u.push((mark%4+a.uv.getX(i))/4,1-(Math.floor(mark/4)+1-a.uv.getY(i))/6)
      else if(wood)this.u.push((Math.abs(n.y)>.65?p.z:p.y)*.43,(p.x+p.z)*.28)
      else this.u.push((p.x+.34*p.z-.14*p.y)*freq,(p.y+.89*p.z-.05*p.x)*freq)
    }
    for(const j of shape.index.array)this.i.push(base+j)
  }
  bake(group,material){
    if(!this.p.length)return
    const g=new T.BufferGeometry()
    for(const [name,array,dim] of [['position',this.p,3],['normal',this.n,3],['color',this.c,3],['uv',this.u,2]])
      g.setAttribute(name,new T.Float32BufferAttribute(array,dim))
    g.setIndex(this.i);g.computeBoundingSphere()
    const o=new T.Mesh(g,material)
    o.castShadow=!['stripe','glow','decal','shadow'].includes(this.kind)
    o.receiveShadow=true;group.add(o)
  }
}
function district(scene,a,mats,colliders){
  const root=new T.Group();root.position.set(a.x,a.y,a.z);scene.add(root)
  const batches={},animated=[]
  const batch=kind=>batches[kind]??=new Batch(kind)
  const box=(c,x,y,z,w,h,d,kind='trim',rot=0)=>batch(kind).add(boxShape,c,x,y,z,w,h,d,rot)
  const cyl=(c,x,y,z,r,h,top=r,kind='metal',n=16,rot=0)=>{
    const ratio=top/r
    const shape=cached('C'+n+':'+ratio,()=>new T.CylinderGeometry(ratio,1,1,n))
    batch(kind).add(shape,c,x,y,z,r,h,r,rot)
  }
  const rod=(c,A,B,r=.08,n=7)=>{
    const mid=v(...A).lerp(v(...B),.5),dir=v(...B).sub(v(...A)),span=dir.length()
    if(span<.001)return
    cyl(c,...mid,r,span,r,'trim',n,new T.Quaternion().setFromUnitVectors(up,dir.normalize()))
  }
  const hit=(x,z,w,d,h,start=-.12)=>colliders.push({x:a.x+x,y:a.y+start,z:a.z+z,w,d,h:h-start})
  const round=(x,z,r,h)=>colliders.push({x:a.x+x,y:a.y-.09,z:a.z+z,r,h:h+.09})
  const text=(i,c,x,y,z,w,h,rot=0)=>batch('decal').add(planeShape,c,x,y,z,w,h,1,rot,i)
  const stripe=(c,x,y,z,w,d,yaw=0)=>box(c,x,y,z,w,.012,d,'stripe',yaw)
  const signal=(c,x,y,z,r=.18)=>cyl(c,x,y,z,r,r*1.2,r*.74,'glow',8)
  const block=(c,x,z,w,d,h,kind='wall')=>{
    box(c,x,h/2-.1,z,w,h+.2,d,kind);hit(x,z,w,d,h)
    box(dark,x,.14,z,w+.087,.32,d+.087,'metal')
  }
  function boards(i,x,y,z,w,h,rot=0,color=teal){
    box(dark,x,y,z,w+.25,h+.2,.2,'metal',rot)
    box(color,x+sin(rot)*.113,y,z+cos(rot)*.113,w,h,.04,'trim',rot)
    text(i,white,x+sin(rot)*.148,y,z+cos(rot)*.148,w*.91,h*.87,rot)
  }
  function gate(i,x,z,w,rot=0){
    for(const s of [-1,1]){
      const X=x+s*w*.5*cos(rot),Z=z-s*w*.5*sin(rot)
      block(grey,X,Z,.82,.82,5.8)
      for(let n=0;n<3;n++)box(n%2?dark:amber,X,.63+n*.31,Z,.9,.3,.9)
      signal(0xff4129,X,5.91,Z)
    }
    box(steel,x,5.5,z,w+1,.25,.67,'metal',rot)
    boards(i,x,4.86,z,w*.83,1.26,rot)
    boards(i,x,4.86,z,w*.83,1.26,rot+PI)
    hit(x,z,rot?1:w,rot?w:1,5.7,4.14)
  }
  function flag(x,z,color=red,height=9){
    cyl(silver,x,height*.5,z,.085,height,.058)
    round(x,z,.1,height);signal(white,x,height,z,.1)
    const g=new T.PlaneGeometry(3,1.8,16,3)
    const flag=new T.Mesh(g,new T.MeshStandardMaterial({color,side:T.DoubleSide,roughness:.86}))
    flag.position.set(x+1.5,height-1.1,z)
    root.add(flag)
    animated.push(time=>{
      const p=g.attributes.position
      for(let k=0;k<p.count;k++){
        const u=(p.getX(k)+1.5)/3
        p.setZ(k,u*(.34*sin(5*time-7*u+.7*p.getY(k)+x)+.19*sin(time*7-11*u)))
      }
      p.needsUpdate=true;g.computeVertexNormals()
    })
  }
  function light(x,z,angle=0,h=8){
    const dx=sin(angle),dz=cos(angle)
    cyl(steel,x,h/2,z,.136,h,.086)
    cyl(grey,x,.43,z,.28,.88,.21)
    round(x,z,.22,h)
    rod(steel,[x,h-.91,z],[x+1.17*dx,h,z+1.17*dz],.071)
    box(dark,x+dx*1.3,h,z+dz*1.3,.45,.21,.92,'metal',angle)
    box(0xffdf9a,x+dx*1.3,h-.11,z+dz*1.3,.37,.046,.81,'glow',angle)
  }
  function poles(z,n,step=18){
    for(let i=0;i<n;i++){
      const x=(i-(n-1)/2)*step,h=7.15
      cyl(timber,x,h/2,z,.17,h,.13,'wood',9);round(x,z,.16,h)
      box(timber,x,h-.3,z,.155,.22,2.83,'wood')
      for(let j=-1;j<=1;j++){
        cyl(steel,x,h-.15,z+j,.075,.31)
        if(!i)continue
        const point=t=>[x-step*t,h-.94*sin(t*PI),z+j]
        for(let k=0;k<9;k++)rod(black,point(k/9),point((k+1)/9),.019,4)
      }
    }
  }
  // Corrugated steel containers, bolted lifting corners and lock handles.
  function container(x,z,color=teal,level=0,turn=false){
    const h=2.58,y=level*h,angle=turn?H:0
    const part=(c,u,b,k,w,t,d,kind='metal')=>box(c,x+(turn?k:u),y+b,z+(turn?-u:k),w,t,d,kind,angle)
    part(color,0,1.28,0,6.1,2.48,2.41)
    hit(x,z,turn?2.48:6.1,turn?6.1:2.48,y+h,y-.08)
    for(const side of [-1,1]){
      for(let i=0;i<18;i++)part(color,-2.77+i*.326,1.29,side*1.21,.18,2.32,.065)
      for(const j of [.11,2.46])part(steel,0,j,side*1.224,6.12,.164,.091)
      for(const j of [-3,3])part(color,j,1.3,side*1.2,.17,2.56,.15)
      for(const j of [-.87,-.31,.31,.87])part(silver,side*3.073,1.29,j,.055,2.2,.049,'trim')
      part(dark,side*3.061,1.3,0,.037,2.38,.052)
    }
    text(21,white,x+(turn?1.26:-1.74),y+1.84,z+(turn?1.74:1.26),1.43,.39,angle)
  }
  function barrier(x,z,turn=false,wide=3.6){
    const b=(c,y,w,h,d)=>box(c,x,y,z,w,h,d,'wall',turn?H:0)
    b(grey,.143,wide,.38,.76);b(0xb4b4aa,.51,wide,.45,.55);b(grey,.91,wide,.47,.32)
    hit(x,z,turn?.7:wide,turn?wide:.7,1.15)
    for(let i=-1;i<=1;i++){
      const u=(wide/3)*i
      box(amber,x+(turn?0:u),.91,z-(turn?u:0),wide*.17,.38,.331,'trim',turn?H:0)
    }
  }
  function supplies(x,z,stack=false){
    box(0x594632,x,.075,z,1.6,.146,1.27,'wood')
    const count=stack?2:1
    for(let j=0;j<count;j++){
      const y=.53+j*.783
      box(j?0x686f57:0x8e6c42,x,y,z,1.42,.739,1.11,'wood')
      for(const i of [-1,1]){
        for(const s of [-1,1])box(timber,x+i*.665,y,z+s*.57,.1,.76,.073,'wood')
        box(timber,x,y+i*.32,z,1.48,.11,1.21,'wood')
        box(steel,x+i*.46,y,z,.055,.786,1.24)
      }
      text(19,white,x,y,z+.574,.67,.161)
    }
    hit(x,z,1.57,1.23,count*.78+.147)
  }
  function watch(x,z){
    for(const i of [-1,1])for(const j of [-1,1]){
      const X=x+i*1.86,Z=z+j*1.86
      block(steel,X,Z,.38,.38,7.3,'metal')
      rod(steel,[X,1.06,Z],[X,6.91,z-j*1.86],.116)
      rod(steel,[X,1.06,Z],[x-i*1.86,6.91,Z],.116)
      box(steel,X,8.65,Z,.13,3,.13)
    }
    box(0x616a56,x,7.54,z,4.65,1.41,4.65,'metal')
    box(0x2d434b,x,8.93,z,3.97,1.43,3.97,'window')
    box(0x50584b,x,9.84,z,5.11,.28,5.11,'metal')
    text(15,white,x,7.55,z+2.335,2.61,.71)
    cyl(silver,x,11.5,z,.072,3.71)
    signal(0xff3a19,x,13.38,z)
    // A utility locker underneath the booth also blocks the diagonal struts.
    block(0x46534c,x,z,3.59,3.59,3.27,'metal')
    for(let j=-3;j<=3;j++)box(steel,x,1.84+.16*j,z+1.83,2,.068,.09)
    hit(x,z,4.1,4.1,10)
    round(x,z,.14,13.51)
  }
  function hangar(x,z,index,w=24,d=18){
    const h=6.7,peak=9.55,arch=peak-h
    const line=i=>[x+w*.5*cos(i*PI/14),h+arch*sin(i*PI/14)]
    box(0x76776f,x,.026,z,w,.13,d,'wall')
    for(const side of [-1,1]){
      block(0x707f77,x+side*w/2,z,.35,d,h,'metal')
      for(let j=0;j<=6;j++){
        const Z=z-d/2+j*d/6
        box(steel,x+side*w*.5,h*.5,Z,.58,h,.19,'metal')
      }
      const front=z+d/2
      box(sage,x+side*(w/2-1.95),h/2,front,3.9,h,.52,'metal')
      hit(x+side*(w/2-1.95),front,3.9,.6,h)
      for(let j=0;j<4;j++)box(0xb0b5a3,x+side*(w/2-j-.4),h/2,front+.28,.095,h,.106)
      for(let j=0;j<7;j++)box(j%2?dark:amber,x+side*(w/2-4),.39+j*.41,front,.24,.4,.65)
      signal(0xf73d22,x+side*(w/2-.3),h+.24,front)
    }
    block(0x6c776f,x,z-d/2,w,.34,h,'metal')
    for(let j=0;j<14;j++){
      const [x1,y1]=line(j),[x2,y2]=line(j+1),dx=x2-x1,dy=y2-y1
      box(steel,(x1+x2)/2,(y1+y2)/2,z,hypot(dx,dy)+.09,.29,d+.92,'metal',[0,0,Math.atan2(dy,dx)])
      for(let k=0;k<=5;k++){
        const Z=z+d*(k/5-.5)
        rod(k===5?0x242f32:0x494e4a,[x1,y1-.13,Z],[x2,y2-.13,Z],.21,7)
        if(k%2===0)rod(steel,[x1,y1-.29,Z],[x2,h-.09,Z],.064,6)
      }
      for(const side of [-1,1]){
        box(sage,(x1+x2)/2,(y1+y2)/2-.5*min(y1-h,y2-h),z+side*d*.5,-dx+.07,max(y1,y2)-h+.28,.18,'metal')
      }
    }
    for(let j=0;j<=5;j++){
      const Z=z+d*(j/5-.5)
      box(steel,x,h-.17,Z,w,.285,.29,'metal')
      if(j<5)for(const s of [-1,1])box(0xfff1ba,x+s*w*.22,h-.34,Z,w*.19,.083,.27,'glow')
    }
    boards(index,x,3.66,z-d*.5+.25,5.94,1.2,0,teal)
    for(let t=-3;t<=3;t++)box(amber,x+t*.75,.86,z-d*.5+.18,.35,.25,.16)
    for(const s of [-1,1])box(steel,x+s*5.89,3.26,z-d*.5+.21,.28,6.47,.37)
    supplies(x+3.8,z-d*.34,true);supplies(x+2.13,z-d*.34)
    supplies(x-5.51,z+3.14,true);supplies(x-7.11,z+3.14)
    hit(x,z,w,d,peak,6.31)
    boards(index,x,h+.72,z+d*.5+.46,w*.37,1.32,0,dark)
    for(const side of [-1,1]){
      box(0xffe3a1,x+side*6,h-.33,z+d*.5,.97,.163,.33,'glow')
      container(x+side*(w/2-2.75),z-d*.16,side===1?0x905441:0x586658,0,true)
      stripe(amber,x+side*5,.104,z,.11,d)
    }
    for(let j=0;j<7;j++)stripe(amber,x,.104,z-d*.37+j*2,.12,1.05)
  }
  function heliport(x,z,i){
    cyl(0x555b58,x,.06,z,11,.052,11,'wall',56)
    const ring=cached('ring',()=>new T.RingGeometry(.925,1,72))
    batch('stripe').add(ring,0xffc349,x,.097,z,8,8,1,[-H,0,0])
    for(const side of [-1,1]){
      stripe(white,x+side*1.87,.105,z,1.14,6.53)
      for(let j=0;j<4;j++)stripe(white,x+side*9.28,.101,z+(j-1.5)*1.95,.65,1.36)
    }
    stripe(white,x,.104,z,3.89,1.17)
    text(i,white,x,.112,z+5.44,3.55,1.25,[-H,0,0])
    for(let j=0;j<12;j++){
      const X=x+cos(j*PI/6)*10.53,Z=z+sin(j*PI/6)*10.53
      cyl(black,X,.098,Z,.24,.13,.21,'trim',9)
      signal(0x68f9cc,X,.2,Z,.124)
    }
  }
  function tower(x,z){
    block(cream,x,z,7,6.2,14.5)
    for(const s of [-1,1]){
      box(0x52534a,x+s*2.85,7.22,z,.68,14.45,6.54,'metal')
      for(let i=0;i<3;i++){
        const y=4+i*3.13
        box(steel,x,y,z+s*3.155,4.89,.88,.29)
        for(let j=-1;j<=1;j++)box(glass,x+1.5*j,y,z+s*3.34,1.36,.67,.12,'window')
      }
    }
    box(steel,x,1.3,z+3.17,1.8,2.6,.23,'metal')
    boards(3,x,2.83,z+3.43,3.31,.5)
    for(const [y,w,d] of [[13.64,10.9,9.6],[14.56,9.55,8.12],[17.7,10.41,9.11]])box(white,x,y,z,w,.46,d,'wall')
    box(0x223f4b,x,16.11,z,9.2,3.02,7.65,'window')
    hit(x,z,11,9.6,18.06,13.32)
    for(const s of [-1,1]){
      for(let j=-3;j<=3;j++)box(dark,x+j*1.51,16.1,z+s*3.86,.145,2.84,.16)
      for(let j=-2;j<=2;j++)box(dark,x+s*4.63,16.1,z+j*1.84,.16,2.84,.17)
      for(let i=-5;i<=5;i+=2){
        box(silver,x+i,14.35,z+s*4.63,.067,1.18,.067)
        box(silver,x+s*5.23,14.35,z+i*.88,.067,1.18,.067)
      }
      for(const y of [14.16,14.91]){
        box(silver,x,y,z+s*4.63,10.49,.07,.07)
        box(silver,x+s*5.23,y,z,.07,.07,9.25)
      }
      cyl(steel,x+s*4.4,19.76,z,.09,4.11)
      signal(0xff411b,x+s*4.4,21.95,z,.17)
    }
    cyl(dark,x,18.98,z,.51,2.14)
    const radar=new T.Group()
    radar.position.set(x,20.48,z);root.add(radar)
    const radarShell=new Batch('metal')
    radarShell.add(boxShape,0xb7b9a7,0,0,0,6.2,1.67,.33)
    for(let i=-5;i<=5;i++)radarShell.add(boxShape,0x555b55,i*.56,0,0,.05,1.76,.5)
    radarShell.bake(radar,mats.metal)
    animated.push(t=>radar.rotation.y=t*1.45)
    hit(x,z,6.3,6.3,21.3,18)
  }
  function depot(x,z){
    block(0x8b8b74,x,z,12,6,3.28)
    box(steel,x,3.4,z,12.76,.25,6.68,'metal')
    for(const s of [-1,1]){
      for(let j=-1;j<=1;j++){
        const X=x+s*3.5+j*1.23
        box(blue,X,1.81,z+3.052,1.1,1.2,.12,'window')
        box(steel,X,1.24,z+3.19,1.31,.12,.4)
      }
    }
    box(dark,x,1.22,z+3.061,1.63,2.58,.18,'metal')
    box(amber,x,2.74,z+3.4,2.38,.12,1.18,'metal')
    for(let i=-1;i<=1;i++)box(silver,x+i*2,3.94,z-1.3,1.74,.94,1.3,'metal')
  }
  function base(){
    box(0x898c88,0,-.025,-7,82,.118,76,'wall')
    for(const x of [-40,-30,-20,-10,0,10,20,30,40])stripe(0x494c47,x,.037,-11,.042,65)
    for(let j=-43;j<19;j+=8)stripe(0x4e534d,0,.037,j,81,.044)
    for(const s of [-1,1]){
      hangar(s*20,-33,s===-1?1:2)
      const p=pads[s===-1?0:1]
      heliport(p.x-a.x,p.z-a.z,s===-1?12:13)
      for(let j=0;j<5;j++)barrier(s*(10+4.25*j),13)
      light(s*36,-19,-s*H,11);light(s*34,10,-s*H,11)
      for(const k of [-1,1]){
        const X=s*40,Z=k*46
        block(0x7a786c,X,Z,54,.49,1.8)
        for(let j=0;j<=6;j++)box(0x9b9a8c,X+j*8.8-26.4,1.1,Z,.52,2.57,.62,'wall')
        box(steel,X,2.15,Z,54,.06,.06)
        box(steel,X,2.32,Z,54,.06,.06)
      }
      block(0x7a786c,s*67,-14,.46,64,1.8)
      block(0x7a786c,s*67,38,.46,16,1.8)
      for(let j=-45;j<19;j+=8)box(grey,s*67,1.1,j,.62,2.57,.52,'wall')
      gate(s===1?0:17,s*67,24,11,H)
      gate(s===1?0:17,0,s*46,15)
      for(let j=-1;j<=1;j++){
        container(s*46+j*3.1,36,j===1?red:sage,0,true)
        if(j!==0)container(s*46+j*3.1,36,blue,1,true)
      }
      depot(s*23,37)
      for(const z of [-18,-5,9])barrier(s*42,z,true)
    }
    tower(-52,-23)
    depot(52,-36)
    for(let j=0;j<3;j++){
      const x=48+(j%2)*9,z=-21+Math.floor(j/2)*10
      tank(x,z,3.68,7.61)
    }
    boards(4,49,2.4,-7.35,4.5,.84)
    block(steel,49,-7.49,.21,.21,2.35,'metal')
    container(-53,2,sage);container(-52,6,blue);container(-53,2,grey,1)
    depot(-54,-9);flag(-39,-9,amber,11)
    flag(61,14,red,13);flag(61,34,teal,13)
    watch(-62,39);watch(-61,-40);watch(61,-41)
    for(const side of [-1,1]){
      for(let j=0;j<3;j++){
        const X=side*(59-j*2.05)
        for(const k of [-1,1])stripe(white,X,.079,24+k*1.22,.35,3.13,.56*side*k)
      }
      for(let j=-4;j<=4;j++)stripe(white,side*49,.079,24+j,.97,.63)
      for(let j=-2;j<=2;j++)stripe(amber,side*20+1.4*j,.055,-21.14,1,.32)
    }
    supplies(49,3,true);supplies(50.73,3);supplies(49,4.44)
    supplies(-50,8,true);supplies(-48.31,8)
    // Runway and perimeter taxi markings are at separate apron elevations.
    box(0x525654,0,.018,24,132,.079,11.18,'wall')
    for(let i=-60;i<=60;i+=6)stripe(white,i,.074,24,3.36,.21)
    for(const s of [-1,1]){
      stripe(amber,0,.074,24+s*4.76,131,.21)
      for(let j=-6;j<=6;j++)signal(0xf0a962,j*10,.137,24+s*5.26,.12)
    }
    for(const x of [-58,-35,35,58])light(x,16,0)
  }
  function tank(x,z,r,h){
    cyl(0x484f50,x,.21,z,r+.32,.54,r+.32,'wall',30)
    cyl(0xcac4b4,x,h/2,z,r,h,r,'metal',32)
    round(x,z,r,h+.29)
    for(let i=0;i<=4;i++)cyl(i===3?red:0x838578,x,max(.47,h*i/4),z,r+.045,i===3?h*.12:.101,r+.045,'trim',32)
    cyl(0x9b998e,x,h+.26,z,r,.54,r*.21,'metal',32)
    cyl(steel,x,h+.54,z,r*.21,.23)
    for(const side of [-1,1])rod(steel,[x+side*.37,.23,z+r+.15],[x+side*.37,h+.6,z+r+.15],.049)
    for(let t=.44;t<h+.44;t+=.42)rod(silver,[x-.37,t,z+r+.15],[x+.37,t,z+r+.15],.038)
    signal(0xff5531,x,h+.75,z)
  }
  function dockCrane(x,z,color){
    for(const s of [-1,1]){
      for(const j of [-1,1]){
        const A=x+s*5.8,B=z+j*4
        block(0x5c5751,A,B,2.18,2.61,1.76,'metal')
        rod(color,[A,.8,B],[x+s*3.95,12.86,z+j*2.4],.64,8)
        hit(A-s*.73,B-j*.64,1.7,1.63,13.47)
        rod(0x604330,[A,2.64,B],[x+s*3.9,11.2,z-j*2.28],.13)
        rod(color,[x+s*4.45,10.5,z+j*2.87],[x-s*4.45,10.5,z+j*2.87],.32)
      }
      box(color,x+s*4.18,12.5,z,1.48,1.11,9.38,'metal')
      rod(color,[x+s*3.6,13.54,z],[x+s*3.6,28.47,z],.46)
      rod(steel,[x+s*3.6,28.43,z],[x+s*3.6,14.61,z-13.24],.112)
      rod(steel,[x+s*3.6,28.43,z],[x+s*3.6,14.61,z+23.65],.121)
      rod(steel,[x+s*3.6,28.43,z],[x+s*3.6,14.61,z+14.73],.09)
      box(color,x+s*3.58,13.81,z+5.91,1.11,1.68,41.65,'metal')
      box(steel,x+s*4.31,14.48,z+5.91,.84,.16,41.66)
      for(let j=0;j<=26;j++)box(silver,x+s*4.64,15.19,z-14.86+j*1.6,.066,1.37,.068)
      for(const y of [15,15.73])box(silver,x+s*4.64,y,z+5.91,.081,.082,41.66)
      signal(0xff451e,x+s*3.58,14.82,z+26.18,.191)
      for(let i=-1;i<=1;i++)box(dark,x+s*3.58,13.81,z+24.52+i*1.48,1.14,1.74,.79)
      signal(0xff3126,x+s*3.6,28.98,z,.275)
      for(const k of [-1,1])rod(black,[x+s*2.6,13,z+15+k],[x+s*2.6,7.14,z+15+k],.061)
    }
    box(color,x,28.25,z,8.13,.94,1.22,'metal')
    box(color,x,13.48,z+26,8.23,1.49,1.3,'metal')
    box(0x3d4246,x,13.15,z-10.4,9.69,3.51,6.47,'metal')
    box(cream,x,12.25,z+9,3.57,3.15,3.82,'wall')
    box(glass,x,12.46,z+9,3.79,1.78,3.94,'window')
    box(color,x,13.89,z+15,8.84,1.86,2.95,'metal')
    box(black,x,7.09,z+15,6.2,.47,2.68,'metal')
    for(let j=-1;j<=1;j++)box(color,x+2.2*j,6.98,z+15,.7,.56,2.86,'metal')
    hit(x,z+6,9.2,41,15.33,10.17)
    hit(x,z,8.38,5.2,28.65,14.6)
    hit(x,z+15,6.38,2.96,7.25,6.88)
  }
  function port(){
    box(0x8b8b80,0,-.082,0,108,.23,60,'wall')
    gate(5,0,-27,13)
    hangar(-34,-16,6,24,15)
    dockCrane(29,20,0xeb9d25)
    for(const s of [-1,1])stripe(amber,s*5,.044,0,.19,58)
    for(let x=-51;x<52;x+=6)stripe(white,x,.048,0,3.7,.18)
    for(const x of [-44,-31,-18]){
      for(let n=0;n<4;n++){
        const c=[teal,red,blue,sage,cream][(n+Math.abs(x))%5]
        const X=x+n%2*6.31,Z=12+Math.floor(n/2)*3
        container(X,Z,c)
        if(n===2||n===0&&x!==-44)container(X,Z,amber,1)
      }
    }
    for(const x of [14,23,32,41]){
      container(x,-11,0x9d4541)
      container(x,-11,teal,1)
      if(x===23||x===41)container(x,-11,white,2)
    }
    depot(15,-22);depot(39,-22)
    for(const x of [-48,-11,11,48]){
      light(x,6,PI);light(x,-6)
      for(const j of [-1,1])barrier(x+j*2.52,22)
    }
    for(const x of [8,18,30,44]){
      supplies(x,-6.5,true);supplies(x+1.7,-6.5)
    }
    for(const x of [-49,-35,-18,18,35,49]){
      cyl(black,x,.41,27,.39,.93,.26)
      cyl(amber,x,.92,27,.55,.18)
      round(x,27,.45,.94)
    }
    for(let z=11;z<30;z+=3){
      stripe(white,40,.048,z,11,.14)
    }
    flag(-12,-21,teal)
    for(let t=0;t<5;t++)barrier(-44+t*4.34,6.64)
  }
  function industry(){
    // Steam stacks and transfer gantry crossing the freight road.
    gate(9,0,32,13)
    hangar(31,-21,16,28,17)
    dockCrane(43,13,0xae483a)
    for(const x of [-46,-30,-14])for(const z of [-24,-10])tank(x,z,5.45,z===-24?13:8.6)
    for(const x of [-44,-29]){
      const h=x===-44?35:29
      for(let i=0;i<7;i++){
        const r=j=>2.7-1.3*j/7
        cyl(i%2?white:red,x,(i+.5)*h/7,23,r(i),h/7+.017,r(i+1),'metal',26)
      }
      cyl(black,x,h+.11,23,1.55,.21,1.55,'metal',26)
      cyl(dark,x,1.28,23,3.22,2.66,3.05,'wall',22)
      round(x,23,2.72,h)
      for(let i=0;i<4;i++)signal(0xff4827,x+1.35*cos(i*H),h+.27,23+1.35*sin(i*H))
    }
    for(const x of [-53,-37,-21]){
      for(const z of [-8,8,27]){
        block(0x615953,x,z,.43,1.92,5.26,'metal')
        box(steel,x,5.14,z,1.92,.2,2.21)
      }
      for(const j of [-1,1]){
        const c=j<0?amber:grey,X=x+j*.51
        rod(c,[X,5.61,-21],[X,5.61,30],.33,12)
        rod(c,[X,5.61,30],[X,.17,30],.33,12)
        round(X,30,.37,5.6)
      }
      hit(x,4.5,1.7,51,6.03,5.24)
    }
    for(const j of [-1,1]){
      container(16,17+3*j,blue)
      container(16,17+3*j,j===1?amber:sage,1)
      light(9*j,-4)
      barrier(7*j,12,true)
      barrier(7*j,21,true)
    }
    flag(11,27,red)
    depot(-14,24)
  }
  // Whitewashed island houses. Separate walls and rafters leave a usable
  // ground floor with two doorways, side windows, shutters and shaded porch.
  function house(x,z,color,roof,upper=false){
    const w=10,d=7.5,h=upper?6.81:3.65
    box(0x867158,x,.05,z,w,.12,d,'wood')
    for(const side of [-1,1]){
      const X=x+side*w/2,Z=z+side*d/2
      for(const j of [-1,1]){
        const U=x+j*3.12,V=z+j*2.48
        block(color,U,Z,3.78,.24,3.22)
        block(color,X,V,.24,2.82,3.22)
        box(cream,X,2.59,z,.24,.98,2.21,'wall')
        box(color,X,.56,z,.24,1.18,2.21,'wall')
        box(0xe2d8b1,X,1.16,z,.49,.15,2.34,'wood')
        box(roof,X+side*.161,1.6,V,.22,3.38,.24,'wood')
        box(dark,U,1.75,Z+side*.135,1.7,1.74,.08)
        box(glass,U,1.75,Z+side*.192,1.49,1.53,.062,'window')
        for(const k of [-1,1])box(roof,U+k*1.099,1.76,Z+side*.22,.53,1.72,.135,'wood')
        box(white,U,1.74,Z+side*.25,.087,1.69,.073)
        box(white,U,1.74,Z+side*.25,1.59,.076,.075)
        box(cream,U,.914,Z+side*.2,1.9,.119,.47)
        if(upper){
          box(blue,U,5.04,Z+side*.14,1.89,1.94,.18,'window')
          box(white,U,5.04,Z+side*.25,.089,2.07,.074)
          box(white,U,5.04,Z+side*.25,1.87,.089,.073)
          box(timber,U,4.22,Z+side*.54,2.14,.18,1.05,'wood')
          for(let k=-3;k<=3;k++)box(timber,U+k*.326,4.65,Z+side*1.08,.061,.78,.082,'wood')
          box(timber,U,5.08,Z+side*1.08,2.17,.09,.086,'wood')
        }
      }
      box(cream,x,2.78,Z,2.56,.87,.24,'wall')
      hit(x,Z,2.52,.24,3.27,2.32)
      hit(X,z,.27,2.15,1.24)
      hit(X,z,.26,2.15,3.22,2.15)
      for(const k of [-1,1])box(roof,x+k*1.15,1.19,Z,.16,2.43,.35,'wood')
      box(roof,x,2.42,Z,2.54,.2,.35,'wood')
      box(cream,x,2.71,Z+side*.76,3.35,.134,1.74,'wood',[side*.2,0,0])
      for(const t of [-1,1])rod(roof,[x+t*1.4,2.11,Z],[x+t*1.4,2.62,Z+side*1.29],.061)
      box(roof,X,.84,z,.49,.14,2.33,'wood')
      box(timber,X,2.15,z,.42,.145,2.25,'wood')
      box(roof,x,h+.61,z+side*2.13,11.41,.21,4.83,'wood',[side*.36,0,0])
      for(let j=-8;j<=8;j++)box(roof,x+j*.65,h+.7,z+side*2.13,.09,.17,4.83,'wood',[side*.36,0,0])
      for(let j=0;j<7;j++){
        const radius=.27+j*.59
        box(color,X,h+(3.82-radius)*.18,z+side*radius,.31,(3.82-radius)*.36+.12,.62,'wall')
      }
    }
    box(color,x,(3.21+h)/2,z,w+.22,h-3.21,d+.23,'wall')
    hit(x,z,10.18,7.75,h+1.53,3.12)
    box(timber,x+3.57,.87,z-1.9,1.71,.15,1.06,'wood')
    for(const s of [-1,1])box(timber,x+3.57+.72*s,.41,z-1.9,.16,.81,1,'wood')
    hit(x+3.57,z-1.9,1.72,1.02,.95)
    box(roof,x,h+1.47,z,11.31,.24,.42,'wood')
    // Inside roof beams and a suspended bulb.
    for(const k of [-1,0,1])box(timber,x+k*2.86,2.99,z,.25,.28,d,'wood')
    signal(0xffdf99,x,2.81,z,.21)
    if(upper){
      const X=x+3.68,Z=z+1.73
      cyl(steel,X,h+2.43,Z,.077,4.1)
      for(let i=0;i<3;i++)box(dark,X,h+3.89+i*.26,Z,2-i*.45,.065,.071)
    }
  }
  function stall(x,z,c,number){
    for(let i=-1;i<=1;i+=2){
      for(let j=-1;j<=1;j+=2){
        cyl(timber,x+i*2.57,1.49,z+j*1.43,.096,3.08,.088,'wood',7)
        round(x+i*2.57,z+j*1.43,.105,2.95)
      }
    }
    block(timber,x,z+1,4.54,1.13,.94,'wood')
    for(let k=-4;k<=4;k++){
      const color=k%2?white:c
      box(color,x+k*.664,3.02,z,.675,.096,3.96,'trim',[.1,0,0])
      box(color,x+k*.664,2.7,z+1.95,.675,.34,.067)
    }
    hit(x,z,5.87,3.76,3.1,2.79)
    boards(number,x,3.41,z+1.67,3.1,.69,0,dark)
    for(let j=-1;j<=1;j++){
      box(0x976339,x+j*1.27,1.031,z+.98,1.12,.27,.87,'wood')
      for(let k=-2;k<=2;k++)for(const l of [-1,1]){
        cyl([0xd8a63a,0x839540,0xc14a2c][j+1],x+j*1.27+k*.204,1.204,z+.98+l*.22,.114,.17,.075,'trim',7)
      }
    }
  }
  function clockTower(x,z){
    block(0xe2d7ad,x,z,5.1,5.1,12.65)
    for(const y of [4.11,8.55,12.61])box(0xb16640,x,y,z,5.88,.34,5.88,'wood')
    for(let i=0;i<4;i++){
      const X=sin(i*H),Z=cos(i*H)
      const q=new T.Quaternion().setFromUnitVectors(up,v(X,0,Z))
      cyl(0x3a483d,x+2.609*X,10.6,z+2.609*Z,1.42,.19,1.4,'trim',24,q)
      cyl(white,x+2.72*X,10.6,z+2.72*Z,1.22,.13,1.22,'trim',24,q)
      rod(dark,[x+2.813*X,10.6,z+2.813*Z],[x+2.813*X,11.5,z+2.813*Z],.074)
      rod(dark,[x+2.813*X,10.6,z+2.813*Z],[x+2.813*X+.49*Z,10.31,z+2.813*Z-.49*X],.086)
      for(const j of [-1,1]){
        box(blue,x+2.61*X+Z*j,6.39,z+2.61*Z-X*j,.86,2.63,.17,'window',i*H)
      }
    }
    cyl(0x408072,x,14.24,z,4.42,3.27,.27,'metal',4,PI/4)
    hit(x,z,5.71,5.71,15.69,12)
    cyl(amber,x,16.49,z,.15,1.49,.022)
  }
  function village(){
    gate(7,0,33,10)
    poles(-6.2,6,16)
    const paint=[0xe9d3a2,0x78b1ab,0xd89568,0xe3cd99,0x8dbdb3,0xddc083]
    for(let j=0;j<6;j++){
      const x=[-39,-24,-10,11,25,40][j]
      house(x,-15,paint[j],j%2?0x507169:brick,j%3!==0)
      if(j!==1&&j!==2)house(x,26,paint[5-j],j===3?0x3e7176:brick,j%2===0)
    }
    clockTower(-19,21)
    for(const j of [-1,0,1])stall(28+j*9,10,[red,teal,amber][j+1],[8,20,22][j+1])
    for(const x of [-24,-38,18,34]){
      const z=x>0?20.35:-21.8
      box(timber,x,.48,z,3.02,.14,.64,'wood')
      for(const side of [-1,1])box(steel,x+side*1.14,.23,z,.15,.46,.49,'metal')
      hit(x,z,3,.64,.57)
    }
    for(const x of [-43,-10,12,43])light(x,6,PI,5.18)
    for(const x of [-39,-24,-10,11,25,40]){
      box(timber,x,.69,-28,8,.13,.14,'wood')
      box(timber,x,1.09,-28,8,.13,.14,'wood')
      hit(x,-28,8,.13,1.12)
      for(let j=-2;j<=2;j++)box(timber,x+j*1.94,.64,-28,.18,1.44,.18,'wood')
    }
    flag(-28,17,red,8)
    for(const x of [-33,-22,-12])barrier(x,9)
  }
  function parasol(x,z,c){
    cyl(timber,x,1.32,z,.053,2.69,.053,'wood',8)
    round(x,z,.13,2.75)
    cyl(c,x,2.65,z,2.09,.76,.084,'trim',12)
    signal(white,x,3.03,z,.1)
    for(let j=0;j<12;j++){
      const a=j*PI/6
      rod(white,[x,3.053,z],[x+2.1*sin(a),2.265,z+2.1*cos(a)],.017,5)
    }
    for(const s of [-1,1]){
      const X=x+s*1.22
      const cloth=s===1?cream:white
      box(timber,X,.31,z+1,.82,.142,2.11,'wood')
      box(cloth,X,.42,z+1.26,.77,.086,1.56)
      box(cloth,X,.68,z+.22,.78,.132,.79,'trim',[.79,0,0])
      for(const k of [-1,1])box(timber,X,.151,z+1+k*.92,.68,.41,.11,'wood')
      hit(X,z+1,.82,2.1,.56)
    }
  }
  function pavilion(x,z){
    const w=20,d=13.58
    box(0x906849,x,.034,z,w,.13,d,'wood')
    for(const s of [-1,1]){
      for(let j=-2;j<=2;j++){
        const X=x+j*4.51,Z=z+s*6.15
        cyl(0x745134,X,2.03,Z,.174,4.29,.142,'wood',9)
        round(X,Z,.21,4.17)
        for(const k of [-1,1])rod(timber,[X,3.25,Z],[X+k*1.17,4.01,Z],.108)
      }
      box(timber,x,4.05,z+s*6.15,20.27,.31,.25,'wood')
      box(timber,x+s*9,4.05,z,.29,.33,13,'wood')
    }
    for(let i=0;i<7;i++){
      const r=1-i*.123
      cyl(i%2?0xaa8955:0x896637,x,4.35+i*.46,z,14.94*r,.63,14.94*r-1.53,'wood',4,PI/4)
    }
    hit(x,z,20.6,20.6,7.51,4.06)
    cyl(0x6e583f,x,7.62,z,2.68,.95,.11,'wood',4,PI/4)
    block(timber,x,z-3.2,9.62,1.5,1.23,'wood')
    for(let j=-2;j<=2;j++){
      const X=x+j*1.83
      cyl(steel,X,.4,z-1.55,.095,.85)
      cyl(red,X,.84,z-1.55,.37,.122)
      round(X,z-1.55,.28,.92)
      rod(black,[X,4.41,z-3.23],[X,3.07,z-3.23],.027)
      cyl(amber,X,3.04,z-3.23,.37,.36,.24,'glow')
    }
    boards(20,x,3.44,z+6.31,4.64,.91)
  }
  function resort(){
    gate(10,0,-33,12)
    for(const s of [-1,1]){
      pavilion(s*44,-20)
      house(s*18,-18,0xf4e0bc,0x4b877d,true)
      for(let i=0;i<4;i++){
        const X=s*(12+i*13)
        parasol(X,23,i%2?teal:brick)
        parasol(X+4*s,31,i%2?0xedc372:0xf7f2dd)
        light(X,6,PI,5.61)
        box(0xc89e6c,X,.03,13.44,11,.14,3.63,'wood')
      }
      flag(60*s,18,s<0?teal:amber)
    }
  }
  const first=colliders.length
  ;({base,port,village,industry,resort})[a.type]()
  for(const c of colliders.slice(first)){
    if(c.y>a.y+.18)continue
    const w=c.w??c.r*2,d=c.d??c.r*2
    const broad=Math.max(w,d)
    const pad=broad>=3?2.95:1.3
    batch('shadow').add(planeShape,black,c.x-a.x,.112,c.z-a.z,w*1.35+pad,d*1.35+pad,1,[-H,0,0])
  }
  for(const [k,b] of Object.entries(batches))b.bake(root,mats[k])
  return {root,animated}
}

export function createDistricts(scene,heightAt){
  const colliders=[],mats=finishes()
  const areas=zones.map(zone=>district(scene,zone,mats,colliders))
  return {colliders,update(dt,time,camera){
    for(const {root,animated} of areas){
      const distance=camera.position.distanceTo(root.position)
      root.visible=distance<830
      if(distance<200)for(const motion of animated)motion(time)
    }
  }}
}
