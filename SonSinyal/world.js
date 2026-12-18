import * as THREE from 'three';
import {outposts,roads,zones} from './atlas.js';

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
// The mesh, simulation and chart all sample these same triangular cells.
// A 2 m lattice keeps the full navigable archipelago under 1.2M vertices.
const W=2112, N=W/2+1, X=-1056, Z=-1056;
const ground=new Float32Array(N*N), lane=new Float32Array(N*N).fill(64);
const pad=new Float32Array(N*N).fill(64);
const baseIndex=(x,z)=>((z-Z)*N+x-X)*.5;
function sample(map,x,z){
  const i=floor(x*.5)*2,j=floor(z*.5)*2,k=baseIndex(i,j),u=(x-i)*.5,v=(z-j)*.5;
  return u+v<=1 ? map[k]*(1-u-v)+map[k+1]*u+map[k+N]*v :
      map[k+1+N]*(u+v-1)+map[k+N]*(1-u)+map[k+1]*(1-v);
}
export function heightAt(x,z){
  if(x<X||x>=X+W||z<Z||z>=Z+W)return -14;
  return sample(ground,x,z);
}
function empty(x,z,r=0){
  return sample(lane,x,z)>4.4+r&&sample(pad,x,z)>12+r;
}
function oval(x,z,cx,cz,rx,rz){
  return (1-len((x-cx)/rx,(z-cz)/rz))*min(rx,rz);
}
function join(a,b,r){
  const k=max(0,1-abs(a-b)/r);
  return max(a,b)+.25*r*k*k;
}
function shoreline(x,z){
  let d;
  const near=smooth(34,110,len(x,z-14));
  if(x<458){
    // A deep sheltered bay on the east opens onto a navigable channel.
    d=oval(x,z,-252,-10,477,544);
    d=join(d,oval(x,z,160,-263,283,207),75);
    d=join(d,oval(x,z,44,288,307,215),69);
    d=-join(-d,oval(x,z,-760,-44,154,123),38);
    d=-join(-d,oval(x,z,-652,397,135,128),38);
    d=-join(-d,oval(x,z,-332,580,97,115),38);
    d=-join(-d,oval(x,z,279,474,119,95),30);
    d=-join(-d,oval(x,z,-8,-554,146,157),42);
    d=-join(-d,oval(x,z,-554,-510,111,108),42);
    const coast=8.9+sin(z*.19)*1.55+smooth(-5,-30,z)*32+smooth(36,51,z)*7;
    const band=abs(z-10)-77+11*sin(x*.034);
    d=min(d,join(coast-x,band,44));
  }else if(z<0){
    d=oval(x,z,735,-500,241,260);
    d=join(d,oval(x,z,674,-391,170,154),39);
    d=-join(-d,oval(x,z,480,-367,76,76),39);
    d=-join(-d,oval(x,z,984,-537,86,58),26);
    d=-join(-d,oval(x,z,660,-773,68,65),26);
  }else{
    d=oval(x,z,687,467,315,325);
    d=join(d,oval(x,z,535,588,137,180),36);
    d=-join(-d,oval(x,z,372,384,87,66),33);
    d=-join(-d,oval(x,z,1012,551,117,73),29);
    d=-join(-d,oval(x,z,643,822,123,74),33);
  }
  if(z>80&&x>=300&&x<458){
    // Blend the outer shore of the southern island into the channel.
    let south=join(oval(x,z,687,467,315,325),oval(x,z,535,588,137,180),36);
    south=-join(-south,oval(x,z,372,384,87,66),33);
    d=max(d,south);
  }
  if(d<-74)return d;
  d+=(noise(x*.054,z*.054)-.5)*3.8+near*((noise(x*.008,z*.008)-.5)*48+
    (noise(x*.027,z*.027)-.5)*10.4);
  // The quay and resort have sloping sand aprons down to the waterline.
  if(z<-35&&x>205){
    const resort=x>500, dx=abs(x-(resort?706:335)), dz=z+(resort?250:86);
    const u=(1-smooth(resort?72:61,resort?125:100,dx))*(1-smooth(31,85,abs(dz)));
    d=mix(d,-dz,u);
  }
  return d;
}
const summits=[
  [-83,-77,84,74,7],[-251,-114,125,93,14],[-438,-117,155,131,19],
  [-483,-142,110,82,5],[-202,311,114,90,8],[-482,200,137,86,14],
  [-272,-338,156,98,18],[56,-206,90,82,8],[195,-214,89,67,9],
  [240,210,95,81,9],[42,209,83,76,6],[756,-407,103,62,12],
  [650,-573,108,71,8],[719,505,116,84,12],[800,477,54,74,5]
];
function shape(){
  const grades=new Float32Array(N*N),weights=new Float32Array(N*N);
  for(const [a,b] of roads){
    const dx=b.x-a.x,dz=b.z-a.z;
    for(let z=floor(min(a.z,b.z)/2)*2-26;z<=max(a.z,b.z)+26;z+=2){
      for(let x=floor(min(a.x,b.x)/2)*2-26;x<=max(a.x,b.x)+26;x+=2){
        const t=clamp(((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz));
        const d=len(x-a.x-dx*t,z-a.z-dz*t);
        if(d>26)continue;
        const k=baseIndex(x,z),weight=(1-d/26)**2/(2+d*d);
        lane[k]=min(lane[k],d);grades[k]+=mix(a.y,b.y,t)*weight;weights[k]+=weight;
      }
    }
  }
  for(let z=Z;z<=Z+W;z+=2)for(let x=X;x<=X+W;x+=2){
    const k=baseIndex(x,z),d=shoreline(x,z);
    let h=min(30,d)*.099;
    if(d>-12){
      let peak=0;
      for(let j=0;j<summits.length;j++){
        const m=summits[j];
        if(abs(x-m[0])>m[2]||abs(z-m[1])>m[3])continue;
        peak+=smooth(0,1,1-len((x-m[0])/m[2],(z-m[1])/m[3]))*m[4];
      }
      const high=noise(x*.046+9,z*.046);
      h+=smooth(9,70,d)*(1.3+high*1.48+noise(x*.011,z*.011)*4.54);
      h+=smooth(1,19,d)*((noise(x*.07,z*.07)-.5)*.63+(noise(x*.31,z*.31)-.5)*.15);
      h+=peak*smooth(0,68,d)*(.84+.16*noise(x*.022,z*.022));
      if(weights[k]>0){
        const r=lane[k],y=grades[k]/weights[k]+.03*(high-.5);
        const ramp=smooth(0,16,x)*(1-smooth(7,18,abs(z-32)));
        h=mix(y,h,smooth(5,25.8-11*ramp,r));
      }
    }
    ground[k]=max(-14,h);
  }
  for(const [i,c] of outposts.entries()){
    const radius=i<3?9.5:13.9;
    for(let z=floor(c.z/2)*2-34;z<=c.z+34;z+=2)for(let x=floor(c.x/2)*2-34;x<=c.x+34;x+=2){
      const k=baseIndex(x,z),ds=len(x-c.x,z-c.z);
      pad[k]=min(pad[k],ds);
      const blend=min(1-smooth(radius,radius+(i<3?10:19),ds),smooth(3,5,lane[k]));
      ground[k]=mix(ground[k],c.y,blend);
    }
  }
  for(const c of zones){
    const rx=c.w/2,rz=c.d/2;
    const coast=c.type==='port'||c.type==='resort';
    for(let z=floor((c.z-rz)/2)*2-34;z<=c.z+rz+34;z+=2){
      for(let x=floor((c.x-rx)/2)*2-34;x<=c.x+rx+34;x+=2){
        const k=baseIndex(x,z),dx=abs(x-c.x)-rx,dz=abs(z-c.z)-rz;
        const d=len(max(0,dx),max(0,dz));
        pad[k]=min(pad[k],d*.87);
        const blend=smooth(2.9,coast&&z>c.z+rz?15:34,d);
        ground[k]=mix(c.y,ground[k],blend);
      }
    }
  }
  // Lightly filter terrain outside roads and level building foundations.
  for(let pass=0;pass<2;pass++){
    const copy=ground.slice();
    for(let k=N+1;k<N*N-N-1;k++){
      if(copy[k]<1.8||lane[k]<4||pad[k]<13.5)continue;
      ground[k]=.5*copy[k]+.125*(copy[k-1]+copy[k+1]+copy[k-N]+copy[k+N]);
    }
  }
}
shape();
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
  scene.fog=new THREE.FogExp2(0xa9d3df,.00372);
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
        // Wrap derivatives at the longitude seam to preserve the same mip level.
        vec2 sx=dFdx(uv),sy=dFdy(uv);
        sx.x-=floor(sx.x+.5);sy.x-=floor(sy.x+.5);
        vec3 src=textureGrad(sky,uv,sx,sy).rgb;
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
    const p=camera.position;
    scene.fog.density=mix(.00372,.00117,smooth(3,79,p.y-max(0,heightAt(p.x,p.z))));
    if(camera.position.distanceToSquared(prevTarget)>25){
      prevTarget.copy(camera.position);
      moveSun();
    }
  };
}

// Fixed sunlight and contact shading for distant details, including low preset.
function ambientGrid(quality){
  const n=quality==='low'?1536:2560, k=n/W;
  const data=new Uint8Array(n*n).fill(255);
  const texture=new THREE.DataTexture(data,n,n,THREE.RedFormat);
  texture.minFilter=texture.magFilter=THREE.LinearFilter;
  texture.needsUpdate=true;
  return {
    texture,bake:quality==='low',
    darken(x,z,r,f){
      const cx=(x-X)*k-.5,cy=(z-Z)*k-.5,a=r*k;
      for(let j=max(0,floor(cy-a));j<=min(n-1,cy+a);j++){
        for(let i=max(0,floor(cx-a));i<=min(n-1,cx+a);i++){
          const v=1-((i-cx)**2+(j-cy)**2)/(a*a);
          if(v>0) data[j*n+i]=max(33,data[j*n+i]*(1-f*v*v));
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

// 4 x 4 decimation with a fan at any boundary that meets the 1 m mesh.
// The outer edge remains full resolution so neighbouring tiles can switch
// detail independently without cracks. Deep water uses the same reduction.
function coarse(n,sample,water=false){
  const side=n/4,w=n+1;
  const out=[],status=new Uint8Array(side*side);
  for(let z=0;z<n;z+=4)for(let x=0;x<n;x+=4){
    let lo=1e5,hi=-1e5;
    for(let j=0;j<=4;j++)for(let i=0;i<=4;i++){
      const y=sample((z+j)*w+x+i);
      lo=min(lo,y);hi=max(hi,y);
    }
    status[(z*side+x)/4]=hi<-.75?0:lo<1.15?2:1;
  }
  for(let z=0;z<n;z+=4)for(let x=0;x<n;x+=4){
    const key=(z*side+x)/4,level=status[key];
    if(!level)continue;
    const a=z*w+x,b=a+4*w,c=b+4,d=a+4,m=a+2*w+2;
    if(level===2){
      for(let j=0;j<4;j++)for(let i=0;i<4;i++){
        const t=a+j*w+i;
        out.push(t,t+w,t+1,t+w,t+w+1,t+1);
      }
      continue;
    }
    const l=x===0?!water:status[key-1]===2,r=x===n-4?!water:status[key+1]===2;
    const u=z===0?!water:status[key-side]===2,v=z===n-4?!water:status[key+side]===2;
    if(!l&&!r&&!u&&!v){out.push(a,b,d,b,c,d);continue}
    const edge=(start,end,delta,dense)=>{
      if(!dense){out.push(start,end,m);return}
      for(let i=start;i!==end;i+=delta)out.push(i,i+delta,m);
    };
    edge(a,b,w,l);edge(b,c,1,v);edge(c,d,-w,r);edge(d,a,-1,u);
  }
  return out;
}

function terrain(scene,maps,ao,quality){
  const mat=new THREE.MeshStandardMaterial({...maps.sand,roughness:.93,normalScale:new THREE.Vector2(.96,.96)});
  // The road network and biome tint stay in world space even when a distant
  // tile drops to the coarse mesh. Sample the lane centreline in metres.
  const mask=new Uint8Array(4*N*N);
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){
    const k=j*N+i,x=i*2+X,z=j*2+Z;
    mask[4*k]=min(255,lane[k]*30);
    mask[4*k+1]=min(255,pad[k]*14);
    mask[4*k+2]=clamp(.56*noise(x*.009+7,z*.009+8)+.25*noise(x*.029,z*.029)+.19*noise(x*.069,z*.069))*255;
    mask[4*k+3]=smooth(1.1,2.5,ground[k]+(noise(x*.16,z*.16)-.46)*.73)*255;
  }
  const chart=new THREE.DataTexture(mask,N,N,THREE.RGBAFormat);
  chart.minFilter=chart.magFilter=THREE.LinearFilter;chart.needsUpdate=true;
  mat.addEventListener('dispose',()=>chart.dispose());
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{chart:{value:chart},grassMap:{value:maps.grass.map},grassNorm:{value:maps.grass.normalMap},rockMap:{value:maps.stone.map},aoShade:{value:ao.texture}});
    shader.vertexShader='attribute vec4 cover; varying vec4 ground;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n ground=cover;');
    shader.fragmentShader='varying vec4 ground; uniform sampler2D chart, grassMap, grassNorm, aoShade, rockMap;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      vec3 grass=texture2D(grassMap,vMapUv*1.25).rgb;
      vec3 sand=texture2D(map,vMapUv).rgb;
      float variation=clamp((grass.g-.16)*2.7,-.24,.31);
      float wet=smoothstep(.045,.48,ground.y);
      vec2 st=vec2(vMapUv.x,-vMapUv.y)/.275;
      vec4 zone=texture2D(chart,(st+vec2(1057.))/2114.);
      float shade=texture2D(aoShade,(st+vec2(1056.))/2112.).r;
      float road=zone.r*8.5;
      float yard=smoothstep(5.55,10.65,zone.g*18.21+variation);
      float plant=min(zone.a,yard)*smoothstep(2.29,4.07,road+variation);
      float s=smoothstep(.02,.85,plant+variation);
      float farBlend=smoothstep(22.,110.,length(st-cameraPosition.xz));
      vec3 grit=texture2D(map,vMapUv*.21).rgb;
      vec3 granular=texture2D(grassMap,vMapUv*1.63+vec2(1.2,.16)).rgb;
      float track=smoothstep(.25,.75,ground.z+grit.g-.21);
      sand*=vec3(3.34,3.35,3.22)*mix(.39,1.,wet);
      sand*=mix(vec3(1.),vec3(.48,.4,.35),ground.z);
      sand*=mix(1.,.53+granular.g*3.6,track*.82);
      float meadow=1.-smoothstep(.23,.70,zone.b);
      sand*=mix(vec3(1.),vec3(1.2,1.1,.91),farBlend);
      grass*=mix(vec3(.103,.385,.21),vec3(.395,.70,.35),meadow);
      grass*=1.-.21*farBlend;
      sand*=1.-.15*farBlend;
      float clump=texture2D(grassMap,st*.018+zone.b*.23).g;
      grass*=.79+1.76*clump;
      float rut=1.-smoothstep(.13,.38,abs(road-1.01+.12*(grit.g-.13)));
      float edge=smoothstep(2.42,3.72,road);
      float median=1.-smoothstep(.19,.95,road);
      sand*=1.-.37*rut+.06*median;
      vec3 surface=mix(sand,grass,max(s,.24*median*track));
      float cliff=1.-smoothstep(.65,.89,dot(normalize(vNormal),viewMatrix[1].xyz)+grit.g*.28);
      vec3 stone=texture2D(rockMap,st*.174+vec2(.09,.19)*ground.y).rgb;
      surface=mix(surface,stone*vec3(2.07,2.04,1.5),cliff*edge);
      surface*=1.+.11*sin(st.y*.017+zone.b)*cos(st.x*.023+2.*zone.b);
      diffuseColor.rgb*=surface*pow(shade,mix(1.12,.32,smoothstep(75.,275.,length(st-cameraPosition.xz))))*(.63+grit.g*2.78);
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
  // Shared material, independent frustum culling. Normals outside each tile
  // sample the adjacent tile so there are no visible shading boundaries.
  const size=96,steps=size/2,tiles=[];
  function occupied(ax,az){
    for(let z=az;z<=az+size;z+=2){
      const start=baseIndex(ax,z);
      for(let k=start;k<=start+steps;k++)if(ground[k]>-.91)return true;
    }
    return false;
  }
  for(let az=Z;az<Z+W;az+=size)for(let ax=X;ax<X+W;ax+=size){
    if(!occupied(ax,az))continue;
    const geo=new THREE.PlaneGeometry(size,size,steps,steps);
    const p=geo.attributes.position, norm=geo.attributes.normal;
    const splat=new Float32Array(p.count*4);
    let visible=false;
    for(let i=0;i<p.count;i++){
      const x=ax+2*(i%(steps+1)),z=az+2*floor(i/(steps+1)),k=baseIndex(x,z);
      const h=ground[k],dx=(ground[k-1]||0)-(ground[k+1]||0),dz=(ground[k-N]||0)-(ground[k+N]||0);
      p.setXYZ(i,x,h,z);
      if(h>-.91)visible=true;
      const f=1/sqrt(dx*dx+dz*dz+16);
      norm.setXYZ(i,dx*f,4*f,dz*f);
      geo.attributes.uv.setXY(i,x*.275,-z*.275);
      const detail=noise(x*.32,z*.32);
      const plant=smooth(1.17,2.34,h+(detail-.43)*1.05);
      const trail=1-smooth(2.35,3.88,lane[k]+(detail-.6)*1.24);
      const yard=1-smooth(5.3,10,pad[k]+(detail-.5)*2);
      splat[i*4]=plant*(1-max(trail,yard*.97));
      splat[i*4+1]=h;
      splat[i*4+2]=smooth(1.62,3.35,h)*(1-.17*detail);
      splat[i*4+3]=min(6,lane[k]);
    }
    if(!visible){geo.dispose();continue}
    geo.setAttribute('cover',new THREE.BufferAttribute(splat,4));
    trimGrid(geo,i=>p.getY(i)>-.74);
    const first=geo.index.array;
    const second=coarse(steps,i=>p.getY(i));
    const all=new Uint16Array(first.length+second.length);
    all.set(first);all.set(second,first.length);
    geo.setIndex(new THREE.BufferAttribute(all,1));
    const land=new THREE.Mesh(geo,mat);
    tiles.push({ax,az,geo,land,full:first.length,reduced:second.length});
    land.receiveShadow=true;
    scene.add(land);
  }
  return camera=>{
    const {x,z}=camera.position;
    const altitude=camera.position.y-max(0,heightAt(x,z))
    const radius=(quality==='low'?42:quality==='high'?86:65)*(1-smooth(38,150,altitude))
    const far=mix(547,1420,smooth(3,79,altitude))
    for(const {ax,az,geo,land,full,reduced} of tiles){
      const dx=max(ax-x,x-ax-size,0),dz=max(az-z,z-az-size,0);
      land.visible=dx*dx+dz*dz<far*far;
      if(dx*dx+dz*dz>radius*radius)geo.setDrawRange(full,reduced);
      else geo.setDrawRange(0,full);
    }
  };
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
  const n=quality==='low'?460:quality==='high'?712:560;
  const geo=new THREE.PlaneGeometry(W+96,W+96,n,n).rotateX(-PI/2);
  const p=geo.attributes.position;
  const depth=[];
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i);
    const px=x+Math.sign(x)*max(0,abs(x)-1040)**2*.62;
    const pz=z+Math.sign(z)*max(0,abs(z)-1040)**2*.62;
    p.setXYZ(i,px,0,pz);
    depth.push(-heightAt(px,pz));
  }
  geo.setAttribute('shelf',new THREE.Float32BufferAttribute(depth,1));
  geo.setIndex(coarse(n,i=>depth[i],true));
  const water=new THREE.Mesh(geo,new THREE.ShaderMaterial({
    uniforms:{air:{value:1},t:clock,waves:{value:wavesTexture()},sunDir:{value:sunlight},aoShade:{value:ao.texture},skyTex:{value:maps.lighting}},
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
      uniform float air; uniform float t; uniform vec3 sunDir;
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
        float farWater=smoothstep(105.,680.,distanceToEye);
        bend*=1.-farWater*.95;
        vec3 normal=normalize(vec3(bend.x,1.,bend.y));
        float f=pow(clamp(1.-dot(normal,view),0.,1.),4.35);
        float h=max(.0,depth+.25*(c.z-.5)+.078*(a.z-.5));
        vec3 color=mix(vec3(.43,.58,.33),vec3(.004,.64,.55),smoothstep(-.10,.65,h));
        color=mix(color,vec3(.001,.284,.39),smoothstep(.65,2.67,h));
        color=mix(color,vec3(.002,.033,.098),smoothstep(1.78,8.,h));
        float caustic=pow(max(.0,1.-abs(a.z+b.z-1.+.23*(cap.z-.5))),15.);
        color+=vec3(.16,.24,.19)*caustic*exp(-h*1.14)*nearby;
        color*=mix(.56+.47*c.z+.31*a.z,.85,farWater);
        color*=.87+.19*texture2D(waves,st*.0019).z;
        vec3 refl=reflect(-view,normal);
        float sun=max(dot(refl,sunDir),0.);
        vec3 sky=mix(vec3(.47,.82,.88),vec3(.028,.187,.52),smoothstep(.0,.6,refl.y));
        #if WATER_HIGH
          vec2 uv=vec2(atan(refl.z,refl.x)*.159154943+.736,asin(clamp(refl.y,-1.,1.))*.31830989+.5);
          sky=mix(sky,texture2D(skyTex,uv).rgb,.52);
          float head=max(max(headland(refl,vec2(83.,-130.),60.,30.),headland(refl,vec2(-155.,-43.),84.,54.)),headland(refl,vec2(-79.,-140.),95.,38.));
          head=max(head,headland(refl,vec2(-137.,98.),64.,40.));
          head=max(head,headland(refl,vec2(53.,149.),57.,32.));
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
        float shade=texture2D(aoShade,(st+vec2(1056.))/2112.).r;
        color*=mix(.29,1.,shade);
        color=mix(color,vec3(.4956,.6972,.7476),smoothstep(.10,1.1,distanceToEye*air));
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  geo.addEventListener('dispose',()=>{
    water.material.uniforms.waves.value.dispose();
    ao.texture.dispose();
    maps.grass.map.dispose();maps.grass.normalMap.dispose();
    maps.sky.dispose();
  });
  scene.add(water);
  return ()=>{water.material.uniforms.air.value=scene.fog.density*.62};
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
      vec3 worldVertex=(instanceMatrix*vec4(position,1.)).xyz;
      float wave=sin(swayClock*1.28 + worldVertex.x*.46 + .53*worldVertex.z);
      transformed.x+=wave*(${sway});
      transformed.y+=cos(swayClock+worldVertex.z)*(${sway})*.35;
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(.35,.38,.25);');
  };
  mat.customProgramCacheKey=()=>'fronds-'+kind;
  return mat;
}

// Geometry for reusable local prototypes and the outer island chain.
class Batch {
  xyz=[]; rgb=[]; uv=[]; indices=[];
  vertex(x,y,z,u,v,c,f=1){
    this.xyz.push(x,y,z); this.rgb.push(c.r*f,c.g*f,c.b*f); this.uv.push(u,v);
    return this.xyz.length/3-1;
  }
  quad(a,b,c,d){this.indices.push(a,b,c,c,d,a)}
  geometry(){
    if(!this.xyz.length)return;
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(this.xyz,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(this.rgb,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2));
    geo.setIndex(this.indices);
    geo.computeVertexNormals();
    return geo;
  }
  commit(scene,material,cast=true,receive=true){
    const mesh=new THREE.Mesh(this.geometry(),material);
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
function palm(trunks,crowns,rand,lean,steps){
  const x=0,y=0,z=0,h=8,dx=lean,dz=0;
  const r=.117+.011*h+.042*rand();
  const barkColor=new Color(0xbeb7a4);
  const rings=steps>2?12:3,sides=steps>2?9:5;
  for(let j=0;j<=rings;j++){
    const t=j/rings;
    const b=t*(1.68-.68*t);
    const radius=r*(1.12-.44*t+(j===0?.69:0)+(j===rings?.39:0)+.04*rand());
    for(let k=0;k<=sides;k++){
      const angle=TAU*k/sides;
      const p=trunks.vertex(x+dx*b+cos(angle)*radius,y+h*t-.21-(j?0:.74),z+dz*b+sin(angle)*radius,
        k/sides,t*h*.61,barkColor,.49+.48*smooth(0,.25,t));
      if(j&&k)trunks.quad(p-sides-2,p-1,p,p-sides-1);
    }
  }
  const cpX=x+dx,cpZ=z+dz,cpY=y+h-.21;
  const size=2.84+h*.142;
  const seed=rand()*TAU;
  const count=steps>2?18:11;
  for(let i=0;i<count;i++){
    const theta=seed+i*2.40+rand()*.38;
    const v=i/count;
    const color=i<3?new Color(0xeb9f57):new Color().setHSL(.19+rand()*.17,.23,.71+rand()*.18);
    const L=size*(.79+rand()*.32)*(.77+.28*sin(v*PI));
    const lift=L*(.19+v*1.07+rand()*.27);
    const drop=L*(1.12-.41*v+rand()*.12);
    frond(crowns,cpX,cpY+v*.51,cpZ,theta,L,lift,drop,size*(.19+rand()*.07),color,steps,(rand()-.5)*1.26);
  }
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
function scrub(leaves,rand,kind){
  const x=0,y=0,z=0,dir=TAU*rand(),size=1;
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

}
function grass(batch,rand,x,z,y,size,c){
  const r=rand()*TAU;
  for(let i=0;i<2;i++){
    const dx=cos(r+i*1.57)*size,dz=sin(r+i*1.57)*size;
    const yl=y,yr=y;
    const a=batch.vertex(x-dx,yl-.145,z-dz,0,0,c,.36);
    batch.vertex(x+dx,yr-.145,z+dz,1,0,c,.36);
    batch.vertex(x+dx,yr+size*.94,z+dz,1,1,c,1.21);
    batch.vertex(x-dx,yl+size*.94,z-dz,0,1,c,1.21);
    batch.quad(a,a+1,a+2,a+3);
  }
}
function stone(batch,base,rand,x,y,z,r,rise){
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

}

// Branching rainforest crowns in two levels of detail.
function rainforest(trunks,sprays,rand,low){
  const x=0,y=0,z=0,size=9;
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
  const base=new Vec(x,y-1.7,z),fork=base.clone().add(new Vec(rand()-.5,size*.48+1.04,rand()-.5));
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

}
// Prototype geometry stays resident. Only nearby instances are submitted, in
// shared batches per species. A second mesh uses the same tree transforms at
// long range. Drawing distance never affects collision or spawn selection.
function flora(scene,maps,ao,clock,quality){
  const low=quality==='low', high=quality==='high';
  const bark=new THREE.MeshStandardMaterial({...maps.bark,vertexColors:true,roughness:.94});
  const rock=new THREE.MeshStandardMaterial({...maps.stone,vertexColors:true,roughness:.88});
  const fronds=foliageMaterial(0,clock),leaves=foliageMaterial(1,clock);
  const blades=foliageMaterial(2,clock),sprig=foliageMaterial(3,clock);
  maps.canopy=sprig.map;
  const base=new THREE.IcosahedronGeometry(1,low?1:high?3:2), pebble=new THREE.IcosahedronGeometry(1,0);
  const species=[],cells=new Map(),colliders=[],spaces=new Map();
  function kind(radius,near,make,shadows=true){
    const k={count:0,r2:radius**2,near2:near**2,make,shadows};
    species.push(k);
    return k;
  }
  // Distant crowns retain the actual tree position and lean even at
  // helicopter altitude. The slanted cards present a canopy from above.
  const skyline=kind(960,0,()=>{
    const b=new Batch(),tint=new Color(.64,.92,.68);
    const trunk=new Batch();
    const barkTint=new Color(.53,.48,.45)
    for(let i=0;i<5;i++){
      const a=i*2.4,dx=cos(a)*3.1,dz=sin(a)*3.1;
      const top=i%2===0?7.47:8.99;
      const k=b.vertex(-dz,3.27,dx,0,0,tint,.42);
      b.vertex(dz,3.1,-dx,1,0,tint,.44);
      b.vertex(dz+dx,top,-dx+dz,1,1,tint,1.12);
      b.vertex(-dz+dx,top+.29,dx+dz,0,1,tint,1.20);
      b.quad(k,k+1,k+2,k+3);
      if(i<3){
        const t=i*TAU/3;
        const n=trunk.vertex(.52*cos(t),-.34,.52*sin(t),0,0,barkTint,.9);
        trunk.vertex(.52*cos(t+TAU/3),-.34,.52*sin(t+TAU/3),1,0,barkTint,.9);
        trunk.vertex(.13*cos(t+TAU/3),6.4,.13*sin(t+TAU/3),1,1,barkTint,.9);
        trunk.vertex(.13*cos(t),6.4,.13*sin(t),0,1,barkTint,.9);
        trunk.quad(n+3,n+2,n+1,n);
      }
    }
    return [[b,sprig],[trunk,bark]];
  },false);
  const palms=[1.13,2.67].map((lean,j)=>kind(222,high?48:low?28:41,far=>{
    const trunk=new Batch(),top=new Batch();
    palm(trunk,top,random(1223+j),lean,far?2:low?4:7);
    return [[trunk,bark],[top,fronds]];
  }));
  const jungle=[612,319].map(seed=>kind(243,high?52:low?24:41,far=>{
    const trunk=new Batch(),top=new Batch();
    rainforest(trunk,top,random(seed),far);
    return [[trunk,bark],[top,sprig]];
  }));
  const grove=[1.13,2.67].map((lean,j)=>kind(960,0,()=>{
    const trunk=new Batch(),crown=new Batch(),wood=new Color(.83,.74,.69),leafTint=new Color(.53,.88,.67);
    for(let i=0;i<3;i++){
      const a=i*TAU/3,h=a+TAU/3;
      const n=trunk.vertex(.34*cos(a),-.45,.34*sin(a),0,0,wood,.9);
      trunk.vertex(.34*cos(h),-.45,.34*sin(h),1,0,wood,.9);
      trunk.vertex(lean+.17*cos(h),8,.17*sin(h),1,1,wood,1.);
      trunk.vertex(lean+.17*cos(a),8,.17*sin(a),0,1,wood,1.);
      trunk.quad(n+3,n+2,n+1,n);
    }
    for(let i=0;i<9;i++){
      const a=i*2.4,dx=cos(a),dz=sin(a),rise=6.12+.28*i,l=3.9-.09*i;
      const p=crown.vertex(lean+dz*.71,8,-dx*.71,0,0,leafTint,.6);
      crown.vertex(lean-dz*.71,8,dx*.71,0,1,leafTint,.6);
      crown.vertex(lean+dx*l-dz*1.06,rise,dz*l+dx*1.06,1,1,leafTint,1.45);
      crown.vertex(lean+dx*l+dz*1.06,rise,dz*l-dx*1.06,1,0,leafTint,1.45);
      crown.quad(p,p+1,p+2,p+3);
    }
    return [[trunk,bark],[crown,fronds]];
  }));
  for(const [i,k] of palms.entries())k.horizon=grove[i];
  for(const k of jungle)k.horizon=skyline;
  const crags=[52,345,290].map(seed=>kind(260,high?37:22,far=>{
    const b=new Batch();
    stone(b,far?pebble:base,random(seed),0,0,0,1,1);
    return [[b,rock]];
  }));
  const shrubs=[.18,.44,.79,.99].map((id,j)=>kind(high?54:low?28:42,0,()=>{
    const b=new Batch();
    scrub(b,random(462+j),id);
    return [[b,leaves]];
  },high));
  const tuft=kind(high?33:low?17:26,0,()=>{
    const b=new Batch();
    grass(b,random(556),0,0,0,1,new Color(.93,1.19,.75));
    return [[b,blades]];
  },false);
  const shingle=kind(high?23:14,0,()=>{
    const b=new Batch();
    stone(b,pebble,random(635),0,0,0,1,.68);
    return [[b,rock]];
  },false);
  function place(kind,x,y,z,a,r,rise=r){
    const i=floor(x/27),j=floor(z/27),key=i*1024+j;
    if(!cells.has(key))cells.set(key,{x:i*27+13.5,z:j*27+13.5,list:[]});
    const cell=cells.get(key);
    cell.list.push({kind,x,y,z,cos:cos(a)*r,sin:sin(a)*r,rise});
    kind.count++;
  }
  // The beach landing doubles as a boat ramp. Retain spacing samples in
  // the generator even here so clearing the ramp cannot move other trees.
  function ramp(x,z,r){
    return x+r>0&&x-r<22&&abs(z-32)<6+r;
  }
  function register(x,y,z,r,h){
    if(!ramp(x,z,r))colliders.push({x,y,z,r,h});
    const key=floor(x/10)*1024+floor(z/10);
    if(!spaces.has(key))spaces.set(key,[]);
    spaces.get(key).push({x,z,r});
  }
  const clear=(x,z,r)=>{
    if(!empty(x,z,r))return false;
    const key=floor(x/10)*1024+floor(z/10);
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      const near=spaces.get(key+i*1024+j);
      if(!near)continue;
      for(const c of near)if((x-c.x)**2+(z-c.z)**2<(r+c.r+.8)**2)return false;
    }
    return true;
  };
  const rand=random(783);
  function tree(x,z,h,a,lean){
    const y=heightAt(x,z), j=lean/h>.236?1:0;
    const dx=cos(a)*h*(j?.334:.141), dz=sin(a)*h*(j?.334:.141);
    register(x+dx*.113,y-.15,z+dz*.113,h*.036,h);
    if(ramp(x+dx*.113,z+dz*.113,h*.036))return;
    place(palms[j],x,y,z,-a,h/8);
    ao.darken(x,z,h*.19,.81);
    ao.darken(x+dx,z+dz,h*.77,.19);
    if(ao.bake){
      for(let i=0;i<=28;i++){
        const t=i/28,b=t*(1.68-.68*t);
        ao.darken(x+dx*b-t*h*sunlight.x/sunlight.y,z+dz*b-t*h*sunlight.z/sunlight.y,.46,.38);
      }
      for(let i=0;i<14;i++){
        const dir=a+i*2.4;
        for(let j=0;j<6;j++){
          const offset=h*(.47+.12*cos(i))*j/5;
          const px=x+dx-h*sunlight.x/sunlight.y+cos(dir)*offset;
          const pz=z+dz-h*sunlight.z/sunlight.y+sin(dir)*offset;
          ao.darken(px,pz,.77,.29);
        }
      }
    }
  }
  function crag(x,z,r,k){
    const y=heightAt(x,z);
    const style=crags[floor(rand()*3)],angle=rand()*TAU;
    register(x,y-r*.4,z,r*.88,r*(k+.37));
    if(ramp(x,z,r*.88))return;
    place(style,x,y-.06,z,angle,r,r*k);
    ao.darken(x,z,r*1.67+.24,.85);
  }
  // Hero palms frame the view at the landing.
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
  for(let i=0;i<12750;i++){
    const x=rand()*W+X,z=rand()*W+Z;
    const y=heightAt(x,z),r=.46+rand()**2*(y>11?2.28:1.42);
    if(y<-.32||!clear(x,z,r)||len(x,z-26)<12)continue;
    if(y<.55&&rand()<.69)continue;
    crag(x,z,r,.50+rand()*(y>10?.70:.46));
  }
  for(let i=0;i<60100;i++){
    const x=rand()*W+X,z=rand()*W+Z;
    const y=heightAt(x,z);
    if(y<.61||!clear(x,z,1.38)||len(x,z-25)<12)continue;
    const lush=noise(x*.028,z*.028);
    const meadow=noise(x*.009+7,z*.009+8);
    if(y>3.5&&meadow<.43&&rand()<.87)continue;
    if(y<1.26&&rand()<.61||lush<.25&&rand()<.69)continue;
    const h=6.05+rand()*5.84;
    if(y>2.5&&rand()<.32+lush*.24){
      const size=h*(.8+rand()*.52);
      const style=jungle[floor(rand()*2)],angle=TAU*rand();
      register(x,y-.27,z,size*.039,size*.68);
      if(ramp(x,z,size*.039))continue;
      place(style,x,y,z,angle,size/9);
      ao.darken(x,z,size*.65,.33);
      ao.darken(x,z,size*.2,.83);
      if(ao.bake)ao.darken(x-size*.72,z+size*.77,size*.63,.65);
    }else tree(x,z,h,rand()*TAU,.59+rand()*2.49);
  }
  // Tree-lined avenues in the two beach towns.
  for(const {x,z,type} of zones){
    const avenue=(dz,offsets)=>{
      for(const dx of offsets)for(const side of [-1,1]){
        const a=(dx+dz)*side;
        tree(x+side*dx,z+dz,7.95+sin(a*3.77),a,.91);
      }
    };
    if(type==='village'){
      for(const dz of [-7.5,7.5])avenue(dz,[7,18,32,45]);
    }else if(type==='resort'){
      for(const dz of [9,17])avenue(dz,[9,19,32,45,58]);
      avenue(-7,[12,25,35,50]);
    }
  }
  const patch=(x,z,r)=>{
    place(shrubs[floor(rand()*4)],x,heightAt(x,z)-.04,z,TAU*rand(),r);
    ao.darken(x,z,r*1.46,.58);
  };
  for(const [x,z,r] of [[-4.52,28.94,1.26],[-4.55,27,.93],[-5.39,25.57,1.5],[-3.62,26.46,.81],
    [-4.04,31,.65],[5.2,21.4,.79],[4.6,22.19,.68],[3.57,20,.51],[1.56,1.45,.91]])patch(x,z,r);
  for(const b of colliders)if(b.r>.75&&b.y>1.2){
    for(let j=0;j<3;j++){
      const a=.37+j*2.09;
      patch(b.x+cos(a)*b.r,b.z+sin(a)*b.r,.68+.53*rand());
    }
  }
  for(let i=0;i<(low?48000:high?114000:83000);i++){
    const x=rand()*W+X,z=rand()*W+Z,y=heightAt(x,z);
    if(y<1.46||!empty(x,z,-1.05))continue;
    if(y>3.5&&noise(x*.009+7,z*.009+8)<.43&&rand()<.91)continue;
    patch(x,z,(.38+rand()**2*.97)*smooth(.67,2.14,y));
  }
  // Shrub belts at the forest edge, in small clusters around the beach palms.
  for(const c of colliders)if(c.r<.5&&c.y>.68&&rand()<.58){
    for(let j=0;j<(low?1:3);j++){
      const dir=j*2.27+rand()*.76;
      const x=c.x+cos(dir)*(.52+rand()),z=c.z+sin(dir)*(.52+rand());
      if(empty(x,z,-.3))patch(x,z,.58+rand()*.7);
    }
  }
  for(const [x,z,r] of [[-5.3,29.6,1.4],[-6.4,27,1.15],[-5.65,26,1.5],[-6.32,21.4,1.6],
    [-5.61,22.6,1.12],[-7.83,24.91,1.24],[4.53,22.55,.86],[5.64,20.48,.94],[4.09,18.52,.65],
    [-5.05,20.33,.84],[-4.63,23.57,.82],[-5.73,24.3,.84],[-6.46,23.6,1.19],
    [-8.69,22,1.27],[-8,20.2,.94],[-9,21.37,1.38],[-9.81,20.39,1.23]])patch(x,z,r);
  // Populate the small visible disk of ground detail on demand. Seeds are
  // tied to 27 m cells; revisiting the same beach always restores its grass.
  tuft.count=high?6200:low?1250:3200;
  shingle.count=1080;
  skyline.count=jungle.reduce((n,k)=>n+k.count,0);
  for(const [i,k] of palms.entries())grove[i].count=k.count;
  const details=new Map();
  function undergrowth(x,z){
    const i0=floor(x/27),j0=floor(z/27);
    for(const [key,c] of details)if(abs(c.i-i0)>3||abs(c.j-j0)>3)details.delete(key);
    for(let j=j0-2;j<=j0+2;j++)for(let i=i0-2;i<=i0+2;i++){
      const key=i*1024+j;if(details.has(key))continue;
      const rand=random((i*7769369)^(j*5389673)^46123);
      const c={i,j,x:i*27+13.5,z:j*27+13.5,list:[]};
      details.set(key,c);
      const count=low?180:high?596:428;
      for(let k=-66;k<count;k++){
        const px=(i+rand())*27,pz=(j+rand())*27,y=heightAt(px,pz);
        if(y<0)continue;
        const blade=k>=0;
        if(blade?(y<1.32||!empty(px,pz,-.74)||noise(px*.27,pz*.27)<.2):
          (y>2.54&&sample(lane,px,pz)>3.75))continue;
        const r=blade?(.37+rand()*.63)*smooth(.42,2.18,y):.027+rand()**3*(y>2.54?.067:.134);
        const a=rand()*TAU;
        c.list.push({kind:blade?tuft:shingle,x:px,y:y-(blade?.07:0),z:pz,cos:cos(a)*r,sin:sin(a)*r,rise:r});
      }
    }
  }
  function pool(k,far){
    const meshes=k.make(far).map(([batch,mat])=>{
      const mesh=new THREE.InstancedMesh(batch.geometry(),mat,Math.min(k.count,k===skyline?12500:7500));
      mesh.frustumCulled=false;
      mesh.geometry.addEventListener('dispose',()=>mesh.dispose());
      mesh.castShadow=!low&&!far&&k.shadows;
      mesh.receiveShadow=!far;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.visible=false;
      scene.add(mesh);
      return mesh;
    });
    const matrix=meshes[0].instanceMatrix;
    for(const m of meshes)m.instanceMatrix=matrix;
    return {count:0,meshes,matrix};
  }
  const pools=[];
  for(const k of species)if(k.count){
    k.main=pool(k,false);
    pools.push(k.main);
    if(k.near2){k.far=pool(k,true);pools.push(k.far)}
  }
  base.dispose();pebble.dispose();
  const centre=new Vec(1e4,0,0), forward=new Vec(), dir=new Vec(), proj=new THREE.Matrix4(), f=new THREE.Frustum();
  const sphere=new THREE.Sphere();
  let angle=0;
  return {colliders,update(camera){
    camera.getWorldDirection(dir);
    if(centre.distanceToSquared(camera.position)<1.96&&dir.dot(forward)>.996&&camera.fov<=angle+1)return;
    centre.copy(camera.position);forward.copy(dir);angle=camera.fov;
    f.setFromProjectionMatrix(proj.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    for(const b of pools)b.count=0;
    const altitude=centre.y-max(heightAt(centre.x,centre.z),0);
    const aerial=smooth(3,79,altitude),view=mix(423,940,aerial);
    if(altitude<29)undergrowth(centre.x,centre.z);
    for(const set of [cells,details])for(const cell of set.values()){
      const d2=(cell.x-centre.x)**2+(cell.z-centre.z)**2;
      if(d2>(view+21)**2||set===details&&altitude>=29)continue;
      sphere.center.set(cell.x,heightAt(cell.x,cell.z)+4,cell.z);
      sphere.radius=38+sqrt(d2)*.16;
      if(d2>64*64&&!f.intersectsSphere(sphere))continue;
      for(const t of cell.list){
        const k=t.kind,dd=(t.x-centre.x)**2+(t.z-centre.z)**2;
        const distant=k.horizon&&(dd>k.r2||dd+altitude**2>219**2);
        if(distant?dd>view*view:dd>k.r2)continue;
        if(!k.horizon&&altitude>72&&k.r2<260*260)continue;
        if(dd>44*44){
          sphere.center.set(t.x,t.y+5,t.z);
          sphere.radius=13+sqrt(dd)*.13;
          if(!f.intersectsSphere(sphere))continue;
        }
        const b=distant?k.horizon.main:k.far&&dd+altitude**2>k.near2?k.far:k.main;
        if(b.count>=b.matrix.count)continue;
        const a=b.matrix.array,n=16*b.count++;
        a[n]=a[n+10]=t.cos;a[n+2]=-t.sin;a[n+8]=t.sin;a[n+5]=t.rise;
        a[n+12]=t.x;a[n+13]=t.y;a[n+14]=t.z;
        if(k===tuft){
          const dx=heightAt(t.x+.5,t.z)-heightAt(t.x-.5,t.z);
          const dz=heightAt(t.x,t.z+.5)-heightAt(t.x,t.z-.5);
          a[n+1]=dx*t.cos-dz*t.sin;a[n+9]=dx*t.sin+dz*t.cos;
        }
      }
    }
    for(const {meshes,count,matrix} of pools){
      for(const m of meshes){m.count=count;m.visible=!!count}
      if(count){
        matrix.clearUpdateRanges();
        matrix.addUpdateRange(0,count*16);
        matrix.needsUpdate=true;
      }
    }
  }};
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
  const forest=flora(scene,maps,ao,clock,quality);
  const landscape=terrain(scene,maps,ao,quality);
  const tide=ocean(scene,clock,maps,ao,quality);
  const birds=seabirds(scene);
  return {colliders:forest.colliders,update(dt,time,camera){
    forest.update(camera);
    landscape(camera);
    clock.value=time;
    birds(time);
    light(camera);tide();
  }};
}
