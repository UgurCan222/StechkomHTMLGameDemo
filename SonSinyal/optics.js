import * as T from 'three'

// Reserve the near 44% of the depth buffer for the view model. Its actual
// lighting, fog, normals and surface positions stay in the scene's coordinates.
export function viewDepth(root){
  root.traverse(o=>{
    if(!o.material)return
    o.castShadow=false
    for(const mat of [o.material].flat()){
      if(mat.userData.weaponRange||mat.isShaderMaterial)continue
      mat.userData.weaponRange=true
      const old=mat.onBeforeCompile, key=mat.customProgramCacheKey()
      mat.customProgramCacheKey=()=>key+'_weapon'
      mat.onBeforeCompile=function(shader,r){
        old.call(this,shader,r)
        shader.vertexShader=shader.vertexShader.replace(/}\s*$/, 'gl_Position.z=.44*(gl_Position.z+gl_Position.w)-gl_Position.w;\n}')
      }
      mat.needsUpdate=true
    }
  })
}
const vertexShader=`
varying vec2 v;
void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`
const blurShader=`
uniform sampler2D src;
uniform vec2 stepUV;
uniform bool extract;
varying vec2 v;
void main(){
  vec3 c=vec3(0.);
  for(int i=-4;i<=4;i++){
    float s=float(i);
    vec3 col=texture2D(src, v+s*stepUV).rgb;
    if(extract){
      float l=dot(col,vec3(.2126,.7152,.0722));
      col*=smoothstep(.66,2.75,l);
    }
    c+=min(col,vec3(7.))*exp(-s*s*.125);
  }
  gl_FragColor=vec4(c*.20416,1.);
}`
const compose=`
varying vec2 v;
uniform sampler2D src,glow,zTex;
uniform vec2 pixel,proj;
uniform float shock;
float readZ(vec2 uv){
  float d=texture2D(zTex,uv).x;
  if(d<.445)d/=.44;
  return .035/max(.000054,1.-d*(1.-.035/650.));
}
vec3 view(vec2 uv){
  return vec3((uv*2.-1.)*proj,1.)*readZ(uv);
}
vec3 shorter(vec3 a,vec3 b){return dot(a,a)<dot(b,b)?a:b;}
float occlusion(vec3 p){
  vec3 dx=shorter(view(v+vec2(pixel.x,0.))-p,p-view(v-vec2(pixel.x,0.)));
  vec3 dy=shorter(view(v+vec2(0.,pixel.y))-p,p-view(v-vec2(0.,pixel.y)));
  vec3 n=-normalize(cross(dx,dy)+vec3(0.,0.,1e-11));
  float ao=0.,r=clamp(p.z*.085,.014,.92);
  float phi=6.283185*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  vec2 ray=vec2(cos(phi),sin(phi));
  for(int j=0;j<12;j++){
    float t=(float(j)+.65)/12.;
    vec2 sampleUV=v+(ray*max(1.35*pixel.y,r*.46*t/p.z)/proj);
    vec3 delta=view(sampleUV)-p;
    float len=length(delta)+1e-5;
    ao+=max(0.,dot(n,delta)/len-.1)*max(0.,1.-len/r);
    ray=mat2(-.7374,.6755,-.6755,-.7374)*ray;
  }
  return 1.-min(.49,ao*.131)*(1.-smoothstep(13.,34.,p.z));
}
void main(){
  vec3 point=view(v);
  vec3 c=texture2D(src,v).rgb;
  if(point.z<34.)c*=occlusion(point);
  c+=texture2D(glow,v).rgb*.096;
  vec2 q=v*2.-1.;
  c*=1.-.092*dot(q,q);
  c+=vec3(1.5,1.01,.5)*shock;
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  float l=dot(gl_FragColor.rgb,vec3(.2126,.7152,.0722));
  gl_FragColor.rgb=mix(vec3(l),gl_FragColor.rgb,.955);
  gl_FragColor.rgb*=mix(vec3(.964,1.012,1.042),vec3(1.025,1.006,.963),smoothstep(.1,.74,l));
  #include <colorspace_fragment>
}`
export function optics(renderer){
  if(!renderer.extensions.has('EXT_color_buffer_float'))return null
  const gl=renderer.getContext()
  const samples=Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER,gl.RGBA16F,gl.SAMPLES)||[])
  const rt=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,samples:samples.includes(4)?4:0,depthTexture:new T.DepthTexture(1,1)})
  const small=()=>new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false})
  const a=small(),b=small(),quad=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1)
  const mat=(fragmentShader,u,toneMapped=false)=>new T.ShaderMaterial({vertexShader,fragmentShader,uniforms:u,toneMapped,depthTest:false,depthWrite:false})
  const blur=mat(blurShader,{src:{value:rt.texture},stepUV:{value:new T.Vector2()},extract:{value:true}})
  const grade=mat(compose,{src:{value:rt.texture},glow:{value:b.texture},zTex:{value:rt.depthTexture},pixel:{value:new T.Vector2()},proj:{value:new T.Vector2()},shock:{value:0}},true)
  const rect=new T.Mesh(new T.PlaneGeometry(2,2),blur)
  rect.frustumCulled=false;quad.add(rect)
  function pass(target,source,x,y,extract){
    rect.material=blur
    blur.uniforms.src.value=source.texture
    blur.uniforms.stepUV.value.set(x,y)
    blur.uniforms.extract.value=extract
    renderer.setRenderTarget(target)
    renderer.render(quad,camera)
  }
  function render(world,eye,flash){
    const {width:w,height:h}=renderer.domElement
    if(rt.width!==w||rt.height!==h){
      rt.setSize(w,h)
      const W=Math.max(1,w>>2),H=Math.max(1,h>>2)
      a.setSize(W,H);b.setSize(W,H);grade.uniforms.pixel.value.set(1/w,1/h)
    }
    grade.uniforms.proj.value.set(1/eye.projectionMatrix.elements[0],1/eye.projectionMatrix.elements[5])
    grade.uniforms.shock.value=flash
    renderer.setRenderTarget(rt);renderer.render(world,eye)
    pass(a,rt,1.4/a.width,0,true);pass(b,a,0,1.4/a.height,false)
    rect.material=grade;renderer.setRenderTarget(null);renderer.render(quad,camera)
  }
  return {render,dispose(){for(const obj of [a,b,rt,rect.geometry,grade,blur])obj.dispose()}}
}