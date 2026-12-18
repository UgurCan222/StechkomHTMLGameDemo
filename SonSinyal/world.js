import * as THREE from 'three';

// The simulation and renderer use the same continuous terrain, in metres.
const { sin, cos, sqrt, min, max, abs, floor, PI } = Math;
const TAU = PI * 2;
const clamp = t => min(1, max(0, t));
const mix = (a,b,f)=>a+(b-a)*f;
const ease = t => t*t*(3-2*t);
const smooth = (a,b,x) => ease(clamp((x-a)/(b-a)));
const len = (x,z)=>sqrt(x*x+z*z);
function random(seed){
  let v=seed;
  return ()=>((v=Math.imul(v,1664525)+1013904223|0)>>>0)/4294967296;
}
const noiseSource=Float32Array.from({length:256*256},random(292912));
function noise(x,z){
  const a=floor(x),b=floor(z), u=ease(x-a),v=ease(z-b);
  const l=a&255,r=(a+1)&255,t=(b&255)*256,d=((b+1)&255)*256;
  return mix(mix(noiseSource[t+l],noiseSource[t+r],u),mix(noiseSource[d+l],noiseSource[d+r],u),v);
}
const camps=[[-9,4,1.85],[-42,-19,5.3],[17,-39,2.05],[0,32,1.08]];
const supplies=[[3,28],[-5,8],[-46,-15],[21,-35],[-15,-23]];
function segment(px,pz,a,b){
  const dx=b[0]-a[0],dz=b[1]-a[1], u=clamp(((px-a[0])*dx+(pz-a[1])*dz)/(dx*dx+dz*dz));
  return len(px-a[0]-dx*u,pz-a[1]-dz*u);
}
function path(x,z){
  const [a,b,c,s]=camps;
  return min(segment(x,z,s,a), segment(x,z,a,b),segment(x,z,b,c),segment(x,z,c,a),segment(x,z,c,supplies[4]));
}
function empty(x,z,r=0){
  if(path(x,z)<2.2+r) return false;
  for(let i=0;i<camps.length;i++){
    const c=camps[i];
    if(len(x-c[0],z-c[1])<(i===3?5:10)+r) return false;
  }
  return !supplies.some(c=>len(x-c[0],z-c[1])<1.8+r);
}
function shoreline(x,z){
  const coast=8.9+sin(z*.19)*1.55+smooth(-5,-30,z)*32 + smooth(36,51,z)*7;
  const d=(1-len((x+23)/66,(z+6)/68))*65;
  const bay=coast-x,k=max(0,1-abs(bay-d)/13);
  return min(d,bay)-3.25*k*k+(noise(x*.075+9,z*.075)-.5)*4+(noise(x*.22,z*.22)-.5)*1.3;
}
export function heightAt(x,z){
  const d=shoreline(x,z);
  const jungle=smooth(8,33,d);
  let h=min(d,18)*.126 + jungle*(1.7+noise(x*.067+9,z*.067)*2.4);
  h+=smooth(1,16,d)*((noise(x*.126,z*.126)-.5)*.8+(noise(x*.38,z*.38)-.5)*.23);
  const peak=1-smooth(0,29,len(x+52,z+44));
  const ridge=1-smooth(0,25,len(x+61,z-17));
  h+=(peak*21+ridge*15)*smooth(0,13,d)*(.62+.51*noise(x*.12,z*.12)+.14*noise(x*.39,z*.39));
  for(let i=0;i<camps.length;i++){
    const c=camps[i],ds=len(x-c[0],z-c[1]);
    h=mix(c[2],h,i===3?smooth(1.2,6,ds):smooth(8.1,16.2,ds));
  }
  return h;
}

// Scene materials and lighting
const Vec=THREE.Vector3, Color=THREE.Color;
const sunlight=new Vec(54,51,-58).normalize();
const baseURL=new URL('./assets/world/',import.meta.url);
function textures(renderer){
  const loader=new THREE.TextureLoader();
  function load(url,linear=false){
    const map=loader.load(new URL(url+'.jpg',baseURL).href);
    if(!linear) map.colorSpace=THREE.SRGBColorSpace;
    map.wrapS=map.wrapT=THREE.RepeatWrapping;
    map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
    return map;
  }
  function material(name){
    return {map:load(name+'_diff'),normalMap:load(name+'_nor_gl',true)};
  }
  return {sand:material('sand_03'),grass:material('leafy_grass'),stone:material('seaside_rock'),
      bark:material('palm_tree_bark'),sky:load('sky'),lighting:load('lighting')};
}

function atmosphere(scene,renderer,quality,{sky,lighting}){
  // Convolve only the 512x256 lighting probe, preserving the full panorama for the sky.
  lighting.mapping=THREE.EquirectangularReflectionMapping;
  scene.environment=lighting;
  scene.environmentIntensity=.41;
  scene.fog=new THREE.FogExp2(0xa9d3df,.00548);
  scene.background=new Color(0xaddbe5);
  const sun=new THREE.DirectionalLight(0xffe7bf,4.07);
  const hemi=new THREE.HemisphereLight(0xbddcff,0xda9961,1.32);
  scene.add(hemi,sun,sun.target);
  const shadows=quality!=='low';
  sun.castShadow=shadows;
  const radius=quality==='high'?34:31;
  const sm=quality==='high'?3072:1536;
  sun.shadow.mapSize.set(sm,sm);
  sun.shadow.bias=-.00015;
  sun.shadow.normalBias=.026;
  sun.shadow.radius=2.25;
  Object.assign(sun.shadow.camera,{left:-radius,right:radius,top:radius,bottom:-radius,near:5,far:240});
  sun.shadow.camera.updateProjectionMatrix();
  renderer.shadowMap.enabled=shadows;
  const dome=new THREE.Mesh(new THREE.SphereGeometry(1,36,18),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,
    uniforms:{sky:{value:sky},sunDir:{value:sunlight}},
    vertexShader:`
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;
      }
    `,
    fragmentShader:`
      uniform sampler2D sky;
      uniform vec3 sunDir;
      varying vec3 ray;
      void main(){
        vec3 d=normalize(ray);
        vec2 uv=vec2(atan(d.z,d.x)*.159154943+.736,asin(clamp(d.y,-1.,1.))*.31830989+.5);
        vec3 src=texture2D(sky,uv).rgb;
        float cloud=smoothstep(.25,.82,src.r);
        vec3 rgb=mix(vec3(.055,.35,.64),vec3(.018,.10,.32),smoothstep(.08,.93,d.y));
        rgb=mix(rgb,src*vec3(.61,.98,1.24),.54);
        rgb=mix(rgb,src*vec3(1.12,1.09,1.03),cloud);
        rgb=mix(vec3(.59,.83,.89),rgb,smoothstep(-.08,.20,d.y));
        float glow=max(dot(d,sunDir),0.);
        rgb+=vec3(1.,.79,.54)*(.16*pow(glow,7.)+.6*pow(glow,160.)+1.75*pow(glow,2600.));
        gl_FragColor=vec4(rgb*.84,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  dome.frustumCulled=false;
  dome.renderOrder=10;
  scene.add(dome);
  const prevTarget=new Vec(0,0,32);
  const moveSun=()=>{
    sun.target.position.copy(prevTarget);
    sun.position.copy(prevTarget).addScaledVector(sunlight,112);
    sun.target.updateMatrixWorld();
  };
  moveSun();
  return camera=>{
    if(camera.position.distanceToSquared(prevTarget)>25){
      prevTarget.copy(camera.position);
      moveSun();
    }
  };
}

// A shadow mask baked in world space grounds every plant even without shadow maps.
function ambientGrid(quality){
  const data=new Uint8Array(512*512).fill(255);
  const texture=new THREE.DataTexture(data,512,512,THREE.RedFormat);
  texture.minFilter=texture.magFilter=THREE.LinearFilter;
  texture.needsUpdate=true;
  return {
    texture,bake:quality==='low',
    darken(x,z,r,f){
      const cx=256+(x+22)*3,cy=256+(z+6)*3,a=r*3;
      for(let j=max(0,floor(cy-a));j<=min(511,cy+a);j++){
        for(let i=max(0,floor(cx-a));i<=min(511,cx+a);i++){
          const v=1-((i-cx)**2+(j-cy)**2)/(a*a);
          if(v>0) data[j*512+i]=max(33,data[j*512+i]*(1-f*v*v));
        }
      }
    }
  };
}

// Land and sea are opaque. Discard buried triangles before uploading either mesh.
function trimGrid(geo,visible){
  const ids=geo.index.array;
  const selected=[];
  for(let i=0;i<ids.length;i+=3){
    const a=ids[i],b=ids[i+1],c=ids[i+2];
    if(visible(a)||visible(b)||visible(c))selected.push(a,b,c);
  }
  geo.setIndex(selected);
}

function terrain(scene,maps,ao,quality){
  const n=quality==='low'?152:quality==='high'?232:184;
  const geo=new THREE.PlaneGeometry(160,160,n,n).rotateX(-PI/2).translate(-22,0,-6);
  const p=geo.attributes.position;
  const splat=[];
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i),h=heightAt(x,z);
    p.setY(i,h);
    geo.attributes.uv.setXY(i,x*.275,-z*.275);
    const detail=noise(x*.32,z*.32);
    const plant=smooth(1.17,2.34,h+(detail-.43)*1.05);
    const trail=1-smooth(.85,2.16,path(x,z)+(detail-.6)*1.3);
    let clearing=0;
    for(const c of camps) clearing=max(clearing,1-smooth(3.7,8,len(x-c[0],z-c[1])+(detail-.5)*2));
    splat.push(plant*(1-max(trail,clearing*.97)),h,smooth(1.68,3.1,h)*(1-.17*detail));
  }
  geo.setAttribute('cover',new THREE.Float32BufferAttribute(splat,3));
  geo.computeVertexNormals();
  trimGrid(geo,i=>p.getY(i)>-.75);
  const mat=new THREE.MeshStandardMaterial({...maps.sand,roughness:.93,normalScale:new THREE.Vector2(.96,.96)});
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{grassMap:{value:maps.grass.map},grassNorm:{value:maps.grass.normalMap},aoShade:{value:ao.texture}});
    shader.vertexShader='attribute vec3 cover; varying vec3 ground;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n ground=cover;');
    shader.fragmentShader='varying vec3 ground; uniform sampler2D grassMap, grassNorm, aoShade;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      vec3 grass=texture2D(grassMap,vMapUv*1.25).rgb;
      vec3 sand=texture2D(map,vMapUv).rgb;
      float s=smoothstep(.04,.81,ground.x + clamp((grass.g-.16)*2.7,-.26,.35));
      float wet=smoothstep(.045,.48,ground.y);
      vec2 st=vec2(vMapUv.x,-vMapUv.y)/.275;
      float shade=texture2D(aoShade,(st+vec2(22.,6.))*(3./512.)+.501).r;
      vec3 grit=texture2D(map,vMapUv*.21).rgb;
      vec3 granular=texture2D(grassMap,vMapUv*1.63+vec2(1.2,.16)).rgb;
      float track=smoothstep(.25,.75,ground.z+grit.g-.21);
      sand*=vec3(3.34,3.35,3.22)*mix(.39,1.,wet);
      sand*=mix(vec3(1.),vec3(.48,.4,.35),ground.z);
      sand*=mix(1.,.53+granular.g*3.6,track*.82);
      grass*=vec3(.37,.63,.39);
      diffuseColor.rgb*=mix(sand,grass,s)*pow(shade,1.12)*(.63+grit.g*2.78);
    `).replace('#include <normal_fragment_maps>',`
      vec3 nm = mix(texture2D(normalMap, vNormalMapUv).xyz,texture2D(grassNorm,vMapUv*1.25).xyz,s)*2.-1.;
      nm.xy *= normalScale;
      vec3 gritNormal=texture2D(grassNorm,vMapUv*1.63+vec2(1.2,.16)).xyz*2.-1.;
      nm.xy+=gritNormal.xy*track*.48;
      normal = normalize(tbn * nm);
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=mix(.29,roughnessFactor,wet);
    `);
  };
  const land=new THREE.Mesh(geo,mat);
  land.receiveShadow=true;
  scene.add(land);
}

function wavesTexture(){
  const n=256, data=new Uint8Array(n*n*4);
  const buf=new Float32Array(n*n);
  for(let j=0;j<n;j++){
    for(let i=0;i<n;i++){
      // Tileable multi-octave height field, with a shorter period across the wind.
      let f=0;
      for(let k=0;k<5;k++){
        const d=8<<k, x=d*i/n,y=d*j/n;
        const a=floor(x),b=floor(y),u=ease(x-a),v=ease(y-b);
        const l=a,r=(a+1)%d,t=256*b,q=256*((b+1)%d);
        f+=mix(mix(noiseSource[t+l],noiseSource[t+r],u),mix(noiseSource[q+l],noiseSource[q+r],u),v)*.56**k;
      }
      buf[j*n+i]=f;
    }
  }
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const k=j*n+i;
    data[k*4]=255*clamp(.5+3.15*(buf[j*n+((i+1)%n)]-buf[k]));
    data[k*4+1]=255*clamp(.5+3.15*(buf[((j+1)%n)*n+i]-buf[k]));
    data[k*4+2]=255*clamp(buf[k]*.47);
    data[k*4+3]=255;
  }
  const tex=new THREE.DataTexture(data,n,n);
  tex.magFilter=THREE.LinearFilter;
  tex.minFilter=THREE.LinearMipmapLinearFilter;
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.generateMipmaps=true;
  tex.needsUpdate=true;
  return tex;
}
function ocean(scene,clock,maps,ao,quality){
  const n=quality==='high'?176:122;
  const geo=new THREE.PlaneGeometry(200,200,n,n).rotateX(-PI/2);
  const p=geo.attributes.position;
  const depth=[];
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i);
    const px=x-20+Math.sign(x)*max(0,abs(x)-80)**2*1.65;
    const pz=z-5+Math.sign(z)*max(0,abs(z)-80)**2*1.65;
    p.setXYZ(i,px,0,pz);
    depth.push(-heightAt(px,pz));
  }
  geo.setAttribute('shelf',new THREE.Float32BufferAttribute(depth,1));
  trimGrid(geo,i=>depth[i]>-1.25);
  const water=new THREE.Mesh(geo,new THREE.ShaderMaterial({
    uniforms:{t:clock,waves:{value:wavesTexture()},sunDir:{value:sunlight},aoShade:{value:ao.texture},skyTex:{value:maps.lighting}},
    defines:{WATER_HIGH:quality==='low'?0:1},
    vertexShader:`
      uniform float t; attribute float shelf;
      varying vec3 w; varying float depth;
      void main(){
        vec3 p=position;
        float fade=smoothstep(.5,8.,shelf);
        float swell=.061*sin(p.x*1.32+p.z*.59+t*1.25)+.042*sin(p.z*1.2-p.x*.74+t*1.6)+.078*sin(p.x*.5+t*.86);
        float breaker=.098*sin(5.1*shelf+t*1.69+sin(p.z*.65)*.37);
        p.y=mix(swell*.55+breaker,swell*(1.+fade*1.19),smoothstep(.3,1.56,shelf));
        w=p;
        depth=shelf+p.y;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }
    `,
    fragmentShader:`
      uniform float t; uniform vec3 sunDir;
      uniform sampler2D waves, skyTex, aoShade;
      varying vec3 w; varying float depth;
      // Project the large island silhouettes through the deformed wave normals.
      float headland(vec3 dir, vec2 center, float r,float h){
        vec2 offset=center-w.xz;
        float eye=dot(offset,dir.xz);
        float side=length(offset-dir.xz*eye);
        float top=h*sqrt(clamp(1.-pow(min(side/r,1.),2.),0.,1.));
        return smoothstep(0.,7.,eye)*(1.-smoothstep(top-6.,top+7.,dir.y*eye))*smoothstep(-3.,9.,r-side);
      }
      void main(){
        vec2 st=w.xz;
        float distanceToEye=length(cameraPosition-w);
        vec3 view=(cameraPosition-w)/distanceToEye;
        vec3 a=texture2D(waves,st*vec2(.078,.108)+vec2(t*.013,t*.006)).xyz;
        vec3 b=texture2D(waves,st.yx*vec2(.22,.16)-vec2(t*.018,-t*.012)).yxz;
        vec3 c=texture2D(waves,st*vec2(.027,.039)+vec2(-t*.009,t*.004)).xyz;
        vec2 bend=(a.xy-.5)*.18+(b.xy-.5)*.11+(c.xy-.5)*.18;
        vec3 cap=texture2D(waves,st*vec2(.58,.41)+vec2(t*.036,t*.018)).xyz;
        float nearby=1.-smoothstep(12.,122.,distanceToEye);
        bend+=(cap.xy-.5)*.081*nearby;
        bend.x+=.048*cos(w.x*.5+t*.86)+.029*cos(w.x*1.32+w.z*.59+t*1.25);
        bend.y+=.03*cos(w.z*1.2-w.x*.74+t*1.6);
        vec3 normal=normalize(vec3(bend.x,1.,bend.y));
        float f=pow(clamp(1.-dot(normal,view),0.,1.),4.35);
        float h=max(.0,depth+.25*(c.z-.5)+.078*(a.z-.5));
        vec3 color=mix(vec3(.43,.58,.33),vec3(.004,.64,.55),smoothstep(-.10,.65,h));
        color=mix(color,vec3(.001,.284,.39),smoothstep(.65,2.67,h));
        color=mix(color,vec3(.002,.033,.098),smoothstep(1.78,8.,h));
        float caustic=pow(max(.0,1.-abs(a.z+b.z-1.+.23*(cap.z-.5))),15.);
        color+=vec3(.16,.24,.19)*caustic*exp(-h*1.14)*nearby;
        color*=.56+.47*c.z+.31*a.z;
        vec3 refl=reflect(-view,normal);
        float sun=max(dot(refl,sunDir),0.);
        vec3 sky=mix(vec3(.47,.82,.88),vec3(.028,.187,.52),smoothstep(.0,.6,refl.y));
        #if WATER_HIGH
          vec2 uv=vec2(atan(refl.z,refl.x)*.159154943+.736,asin(clamp(refl.y,-1.,1.))*.31830989+.5);
          sky=mix(sky,texture2D(skyTex,uv).rgb,.52);
          float head=max(max(headland(refl,vec2(104.,-59.),22.5,23.),headland(refl,vec2(107.,-36.),17.,12.)),headland(refl,vec2(63.,-135.),48.,31.));
          head=max(head,headland(refl,vec2(171.,59.),23.,18.));
          head=max(head,headland(refl,vec2(57.,154.),57.,44.));
          sky=mix(sky,vec3(.025,.067,.057),head*.58);
        #endif
        sky+=vec3(.25,.19,.13)*pow(sun,6.);
        color=mix(color,sky,.04+f*.54);
        color+=vec3(1.,.87,.57)*(pow(sun,250.)*14.+pow(sun,61.)*.18);
        // Very short wind-driven facets catch the sun on otherwise broad swells.
        vec3 facet=normalize(vec3(bend.x+(cap.x-.5)*1.2,1.,bend.y+(cap.y-.5)*1.2));
        float glitter=max(dot(reflect(-view,facet),sunDir),0.);
        color+=vec3(1.,.89,.68)*pow(glitter,343.)*8.*nearby;
        float phase=depth*5.1+t*1.69+sin(st.y*.65)*.37+sin(st.x*1.4)*.4;
        float wash=h+.18*(a.z+b.z-1.)+.21*(cap.z-.5);
        float foam=(1.-smoothstep(.003,.083,wash))*(.44+.53*smoothstep(.25,.68,b.z));
        float lace=smoothstep(.26,.66,(cap.z+b.z)*.5);
        float crest=max(.0,sin(phase+1.07)+.89*(a.z+b.z-1.)+.42*(cap.z-.5));
        foam+=smoothstep(.75,1.19,crest)*(.22+lace*1.18)*exp(-.84*h);
        foam+=.47*(1.-smoothstep(.002,.052,abs(wash-.196)))*lace;
        color=mix(color,vec3(.98,1.14,1.18),clamp(foam,0.,1.));
        float shade=texture2D(aoShade,(st+vec2(22.,6.))*(3./512.)+.501).r;
        color*=mix(.29,1.,shade);
        color=mix(color,vec3(.46,.76,.88),smoothstep(40.,276.,distanceToEye));
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  scene.add(water);
}


// Every frond carries a feathery alpha mask painted once, then wrapped on
// a creased, curved surface. The same silhouette is used for its ground shadow.
function foliageTexture(kind){
  if(kind===1||kind===3){
    const map=new THREE.TextureLoader().load(new URL(kind===1?'botany.webp':'canopy.webp',baseURL).href);
    map.colorSpace=THREE.SRGBColorSpace;
    map.anisotropy=4;
    return map;
  }
  const rand=random(993+kind);
  const canvas=document.createElement('canvas');
  const W=canvas.width=kind===2?512:1024,H=canvas.height=512;
  const g=canvas.getContext('2d');
  if(kind===2){
    for(let i=0;i<110;i++){
      const x=W*(.12+.76*rand()), endX=x+W*(rand()-.5)*.54, h=H*(.18+.81*rand())*(1-.74*abs(x/W-.5));
      const w=.72+rand()*3.8;
      const gradient=g.createLinearGradient(x,H,endX,H-h);
      gradient.addColorStop(0,'#192022');
      gradient.addColorStop(.46,'hsl('+(71+rand()*28)+' 35% '+(21+rand()*13)+'%)');
      gradient.addColorStop(1,'hsl('+(56+rand()*32)+' 44% '+(36+rand()*17)+'%)');
      g.fillStyle=gradient;
      g.beginPath();g.moveTo(x-w,H);
      g.quadraticCurveTo(x-w,H-h*.78,endX,H-h);
      g.quadraticCurveTo(x+w*1.2,H-h*.76,x+w,H);
      g.fill();
    }
  }else{
    const r=H/2, steps=76;
    for(const side of [-1,1]){
      for(let i=steps;i>=0;i--){
        const t=(i+rand()*.6)/steps;
        const x=W*(.059+t*.895);
        const l=(.64+.15*sin(11*t)**2+rand()*.21)*Math.pow(max(0,sin(PI*t)),.47);
        const width=(.39+1.3*rand())*W/steps;
        const ex=x+W*l*(.105+rand()*.115);
        const ey=r+side*r*l;
        const y=r-side*3;
        const shade=rand();
        g.beginPath();
        g.moveTo(x,y);
        g.quadraticCurveTo(x+width+(ex-x)*.43,ey,ex,ey);
        g.quadraticCurveTo(x+(ex-x)*.39,ey-side*width,x-width,y);
        const grad=g.createLinearGradient(x,y,ex,ey);
        grad.addColorStop(0,'hsl('+(93+rand()*21)+' 49% '+(13+shade*16)+'%)');
        grad.addColorStop(.69,'hsl('+(87+rand()*18)+' 57% '+(20+shade*14)+'%)');
        grad.addColorStop(1,'hsl('+(69+rand()*21)+' 51% '+(28+shade*23)+'%)');
        g.fillStyle=grad;g.fill();
        g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(x+(ex-x)*.43,ey,ex,ey);
        g.strokeStyle='rgba(233,255,118,.24)';g.lineWidth=1.1;g.stroke();
      }
    }
    for(let i=0;i<11000;i++){
      g.globalCompositeOperation='source-atop';
      g.fillStyle=rand()>.5?'#abe55c21':'#082e2016';
      g.fillRect(rand()*W,rand()*H,.3+rand()*2,.4+rand()*4);
    }
    g.globalCompositeOperation='source-over';
    g.beginPath();g.moveTo(0,r-6);g.lineTo(W,r);g.lineTo(0,r+6);
    g.fillStyle='#7c8837';g.fill();
  }
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

function foliageMaterial(kind,clock){
  const mat=new THREE.MeshLambertMaterial({map:foliageTexture(kind),alphaTest:kind===2?.29:.38,
    side:THREE.DoubleSide,vertexColors:true});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.swayClock=clock;
    const sway=kind===3?'uv.y*.102':kind===2?'uv.y*.043':kind===1?'mod(uv.y,.5)*.086':'uv.x*.158';
    shader.vertexShader='uniform float swayClock;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float wave=sin(swayClock*1.28 + position.x*.46 + .53*position.z);
      transformed.x+=wave*(${sway});
      transformed.y+=cos(swayClock+position.z)*(${sway})*.35;
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(.35,.38,.25);');
  };
  mat.customProgramCacheKey=()=>'fronds-'+kind;
  return mat;
}

// Geometry is combined by grove to keep draw calls low and allow frustum culling.
class Batch {
  xyz=[]; rgb=[]; uv=[]; indices=[];
  vertex(x,y,z,u,v,c,f=1){
    this.xyz.push(x,y,z); this.rgb.push(c.r*f,c.g*f,c.b*f); this.uv.push(u,v);
    return this.xyz.length/3-1;
  }
  quad(a,b,c,d){this.indices.push(a,b,c,c,d,a)}
  commit(scene,material,cast=true,receive=true){
    if(!this.xyz.length)return;
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(this.xyz,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(this.rgb,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2));
    geo.setIndex(this.indices);
    geo.computeVertexNormals();
    const mesh=new THREE.Mesh(geo,material);
    mesh.castShadow=cast;
    mesh.receiveShadow=receive;
    scene.add(mesh);
    return mesh;
  }
}

function frond(batch,x,y,z,angle,L,lift,drop,width,c,steps,twist){
  const ax=cos(angle),az=sin(angle);
  for(let i=0;i<=steps;i++){
    const t=i/steps, f=t*(1.18-.18*t);
    const curve=t*t*twist*.55;
    const dx=x+ax*L*f+az*curve,dz=z+az*L*f-ax*curve;
    const dy=y+(lift-drop*t)*t;
    const lean=twist*t+.11*sin(t*12.+angle);
    const k=batch.vertex(dx-az*width,dy-width*(.64-lean),dz+ax*width,t,0,c,.75+.3*t);
    batch.vertex(dx,dy,dz,t,.5,c,.9+.31*t);
    batch.vertex(dx+az*width,dy-width*(.64+lean),dz-ax*width,t,1,c,.72+.34*t);
    if(i){
      batch.quad(k-3,k,k+1,k-2);
      batch.quad(k-2,k+1,k+2,k-1);
    }
  }
}
function palm(trunks,crowns,colliders,ao,rand,x,z,h,a,lean,steps){
  const y=heightAt(x,z),dx=lean*cos(a),dz=lean*sin(a);
  const r=.117+.011*h+.042*rand();
  const barkColor=new Color(0xbeb7a4);
  const rings=12, sides=9;
  for(let j=0;j<=rings;j++){
    const t=j/rings;
    const b=t*(1.68-.68*t);
    const radius=r*(1.12-.44*t+(j===0?.69:0)+(j===rings?.39:0)+.04*rand());
    for(let k=0;k<=sides;k++){
      const angle=TAU*k/sides;
      const p=trunks.vertex(x+dx*b+cos(angle)*radius,y+h*t-.21,z+dz*b+sin(angle)*radius,
        k/sides,t*h*.61,barkColor,.49+.48*smooth(0,.25,t));
      if(j&&k)trunks.quad(p-sides-2,p-1,p,p-sides-1);
    }
  }
  const cpX=x+dx,cpZ=z+dz,cpY=y+h-.21;
  const size=2.84+h*.142;
  const seed=rand()*TAU;
  for(let i=0;i<18;i++){
    const theta=seed+i*2.40+rand()*.38;
    const v=i/18;
    const color=i<3?new Color(0xeb9f57):new Color().setHSL(.19+rand()*.17,.23,.71+rand()*.18);
    const L=size*(.79+rand()*.32)*(.77+.28*sin(v*PI));
    const lift=L*(.19+v*1.07+rand()*.27);
    const drop=L*(1.12-.41*v+rand()*.12);
    frond(crowns,cpX,cpY+v*.51,cpZ,theta,L,lift,drop,size*(.19+rand()*.07),color,steps,(rand()-.5)*1.26);
    // The mobile preset uses fixed foliage shadows in place of a depth pass.
    if(ao.bake){
      for(let j=2;j<=12;j++){
        const t=j/12,shift=h+t*(lift-drop*t);
        const px=cpX+cos(theta)*L*t-shift*sunlight.x/sunlight.y;
        const pz=cpZ+sin(theta)*L*t-shift*sunlight.z/sunlight.y;
        ao.darken(px,pz,.44+.29*sin(t*PI),.149);
      }
    }
  }
  if(ao.bake)for(let i=0;i<=48;i++){
    const t=i/48,b=t*(1.68-.68*t);
    ao.darken(x+dx*b-t*h*sunlight.x/sunlight.y,z+dz*b-t*h*sunlight.z/sunlight.y,.57,.24);
  }
  ao.darken(x,z,r*6.3,.81); ao.darken(cpX,cpZ,size*1.8,.206);
  colliders.push({x:x+dx*.113,z:z+dz*.113,r:r*1.32,y:y-.15,h});
}
// Bend each frond along an independent stem. A central crease rolls the two
// halves toward the ground as gravity overcomes the lift of the stalk.
function leaf(batch,x,y,z,theta,length,lift,drop,width,color,cell,roll,steps=3){
  const ax=cos(theta),az=sin(theta),u=(cell%4)/4,v=(1-(cell>>2))*.5;
  const curve=roll*length*.27;
  
  for(let i=0;i<=steps;i++){
    const t=i/steps,b=t*(.83+t*.17);
    const twist=roll*(.42+t*.74),radius=width*(.81+.24*t);
    const dx=x+ax*length*b+az*curve*t*t,dz=z+az*length*b-ax*curve*t*t;
    const dy=y+(lift-drop*t)*t;
    const tx=cos(theta-t*roll*.43)*radius,tz=sin(theta-t*roll*.43)*radius;
    const shade=.39+.83*smooth(.02,.94,t);
    const row=v+.003+t*.494;
    const k=batch.vertex(dx-tz,dy-radius*(.24-twist),dz+tx,u+.003,row,color,shade*.86);
    batch.vertex(dx,dy,dz,u+.125,row,color,shade*1.09);
    batch.vertex(dx+tz,dy-radius*(.24+twist),dz-tx,u+.247,row,color,shade*.91);
    if(i){
      batch.quad(k-3,k,k+1,k-2);
      batch.quad(k-2,k+1,k+2,k-1);
    }
  }
}
function scrub(leaves,ao,rand,x,z,size){
  const y=heightAt(x,z),dir=TAU*rand(),kind=rand();
  const fern=kind<.62, bush=kind>.86;
  const count=fern?11:bush?7:9;
  const shade=rand();
  for(let k=0;k<count;k++){
    const v=k/count;
    const lift=size*(1.04+.88*v+.46*rand());
    const drop=size*(1.03-.19*v+rand()*.17);
    const length=size*(1.32-.69*v)*(.62+.57*rand());
    const cell=fern?floor(rand()*3):bush?6+floor(rand()*2):3+floor(rand()*3);
    const tint=cell<3?new Color(.78,1.,.87):new Color(.74,1.,.91);
    tint.multiplyScalar((.66+shade*.45)*(1+v*.32)*(cell<3?1.77:1.74));
    const width=size*(fern?.118+.087*rand():bush?.42+.17*rand():.2+.13*rand());
    leaf(leaves,x,y-.045,z,dir+k*2.4+rand()*.36,length,lift,drop,width,tint,cell,rand()-.5);
  }
  ao.darken(x,z,size*1.54,.69);
}
function grass(batch,rand,x,z,y,size,c){
  const r=rand()*TAU;
  for(let i=0;i<2;i++){
    const dx=cos(r+i*1.57)*size,dz=sin(r+i*1.57)*size;
    const yl=min(y+.3,heightAt(x-dx,z-dz)),yr=min(y+.3,heightAt(x+dx,z+dz));
    const a=batch.vertex(x-dx,yl-.145,z-dz,0,0,c,.36);
    batch.vertex(x+dx,yr-.145,z+dz,1,0,c,.36);
    batch.vertex(x+dx,yr+size*.94,z+dz,1,1,c,1.21);
    batch.vertex(x-dx,yl+size*.94,z-dz,0,1,c,1.21);
    batch.quad(a,a+1,a+2,a+3);
  }
}
function stone(batch,base,rand,x,y,z,r,rise,ao){
  const rotation=rand()*TAU, tilt=.35*(rand()-.5), skew=rand()*.5+.65;
  const p=base.attributes.position, uv=base.attributes.uv;
  const tint=new Color().setHSL(.085+rand()*.075,.21,.71+rand()*.24).multiplyScalar(2.9);
  for(let i=0;i<p.count;i++){
    const dx=p.getX(i),dy=p.getY(i),dz=p.getZ(i);
    const warp=.75+.37*noise(dx*2.4+x+dy,dz*1.83+z-dy)+.086*noise(dx*6.25+x+dy,dz*5.8+z-dy*3.);
    const sx=(dx*cos(rotation)-dz*sin(rotation))*r*warp;
    const sz=(dx*sin(rotation)+dz*cos(rotation))*r*warp*skew;
    const sy=rise*(dy*warp+tilt*dx);
    const tone=(.54+.48*dy+.27*noise(x+dx*5,z+dz*5))*mix(.37,1,smooth(-.1,.53,y+sy));
    batch.indices.push(batch.vertex(x+sx,y+sy,z+sz,uv.getX(i)*max(.31,r*1.51),uv.getY(i)*max(.19,rise*.7),tint,tone));
  }
  ao.darken(x,z,r*1.67+.24,.85);
}

// Spread broken crowns around limestone outcrops, keeping the open radio paths.
function rainforest(trunks,sprays,ao,rand,x,y,z,size,low){
  const bark=new Color(0xa1957e), axis=new Vec(),left=new Vec(),across=new Vec();
  const branch=(a,b,r,rEnd)=>{
    axis.subVectors(b,a).normalize();
    left.set(0,0,1).cross(axis).normalize();
    across.crossVectors(axis,left);
    const segments=low?4:6;
    for(let i=0;i<=segments;i++){
      const u=i/segments,q=u*TAU;
      const dx=left.x*cos(q)+across.x*sin(q),dy=left.y*cos(q)+across.y*sin(q),dz=left.z*cos(q)+across.z*sin(q);
      const j=trunks.vertex(a.x+dx*r,a.y+dy*r,a.z+dz*r,u,0,bark,.63);
      trunks.vertex(b.x+dx*rEnd,b.y+dy*rEnd,b.z+dz*rEnd,u,.7,bark,.91);
      if(i)trunks.quad(j-2,j,j+1,j-1);
    }
  };
  const base=new Vec(x,y-.66,z),fork=base.clone().add(new Vec(rand()-.5,size*.48,rand()-.5));
  branch(base,fork,size*.047,size*.022);
  const n=low?4:7;
  for(let i=0;i<n;i++){
    const t=i/n,dir=i*2.4+.61*rand();
    const dist=size*(.18+.26*rand())*(1-t*.61);
    const origin=fork.clone().lerp(base,rand()*.21);
    const end=origin.clone().add(new Vec(cos(dir)*dist,size*(.1+.36*t),sin(dir)*dist));
    const elbow=origin.clone().lerp(end,.48).add(new Vec((rand()-.5)*.47,rand()*.66,(rand()-.5)*.47));
    branch(origin,elbow,size*.019,size*.013);
    branch(elbow,end,size*.013,size*.005);
    const group=low?3:5;
    for(let k=0;k<group;k++){
      const a=dir+k*2.4+rand()*.49;
      const scale=size*(.28+rand()*.15);
      const spread=scale*(.33+rand()*.38);
      const dx=cos(a)*spread,dz=sin(a)*spread;
      const width=scale*.57,lean=rand()-.5;
      const tx=-sin(a)*width,tz=cos(a)*width;
      const color=new Color(.37+.33*rand(),.63+rand()*.57,.6+rand()*.37).multiplyScalar(1.23+.74*t);
      for(let m=0;m<3;m++){
        const u=m*.5, offset=u*(1.1-.1*u);
        const px=end.x+dx*offset,pz=end.z+dz*offset;
        const py=end.y+scale*(.94-.34*u)*u-.11;
        const l=width*lean, tilt=scale*.31;
        const j=sprays.vertex(px-tx,py-l-tilt,pz-tz,0,u,color,.41+.78*u);
        sprays.vertex(px,py,pz,.5,u,color,.48+.72*u);
        sprays.vertex(px+tx,py+l-tilt,pz+tz,1,u,color,.39+.74*u);
        if(m){sprays.quad(j-3,j,j+1,j-2);sprays.quad(j-2,j+1,j+2,j-1)}
      }
    }
  }
  ao.darken(x,z,size*.73,.39);
}
function flora(scene,maps,ao,clock,quality){
  const rand=random(783), grassRand=random(728);
  const colliders=[], low=quality==='low';
  const bark=new THREE.MeshStandardMaterial({...maps.bark,vertexColors:true,roughness:.94});
  const rock=new THREE.MeshStandardMaterial({...maps.stone,vertexColors:true,roughness:.88});
  const fronds=foliageMaterial(0,clock),leaves=foliageMaterial(1,clock),blades=foliageMaterial(2,clock);
  const tr=new Batch(), crowns=new Batch(),boulders=new Batch(),shrubs=[],ground=[];
  const base=new THREE.IcosahedronGeometry(1,low?1:quality==='high'?3:2), pebble=new THREE.IcosahedronGeometry(1,0);
  const grove=(list,x,z)=>{
    const i=clamp((x+89)/133)*3|0,j=clamp((z+74)/136)*3|0;
    return list[i+j*4] ||=new Batch();
  };
  const clear=(x,z,r)=>empty(x,z,r)&&colliders.every(c=>(x-c.x)**2+(z-c.z)**2>(r+c.r+.72)**2);
  const tree=(x,z,h,a,lean)=>palm(tr,crowns,colliders,ao,rand,x,z,h,a,lean,low?5:7);
  const crag=(x,z,r,k)=>{
    const h=heightAt(x,z);
    stone(boulders,base,rand,x,h,z,r,r*k,ao);
    colliders.push({x,z,r:r*.88,y:h-r*.4,h:r*(k+.37)});
  };
  // Hero palms frame the starting view across the bay.
  tree(-5.15,27.5,7.54,-.4,2.63);
  tree(-8.2,23,10,.1,1.51);
  tree(5.23,21.8,8.72,.29,3.34);
  tree(3.95,20.42,6.4,-2.2,1.09);
  tree(3.43,1.26,9.8,.21,2.04);
  tree(-2.6,-7.22,11,-.8,1.44);
  tree(5.72,42.91,9,-1.5,2.86);
  crag(-6.49,30.2,1.63,.79);
  crag(-7.01,25.36,1.18,.8);
  crag(5.9,20.4,.9,.89);
  crag(11.1,12.36,1.56,.74);
  crag(12.36,11.87,.92,.89);
  crag(14.06,10.9,1.06,.81);
  for(let i=0;i<290;i++){
    const x=rand()*127-87,z=rand()*128-72;
    const h=heightAt(x,z),r=.49+rand()**2*(h>7?4.61:2.03);
    if(h<-.65||!clear(x,z,r)||len(x,z-26)<10)continue;
    crag(x,z,r,.67+rand()*(h>7?1.43:.78));
  }
  for(let i=0;i<490&&colliders.length<266;i++){
    const x=rand()*122-85,z=rand()*126-70;
    const y=heightAt(x,z);
    if(y<.77||!clear(x,z,1.61)||len(x,z-25)<12) continue;
    if(y<1.46&&rand()<.59)continue;
    tree(x,z,6.13+rand()*6.42,rand()*TAU,.59+rand()*2.49);
  }
  for(const [x,z,s] of [[-4.52,28.94,1.26],[-4.55,27,.93],[-5.39,25.57,1.5],[-3.62,26.46,.81],
    [-4.04,31,.65],[5.2,21.4,.79],[4.6,22.19,.68],[3.57,20,.51],[1.56,1.45,.91]]){
    scrub(grove(shrubs,x,z),ao,rand,x,z,s);
  }
  for(let i=0;i<(low?682:quality==='high'?1440:1024);i++){
    const x=rand()*118-85,z=rand()*120-66,y=heightAt(x,z);
    if(y<1.58||!empty(x,z,-.77)) continue;
    const size=(.34+rand()**2*.94)*smooth(.67,2.14,y);
    scrub(grove(shrubs,x,z),ao,rand,x,z,size);
  }
  for(let i=0;i<(low?2240:quality==='high'?10200:7400);i++){
    const x=grassRand()*118-84,z=grassRand()*119-66,y=heightAt(x,z);
    if(y<1.57||!empty(x,z,-.75)||path(x,z)<1.52||noise(x*.27,z*.27)<.19) continue;
    const size=(.37+grassRand()*.63)*smooth(.42,2.18,y);
    const color=new Color().setHSL(.17+grassRand()*.1,.24,.67+grassRand()*.22).multiplyScalar(1.36);
    grass(grove(ground,x,z),grassRand,x,z,y,size,color);
    ao.darken(x,z,size*1.62,.55);
  }
  for(let i=0;i<950;i++){
    const x=grassRand()*109-76,z=grassRand()*118-64,h=heightAt(x,z);
    if(h<0||h>2.62)continue;
    const r=.025+grassRand()**3*.14;
    stone(boulders,pebble,grassRand,x,h,z,r,r*.64,ao);
  }
  const jungleRand=random(163), canopy=new Batch();
  let trees=0;
  for(const b of colliders){
    if(b.r<.94||heightAt(b.x,b.z)<2.43||path(b.x,b.z)<4.8||jungleRand()<.21)continue;
    const x=b.x+.47*b.r,z=b.z-.62*b.r;
    const h=heightAt(x,z);
    if(!low)for(let j=0;j<4;j++){
      const theta=.37+j*1.52,px=b.x+cos(theta)*b.r,pz=b.z+sin(theta)*b.r;
      scrub(grove(shrubs,px,pz),ao,grassRand,px,pz,.69+.51*grassRand());
    }
    rainforest(tr,canopy,ao,jungleRand,x,h,z,5.8+jungleRand()*5.61,low);
    if(++trees>(low?14:46))break;
  }
  const sprig=foliageMaterial(3,clock);
  canopy.commit(scene,sprig);
  maps.canopy=sprig.map;
  tr.commit(scene,bark);
  boulders.commit(scene,rock);
  crowns.commit(scene,fronds);
  shrubs.forEach(group=>group.commit(scene,leaves,quality==='high'));
  ground.forEach(group=>group.commit(scene,blades,false));
  base.dispose();pebble.dispose();
  return colliders;
}

function karstIslands(scene,quality,maps){
  const cliffs=new Batch(),rand=random(9457),grove=new Batch(),leafRand=random(3381);
  const ridges=[
    [63,-135,68,42,34],[108,-114,49,25,19],[104,-59,34,27,29],
    [107,-36,22,17,14],[132,-27,14,10,7],[171,59,31,20,21],
    [57,154,86,48,57],[-30,180,65,31,24],[-158,77,53,29,31],
    [-163,-19,46,68,48],[-127,-130,49,25,28],[-31,-155,68,42,56]];
  for(const [cx,cz,rx,rz,h] of ridges){
    const n=quality==='low'?17:quality==='high'?42:30;
    for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
      const dx=2*i/n-1,dz=2*j/n-1;
      const x=cx+dx*rx,z=cz+dz*rz;
      const density=noise(x*.143,z*.143);
      const d=len(dx,dz)+.22*(noise(x*.084,z*.07)-.48);
      const relief=(1-smooth(.32,.81,d))**.38;
      const ridge=smooth(.22,.79,noise(x*.051,z*.051));
      const y=h*relief*(.24+ridge*.59+density*.25+rand()*.138)-1.5;
      const color=new Color().lerpColors(new Color(0x2f5725),new Color(0xa89a79),smooth(.50,.77,d+.09*(density-.4))*.88);
      const a=cliffs.vertex(x,y,z,(x+z)*.046,y*.07-z*.015,color,.77+density*.72+rand()*.36);
      if(i&&j)cliffs.quad(a-n-2,a-1,a,a-n-1);
      if(quality!=='low'&&d<.70&&y>1&&leafRand()<.68){
        const l=1.25+leafRand()*1.57,an=Math.atan2(x,-z);
        const u=cos(an)*l,v=sin(an)*l;
        const c=new Color(.34,.72,.57).multiplyScalar(1.6+leafRand()*1.4);
        const k=grove.vertex(x-u,y-l*.69,z-v,0,0,c,.36);
        grove.vertex(x+u,y-l*.69,z+v,1,0,c,.36);
        grove.vertex(x+u,y+l*1.15,z+v,1,1,c,1.1);
        grove.vertex(x-u,y+l*1.15,z-v,0,1,c,1.1);
        grove.quad(k,k+1,k+2,k+3);
      }
    }
  }
  const mat=new THREE.MeshLambertMaterial({map:maps.stone.map,vertexColors:true,flatShading:false});
  mat.color.multiplyScalar(12.);
  mat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      vec3 extra=texture2D(map,vMapUv*2.11).rgb;
      diffuseColor.rgb*=.51+extra.g*5.2;
    `);
  };
  cliffs.commit(scene,mat,false,false);
  if(grove.xyz.length){
    const crown=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide,map:maps.canopy,alphaTest:.41});
    grove.commit(scene,crown,false,false);
  }
}

function seabirds(scene){
  const rand=random(374);
  const birds=[];
  const geom=new THREE.BufferGeometry();
  geom.setAttribute('position',new THREE.Float32BufferAttribute([
    0,0,0, .47,.1,-.13, .97,-.11,.12, .48,.09,.08,0,0,.18
  ],3));geom.setIndex([0,1,3,1,2,3,0,3,4]);
  const mat=new THREE.MeshBasicMaterial({color:0x483f3f,side:THREE.DoubleSide});
  for(let i=0;i<7;i++){
    const bird=new THREE.Group();
    const left=new THREE.Mesh(geom,mat),right=left.clone();
    left.scale.x=-1;bird.add(left,right);scene.add(bird);
    birds.push({left,right,bird,r:13+rand()*22,y:13+rand()*13,phase:rand()*TAU});
  }
  return t=>{
    for(const {left,right,bird,r,y,phase} of birds){
      const a=phase+.18*t;
      bird.position.set(37+r*cos(a),y+sin(a*3)*.97,-4+r*sin(a));
      bird.rotation.y=PI-a;
      bird.rotation.z=sin(a*3)*.29;
      left.rotation.z=-(right.rotation.z=.13+.53*sin(t*6.6+phase)*smooth(0,.7,sin(t*.79+phase)));
    }
  };
}

export function createWorld(scene,renderer,quality='high'){
  const maps=textures(renderer);
  const clock={value:0},ao=ambientGrid(quality);
  const light=atmosphere(scene,renderer,quality,maps);
  const colliders=flora(scene,maps,ao,clock,quality);
  terrain(scene,maps,ao,quality);
  ocean(scene,clock,maps,ao,quality);
  karstIslands(scene,quality,maps);
  const birds=seabirds(scene);
  return {colliders,update(dt,time,camera){
    clock.value=time;
    birds(time);
    light(camera);
  }};
}

