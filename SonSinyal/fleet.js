// Son Sinyal • vehicle renderer. Metres, Y up, -Z forward.
// Rigid components are baked together once. Clones share geometry/materials.
import * as T from 'three'
const {PI,sin,cos,min,max,abs,atan2}=Math,H=PI/2,tau=2*PI
const vec=(...v)=>new T.Vector3(...v),clamp=v=>min(1,max(0,v))
const sides=[-1,1],black=0x191d1e,dark=0x282f30,steel=0x515957,edge=0x858e86,
  tire=0x282929,olive=0x707658,fatigue=0x51583e,trim=0x393f33,
  glass=0x28424f,bone=0xe6dbb8,brass=0xbe9257,signal=0xf4461c
const cache={},up=vec(0,1,0),box=new T.BoxGeometry(),sphere=new T.SphereGeometry(1,14,10)
function group(parent,name,x=0,y=0,z=0){
  const node=new T.Group()
  if(parent)parent.add(node)
  node.name=name;node.position.set(x,y,z);return node
}
function mesh(parent,name,g,m,shadow=true){
  const o=new T.Mesh(g,m)
  o.name=name;o.castShadow=shadow;o.receiveShadow=shadow
  parent.add(o);return o
}
function brush(n,paint){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=n
  paint(canvas.getContext('2d'),n)
  const tex=new T.CanvasTexture(canvas)
  tex.colorSpace=T.SRGBColorSpace
  return tex
}
function finishes(){
  let seed=117
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
  const map=brush(512,(ctx,n)=>{
    ctx.fillStyle='#eae9e6';ctx.fillRect(0,0,n,n)
    // Interleaved paint, chipped metal and occasional hairline scuffs.
    for(let i=0;i<140;i++){
      const x=rand()*n,y=rand()*n,a=rand()
      ctx.fillStyle=a>.66?'#f9f5e264':a>.3?'#4d4c3c4c':'#28372c6b'
      for(let j=0;j<12;j++){
        const px=x+Math.floor(rand()*11)*4,py=y+Math.floor(rand()*7)*4
        const w=4+Math.floor(rand()*9)*4,h=4+Math.floor(rand()*6)*4
        for(const dx of [0,-n])for(const dy of [0,-n])ctx.fillRect(px+dx,py+dy,w,h)
      }
    }
    const im=ctx.getImageData(0,0,n,n)
    for(let i=0;i<im.data.length;i+=4){
      const g=rand()*27-12
      for(let j=i;j<i+3;j++)im.data[j]+=g
    }
    ctx.putImageData(im,0,0)
    for(let i=0;i<5800;i++){
      ctx.strokeStyle=rand()<.45?'#51473470':'#ffffff97'
      const x=rand()*n,y=rand()*n,l=1+rand()**6*26,a=rand()*tau
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+cos(a)*l,y+sin(a)*l*.5)
      ctx.lineWidth=.45+rand();ctx.stroke()
    }
  })
  map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=4
  const metal=(settings)=>new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.68,metalness:.25,...settings})
  const halo=brush(128,(ctx,n)=>{
    const g=ctx.createRadialGradient(64,64,0,64,64,64)
    g.addColorStop(0,'#fff');g.addColorStop(.12,'#fff9');g.addColorStop(.38,'#fff4');g.addColorStop(1,'#fff0')
    ctx.fillStyle=g;ctx.fillRect(0,0,n,n)
  })
  const shade=brush(128,(ctx,n)=>{
    const g=ctx.createRadialGradient(64,64,0,64,64,64)
    g.addColorStop(0,'#0c0a07e5');g.addColorStop(.45,'#190e0991');g.addColorStop(1,'#17120900')
    ctx.fillStyle=g;ctx.fillRect(0,0,n,n)
  })
  const marking=color=>metal({color,emissive:color,emissiveIntensity:.32,roughness:.46})
  return {
    body:metal({map,color:new T.Color(1.32,1.32,1.32)}),
    glass:metal({roughness:.116,metalness:.51,envMapIntensity:2.4}),
    glassLight:metal({roughness:.18,metalness:.37,envMapIntensity:1.95,transparent:true,opacity:.59,depthWrite:false}),
    enemy:marking(0xf13d18),ally:marking(0x1ceaca),empty:marking(0xffac1e),
    light:new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}),
    glow:new T.SpriteMaterial({map:halo,transparent:true,color:new T.Color(5,2,.53),blending:T.AdditiveBlending,depthWrite:false}),
    blade:metal({transparent:true,opacity:.59,depthWrite:false}),
    disc:new T.MeshBasicMaterial({color:0x1b2121,side:T.DoubleSide,transparent:true,opacity:.105,depthWrite:false}),
    shade:new T.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2})
  }
}

class Batch{
  p=[];n=[];t=[];uv=[];i=[]
  point(c,p,n){
    this.p.push(p.x,p.y,p.z);this.n.push(n.x,n.y,n.z)
    const a=.84+.15*n.y+.07*clamp(p.y+.1)
    this.t.push(c.r*a,c.g*a,c.b*a)
    this.uv.push(p.z*.32+p.x*.29-p.y*.04,p.y*.38+p.x*.19-p.z*.065)
  }
  add(g,c,x,y,z,w,h,d,q){
    const m=new T.Matrix4().compose(vec(x,y,z),q?.isQuaternion?q:new T.Quaternion().setFromEuler(new T.Euler(...(q||[]))),vec(w,h,d))
    const N=new T.Matrix3().getNormalMatrix(m),p=vec(),n=vec()
    const t=new T.Color(c),k=this.p.length/3,{position,normal}=g.attributes
    for(let i=0;i<position.count;i++)this.point(t,p.fromBufferAttribute(position,i).applyMatrix4(m),n.fromBufferAttribute(normal,i).applyNormalMatrix(N))
    for(const idx of g.index.array)this.i.push(idx+k)
  }
  box(c,x,y,z,w,h,d,rx=0,ry=0,rz=0){this.add(box,c,x,y,z,w,h,d,[rx,ry,rz])}
  egg(c,x,y,z,w,h,d,rx=0){this.add(sphere,c,x,y,z,w,h,d,[rx,0,0])}
  rod(c,A,B,r,s=r,n=10){
    const a=vec(...A),d=vec(...B).sub(a),mid=a.addScaledVector(d,.5)
    const len=d.length(),k=n+':'+(s/r).toFixed(3)
    this.add(cache[k]??=new T.CylinderGeometry(s/r,1,1,n),c,...mid,r,len,r,new T.Quaternion().setFromUnitVectors(up,d.normalize()))
  }
  run(c,ps,r,n=8){
    for(let i=1;i<ps.length;i++)this.rod(c,ps[i-1],ps[i],r,r,n)
  }
  ring(c,x,y,z,r,t,rx=0,ry=0,n=22){
    const k='R'+n+':'+(t/r).toFixed(3)
    this.add(cache[k]??=new T.TorusGeometry(1,t/r,7,n),c,x,y,z,r,r,r,[rx,ry,0])
  }
  face(c,...pts){
    const k=this.p.length/3,a=vec(...pts[0]),b=vec(...pts[1]),d=vec(...pts[2])
    const n=b.sub(a).cross(d.sub(a)).normalize(),color=new T.Color(c)
    for(const point of pts)this.point(color,vec(...point),n)
    for(let i=1;i<pts.length-1;i++)this.i.push(k,k+i,k+i+1)
  }
  // Series of cross sections. Each section cuts the corners off an armour plate.
  body(c,...profiles){
    let last
    for(const [z,w,lo,hi,b=.12,t=.12]of profiles){
      const ps=[[-w+b,lo], [w-b,lo], [w,lo+b], [w,hi-t], [w-t,hi], [-w+t,hi],[-w,hi-t],[-w,lo+b]].map(([x,y])=>[x,y,z])
      if(last)ps.forEach((p,i)=>this.face(c,last[i],last[(i+1)%8],ps[(i+1)%8],p))
      else this.face(c,...ps.slice().reverse())
      last=ps
    }
    this.face(c,...last)
  }
  build(parent,mat,name=''){
    const g=new T.BufferGeometry()
    for(const [key,list,size] of [['position',this.p,3],['normal',this.n,3],['color',this.t,3],['uv',this.uv,2]])g.setAttribute(key,new T.Float32BufferAttribute(list,size))
    g.setIndex(this.i)
    return mesh(parent,name,g,mat)
  }
}

function weapon(model,m,type,y,z){
  const helicopter=type==='heli',apc=type==='apc'
  const yaw=group(model,'azimuth',0,y,z),pivot=group(yaw,'gun')
  const base=new Batch(),gun=new Batch(),optic=new Batch()
  if(helicopter){
    base.rod(black,[0,.08,0],[0,.32,0],.23)
    base.egg(dark,0,.07,0,.28,.23,.28)
  }else{
    const r=apc?.51:.25
    base.rod(black,[0,-.33,0],[0,-.27,0],r,r,18)
    base.rod(fatigue,[0,-.27,0],[0,-.13,0],r,r*.83,14)
    if(apc)base.body(olive,[-.49,.35,-.22,.16,.08,.12],[-.33,.48,-.22,.28],[.38,.48,-.22,.28],[.57,.39,-.21,.15])
    for(const s of sides){
      base.box(trim,.19*s,-.06,0,.086,.35,.35)
      base.rod(steel,[s*.2,0,0],[s*.28,0,0],.108)
      if(apc){
        base.box(black,s*.418,.086,-.314,.225,.175,.373)
        base.box(steel,s*.414,.082,-.49,.185,.133,.062)
        optic.box(0x39b3d9,s*.414,.084,-.532,.136,.083,.021)
        for(let i=0;i<3;i++){
          base.rod(trim,[s*.47,-.071,i*.135],[s*.639,.108,i*.135-.107],.062)
          base.rod(black,[s*.637,.105,i*.135-.104],[s*.65,.116,i*.135-.114],.05)
        }
      }
    }
    if(apc){
      base.box(dark,.226,.3,.18,.272,.14,.204)
      optic.box(0xf03516,.226,.298,.068,.205,.092,.033)
    }else{
      base.box(fatigue,-.252,0,-.03,.196,.224,.356)
      base.box(black,-.252,.11,-.03,.208,.053,.378)
      for(let j=0;j<5;j++)base.rod(brass,[-.16+j*.024,.131,-.11],[-.16+j*.024,.131,-.006],.012)
    }
  }
  const tip=apc?1.95:helicopter?1.18:1.42
  gun.box(dark,0,.04,-.174,.177,.203,.792)
  gun.box(black,0,.113,-.211,.143,.093,.64)
  gun.rod(black,[0,0,-.423],[0,0,-tip],apc?.072:.049,.039,12)
  gun.rod(steel,[0,0,-.468],[0,0,-tip*.68],apc?.096:.069)
  for(let i=0;i<6;i++)gun.rod(dark,[0,0,-.51-.05*i],[0,0,-.528-.05*i],apc?.099:.071)
  gun.rod(dark,[0,0,-tip+.16],[0,0,-tip],.058,.065)
  gun.rod(black,[0,0,-tip],[0,0,-tip-.012],.045)
  base.build(yaw,m.body);gun.build(pivot,m.body)
  if(optic.i.length)optic.build(yaw,m.glass)
  const muzzle=group(pivot,'muzzle',0,0,-tip-.07)
  const flash=new T.Sprite(m.glow);flash.name='flash';flash.visible=false;muzzle.add(flash)
}


// Axle-local tyre with recessed bead, lug nuts and staggered treads.
function wheel(node,m){
  const b=new Batch()
  b.rod(tire,[-.186,0,0],[.186,0,0],.454,.454,30)
  for(let j=0;j<30;j++){
    const a=j*tau/30
    b.box(j%2?tire:0x33312e,(j%2?1:-1)*.024,.458*cos(a),.458*sin(a),.364,.058,.073,a,(j%2?.14:-.14))
  }
  b.ring(0x262727,.15,0,0,.35,.082,0,H,28)
  b.rod(fatigue,[.167,0,0],[.196,0,0],.275,.275,24)
  b.ring(olive,.204,0,0,.251,.015,0,H)
  b.rod(trim,[.191,0,0],[.226,0,0],.155,.115)
  b.rod(edge,[.225,0,0],[.23,0,0],.069)
  for(let j=0;j<8;j++){
    const a=j*tau/8
    b.box(black,.198,.19*cos(a),.19*sin(a),.01,.057,.086,a)
    b.box(edge,.223,.119*cos(a+.29),.119*sin(a+.29),.031,.025,.024,a)
  }
  return b.build(node,m.body,'wheel')
}
function truck(model,m){
  const b=new Batch(),gl=new Batch(),id=new Batch(),lamps=new Batch()
  b.body(trim,[-2.29,.674,.574,.97],[-1.65,.827,.365,1.15],[1.876,.827,.371,1.145],[2.325,.768,.542,1.036])
  b.body(olive,[-2.299,.937,.657,1.141],[-1.932,.993,.727,1.225],[-.94,1.037,.694,1.298],[1.992,1.041,.676,1.343],[2.249,.952,.656,1.288])
  b.body(fatigue,[-1.083,.954,1.135,1.293,.059,.072],[-.452,.927,1.143,1.951,.076,.081],[1.352,.924,1.143,1.979,.074,.08],[2.172,.926,1.16,1.428,.065,.087])
  b.box(trim,0,1.989,.434,1.789,.092,2.017)
  b.box(olive,0,2.039,.426,1.661,.056,1.952)
  b.box(black,0,1.062,-2.308,1.191,.243,.058)
  for(let j=-6;j<=6;j++)b.box(olive,j*.091,1.051,-2.348,.044,.22,.034)
  b.box(trim,0,.718,-2.372,2.145,.178,.192)
  b.box(dark,0,.735,-2.482,.743,.194,.096)
  b.rod(steel,[-.244,.715,-2.533],[.244,.715,-2.533],.058)
  b.box(black,0,1.27,-1.513,.78,.064,.511,-.08)
  for(let j=0;j<8;j++)b.box(trim,0,1.28+.0041*j,-1.746+j*.058,.711,.056,.029,-.27)
  const tireMesh=wheel(model,m)
  for(const s of sides){
    // Armoured cab, dual pane windshield, side windows and mirrors.
    function window(...corners){
      const ps=corners.map(([x,y,z])=>[s*x,y,z])
      gl.face(glass,...ps)
      b.run(black,[...ps,ps[0]],.032)
    }
    window([.054,1.356,-1.05],[.838,1.356,-1.05],[.783,1.871,-.557],[.052,1.871,-.557])
    b.rod(steel,[.152*s,1.37,-1.074],[.713*s,1.515,-.935],.012)
    b.rod(trim,[.152*s,1.386,-1.075],[.512*s,1.462,-1.015],.012)
    window([.955,1.373,-.892],[.955,1.373,.231],[.94,1.815,.231],[.94,1.815,-.448])
    window([.955,1.373,.406],[.955,1.373,1.405],[.94,1.815,1.274],[.94,1.815,.406])
    b.run(steel,[[.929*s,1.439,-.701],[1.174*s,1.558,-.701],[1.174*s,1.722,-.701]],.022)
    b.box(trim,s*1.178,1.721,-.702,.21,.229,.064,0,.156*s)
    gl.box(glass,s*1.18,1.72,-.663,.172,.191,.021,0,.156*s)
    b.box(trim,s*1.026,.613,0,.324,.11,1.816)
    b.box(black,s*1.032,.873,0,.114,.501,1.994)
    for(let j=0;j<2;j++){
      const z=-.394+j*.911
      b.box(j?olive:fatigue,s*1.068,.996,z,.092,.624,.874)
      for(const t of sides){
        b.box(trim,s*1.129,.933+t*.158,z-.364,.041,.089,.119)
        b.rod(edge,[s*1.146,.879+t*.158,z-.398],[s*1.146,.984+t*.158,z-.398],.018)
        for(const x of sides)b.box(edge,s*1.116,.997+t*.251,z+.317*x,.021,.033,.034)
      }
      b.box(black,s*1.126,1.196,z+.213,.039,.044,.197)
      b.box(dark,s*1.135,.983,z,.034,.326,.411)
      for(const t of sides)id.box(0xffffff,s*1.156,.982+t*.061,z,.015,.065,.244,-t*.524)
    }
    for(const z of [-1.533,1.533]){
      const w=(s===-1&&z<0)?tireMesh:tireMesh.clone()
      w.position.set(.991*s,.486,z);if(s<0)w.rotation.y=PI
      if(w!==tireMesh)model.add(w)
      b.rod(black,[.08*s,.49,z],[s*.952,.49,z],.101)
      b.box(trim,s*1.019,1.068,z,.399,.121,.965)
      for(const t of sides){
        b.box(trim,s*1.017,.924,z+.561*t,.391,.096,.382,t*1.05)
        b.box(trim,s*1.006,.532,z+.657*t,.351,.487,.068)
      }
      b.box(olive,s*1.043,1.144,z,.363,.093,.891)
      id.box(0xffffff,s*1.226,1.056,z,.016,.067,.564)
    }
    b.box(black,s*.761,1.007,-2.297,.319,.24,.074)
    lamps.box(0xffe5af,s*.749,1.011,-2.341,.199,.132,.017)
    lamps.box(0xff6115,s*.883,1.008,-2.34,.057,.107,.017)
    b.run(trim,[[s*.517,.69,-2.458],[s*.606,1.222,-2.458],[s*.989,1.202,-2.458],[s*.989,.744,-2.447]],.026)
    b.box(trim,s*.735,.716,-2.483,.49,.125,.076)
    b.box(trim,s*.759,.943,2.216,.365,.511,.215)
    lamps.box(signal,s*.754,.992,2.337,.189,.083,.026)
    lamps.box(0xff8229,s*.754,.866,2.337,.189,.061,.026)
    b.box(trim,s*.802,1.508,1.734,.119,.091,1.049,.58)
    b.rod(black,[s*.81,1.883,1.206],[s*.826,s===1?3.063:2.541,1.392],.019,.007)
    for(let i=0;i<4;i++)b.box(trim,s*.912,1.544,1.496+i*.08,.09,.062,.046)
    for(let i=0;i<5;i++)b.box(steel,s*.652,1.913-.087*i,1.48+.129*i,.392,.068,.084,.57)
  }
  b.box(trim,0,.592,2.272,2.024,.197,.212)
  b.box(fatigue,0,1.007,2.257,1.075,.626,.116)
  const spare=tireMesh.clone();spare.name='spare';spare.position.set(0,1.247,2.291);spare.rotation.y=-H;model.add(spare)
  id.box(0xffffff,0,.624,2.39,.407,.12,.024)
  b.box(black,0,1.947,-.602,.972,.105,.075)
  for(let i=-3;i<=3;i++)lamps.box(0xffecbd,.126*i,1.945,-.648,.101,.068,.017)
  b.build(model,m.body);gl.build(model,m.glass);id.build(model,m.enemy,'markings');lamps.build(model,m.light)
  weapon(model,m,'apc',2.35,0)
}

// The crew are separate meshes so empty stations are also visible to a teammate.
function crew(model,m,s){
  const b=new Batch(),x=.313*s
  b.box(black,x,.652,.982,.496,.61,.449)
  b.box(black,x,1.06,1.164,.463,.643,.129,-.11)
  b.box(steel,x,.756,1.241,.375,.503,.068)
  b.build(model,m.body)
  const p=new Batch()
  p.egg(fatigue,x,1.17,.883,.239,.391,.193,.14)
  p.egg(trim,x,1.208,.876,.233,.271,.211,.11)
  p.egg(black,x,1.641,.795,.138,.182,.166)
  p.egg(fatigue,x,1.714,.801,.165,.127,.182)
  p.box(olive,x,1.745,.638,.086,.095,.067)
  p.egg(steel,x,1.65,.669,.137,.051,.064)
  p.egg(0x223139,x,1.65,.65,.125,.04,.061)
  p.run(black,[[x+.156,1.637,.743],[x+.092,1.546,.625],[x+.041,1.546,.614]],.01)
  p.egg(black,x+.041,1.546,.614,.036,.023,.018)
  p.box(olive,x,1.312,1.097,.207,.068,.043)
  for(const side of sides){
    const u=x+side*.207
    p.egg(fatigue,u,1.319,.882,.108,.126,.124)
    p.egg(trim,x+.141*side,1.649,.816,.036,.084,.063)
    p.rod(fatigue,[u,1.319,.888],[u+.051*side,1.079,.739],.092,.077)
    p.rod(olive,[u+.051*side,1.079,.746],[x+side*.11,1.166,.449],.083,.063)
    p.egg(black,x+side*.107,1.18,.462,.059,.076,.065)
    p.rod(fatigue,[x+side*.129,.897,.878],[x+side*.137,.86,.447],.12)
    p.rod(trim,[x+side*.137,.86,.447],[x+side*.147,.404,.481],.1,.066)
    p.box(black,x+side*.147,.413,.414,.153,.148,.249)
    p.box(olive,x+side*.149,1.231,1.054,.037,.427,.04,.083)
    p.box(fatigue,x+side*.071,1.145,1.078,.11,.217,.064)
  }
  p.build(model,m.body,s===1?'driver':'passenger')
}
function boat(model,m){
  const b=new Batch(),id=new Batch(),gl=new Batch(),light=new Batch()
  b.body(steel,[-2.969,.162,.121,.507,.11,.05],[-2.171,.792,-.237,.391,.251,.08],[-1.331,1.065,-.382,.356,.389,.061],[2.418,1.074,-.412,.371,.376,.061])
  b.box(dark,0,.359,.469,1.972,.083,3.975)
  for(let j=-4;j<=4;j++)b.box(steel,j*.16,.407,.463,.139,.019,3.897)
  b.box(fatigue,0,.464,-1.864,1.379,.188,1.171)
  b.rod(black,[0,.534,-1.4],[0,.706,-1.4],.328,.257,16)
  b.rod(trim,[0,.696,-1.4],[0,1.372,-1.4],.136,.086,14)
  // Bend both pontoons around a continuous gunwale. The reinforcing seams and
  // colour bands follow the very same centreline to avoid gaps at the bow.
  const pontoons=[[0,.593,-2.782],[.553,.488,-2.53],[.847,.327,-1.983],[.977,.278,-1.352],[.995,.265,-.562],[.995,.259,.431],[.995,.262,1.436],[.986,.257,2.461]]
  const curve=new T.CatmullRomCurve3([...pontoons.slice(1).reverse().map(([x,y,z])=>vec(-x,y,z)),...pontoons.map(p=>vec(...p))])
  const air=new T.TubeGeometry(curve,56,.326,20)
  b.add(air,0x333b38,0,0,0,1,1,1)
  for(const s of sides){
    const points=pontoons.map(([x,y,z])=>[s*x,y,z])
    for(let j=1;j<points.length;j++){
      const a=points[j-1],p=points[j],point=t=>curve.getPoint(.5+(j-1+t)*s/14).toArray()
      b.rod(black,point(.935),point(1),.337,.337,20)
      if(j===2||j===7)id.rod(0xffffff,point(.391),point(.666),.338,.338,20)
      b.rod(black,[a[0]*1.009,a[1]+.315,a[2]],[p[0]*1.009,p[1]+.315,p[2]],.035)
      const anchor=[a[0]+.181*s,a[1]+.251,a[2]]
      b.rod(black,anchor,[anchor[0],anchor[1]+.073,anchor[2]],.048,.027)
      b.run(bone,[[a[0]+.181*s,a[1]+.305,a[2]],[(a[0]+p[0])*.5+.243*s,(a[1]+p[1])*.5+.213,(a[2]+p[2])*.5],[p[0]+.181*s,p[1]+.305,p[2]]],.015)
    }
    b.rod(dark,[s*.986,.257,2.46],[s*.986,.263,2.876],.326,.108,20)
    b.rod(black,[s*.986,.262,2.85],[s*.986,.264,2.91],.128,.107,16)
    // Twin outboards with water jets and cooling fins.
    const x=s*.387
    b.box(black,x,.328,2.448,.498,.323,.349)
    b.egg(dark,x,.509,2.658,.277,.361,.343)
    b.box(dark,x,.509,2.764,.488,.454,.426)
    b.box(black,x,.475,2.774,.506,.231,.447)
    b.box(edge,x,.593,2.978,.453,.025,.048)
    id.box(0xffffff,x,.474,3.002,.211,.05,.015)
    b.box(black,x,.112,2.768,.187,.581,.281)
    b.rod(black,[x,-.112,2.644],[x,-.157,3.091],.111,.127)
    b.run(steel,[[x,.584,2.496],[x+.12,.665,2.288],[x+.212,.56,2.234]],.036)
    for(let j=0;j<4;j++)b.box(black,x,.648+.021*j,2.982,.276,.011,.011)
    // A-frame roll bar, antenna mast, navigation lanterns and rails.
    const y=s*.731
    for(const z of [1.478,2.069]){
      b.run(black,[[y,.393,z],[y,1.833,1.765+(z-1.67)*.44],[s*.572,2.108,1.765],[0,2.108,1.765]],.043)
      b.rod(steel,[y,.417,z],[y,.578,z],.067)
    }
    b.rod(dark,[s*.443,2.108,1.77],[s*.463,s===1?3.166:2.758,1.97],.016,.006)
    b.box(black,s*.67,2.095,1.759,.196,.092,.164)
    light.box(s>0?0x24f2ae:signal,s*.67,2.166,1.759,.133,.072,.132)
    b.run(steel,[[s*.842,.42,-1.449],[s*.842,.857,-1.101],[s*.842,.857,-.584],[s*.842,.42,-.427]],.025)
    b.box(trim,s*.46,.514,1.865,.438,.271,.498)
    b.box(olive,s*.46,.66,1.865,.458,.069,.506)
    for(const k of sides)b.box(black,s*.46+.132*k,.518,1.865,.052,.372,.509)
    crew(model,m,s)
    b.rod(black,[s*.314,1.045,.185],[s*.314,1.178,.435],.041)
    b.ring(black,s*.314,1.178,.435,.113,.014,-.403,0,14)
    b.box(black,s*.317,1.223,.205,.296,.183,.055,-.243)
    gl.box(0x287489,s*.317,1.223,.251,.255,.138,.032,-.243)
    b.rod(black,[s*.648,1.135,-.267],[s*.592,1.611,-.086],.024)
  }
  b.body(fatigue,[-.326,.558,.389,1.079],[-.237,.669,.396,1.238],[.22,.638,.407,1.177])
  b.box(black,0,1.229,-.025,1.327,.082,.502)
  id.box(0xffffff,0,.931,-.337,.812,.147,.036)
  gl.face(glass,[-.645,1.218,-.234],[.645,1.218,-.234],[.588,1.606,-.086],[-.588,1.606,-.086])
  b.rod(black,[-.605,1.611,-.086],[.605,1.611,-.086],.024)
  b.rod(steel,[0,2.089,1.765],[0,2.31,1.765],.037)
  b.rod(bone,[0,2.243,1.765],[0,2.347,1.765],.153,.14,20)
  b.box(black,0,2.042,1.768,.907,.111,.091)
  for(let i=-3;i<=3;i++)light.box(0xfff5d1,.119*i,2.047,1.716,.094,.081,.041)
  b.build(model,m.body);gl.build(model,m.glassLight);id.build(model,m.enemy,'markings');light.build(model,m.light)
  weapon(model,m,'boat',1.65,-1.4)
}

function rotor(body,m,tail=false){
  const mount=tail?group(body,'tailMount',-.292,2.54,5.863):group(body,'hub',0,3.494,0)
  if(tail)mount.rotation.z=H
  const shaft=group(mount,tail?'tail':'main')
  const blades=new Batch(),r=tail?.883:4.583
  for(let j=0;j<4;j++){
    const a=H*j
    blades.box(black,r*cos(a)*.522,0,-r*sin(a)*.522,r*.911,r*.0089,r*.0471,0,a)
    blades.box(0xffbd53,r*cos(a)*.948,.002,-r*sin(a)*.948,r*.046,r*.0091,r*.048,0,a)
    blades.rod(steel,[0,0,0],[r*.19*cos(a),0,-r*.19*sin(a)],r*.014)
  }
  blades.build(shaft,m.blade)
  const disc=mesh(mount,'blur',new T.RingGeometry(.19*r,r*.991,60),m.disc,false)
  disc.rotation.x=-H
}
function helicopter(model,m){
  const b=new Batch(),gl=new Batch(),id=new Batch(),lamp=new Batch()
  // Sculpted tandem gunship cabin. Canopy and its frame use the hull's contour.
  const rings=[
    [-3.124,.157,1.236,.21],[-2.949,.565,1.267,.42],[-2.541,.766,1.371,.67],
    [-1.68,.971,1.548,.927],[-1.026,1.031,1.616,1.032],[.456,1.065,1.61,1.04],
    [1.372,.922,1.68,.945],[2.077,.661,1.761,.655],[2.676,.329,1.844,.339]
  ]
  const pt=(k,i)=>{
    const [z,w,y,h]=rings[k]
    const x=sin(i*PI/8),t=cos(i*PI/8)
    return [w*Math.sign(x)*abs(x)**.68,y+h*Math.sign(t)*abs(t)**.69,z]
  }
  for(let k=1;k<rings.length;k++)for(let i=0;i<16;i++){
    const pane=(k>=2&&k<=4&&(i<=3||i>=12)),a=pt(k-1,i),p=pt(k,i),q=pt(k,i+1),r=pt(k-1,i+1)
    const tint=i>=6&&i<10?dark:k>5?fatigue:olive
    ;(pane?gl:b).face(pane?glass:tint,a,p,q,r)
    if(pane){
      if(k===2)b.rod(black,a,r,.029)
      if(k>=3)b.rod(trim,p,q,.039)
      if([0,3,4,12,13].includes(i))b.rod(black,a,p,.042)
      if(i===3)b.rod(black,r,q,.042)
    }
  }
  b.egg(fatigue,0,1.219,-3.066,.328,.229,.164)
  b.egg(black,0,1.116,-3.129,.184,.128,.148)
  gl.egg(0x9d4634,0,1.115,-3.256,.083,.086,.027)
  b.box(trim,0,.946,-2.388,.479,.297,.579)
  b.rod(black,[0,.837,-2.388],[0,.928,-2.388],.265)
  for(const s of sides){
    b.box(fatigue,1.029*s,1.578,-.293,.099,1.06,1.37)
    gl.box(glass,1.086*s,1.857,-.293,.037,.469,1.164)
    for(const k of sides){
      b.box(trim,s*1.118,1.863,-.293+k*.573,.039,.52,.052)
      b.box(trim,s*1.135,1.872+k*.23,-.293,.046,.051,1.174)
      b.box(black,s*1.101,1.409,-.293+k*.46,.027,.043,.159)
    }
    b.box(dark,s*1.108,1.238,-.233,.039,.209,1.32)
    id.box(0xffffff,s*1.135,1.233,-.194,.025,.124,1.279)
    // Ducted turboshafts and split exhausts.
    b.egg(fatigue,s*.617,2.488,.429,.468,.388,1.306)
    b.rod(trim,[s*.615,2.542,-.726],[s*.615,2.542,.958],.341,.32,16)
    b.rod(black,[s*.615,2.542,-.733],[s*.615,2.542,-.822],.295,.283,16)
    b.ring(steel,s*.615,2.542,-.792,.302,.037)
    b.rod(steel,[s*.615,2.521,.887],[s*.711,2.578,1.769],.231,.253,14)
    b.rod(black,[s*.711,2.578,1.757],[s*.718,2.584,1.798],.212)
    for(let j=0;j<8;j++)b.box(black,s*1.045,2.412,-.114+j*.109,.032,.249,.038,.206)
    // Stub wings, seven-tube pods, marker lamps.
    b.box(fatigue,s*1.569,1.281,.634,1.458,.142,.684,.02,-s*.085,.081*s)
    b.box(trim,s*2.257,1.405,.69,.121,.204,.656)
    lamp.egg(s===1?0x2cf4a8:signal,s*2.322,1.423,.632,.071,.047,.099)
    const x=s*1.841
    b.rod(fatigue,[x,1.023,-.429],[x,1.023,1.30],.317,.297,16)
    b.rod(trim,[x,1.023,-.451],[x,1.023,-.297],.322,.322,16)
    b.rod(black,[x,1.023,-.471],[x,1.023,-.437],.276,.276,16)
    for(let j=0;j<7;j++){
      const u=j===6?0:.182*cos(j*PI/3),y=j===6?0:.182*sin(j*PI/3)
      b.rod(steel,[x+u,1.023+y,-.47],[x+u,1.023+y,-.481],.087)
      b.rod(black,[x+u,1.023+y,-.473],[x+u,1.023+y,-.494],.069)
    }
    for(const z of [-1.299,.955]){
      b.rod(trim,[s*.481,.857,z],[s*1.107,.083,z+.06],.075)
      b.rod(steel,[s*.449,.837,z+.141],[s*1.087,.139,z+.063],.039)
    }
    b.run(black,[[s*1.107,.319,-2.117],[s*1.107,.134,-1.936],[s*1.107,.067,-1.697],[s*1.107,.067,1.774]],.066)
    b.rod(trim,[s*.313,1.698,-2.851],[s*.713,2.076,-2.026],.015)
    b.face(fatigue,[s*.066,2.291,5.064],[s*.066,2.342,5.988],[s*.066,3.819,6.245],[s*.066,3.819,5.847])
    id.box(0xffffff,s*.073,3.459,5.907,.017,.201,.506)
  }
  b.rod(fatigue,[0,1.734,1.961],[0,2.352,5.943],.48,.141,14)
  id.rod(0xffffff,[0,2.116,4.439],[0,2.172,4.766],.292,.258,14)
  b.rod(trim,[0,2.203,5.035],[0,3.811,5.864],.071)
  b.box(olive,0,2.134,4.634,2.592,.096,.493,-.052)
  b.rod(black,[0,2.351,5.829],[0,1.511,6.288],.022)
  b.rod(steel,[-.302,2.54,5.863],[.124,2.54,5.863],.072)
  b.rod(steel,[0,2.539,0],[0,3.466,0],.171,.072)
  b.rod(black,[0,3.14,0],[0,3.231,0],.273)
  b.egg(trim,0,3.523,0,.316,.094,.316)
  for(let j=0;j<4;j++)b.rod(edge,[.285*sin(j*H),2.512,.285*cos(j*H)],[.169*sin(j*H),3.486,.169*cos(j*H)],.024)
  lamp.egg(signal,0,3.828,6.056,.083,.074,.126)
  b.build(model,m.body);gl.build(model,m.glass);lamp.build(model,m.light);id.build(model,m.enemy,'markings')
  rotor(model,m);rotor(model,m,true)
  weapon(model,m,'heli',.6,-2.4)
}

// A single world-space particle batch leaves foam in a boat's actual path,
// wheel dust on dry land, and rising oil smoke over damaged engines.
function exhaust(scene){
  const count=630,particles=[],quad=new T.PlaneGeometry(1,1)
  const geo=new T.InstancedBufferGeometry()
  geo.setIndex(quad.index);geo.setAttribute('position',quad.attributes.position);geo.setAttribute('uv',quad.attributes.uv)
  const coords=new T.InstancedBufferAttribute(new Float32Array(count*4),4).setUsage(T.DynamicDrawUsage)
  const tint=new T.InstancedBufferAttribute(new Float32Array(count*4),4).setUsage(T.DynamicDrawUsage)
  geo.setAttribute('center',coords);geo.setAttribute('tint',tint)
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 q; varying vec4 shade; varying float spray;
      attribute vec4 center,tint;
      void main(){
        q=uv*2.-1.;
        vec4 p=modelViewMatrix*vec4(center.xyz,1.);
        spray=float(center.w<0.);
        p.xy+=position.xy*abs(center.w)*vec2(1.,mix(1.,.57,spray));
        shade=vec4(tint.rgb,tint.a*(1.-smoothstep(60.,165.,-p.z)));
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec2 q;varying vec4 shade;varying float spray;
      void main(){
        float v=clamp(1.-dot(q,q),0.,1.);
        float a=v*v;
        if(spray>.5){
          vec3 grid=fract(floor(q.xyx*44.)*vec3(.1031,.103,.0973));
          grid+=dot(grid,grid.yzx+33.33);
          float grain=fract((grid.x+grid.y)*grid.z);
          a*=.29+smoothstep(.29,.87,grain+.21*v)*1.12;
        }
        gl_FragColor=vec4(shade.rgb,a*shade.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const obj=mesh(scene,'spray',geo,mat,false)
  obj.frustumCulled=false;obj.visible=false
  for(let i=0;i<count;i++)particles.push({life:0})
  let at=0
  const colors=[new T.Color(1.35,1.57,1.51),new T.Color(.72,.531,.336),new T.Color(.061,.058,.051)]
  function emit(v,side,back,y,mode){
    const particle=particles[at++%count],a=sin(v.yaw),b=cos(v.yaw)
    const r=Math.random(),d=side*(.49+r*.91)*(mode?1:1.83),smoke=mode===2
    particle.life=particle.start=smoke?1.51+r:.57+r*.71
    particle.x=v.x+a*back+b*side;particle.z=v.z+b*back-a*side
    particle.y=v.y+y;particle.rise=smoke?.77+r*1.71:r*(mode===0?1.47:.61)
    particle.dx=smoke?.81+r*.35:b*d;particle.dz=smoke?-.4:-a*d
    particle.mode=mode;particle.size=(smoke?1.31:mode===1?1.17:1.09)+r
  }
  function update(dt){
    let n=0
    for(const p of particles){
      if(p.life<=0)continue
      p.life-=dt;if(p.life<=0)continue
      const t=p.life/p.start,c=colors[p.mode]
      p.x+=dt*p.dx;p.z+=dt*p.dz;p.y+=dt*p.rise
      if(!p.mode){p.rise-=5.9*dt;p.y=max(.126,p.y)}
      coords.setXYZW(n,p.x,p.y,p.z,p.size*(1.29-t)*(p.mode?1:-1.55))
      tint.setXYZW(n,c.r,c.g,c.b,t*(p.mode===2?.53:p.mode===1?.24:.61))
      n++
    }
    geo.instanceCount=n;obj.visible=n>0
    if(n){coords.needsUpdate=tint.needsUpdate=true}
  }
  return {emit,update,reset(){particles.forEach(p=>p.life=0);obj.visible=false}}
}

export function createFleet(scene,heightAt){
  const mats=finishes(),fx=exhaust(scene),originals={},live=new Map()
  const pool={apc:[],boat:[],heli:[]}
  const axis=vec(),inverse=new T.Quaternion()
  function acquire(type){
    const idle=pool[type].pop()
    if(idle)return idle
    if(!originals[type]){
      const model=group(null,'hull')
      ;({apc:truck,boat,heli:helicopter})[type](model,mats)
      originals[type]=model
    }
    const root=group(scene,'vehicle'),model=originals[type].clone()
    root.add(model)
    const part=name=>model.getObjectByName(name),wheels=[]
    model.traverse(p=>{if(p.name==='wheel')wheels.push(p)})
    const shade=mesh(root,'shadow',new T.PlaneGeometry(1,1,4,6).rotateX(-H),mats.shade.clone(),false)
    shade.scale.set(type==='heli'?6.8:4.45,1,type==='apc'?7.48:9)
    const u={root,type,model,wheels,shade,muzzle:part('muzzle'),flash:part('flash'),markings:part('markings'),
      azimuth:part('azimuth'),gun:part('gun'),main:part('main'),tail:part('tail'),driver:part('driver'),passenger:part('passenger'),
      fire(){u.kick=1;u.flash.visible=true;u.flash.scale.setScalar(.94+Math.random()*.71)}}
    return u
  }
  function project(shade,x,y,z,a,b){
    // Conform the contact patch to nearby terrain even when dynamic shadows
    // have been disabled. Avoid projecting the patch across a sharp cliff.
    const pos=shade.geometry.attributes.position
    const level=max(.11,heightAt(x,z))
    shade.position.y=level-y
    for(let i=0;i<pos.count;i++){
      const dx=pos.getX(i)*shade.scale.x,dz=pos.getZ(i)*shade.scale.z
      const g=max(.11,heightAt(x+b*dx+a*dz,z+b*dz-a*dx))
      pos.setY(i,min(g-level+.067,2))
    }
    pos.needsUpdate=true
  }
  function release(id,u){
    u.root.visible=false
    live.delete(id);pool[u.type].push(u)
  }
  function reset(){
    for(const [id,u]of live)release(id,u)
    fx.reset()
  }
  function update(dt,s,camera){
    const fleet=s.wrecks?.length?s.vehicles.concat(s.wrecks):s.vehicles
    for(const [id,u]of live)if(!fleet.some(v=>v.id===id&&v.hp>0&&v.type===u.type))release(id,u)
    for(const v of fleet){
      if(v.hp<=0)continue
      let u=live.get(v.id)
      const fresh=!u
      if(!u){
        u=acquire(v.type);live.set(v.id,u)
        u.model.rotation.set(0,0,0,'YXZ');u.root.rotation.set(0,v.yaw,0)
        u.yaw=v.yaw;u.kick=u.spin=u.dust=u.oil=u.steer=u.reproject=0
        u.time=s.clock+v.id;u.rotorPhase=0
        u.flash.visible=false
      }
      const {root,model,shade}=u,x=v.x,z=v.z,y=v.y,a=sin(v.yaw),b=cos(v.yaw)
      const distance=camera?camera.position.distanceTo(v):0
      // Animate between host snapshots. A quarter-turn per packet on a
      // four-blade rotor would otherwise look almost stationary to guests.
      const driver=v.driver>=0,sp=v.speed||0,t=(u.time+=dt)
      const f=fresh?1:1-Math.exp(-dt*13)
      const turn=atan2(sin(v.yaw-u.yaw),cos(v.yaw-u.yaw))
      u.yaw=v.yaw;u.steer+=(min(.35,max(-.35,turn*4))-u.steer)*f
      root.visible=distance<(v.type==='heli'?490:320)
      root.position.set(x,y,z);root.rotation.y=v.yaw
      if(!root.visible)continue
      u.markings.material=mats[v.team]||mats.empty
      u.kick=max(0,u.kick-dt*8)
      u.flash.visible=u.kick>.31
      u.gun.position.z=u.kick*.089
      let roll=0,pitch=0,lift=0
      const heli=v.type==='heli',boat=v.type==='boat'
      shade.visible=distance<83
      if(shade.visible&&!boat){
        u.reproject-=dt
        if(u.reproject<=0){
          project(shade,x,y,z,a,b)
          u.reproject=heli?.113:.042
        }
        shade.material.opacity=(heli?.34:.92)*clamp((83-distance)/23)
      }
      if(boat){
        const speed=clamp(sp/16)
        pitch=.031*sin(t*2.2)+speed*.046
        roll=.044*sin(t*1.4+1.33)-u.steer*speed*.451
        lift=.048*sin(1.92*t)+speed*.034
        u.driver.visible=driver||v.team==='enemy'
        u.passenger.visible=v.gunner>=0
        shade.position.y=.084;shade.material.opacity=.57
      }else if(heli){
        pitch=sin(t*1.35)*.027-.107*clamp(abs(sp)/10)
        roll=sin(t*1.18)*.049-u.steer*.61
        if(v.fall){pitch=-min(.87,v.fall*.52);roll=.48*v.spin*min(v.fall,1.28)}
        if(v.grounded){pitch*=.04;roll*=.04}
        u.rotorPhase+=dt*(v.rpm??1)
        u.main.rotation.y=-u.rotorPhase*37.1;u.tail.rotation.y=u.rotorPhase*70.21
      }else{
        // Fit a support plane through the four contact patches. Each wheel
        // then absorbs the residual difference with limited suspension travel.
        let slope=0,bank=0
        const steer=u.steer*(sp<0?-1:1)
        u.spin-=dt*sp/.486
        for(const wheel of u.wheels){
          const X=wheel.position.x,Z=wheel.position.z,sign=Math.sign(X)
          const h=heightAt(x+X*b+Z*a,z+Z*b-X*a)-y
          wheel.ground=h
          slope-=h*Math.sign(Z);bank+=h*sign;lift+=.25*h
          wheel.rotation.set(u.spin*sign,(sign<0?PI:0)+(Z<0?steer:0),0,'YXZ')
        }
        pitch=atan2(slope,6.132)
        roll=atan2(bank,3.964)-u.steer*.031
        lift+=.009*sin(t*19.3)*clamp(abs(sp)/5)
      }
      model.rotation.x+=(pitch-model.rotation.x)*f
      model.rotation.z+=(roll-model.rotation.z)*f
      model.position.y+=(lift-model.position.y)*f
      for(const wheel of u.wheels){
        const gap=wheel.ground-model.position.y+wheel.position.z*sin(model.rotation.x)-wheel.position.x*sin(model.rotation.z)
        wheel.position.y=.486+min(.135,max(-.136,gap))
      }
      // Counter-rotate the mount so the stabilized barrel follows the world aim.
      const relative=v.aim-v.yaw
      axis.set(-sin(relative)*cos(v.pitch),sin(v.pitch),-cos(relative)*cos(v.pitch))
      axis.applyQuaternion(inverse.copy(model.quaternion).invert())
      u.azimuth.rotation.y=atan2(-axis.x,-axis.z)
      u.gun.rotation.x=atan2(axis.y,Math.hypot(axis.x,axis.z))
      if(distance>97)continue
      if(!v.baseCraft&&(v.disabled||v.hp<v.maxHp*.38)){
        u.oil+=dt
        if(u.oil>.074){fx.emit(v,.28,boat?2.488:heli?.873:-1.517,boat?.81:heli?2.57:1.319,2);u.oil=0}
      }
      if(heli||abs(sp)<1.31)continue
      u.dust+=dt*min(1,abs(sp)/8)
      const interval=boat?.021:.063
      while(u.dust>interval){
        for(const side of sides){
          if(boat){
            fx.emit(v,side*1.214,-1.2+Math.random()*2,.103,0)
            fx.emit(v,side*.336,2.993,.117,0)
          }else fx.emit(v,side*.96,1.724,.167,y<.1?0:1)
        }
        u.dust-=interval
      }
    }
    fx.update(dt)
  }
  return {update,reset,gun:id=>live.get(id)||null}
}
