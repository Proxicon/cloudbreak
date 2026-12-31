import * as T from 'three'
import {radii,rangeBearing} from './globe'
import {unit,ray,geo,sector,regions,gridHeight,domeRadius} from './aegis'
import {machine} from './aegis-model'
import {sound} from './audio'

const v3=(...args)=>new T.Vector3(...args)
const up=v3(0,1,0)
const glsl=`
varying vec3 facing;
varying vec3 normalAt;
varying vec2 chart;
uniform float phase;
uniform float front;
uniform float gain;
uniform vec3 tint;
void main(){
  vec2 pitch=vec2(1.,1.73205);
  vec2 h=chart/pitch;
  vec2 a=(fract(h)-.5)*pitch,b=(fract(h+.5)-.5)*pitch;
  vec2 q=abs(dot(a,a)<dot(b,b)?a:b);
  float edge=max(dot(q,vec2(.5,.866025)),q.x);
  float cell=smoothstep(.476,.501,edge)*(1.-smoothstep(.15,.65,length(fwidth(h))));
  float rim=pow(1.-abs(dot(normalize(facing),normalize(normalAt))),3.);
  float flow=sin(chart.y*.65-phase+sin(chart.x*.23+phase*.38)*1.5);
  float streak=pow(max(0.,flow),24.);
  float wave=1.-smoothstep(0.,.045,abs(chart.y/120.-front));
  float power=.047+.63*rim+.084*cell+.054*streak+.5*wave;
  gl_FragColor=vec4(mix(tint,vec3(.78,.98,1.),rim*.58+cell*.14),min(.94,power*gain));
  #include <colorspace_fragment>
}`
function film(field,low){
  const color=new T.Color(field.color).lerp(new T.Color(0x78dfff),.29)
  const m=new T.ShaderMaterial({uniforms:{tint:{value:color},front:{value:2},phase:{value:0},gain:{value:1}},
    vertexShader:`varying vec3 facing; varying vec3 normalAt; varying vec2 chart;
    void main(){
      vec4 eye=modelViewMatrix*vec4(position,1.);
      facing=-eye.xyz;normalAt=normalMatrix*normal;chart=uv;
      gl_Position=projectionMatrix*eye;
    }`,fragmentShader:glsl,depthWrite:false,transparent:true,side:T.DoubleSide})
  m.userData.surface=38;m.color=color;m.forceSinglePass=true
  const positions=[],uv=[],indices=[],id=field.planet,R=radii[id]
  function patch(n,k,at,width,height,offset=0){
    for(let j=0;j<=k;j++)for(let i=0;i<=n;i++){
      const u=i/n,v=j/k,p=at(u,v),h=positions.length/3
      positions.push(...(id===7?[p.x,-p.y,p.z]:[p.x,p.z,p.y]))
      uv.push(u*width,v*height+offset)
      if(i&&j)indices.push(h-n-2,h-n-1,h,h-n-2,h,h-1)
    }
  }
  if(field.mask){
    const n=low?32:64
    for(let i=0;i<6;i++)if(field.mask&1<<i){
      const dir=(u,v)=>v3(...ray(i,2*u-1,2*v-1)).normalize()
      patch(n,n,(u,v)=>dir(u,v).multiplyScalar(R+gridHeight),120,120)
      for(let j=0;j<4;j++){
        const border=(u,d)=>j<2?dir(u,j?1+d:-d):dir(j===2?-d:1+d,u)
        const adjacent=sector(geo(border(.5,.01).toArray(),id),id)
        if(field.mask&1<<adjacent)continue
        patch(n,1,(u,v)=>border(u,0).multiplyScalar(R-900+v*(gridHeight+900)),120,12)
      }
    }
  }else{
    const normal=v3(...unit(field,id)),east=v3().crossVectors(up,normal).normalize(),south=v3().crossVectors(normal,east)
    const direction=(u,a)=>normal.clone().multiplyScalar(Math.cos(a))
      .addScaledVector(east,Math.sin(a)*Math.cos(u*Math.PI*2))
      .addScaledVector(south,Math.sin(a)*Math.sin(u*Math.PI*2))
    const n=low?80:160
    patch(n,low?16:32,(u,v)=>direction(u,Math.cos(v*Math.PI/2)*domeRadius/R)
      .multiplyScalar(R+field.y+1200*Math.sin(v*Math.PI/2)),96,20)
    patch(n,1,(u,v)=>direction(u,domeRadius/R).multiplyScalar(R+field.y-1200*(1-v)),96,15,-15)
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geometry.setIndex(indices);geometry.computeVertexNormals()
  const mesh=new T.Mesh(geometry,m)
  mesh.renderOrder=4;mesh.userData.orbital=true
  return mesh
}
function transform(mesh,id,at,surface){
  if(surface){
    mesh.position.copy(surface.position)
    mesh.quaternion.copy(surface.quaternion)
    return
  }
  const R=radii[id],a=Math.sin(at.x/R),b=Math.cos(at.x/R),c=Math.sin(at.z/R),d=Math.cos(at.z/R)
  const matrix=new T.Matrix4()
  if(id===7)matrix.set(b,0,-a,0,a*d,-c,b*d,0,-a*c,-d,-b*c,0,0,0,0,1)
  else matrix.set(b,-a,0,0,a*d,b*d,c,0,-a*c,-b*c,d,0,0,0,0,1)
  mesh.quaternion.setFromRotationMatrix(matrix)
  mesh.position.set(at.x,-R,at.z)
}
export function aegisView(scene,camera,low){
  const fields=new Map(),models=new Map(),ripples=[]
  let goal=-1,world=-1
  const hint=document.createElement('span')
  hint.style.cssText='position:fixed;bottom:15%;left:50%;transform:translateX(-50%);color:#affff6;background:#051926ed;padding:.4em .9em;border:1px solid #4aabb1;border-radius:2em;pointer-events:none;font:600 14px system-ui'
  hint.hidden=true;document.body.append(hint)
  window.addEventListener('aegis-bearing',e=>{goal=goal===e.detail?-1:e.detail})
  function contact(e){
    const block=e.type==='aegisblock'
    const mesh=new T.Mesh(new T.TorusGeometry(1,.04,6,64),new T.MeshBasicMaterial({
      color:block?0xffb371:0x91ffed,transparent:true,depthWrite:false}))
    mesh.position.copy(e);mesh.quaternion.copy(camera.quaternion)
    scene.add(mesh);ripples.push({mesh,tick:e.tick,planet:e.planet})
    sound.play(e.type,'vehicles',.72,1,e,370)
  }
  function draw(state,pos,lunar,crossing,reduced){
    const {planet:id,tick}=state,data=state.industry?.aegis
    if(world!==id){world=id;goal=-1}
    const target=data?.grid?.sites[goal]
    hint.hidden=!target||document.getElementById('hud').hidden
    if(target){
      const {range,bearing}=rangeBearing(pos.x,pos.z,target.x,target.z,radii[id])
      const forward=camera.getWorldDirection(v3())
      const delta=bearing-Math.atan2(forward.x,-forward.z)
      const turn=Math.round(Math.atan2(Math.sin(delta),Math.cos(delta))*180/Math.PI)
      hint.textContent=(Math.abs(turn)<4?'↑ ':turn<0?'← '+(-turn)+'°   ':'→ '+turn+'°   ')+'AEGIS  /  '+regions[goal]+'   ·   '+Math.round(range)+' m   ·   '+Math.round((360+bearing*180/Math.PI)%360)+'°   ·   '+(range<2000&&sector(pos,id)===goal?'On site':'Approach')
    }
    for(const [key,o] of fields)o.visible=false
    for(const field of data?.fields??[]){
      const key=[field.planet,field.mask,field.x,field.z,field.y,field.color].join('/')
      const remote=field.planet!==id||crossing
      const parent=remote?(field.planet===7?lunar.moon:scene.userData.orbitalSurface):null
      if(remote&&!parent?.visible)continue
      let mesh=fields.get(key)
      if(!mesh){mesh=film(field,low);fields.set(key,mesh);scene.add(mesh)}
      mesh.visible=true;transform(mesh,field.planet,pos,parent)
      const m=mesh.material,age=(tick-field.tick)/20
      m.roughness=m.uniforms.front.value=reduced||age>=5?2:field.mask?age*.22-.05:age*.05-.06
      m.opacity=m.uniforms.gain.value=reduced?1:1+Math.max(0,1-age/5)*.62
      m.metalness=m.uniforms.phase.value=reduced?0:tick*.035%628.31853
    }
    for(const [key,o] of fields)if(!o.visible){
      scene.remove(o);o.geometry.dispose();o.material.dispose();fields.delete(key)
    }
    for(const {g} of models.values())g.visible=false
    function add(kind,q,at,on){
      if(!at||pos.distanceToSquared(at)>650**2)return
      const key=[id,q.id,kind,q.color].join('/')
      let obj=models.get(key)
      if(!obj){obj=machine(kind,q.color);models.set(key,obj);scene.add(obj.g)}
      obj.g.position.copy(at);obj.g.visible=true
      if(kind==='pump')obj.g.rotation.y=-Math.PI*q.r/2
      obj.move(tick*.05,on,(tick-(q.tick??0))*.05,q)
    }
    for(const q of data?.pairs??[]){
      add('core',q,q,!q.wet)
      add('tower',q,q.tower,!q.wet&&q.on)
      if(!q.wet&&pos.distanceToSquared(q)<170**2)sound.bed('aegiscore','environment',.39,1,q,160,true,'core'+q.id)
    }
    for(const m of data?.locks??[])if(m.pressure){
      add('pump',{...m,color:'#60cfff'},m,true)
      const cue=m.pressure==='Draining'?'aegispump':m.pressure.startsWith('Leak')?'aegisleak':null
      if(cue)sound.bed(cue,'environment',.52,1,m,60,true,'control'+m.id+cue)
    }
    for(const [key,{g}] of models)if(!g.visible){
      scene.remove(g);g.traverse(o=>{o.geometry?.dispose();if(o.material?.isShaderMaterial)o.material.dispose()});models.delete(key)
    }
    for(let i=ripples.length-1;i>=0;i--){
      const {mesh,tick:start,planet}=ripples[i],age=(tick-start)/22
      if(age>=1||planet!==id){
        scene.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();ripples.splice(i,1)
      }else{
        mesh.scale.setScalar(6+age*85);mesh.material.opacity=(1-age)*(reduced?.25:.85)
      }
    }
  }
  return {draw,contact}
}
