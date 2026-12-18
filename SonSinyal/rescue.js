import * as T from 'three';

const {PI,cos,sin}=Math,TAU=PI*2;
const v=(...a)=>new T.Vector3(...a);
const ease=t=>t*t*(3-2*t);
const clamp=t=>Math.min(1,Math.max(t,0));
const hull=0xf5e8cf, orange=0xe54916, red=0xab250b, carbon=0x192427, metal=0x868b86, steel=0x4a5d60;
function group(parent){
  const g=new T.Group();parent.add(g);return g;
}
function radial(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d');
  const g=ctx.createRadialGradient(64,64,0,64,64,64);
  g.addColorStop(0,'#fff');
  g.addColorStop(.11,'#fff9');
  g.addColorStop(.31,'#fff4');
  g.addColorStop(1,'#fff0');
  ctx.fillStyle=g;ctx.fillRect(0,0,128,128);
  return new T.CanvasTexture(canvas);
}
function glow(parent,map,color,size,x,y,z){
  const mat=new T.SpriteMaterial({map,color,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false});
  const sprite=new T.Sprite(mat);
  sprite.scale.setScalar(size);
  sprite.position.set(x,y,z);
  parent.add(sprite);
  return sprite;
}

// Merge the rigid components once, keeping the rotors independently articulated.
function parts(parent){
  const p=[],n=[],c=[];
  const up=v(0,1,0),vert=v(),normal=v();
  function add(geo,paint,x,y,z,rot){
    if(rot)geo.applyQuaternion(rot);
    geo.translate(x,y,z);
    const tint=new T.Color(paint);
    const a=geo.attributes;
    for(let i=0;i<(geo.index?.count??a.position.count);i++){
      const j=geo.index?geo.index.array[i]:i;
      vert.fromBufferAttribute(a.position,j);
      normal.fromBufferAttribute(a.normal,j);
      p.push(vert.x,vert.y,vert.z);
      n.push(normal.x,normal.y,normal.z);
      c.push(tint.r,tint.g,tint.b);
    }
    geo.dispose();
  }
  function box(paint,x,y,z,w,h,l,rx=0,ry=0,rz=0){
    add(new T.BoxGeometry(w,h,l),paint,x,y,z,new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz)));
  }
  function egg(paint,x,y,z,rx,ry,rz){
    add(new T.SphereGeometry(1,18,10).scale(rx,ry,rz),paint,x,y,z);
  }
  function rod(paint,a,b,r,r2=r){
    const s=v(...a),e=v(...b),mid=s.clone().lerp(e,.5);
    const geo=new T.CylinderGeometry(r2,r,s.distanceTo(e),10);
    add(geo,paint,mid.x,mid.y,mid.z,new T.Quaternion().setFromUnitVectors(up,e.sub(s).normalize()));
  }
  function quad(paint,a,b,d,e){
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute([...a,...b,...d,...d,...e,...a],3));
    geo.computeVertexNormals();
    add(geo,paint,0,0,0);
  }
  function build(settings={}){
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
    geo.setAttribute('normal',new T.Float32BufferAttribute(n,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(c,3));
    const m=new T.Mesh(geo,new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,metalness:.32,roughness:.51,...settings}));
    m.castShadow=true; m.receiveShadow=true;
    parent.add(m);
    return m;
  }
  return {box,egg,rod,quad,build};
}

function chopper(parent,map){
  const heli=group(parent);
  const {box,rod,egg,quad,build}=parts(heli);
  const glass=parts(heli);
  // Fuselage lofted along the long axis. Cabin side doors sit on flat panels.
  const sections=[
    [-3.13,.18,-.3,.21],[-2.92,.65,-.27,.48],[-2.54,.88,-.17,.72],
    [-1.61,1.03,-.02,.97],[-.87,1.08,0,1.03],[1.09,1.08,0,1.03],
    [1.7,.96,.06,.92],[2.08,.73,.15,.71],[2.79,.29,.31,.32]
  ];
  const radialPoint=([z,w,y,h],i)=>{
    const sx=sin(i*TAU/16),sy=cos(i*TAU/16);
    return [w*Math.sign(sx)*Math.abs(sx)**.58,y+h*Math.sign(sy)*Math.abs(sy)**.72,z];
  };
  for(let k=0;k<sections.length-1;k++){
    for(let j=0;j<16;j++){
      const a=sections[k],b=sections[k+1];
      if(k>=1&&k<=2&&(j<4||j>=12)){
        const p=radialPoint(a,j),q=radialPoint(b,j),r=radialPoint(b,j+1),s=radialPoint(a,j+1);
        glass.quad(0x254855,p,q,r,s);
        if(k===1)rod(carbon,p,s,.031);
        if(k===2)rod(carbon,q,r,.038);
        if([0,3,4,12,13].includes(j))rod(carbon,p,q,.041);
        if(j===3)rod(carbon,s,r,.036);
      }else{
        const paint=j>5&&j<10?carbon:j===5||j===10?red:k>4||k<2||j<2||j>=14?orange:hull;
        quad(paint,radialPoint(a,j),radialPoint(b,j),radialPoint(b,j+1),radialPoint(a,j+1));
      }
    }
  }
  egg(orange,0,-.29,-3.07,.32,.24,.122);
  egg(carbon,0,-.59,-2.83,.28,.27,.37);
  egg(0xfff0cb,0,-.52,-3.13,.13,.105,.074);
  glow(heli,map,0xffedbb,1.58,0,-.52,-3.21);
  // Armoured windshield, side windows, sliding cabin panels and flotation skids.
  for(const s of [-1,1]){
    const panel=(...points)=>{
      const p=points.map(([x,y,z])=>[s*x,y,z]);
      glass.quad(0x254855,...p);
      for(let i=0;i<4;i++)rod(carbon,p[i],p[(i+1)%4],.033);
    };
    panel([1.056,.015,-1.61],[1.112,.01,-.92],[1.038,.686,-.92],[.98,.71,-1.61]);
    panel([1.107,-.055,-.64],[1.107,-.055,.13],[1.045,.59,.13],[1.045,.59,-.64]);
    panel([1.107,-.055,.27],[1.107,-.055,.94],[1.045,.59,.94],[1.045,.59,.27]);
    for(const z of [-.831,1.038]){
      box(steel,1.083*s,-.034,z,.017,1.2,.026);
      box(carbon,1.11*s,-.236,z-.147,.046,.051,.218);
    }
    box(orange,1.079*s,-.394,.091,.05,.39,2.18);
    box(metal,1.05*s,.65,.24,.046,.046,2.036);
    for(let j=0;j<3;j++)box(hull,1.114*s,-.4,-.72+j*.238,.016,.31,.13,.34);
    box(hull,1.115*s,-.4,.68,.016,.057,.71);
    box(orange,s*.458,1.007,.079,.78,.38,2.26);
    egg(orange,s*.45,1.05,-.94,.374,.242,.33);
    egg(carbon,s*.45,1.049,-1.146,.293,.183,.163);
    for(let i=0;i<7;i++)box(carbon,s*.854,1.033,-.65+i*.117,.02,.202,.048,.18);
    rod(steel,[.437*s,1.074,.81],[.557*s,1.15,1.586],.214,.27);
    rod(carbon,[.557*s,1.15,1.586],[.565*s,1.155,1.61],.22);
    for(const z of [-1.41,.96]){
      rod(steel,[.52*s,-.76,z],[1.184*s,-1.54,z+.238],.068);
      rod(metal,[.52*s,-.8,z+.16],[1.164*s,-1.51,z+.238],.032);
    }
    rod(carbon,[1.184*s,-1.54,-1.96],[1.184*s,-1.54,1.87],.069);
    rod(carbon,[1.184*s,-1.54,-1.96],[1.184*s,-1.4,-2.29],.069,.042);
    rod(carbon,[1.184*s,-1.4,-2.29],[1.184*s,-1.28,-2.38],.043,.022);
    rod(metal,[1.16*s,-1.04,-.87],[1.16*s,-1.04,.86],.038);
    box(carbon,1.16*s,-1.053,0,.193,.047,1.83);
    for(const z of [-.81,.81])rod(steel,[.84*s,-.71,z],[1.16*s,-1.04,z],.044);
    rod(carbon,[.12*s,.244,-2.946],[.426*s,.717,-2.094],.017);
    egg(s===1?0x36ef9c:0xff2f1a,1.108*s,.118,1.01,.037,.045,.047);
    glow(heli,map,s===1?0x36ef9c:0xff2f1a,.588,1.166*s,.119,1.01);
  }
  // Tail boom, fin, horizontal stabilizers, antennas and transmission.
  rod(orange,[0,.17,1.98],[0,.996,7.184],.475,.146);
  rod(hull,[0,.668,5.11],[0,.784,5.826],.296,.252);
  for(const s of [-1,1]){
    quad(orange,[.048*s,.85,6.247],[.048*s,.871,7.178],[.048*s,2.44,7.59],[.048*s,2.44,7.15]);
    box(hull,.05*s,2.12,7.201,.016,.214,.541,0,0,0);
  }
  rod(orange,[0,.9,6.314],[0,2.42,7.15],.064);
  box(orange,0,.81,5.69,2.67,.082,.53,-.051);
  rod(carbon,[0,.9,6.74],[0,.024,7.69],.026);
  rod(carbon,[0,-.68,1.57],[0,-1.48,1.76],.019);
  rod(steel,[0,.82,0],[0,1.54,0],.194,.078);
  rod(carbon,[0,1.41,0],[0,1.57,0],.15);
  for(let j=0;j<4;j++)rod(metal,[.23*sin(j*1.57),1.15,.23*cos(j*1.57)],[.17*sin(j*1.57),1.58,.17*cos(j*1.57)],.027);
  egg(red,0,2.486,7.31,.097,.108,.152);
  const strobe=glow(heli,map,0xff2106,1.97,0,2.51,7.31);
  rod(steel,[-.37,1.411,7.05],[.24,1.411,7.05],.068);
  build();
  glass.build({roughness:.14,metalness:.53,envMapIntensity:1.58});

  function rotor(radius,tail){
    const pivot=group(heli);
    if(tail)pivot.position.set(-.37,1.411,7.05);
    else pivot.position.set(0,1.588,0);
    if(tail)pivot.rotation.z=PI/2;
    const shaft=group(pivot);
    const blade=parts(shaft);
    for(const angle of [0,PI/2,PI,1.5*PI]){
      const dx=cos(angle),dz=-sin(angle);
      blade.box(carbon,dx*radius*.51,0,dz*radius*.51,.961*radius,radius*.008,radius*.046,0,angle);
      blade.box(0xffcb45,dx*radius*.959,0,dz*radius*.959,.046*radius,radius*.009,radius*.047,0,angle);
      blade.rod(metal,[0,0,0],[dx*radius*.146,0,dz*radius*.146],radius*.014);
    }
    blade.build({transparent:true,opacity:.56,depthWrite:false});
    const disk=new T.Mesh(new T.RingGeometry(.15*radius,radius,72),new T.MeshBasicMaterial({color:0x303b40,side:T.DoubleSide,transparent:true,opacity:.084,depthWrite:false}));
    disk.rotation.x=-PI/2;
    pivot.add(disk);
    return shaft;
  }
  const main=rotor(4.78,false),tail=rotor(.932,true);
  return {heli,animate(t){
    main.rotation.y=t*29;
    tail.rotation.y=t*56;
    strobe.material.opacity=sin(t*7)>.78?1:.06;
  }};
}

// Camera-facing particles use world-space sizes so the signal reads from the
// far side of the island. Particles are displaced in the vertex shader only.
function drift(parent){
  const plane=new T.PlaneGeometry(1,1);
  const geo=new T.InstancedBufferGeometry();
  geo.setAttribute('position',plane.attributes.position);
  geo.setAttribute('uv',plane.attributes.uv);
  geo.setIndex(plane.index);
  geo.instanceCount=152;
  const seed=Float32Array.from({length:geo.instanceCount},(_,i)=>i);
  geo.setAttribute('seed',new T.InstancedBufferAttribute(seed,1));
  const uniforms={clock:{value:0},wash:{value:0}};
  const mat=new T.ShaderMaterial({
    uniforms,transparent:true,side:T.FrontSide,depthWrite:false,
    vertexShader:`
      uniform float clock, wash;
      varying vec2 coord;
      varying vec4 tint;
      attribute float seed;
      float random1(float s){ return fract(sin(19.32*s)*567.14); }
      void main(){
        float a=6.283185*random1(seed+.128), jitter=random1(seed+17.);
        vec3 center; float r;
        if(seed<76.){
          float u=fract(seed/76.+clock*.201);
          float wind=u*(.36+u*7.);
          float spin=clock*1.1+u*6.+a;
          r=.35+u*(2.58+jitter*1.12);
          center=vec3(2.22+wind+cos(spin)*u,1.16+u*12.,31.46+sin(spin)*u*.91);
          tint=mix(vec4(1.,.19,.01,.68),vec4(.95,.43,.14,.0),pow(u,.76));
        }else{
          float u=fract(seed*.081+clock*.592);
          float dist=1.1+u*(6.+jitter)*wash;
          r=(.9+u*3.1)*wash;
          center=vec3(cos(a)*dist,1.1+u*u*1.31+jitter*.28,32.+sin(a)*dist);
          tint=vec4(.95,.826,.58,sin(u*3.14)*.18*wash);
        }
        coord=uv*2.-1.;
        vec4 p=viewMatrix*vec4(center,1.);
        p.xy+=r*position.xy;
        gl_Position=projectionMatrix*p;
      }
    `,
    fragmentShader:`
      varying vec2 coord;
      varying vec4 tint;
      void main(){
        float alpha=pow(max(0.,1.-dot(coord,coord)),2.);
        gl_FragColor=vec4(tint.rgb,tint.a*alpha);
      }
    `
  });
  const haze=new T.Mesh(geo,mat);
  haze.frustumCulled=false;
  parent.add(haze);
  return uniforms;
}

export function createRescue(scene){
  const root=group(scene);
  root.visible=false;
  const map=radial();
  const {heli,animate}=chopper(root,map);
  const uniforms=drift(root);
  const candle=parts(root);
  candle.rod(0xe42a05,[2.22,.71,31.46],[2.22,1.113,31.46],.048);
  candle.rod(hull,[2.22,1.06,31.46],[2.22,1.19,31.46],.048);
  candle.build();
  const ember=glow(root,map,0xff5b19,2.79,2.22,1.17,31.46);
  const core=glow(root,map,0xffdd69,.86,2.22,1.21,31.46);
  ember.renderOrder=2;core.renderOrder=3;

  return function update(time,rescue,camera){
    root.visible=Number.isFinite(rescue)&&rescue>=0;
    if(!root.visible)return;
    const progress=clamp((24-rescue)/20.86);
    const remaining=(1-progress)**1.61;
    const hover=ease(clamp((10-rescue)*.142857));
    const x=remaining*131;
    const z=32+(1-progress)**1.57*8;
    const y=4.12+remaining*18+(1-hover)*7.12;
    heli.position.set(x+.128*sin(time*1.49),y+.139*sin(time*1.81),z+.108*cos(time*.91));
    heli.rotation.order='YXZ';
    heli.rotation.set(.037*sin(time*.97)-.104*(1-progress),.29+1.16*(1-hover),.044*cos(time*1.54)-.13*sin(progress*PI));
    animate(time);
    ember.scale.setScalar(2.6+sin(time*34.5)*.41);
    core.scale.setScalar(.97+.12*cos(time*45));
    uniforms.clock.value=time;
    uniforms.wash.value=hover*hover;
  };
}
