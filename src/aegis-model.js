import * as T from 'three'
import {Ti,Au,carbon,joint,nickel,ice,panel,part,ring,oval,line,layer,batch,loft} from './forge'

// Each finished assembly owns its merged buffers. Pivots retain separate
// batches so the rotor and vanes move without rebuilding any geometry.
const tau=Math.PI*2
function disc(g,c,r,y,h,top=r){
  const shape=new T.CylinderGeometry(top,r,h,48)
  part(g,c,shape,0,y,0)
}
function band(g,c,r,y,w,lit=false){
  part(g,c,new T.TorusGeometry(r,w,8,80),0,y,0,1,1,1,lit).rotation.x=Math.PI/2
}
function wheel(g,c,r,y,count){
  const rotor=layer(g)
  rotor.position.y=y
  band(rotor,nickel,r,0,.28)
  band(rotor,c,r+.28,0,.07,true)
  for(let i=0;i<count;i++){
    const a=tau*i/count
    panel(rotor,i%3?Ti:Au,Math.sin(a)*r,0,Math.cos(a)*r,.82,.79,.81,.19).rotation.y=a
  }
  batch(rotor)
  return rotor
}
function core(g,c){
  panel(g,carbon,0,.16,0,47,.36,47)
  for(let i=0;i<4;i++){
    const a=tau*i/4
    for(const d of [-1,1]){
      const bay=layer(g)
      bay.rotation.y=a
      panel(bay,Ti,d*9,.36,19,13,.28,5)
      panel(bay,nickel,d*9,.51,19,12,.1,3)
      for(let j=0;j<15;j++)panel(bay,joint,d*(3.6+j*.76),.57,19,.09,.04,2.8,0)
      panel(bay,Au,d*9,.49,21.8,13,.09,.12)
      batch(bay)
    }
  }
  disc(g,nickel,13,1,1.6,11)
  disc(g,carbon,10,2,1,9)
  for(const h of [2.7,13.4]){
    disc(g,joint,5,h,.65)
    band(g,Au,5,h,.22)
    band(g,c,4.7,h+(h<8?.44:-.44),.15,true)
  }
  for(let i=0;i<8;i++){
    const a=tau*(i+.5)/8
    const leg=layer(g)
    leg.rotation.y=a
    panel(leg,carbon,0,1.8,13.7,4,3,7,.6)
    panel(leg,Ti,0,3.46,13.7,3.8,.4,6.8)
    panel(leg,nickel,0,7,12.5,2.9,10.4,2.4,.5).rotation.x=-.15
    panel(leg,Ti,0,7,13.6,2.6,10.3,.7,.28).rotation.x=-.15
    for(const s of [-1,1]){
      line(leg,Au,[[s*1.3,1,17],[s*1.3,4,15],[s*1.3,12,12],[s*1.3,14.4,9],[s*.7,14.4,3]],.22)
      line(leg,c,[[s*.83,3.7,16],[s*.83,4.5,15],[s*.83,11.5,13.82]],.07,true)
    }
    panel(leg,Ti,0,13.9,8,2.6,1.16,8,.4).rotation.x=.13
    for(let j=0;j<6;j++)panel(leg,joint,0,3.75,12.5+j*.53,2.8,.14,.22)
    batch(leg)
  }
  const heart=layer(g),orb=oval(heart,ice,0,8,0,3.15,4.1,3.15,true)
  const plasma=new T.ShaderMaterial({
    uniforms:{hue:{value:new T.Color(c)},time:{value:0}},
    vertexShader:`varying vec3 surface;varying float glow;
    void main(){
      vec4 eye=modelViewMatrix*vec4(position,1.);
      glow=abs(dot(normalize(normalMatrix*normal),normalize(eye.xyz)));
      surface=normal;gl_Position=projectionMatrix*eye;
    }`,
    fragmentShader:`varying vec3 surface;varying float glow;uniform vec3 hue;uniform float time;
    void main(){
      float w=sin(surface.y*14.+time+sin(surface.x*7.+time*.8)*1.5+sin(surface.z*7.-time));
      float core=pow(glow,4.)+.52*pow(.5+.5*w,8.)+.8*pow(1.-glow,3.);
      gl_FragColor=vec4(hue*(.44+.25*w)+core*vec3(.91,1.,1.),1.);
      #include <colorspace_fragment>
    }`})
  plasma.color=new T.Color(c);plasma.userData.surface=39
  orb.material=plasma
  batch(heart,false)
  for(let i=0;i<9;i++){
    const y=(i-4)*.82
    band(g,i%2?ice:Au,Math.sqrt(1-y*y/19)*3.59,8+y,.055,i%2===1)
  }
  for(let i=0;i<16;i++){
    const a=tau*i/16
    for(const y of [2,14]){
      const arm=layer(g)
      arm.rotation.y=a
      panel(arm,Ti,0,y,7.5,1.7,.77,3.7)
      panel(arm,Au,0,y+(y===2?.4:-.4),7.5,1.3,.16,3)
      panel(arm,joint,0,y,9.32,1.4,.5,.23)
      line(arm,ice,[[-.5,y,9.5],[.5,y,9.5]],.07,true)
      batch(arm)
    }
  }
  const rotors=[wheel(g,c,7,8,18),wheel(g,ice,8.4,8,24)]
  for(const side of [-1,1]){
    const wash=new T.PointLight(0xb5dfff,280,37)
    wash.position.set(side*15,12,17);g.add(wash)
    line(g,ice,[[side*21,.64,21],[side*19,.64,16],[side*18,.64,8]],.09,true)
  }
  const light=new T.PointLight(c,190,25)
  light.position.y=8;g.add(light)
  return (t,on)=>{
    heart.visible=on;plasma.metalness=plasma.uniforms.time.value=t*1.8
    rotors.forEach((o,i)=>o.rotation.set(.73*(i?-1:1),t*(i?.21:-.3),Math.sin(t*.31)*.33))
    light.intensity=on?235+12*Math.sin(t*2):0
  }
}
function tower(g,c){
  disc(g,nickel,5,.3,5,4.2)
  disc(g,carbon,4.1,3.6,1.8,3.5)
  disc(g,Ti,3.4,5,1.2,2.1)
  disc(g,joint,1.72,10,10,1.12)
  for(let i=0;i<9;i++)band(g,i%3?nickel:Au,1.83-i*.057,6+i*.91,.13)
  const petals=[]
  for(let i=0;i<6;i++){
    const base=layer(g)
    base.rotation.y=tau*i/6
    panel(base,Ti,0,3.7,3.6,1.9,5,1.28,.28).rotation.x=-.23
    const arm=layer(base)
    arm.position.set(0,6,3)
    loft(arm,Ti,[[0,0,.7,.72],[2,0,1.1,.82],[5,0,1.17,.6],[10,0,.68,.41],[13,0,.17,.14]],.65)
    panel(arm,carbon,0,-.66,4.8,1.4,.23,5.6)
    line(arm,c,[[0,-.8,2],[0,-.83,5],[0,-.56,10],[0,-.21,12.8]],.12,true)
    for(const s of [-1,1])line(arm,Au,[[s*.8,0,.3],[s*1.1,0,4],[s*.64,0,10],[s*.15,0,13]],.094)
    ring(arm,Au,0,0,0,1).rotation.y=Math.PI/2
    batch(arm);batch(base);petals.push(arm)
  }
  const rotor=wheel(g,c,2.9,15,12)
  for(let i=0;i<4;i++)band(g,i%2?c:Au,2.05-i*.19,16.2+.66*i,.105,true)
  const beacon=new T.PointLight(c,66,18)
  beacon.position.y=15;g.add(beacon)
  const pulse=layer(g)
  oval(pulse,c,0,17,0,1.2,2,1.2,true)
  line(pulse,ice,[[0,14,0],[0,21,0],[0,26,0]],.17,true)
  batch(pulse,false)
  return (t,on,age)=>{
    const amount=on?T.MathUtils.smoothstep(age,0,2):0
    rotor.rotation.y=t*amount
    beacon.intensity=amount*120
    pulse.visible=amount>.4
    for(const arm of petals)arm.rotation.x=-Math.PI/2+amount*.38
  }
}
export function machine(kind,colour){
  const g=new T.Group(),c=new T.Color(colour).lerp(new T.Color(ice),.27).getHex()
  let move
  if(kind==='pump'){
    panel(g,carbon,0,0,0,2.5,3,.8,.27)
    panel(g,Ti,0,.13,.32,2.25,2.44,.43,.16)
    for(let i=0;i<6;i++)panel(g,joint,0,-.8+i*.17,.55,1.8,.08,.06,0)
    ring(g,c,0,.75,.59,.41,1,true)
    line(g,Au,[[-1,1.4,0],[-1.26,1.8,0],[-1.32,2.6,0]],.13)
    const lamp=new T.PointLight(0x88faff,80,17)
    lamp.position.set(2.8,2.4,1.6);g.add(lamp)
    for(const side of [-1,1]){
      const x=3+side*1.95
      line(g,ice,[[x,-1.6,.12],[x,3.3,.12],[3+side*1.3,3.45,.12]],.061,true)
      line(g,Au,[[x,-1.6,-3],[x,3.3,-3],[3+side*1.3,3.45,-3]],.08)
    }
    const fan=layer(g)
    fan.position.set(0,.75,.59)
    for(let i=0;i<3;i++)panel(fan,nickel,0,0,0,.68,.09,.1).rotation.z=Math.PI*i/3
    batch(fan)
    move=(t,on,age,lock)=>{
      const sealed=lock.pressure==='Pressurised'
      lamp.color.set(lock.cycle?0xffad39:sealed?0x75ffe2:0x64c8ff)
      if(!sealed||lock.cycle)fan.rotation.z=t*7
    }
  }else move=kind==='tower'?tower(g,c):core(g,c)
  batch(g)
  return {g,move}
}
