// Original models. Dimensions are in metres, local forward is -Z.
// Bake rigid subassemblies to keep draw calls independent of rivets, stitching, etc.
import * as THREE from 'three';

const PI=Math.PI, H=PI/2, {sin,cos}=Math;
const v=(...p)=>new THREE.Vector3(...p);
function node(parent,x=0,y=0,z=0) {
  const g=new THREE.Group();
  g.position.set(x,y,z);
  if (parent) parent.add(g);
  return g;
}
function canvas(w,h,paint) {
  const c=document.createElement('canvas');
  c.width=w; c.height=h;
  paint(c.getContext('2d'),w,h);
  const texture=new THREE.CanvasTexture(c);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}
let seed=33217;
function rnd(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const maps={};
function surface(kind,metalness=.18,roughness=.68) {
  if(kind==='wood'||kind==='alloy'){
    const timber=kind==='wood', key=timber?'weathered_planks':'rusty_metal_02'
    const read=tag=>{
      const t=new THREE.TextureLoader().load(new URL('./assets/outpost/'+key+'_'+tag+'.jpg',import.meta.url).href)
      t.anisotropy=4;t.wrapS=t.wrapT=THREE.RepeatWrapping
      if(tag==='diff')t.colorSpace=THREE.SRGBColorSpace
      return t
    }
    const material=new THREE.MeshStandardMaterial({vertexColors:true,metalness,roughness,map:read('diff'),normalMap:read('nor_gl')})
    material.normalScale.setScalar(timber?.77:.42)
    material.color.setScalar(timber?5.5:1.91)
    return material
  }
  const map=maps[kind]??=canvas(512,512,(ctx,w,h)=>{
    const im=ctx.createImageData(w,h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=(y*w+x)*4;
      let a=240-rnd()*19;
      if(kind==='cloth')a-=((x+y)%4===0?22:0)+((x-y)%5===0?16:0);
      if(kind==='wood')a+=11*sin(y*.52+.8*cos(.041*x))+9*sin(y*.12+sin(x*.02)) - 12;
      if(kind==='alloy')a-=2*sin(y*3.01);
      im.data[i]=im.data[i+1]=im.data[i+2]=a; im.data[i+3]=255;
    }
    ctx.putImageData(im,0,0);
    for(let i=0;i<2100;i++){
      const x=rnd()*w,y=rnd()*h,bearing=rnd()*PI;
      ctx.fillStyle=ctx.strokeStyle=rnd()<.5?'#1e100a38':'#ffffff9b';
      const l=kind==='wood'?rnd()*210:rnd()**6*44;
      ctx.beginPath(); ctx.moveTo(x,y);
      ctx.lineTo(x+l*cos(bearing),y+(kind==='wood'?rnd():l*sin(bearing)*.36));
      ctx.lineWidth=.15+rnd()*1.25; ctx.stroke();
      if(i%2)ctx.fillRect(x,y,rnd()*2,rnd()*2);
    }
    if(kind==='cloth'){
      for(let i=0;i<100;i++){
        ctx.fillStyle=rnd()<.5?'#241a0e24':'#ffffee16';
        let x=rnd()*w,y=rnd()*h;
        for(let j=0;j<13;j++){
          ctx.fillRect(x,y,8+16*rnd(),9+rnd()*9);
          x+=rnd()*28-14; y+=rnd()*18-9;
        }
      }
    }
  });
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  return new THREE.MeshStandardMaterial({vertexColors:true,map,metalness,roughness});
}
const yAxis=v(0,1,0);
const boxG=new THREE.BoxGeometry();
const geometries={};
function bevel(w,h,d,r){
  r=Math.min(w*.495,h*.495,d*.495,r);
  const g=new THREE.BoxGeometry(w,h,d,3,3,3);
  const p=g.attributes.position,n=g.attributes.normal;
  for(let i=0;i<p.count;i++){
    const q=v().fromBufferAttribute(p,i);
    const a=q.clone();
    for(const [axis,span] of [['x',w],['y',h],['z',d]]){
      a[axis]=Math.sign(q[axis])*(span/2-r);
      q[axis]=Math.abs(q[axis])>.45*span?Math.sign(q[axis])*span/2:a[axis];
    }
    q.sub(a).normalize(); n.setXYZ(i,q.x,q.y,q.z);
    a.addScaledVector(q,r);p.setXYZ(i,a.x,a.y,a.z);
  }
  return g;
}
class Parts {
  constructor(freq=1) {
    this.freq=freq; this.p=[]; this.n=[]; this.col=[]; this.uv=[]; this.i=[];
  }
  add(geo,c,x,y,z,w=1,h=1,d=1,rot) {
    const base=this.p.length/3,q=rot?.isQuaternion?rot:new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot||[])));
    const m=new THREE.Matrix4().compose(v(x,y,z),q,v(w,h,d));
    const nor=new THREE.Matrix3().getNormalMatrix(m);
    const pos=v(),n=v(),color=new THREE.Color(c);
    const at=geo.attributes;
    for(let i=0;i<at.position.count;i++){
      pos.fromBufferAttribute(at.position,i).applyMatrix4(m);
      n.fromBufferAttribute(at.normal,i).applyNormalMatrix(nor);
      this.p.push(pos.x,pos.y,pos.z); this.n.push(n.x,n.y,n.z);
      const shade=(.92+.17*n.y+.07*n.z)*(.69+.31*Math.min(1,Math.max(0,pos.y*1.9)));
      this.col.push(color.r*shade,color.g*shade,color.b*shade);
      if(this.freq===.69){
        const plank=Math.abs(n.y)>.8?pos.z:pos.y
        if(h>w&&h>d)this.uv.push((pos.x+pos.z)*.54,pos.y*.51)
        else this.uv.push((plank+.024)/1.737,(pos.x+pos.z)*.42)
      }else this.uv.push((pos.x*.9+pos.z*.72-pos.y*.08)*this.freq,(pos.y+pos.z*.51-pos.x*.26)*this.freq);
    }
    if(geo.index)for(const i of geo.index.array)this.i.push(base+i);
    else for(let i=0;i<at.position.count;i++)this.i.push(base+i);
  }
  box(c,x,y,z,w,h,d,r=0,rot){
    if(r)this.add(bevel(w,h,d,r),c,x,y,z,1,1,1,rot);
    else this.add(boxG,c,x,y,z,w,h,d,rot);
  }
  ball(c,x,y,z,w,h,d,rot,n=10){
    const g=geometries['b'+n]??=new THREE.SphereGeometry(1,n,Math.max(5,n*.7|0));
    this.add(g,c,x,y,z,w,h,d,rot);
  }
  cyl(c,x,y,z,r,h,rot,n=12,rt=r){
    const k=n+':'+(rt/r).toFixed(3);
    const g=geometries[k]??=new THREE.CylinderGeometry(rt/r,1,1,n);
    this.add(g,c,x,y,z,r,h,r,rot);
  }
  line(c,a,b,r,rt=r,n=10){
    a=v(...a); b=v(...b);
    const mid=a.clone().lerp(b,.5),delta=b.sub(a),len=delta.length();
    this.cyl(c,...mid,r,len,new THREE.Quaternion().setFromUnitVectors(yAxis,delta.normalize()),n,rt);
  }
  mesh(parent,material,shadows=true){
    const g=new THREE.BufferGeometry();
    for(const [k,arr,n] of [['position',this.p,3],['normal',this.n,3],['color',this.col,3],['uv',this.uv,2]])
      g.setAttribute(k,new THREE.Float32BufferAttribute(arr,n));
    g.setIndex(this.i);
    const mesh=new THREE.Mesh(g,material);
    mesh.castShadow=mesh.receiveShadow=shadows;
    parent.add(mesh);
    return mesh;
  }
}
function decal(parent,text,color,x,y,z,w,h,ry=0,style='bold',bg=null){
  const map=maps['mark'+text+color+bg]??=canvas(512,128,(ctx,width,height)=>{
    if(bg){ctx.fillStyle=bg;ctx.fillRect(0,0,width,height)}
    ctx.fillStyle=color; ctx.font=style+' 108px Arial, sans-serif';
    ctx.textBaseline='middle';ctx.textAlign='center';ctx.fillText(text,width*.5,height*.55,width*.94);
  });
  const plane=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
  plane.position.set(x,y,z); plane.rotation.y=ry;parent.add(plane);
  return plane;
}
const black=0x171b1e,carbon=0x30373b,slate=0x4e5859,steel=0x959a94;
const bronze=0xb58b57,brass=0xd9af73,rubber=0x252521,khaki=0x79745b;
const orange=0xff7d37,teal=0x50e0c3,red=0xe13b27;
let floorHeight;
const spotPlane=new THREE.PlaneGeometry(1,1).rotateX(-H);
function groundShade(parent,x,z,w,d){
  const mat=maps.shade??=new THREE.MeshBasicMaterial({
    map:canvas(96,96,ctx=>{
      const grad=ctx.createRadialGradient(48,48,0,48,48,48);
      grad.addColorStop(0,'#190f09c5');
      grad.addColorStop(.43,'#21190f88');
      grad.addColorStop(.77,'#231b1022');
      grad.addColorStop(1,'#231b1000');
      ctx.fillStyle=grad;ctx.fillRect(0,0,96,96);
    }),
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1
  });
  const p=new THREE.Mesh(spotPlane,mat);
  p.scale.set(w,1,d);
  p.position.set(x,.026,z);
  parent.add(p);
  return p;
}
function slope(mesh,x,z,yaw){
  if(!floorHeight)return;
  const dx=(floorHeight(x+.34,z)-floorHeight(x-.34,z))/.68;
  const dz=(floorHeight(x,z+.34)-floorHeight(x,z-.34))/.68;
  mesh.rotation.set(-Math.atan(dz*cos(yaw)+dx*sin(yaw)),0,Math.atan(dx*cos(yaw)-dz*sin(yaw)));
}

function radioMast(m,z,height){
  const white=0xe7e3cf,rust=0xc5482c,grey=0x7c8377;
  const steps=Math.round(height/1.35),r=i=>.84-i*.52/steps;
  const corner=(i,k)=>[r(i)*(k===0||k===1?1:-1),.2+i*height/steps,z+r(i)*(k===0||k===3?1:-1)];
  m.box(grey,0,.023,z,2.12,.37,2.12,.06);
  for(let j=0;j<steps;j++){
    const color=j%4<2?rust:white;
    for(let k=0;k<4;k++){
      const next=(k+1)%4;
      m.line(color,corner(j,k),corner(j+1,k),.052,.049,7);
      m.line(color,corner(j,k),corner(j,next),.028,.028,6);
      m.line(color,corner(j,k),corner(j+1,next),.021,.021,6);
      m.line(color,corner(j,next),corner(j+1,k),.021,.021,6);
    }
    m.line(black,corner(j,2),corner(j+1,2),.065,.057,6);
  }
  for(let i=0;i<4;i++){
    const [x,,p]=corner(steps,i);
    m.cyl(white,x,height+.56,p,.032,1.59);
    m.box(white,x,height+.87,p,.224,1.25,.116,.024);
    m.box(grey,x,height+.42,p,.23,.09,.12);
    m.box(grey,x,height+1.28,p,.23,.09,.12);
  }
  m.box(rust,0,height+.143,z,.91,.128,.91);
  m.cyl(steel,0,height+1.35,z,.058,2.6);
  m.cyl(black,0,height+2.46,z,.131,.108);
  for(const s of [-1,1]){
    const y=height-1.7+(s===1?0:-1.7);
    m.line(slate,[0,y,z],[s*.8,y,z],.089);
    m.ball(white,s*.79,y,z,.167,.585,.585,null,16);
    m.cyl(grey,s*.95,y,z,.13,.19,[0,0,H]);
  }
}
function shelter(wood,m,x,z,i){
  const wall=i===1?0x7f8b6c:0xaf845c,frame=0x56412d;
  const roof=i===1?0x82564a:0x466967;
  const w=4.66;
  wood.box(frame,x,1.23,z,w-.12,2.69,3.21);
  for(const s of [-1,1]){
    for(let j=0;j<13;j++){
      const c=j%3===0?0x917960:wall,y=.07+.193*j;
      wood.box(c,x,y,z+s*1.61,w,.18,.095);
      wood.box(c,x+s*2.29,y,z,.088,.18,3.18);
    }
    for(const d of [-1,1])wood.box(frame,x+s*2.30,1.23,z+d*1.64,.137,2.76,.141);
    wood.box(0x483c2d,x+s*2.36,1.29,z,.064,.129,4.04,0,[.53,0,0]);
    wood.box(frame,x,2.54,z+s*1.66,4.95,.15,.134);
    const angle=s*.31;
    m.box(roof,x,2.826,z+s,5.54,.074,2.14,0,[angle,0,0]);
    for(let j=-16;j<=16;j++)m.box(j%4?0x898d80:roof,x+j*.171,2.874,z+s,.036,.034,2.15,0,[angle,0,0]);
    for(let j=0;j<9;j++)wood.box(wall,x+.01*s*2.32,2.49+.071*j,z,.133,.079,3.23-j*.39);
    wood.box(frame,x+s*2.22,1.33,z+1.986,.102,2.74,.111);
  }
  // Brackets, wiring and a shaded opening beneath the overhang.
  for(const side of [-1,1]){
    for(const dx of [-1.93,-.88,.16,1.21,2.18]){
      wood.box(frame,x+dx,2.51,z+1.835,.095,.094,.67,0,[.31,0,0])
      m.cyl(steel,x+dx,2.5,z+2.14,.018,.025,[H,0,0],7)
    }
    wood.box(frame,x+side*2.285,1.11,z+1.67,.19,2.64,.19)
    m.box(0x44483f,x+side*2.285,.18,z+1.67,.21,.49,.22)
    wood.box(frame,x+side*1.953,2.286,z+1.779,.91,.102,.089,0,[0,0,side*.67])
  }
  for(let i=0;i<6;i++){
    const x1=x+1.85-.76*i,x2=x1-.76
    m.line(black,[x1,2.43-.26*sin(i*PI/6),z+1.84],[x2,2.43-.26*sin((i+1)*PI/6),z+1.84],.014)
  }
  m.box(black,x-.95,2.29,z+1.81,.46,.13,.21,.035)
  m.box(0xffde9f,x-.95,2.264,z+1.92,.39,.065,.038,.012)
  m.line(carbon,[x+1.8,.03,z+1.75],[x+1.8,2.416,z+1.75],.023)
  m.box(slate,x+1.82,1.19,z+1.785,.269,.486,.194,.018)
  m.box(0x686e60,x+1.82,1.19,z+1.887,.244,.422,.019)
  for(let j=0;j<5;j++)m.box(black,x+1.82,1.27+j*.017,z+1.9,.154,.011,.014)
  for(let j=0;j<2;j++){
    const p=x+.837+(j===0?-.82:.82)
    wood.box(frame,p,1.57,z+1.77,.085,1.02,.15)
    wood.box(0x766047,x+.837,1.57+(j===0?-.502:.502),z+1.785,1.80,.089,.208)
    m.box(slate,x-1.44,.33+j*1.43,z+1.8,.32,.07,.029)
  }
  wood.box(frame,x-.98,.018,z+1.78,1.36,.08,.38)
  m.box(slate,x,3.176,z,5.57,.075,.181);
  wood.box(frame,x-.98,1.05,z+1.688,1.17,2.167,.079);
  for(let j=0;j<5;j++)wood.box(wall,x-1.39+j*.205,1.006,z+1.744,.188,2.011,.053);
  for(const s of [-1,1])wood.box(frame,x-.98,1+s*.724,z+1.779,1.06,.109,.07);
  m.box(black,x-.56,1.02,z+1.824,.091,.155,.031);
  m.box(steel,x-.61,1.01,z+1.847,.165,.039,.048);
  m.box(black,x+.837,1.57,z+1.69,1.57,.893,.051);
  for(let j=0;j<6;j++)wood.box(0x75614a,x+.837,1.25+j*.12,z+1.735,1.524,.081,.106,0,[.28,0,0]);
}
function container(m,x,z){
  const rust=0x88372b,bright=0xb24e34;
  m.box(rust,x,1.24,z,2.44,2.56,5.95);
  for(let i=0;i<28;i++)for(const s of [-1,1])
    m.box(bright,x+s*1.236,1.24,z-2.79+i*.206,.068,2.37,.119);
  for(const s of [-1,1]){
    m.box(bright,x,1.246,z+s*2.98,2.50,2.567,.10);
    for(const k of [-1,1]){
      m.box(rust,x+k*.604,1.246,z+s*3.045,1.166,2.284,.057);
      for(const off of [.247,.919]){
        m.cyl(steel,x+k*off,1.24,z+s*3.093,.027,2.41);
        m.box(slate,x+k*(off-.063),.72,z+s*3.124,.254,.07,.047);
      }
    }
    m.box(slate,x,1.244+s*1.236,z,2.501,.107,6.05);
  }
}
function sandbags(m,x,z){
  for(let j=0;j<4;j++)for(let k=0;k<4;k++){
    const dx=k*.65-.975+(j%2?.128:-.128);
    m.box((j+k)%2?0xa59671:0xc0ab83,x+dx,.083+.233*j,z+.04*sin(k*8+j),.684,.264,.53,.118,[0,.141*cos(k*5+j),.03*sin(k*4)]);
  }
}
function drums(m,x,z){
  for(const s of [-1,1]){
    const a=x+s*.37,b=z+.146*s;
    m.cyl(s===1?0x9c3729:0x31413c,a,.443,b,.32,.921,null,20);
    m.cyl(steel,a,.77,b,.322,.115,null,20);
    for(const h of [.09,.35,.66,.893])m.cyl(slate,a,h,b,.336,.027,null,20);
    m.cyl(black,a+.123,.916,b+.177,.051,.024);
  }
}
function consoleUnit(m){
  m.box(0x64664d,0,.384,0,1.19,.817,.709,.047);
  m.box(black,0,.923,0,1.134,.407,.704,.048);
  m.box(0x4d513f,0,1.149,-.192,1.16,.778,.331,.042);
  m.box(carbon,0,1.29,-.01,1.105,.427,.101,.026);
  m.box(black,-.161,1.292,.049,.702,.358,.061,.023);
  for(const s of [-1,1]){
    m.box(orange,s*.46,.464,.002,.095,.851,.742,.012);
    m.box(black,s*.46,.677,.384,.115,.19,.061,.021);
    m.box(steel,s*.46,.676,.425,.084,.116,.03);
    m.box(slate,s*.542,.946,.313,.077,.386,.126,.01);
    m.cyl(black,s*.537,1.494,-.209,.025,.121);
    m.cyl(black,s*.537,1.766,-.209,.009,.526);
  }
  for(let i=0;i<8;i++)m.box(steel,.416,1.177+i*.033,.045,.187,.009,.018);
  for(let i=0;i<3;i++){
    m.cyl(slate,.256,1.162+i*.12,.075,.05,.079,[H,0,0]);
    m.cyl(black,.256,1.162+i*.12,.116,.035,.012,[H,0,0]);
  }
  for(let j=0;j<3;j++)for(let k=0;k<13;k++)m.box(k===12?orange:slate,-.471+k*.059,1.141,.137+j*.072,.05,.027,.059);
  m.cyl(orange,.395,1.147,.207,.06,.059);
  m.cyl(black,.346,1.548,-.207,.083,.063);
}
function supplyBox(parent,mat){
  const b=new Parts(1.92);
  b.box(0x485139,0,.25,0,1,.559,.654,.065);
  b.box(black,0,.428,0,1.025,.093,.675,.035);
  b.box(0x637459,0,.519,0,1.041,.127,.681,.057);
  b.box(0x313425,0,.588,0,.44,.021,.39,.009);
  b.box(0xffefcd,0,.606,0,.249,.016,.077);
  b.box(0xffefcd,0,.606,0,.077,.016,.249);
  for(const s of [-1,1]){
    b.box(orange,s*.31,.319,0,.101,.543,.696,.012);
    b.box(black,s*.484,.275,0,.083,.551,.666,.018);
    b.box(black,s*.513,.291,0,.045,.133,.291);
    b.box(steel,s*.543,.325,0,.036,.057,.261);
    b.box(0xffefcd,0,.242,s*.333,.207,.076,.011);
    b.box(0xffefcd,0,.242,s*.333,.076,.207,.011);
    for(const t of [-1,1]){
      b.box(black,s*.311,.391,t*.35,.126,.208,.054,.016);
      b.box(steel,s*.311,.402,t*.38,.084,.113,.02);
    }
  }
  return b.mesh(parent,mat);
}
export function createProps(scene,heightAt,points,crates){
  floorHeight=heightAt;
  const colliders=[],lights=[],boxes=[],fuel=[],sites=[];
  const metal=surface('alloy',.23,.63),timber=surface('wood',.03,.87),canvasMat=surface('cloth',.02,.92);
  for(const [i,p] of points.entries()){
    const y=heightAt(p.x,p.z),g=node(scene,p.x,y,p.z),m=new Parts(.73),wood=new Parts(.69),bags=new Parts(1.18);
    sites.push(g);g.rotation.y=i===1?H:0;
    function cover(x,z,w,d,h){
      const a=i===1;
      colliders.push({x:p.x+(a?z:x),z:p.z+(a?-x:z),w:a?d:w,d:a?w:d,y:y-.16,h:h+.16});
      groundShade(g,x,z,w*1.55+.61,d*1.55+.61);
    }
    const towerZ=-3.74,towerHeight=[10,14,17,12,8][i%5];
    radioMast(m,towerZ,towerHeight);
    for(let j=0;j<2;j++){
      const point=t=>[t*2.14,3.84-t*1.48-(.61+j*.23)*sin(t*PI),towerZ+t*2.17+.075*j]
      for(let k=0;k<12;k++)m.line(black,point(k/12),point((k+1)/12),.013)
    }
    m.cyl(0x514239,2.14,1.225,towerZ+2.17,.058,2.83)
    m.box(0x4a493f,2.14,2.38,towerZ+2.17,.35,.24,.25)
    cover(0,towerZ,1.78,1.78,towerHeight);
    consoleUnit(m);
    cover(0,0,1.16,.75,1.57);
    m.line(black,[0,.23,-.321],[.26,.033,-1.26],.035);
    m.line(black,[.26,.033,-1.26],[-.103,.033,towerZ+.867],.035);
    if(i%3===2||i===6||i===10){
      container(m,4.75,-.57);
      cover(4.75,-.57,2.56,6.21,2.58);
      decal(g,'S • '+String(i+1).padStart(2,'0'),'#f2deac',5.33,1.852,2.511,.514,.18);
    }else{
      shelter(wood,m,4.37,-2.61,i);
      decal(g,'RLY  '+String(i+1).padStart(2,'0'),'#e3e2c8',3.4,1.458,-.809,.79,.209,0,'bold','#35392d');
      decal(g,'⚡','#241d0d',6.19,1.157,-.701,.124,.09,0,'bold','#edb640');
      cover(4.37,-2.50,4.81,3.598,3.036);
      wood.mesh(g,timber);
    }
    if(i!==1){
      sandbags(bags,-3.97,2.56);
      cover(-3.97,2.56,2.93,.562,.94);
      
      cover(-4.95,-.33,1.417,.948,.93);
    }else{
      sandbags(bags,4.32,3.366);
      cover(4.32,3.366,2.93,.562,.94);
      
      cover(-4.77,.232,1.417,.948,.93);
    }
    colliders[colliders.length-1].barrel=i;
    const barrels=new Parts(1.64);
    drums(barrels,i===1?-4.77:-4.95,i===1?.232:-.33);
    fuel.push(barrels.mesh(g,metal));
    bags.mesh(g,canvasMat);
    m.mesh(g,metal);
    const ind=new Parts(1);
    ind.ball(0xffffff,.346,1.625,-.207,.071,.092,.071);
    ind.ball(0xffffff,0,towerHeight+2.604,towerZ,.141,.131,.141);
    ind.box(0xffffff,-.161,1.292,.079,.62,.28,.018);
    const light=new THREE.MeshBasicMaterial({color:orange,toneMapped:false});
    ind.mesh(g,light,false);
    lights.push(light);
    decal(g,'TX / '+String(i+1).padStart(2,'0'),'#14292c',-.161,1.29,.09,.43,.146);
    decal(g,'RLY – '+String(i+1).padStart(2,'0'),'#e7d7b7',0,.456,.357,.65,.2);
  }
  for(const [crateIndex,c] of crates.entries()){
    const y=heightAt(c.x,c.z),g=node(scene,c.x,y,c.z);
    if(crateIndex===0)supplyBox(g,metal);
    else g.add(boxes[0].children[0].clone());
    slope(groundShade(g,0,0,2,1.5),c.x,c.z,0);
    boxes.push(g);
    colliders.push({x:c.x,z:c.z,w:1.06,d:.7,y:y-.09,h:.70,crateIndex});
  }
  return {colliders,update(dt,time,active=[],taken=[],broken=[],p){
    if(p)sites.forEach((g,i)=>g.visible=(points[i].x-p.x)**2+(points[i].z-p.z)**2<162**2);
    fuel.forEach((o,i)=>o.visible=!broken[i]);
    lights.forEach((l,i)=>l.color.set(active[i]?teal:orange).multiplyScalar(active[i]?1:.71+.27*sin(time*5+i)));
    boxes.forEach((g,i)=>{g.visible=!taken[i]});
  }};
}