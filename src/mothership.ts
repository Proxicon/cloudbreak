import * as T from 'three'
import {bow,nacelle,section,shoulder,spine} from './meridian-roof.js'
import {Au,Ti,carbon,joint,nickel,windowBlue,ice,part,layer,panel,batch,ring,line,sides} from './forge'
import {CX,CZ,KEEL,FLOOR,heights,liftX,liftZ,berth,pad} from './orbital'

const cube=new T.BoxGeometry(), disc=new T.CylinderGeometry(1,1,1,48), mint=0x53ffcb, amber=0xffbc54
function strip(g:T.Object3D,c:number,x:number,y:number,z:number,w:number,h:number,d:number){
 return part(g,c,cube,x,y,z,w,h,d,true)
}
export function label(g:T.Object3D,title:string,x:number,y:number,z:number,w:number,flip=false){
 if(!document.body)return
 const c=document.createElement('canvas');c.width=1024;c.height=160
 const a=c.getContext('2d')!
 a.fillStyle='#092334';a.fillRect(0,0,1024,160)
 a.fillStyle='#69f3ec';a.fillRect(0,148,1024,10)
 a.fillStyle='#f5d596';a.textAlign='center';a.font='bold 90px Segoe UI, sans-serif'
 a.fillText(title,512,107,960)
 const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
 const mesh=new T.Mesh(new T.PlaneGeometry(w,w*160/1024),new T.MeshBasicMaterial({map,fog:false}))
 mesh.position.set(x,y,z);if(flip)mesh.rotation.y=Math.PI;g.add(mesh)
}
function deckRing(g:T.Object3D,x:number,y:number,z:number,r:number,c:number,width=.32){
 part(g,c,new T.RingGeometry(r-width,r,80),x,y,z,1,1,1,true).rotation.x=-Math.PI/2
}
// Faceted pressure hull with variable section, layered armoured spars and
// exposed radiator banks. Each section is an axial station in metres.
function crown(g:T.Group,distant=false){
  function shell(x:number,y:number,stations:number[][],colour:number){
    const v:number[]=[],i:number[]=[]
    for(const [z,w,h] of stations){
      for(let j=0;j<20;j++){
        const [u,t]=section[j]
        v.push(x+w*u,y+h*t,z)
        const n=v.length/3-1,m=j===19?n-19:n+1
        if(n>=20)i.push(n-20,m-20,n,n,m-20,m)
      }
    }
    for(let j=1;j<19;j++){
      const n=v.length/3-20
      i.push(0,j+1,j,n,n+j,n+j+1)
    }
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(v,3))
    geo.setIndex(i);geo.computeVertexNormals();geo.setAttribute('uv',new T.Float32BufferAttribute(v.map((v,i)=>v/12).filter((v,i)=>i%3!==1),2))
    part(g,colour,geo,0,0,0,1,1,1)
  }
  shell(0,88,spine,carbon)
  for(const a of sides){
    shell(0,88+a*46,bow,Ti)
    shell(0,88+a*89,shoulder,nickel)
    if(distant){
      shell(a*530,46,nacelle,joint)
      panel(g,Ti,a*530,114,-323,194,38,1230)
      panel(g,carbon,a*344,79,-395,382,78,848)
      strip(g,ice,a*530,42,383,125,66,5)
      continue
    }
    for(let j=0;j<14;j++){
      const z=-1340+j*123
      panel(g,j%4===0?Au:Ti,0,88+a*(z< -800?145:135),z,232,13,110,5)
      for(const k of sides)panel(g,carbon,k*75,88+a*(z< -800?153:143),z,8,3,91,1)
    }
    const x=a*530
    for(const z of [-806,-385,-35]){
      panel(g,carbon,a*344,69,z,390,64,130,19).rotation.z=-a*.22
      panel(g,Ti,a*344,103,z,387,32,124,15).rotation.z=-a*.22
      for(let i=-2;i<=2;i++)panel(g,nickel,a*379,50,z+i*23,285,65,8,3).rotation.z=-a*.22
    }
    shell(x,46,nacelle,joint)
    for(let j=0;j<22;j++){
      const z=-956+j*57,w=Math.min(108,90+j*6,96+(21-j)*4)
      for(const k of sides){
        panel(g,j%5===0?nickel:Ti,x,46+k*62,z,w*1.88,43,54,9)
        panel(g,carbon,x+k*93,45,z,19,76,52,5)
        strip(g,j%4?ice:amber,x+k*103,53,z,2,2,39)
        panel(g,Au,x+k*75,46+k*85,z,5,2,52,.4)
      }
    }
    for(const k of sides){
      const u=x+k*34
      part(g,nickel,disc,u,45,377,32,53,32).rotation.x=Math.PI/2
      for(const r of [33,28,23])ring(g,r===23?ice:Au,u,45,407,r,.6,r===23)
      part(g,ice,disc,u,45,405,21,3,21,true).rotation.x=Math.PI/2
    }
    for(let i=0;i<21;i++){
      const z=-1160+i*50
      panel(g,nickel,a*(z< -800?365:224),83,z,19,86,42,5)
      strip(g,ice,a*(z< -800?376:235),89,z,2,3,26)
    }
  }
  for(let n=0;n<4;n++)panel(g,n%2?windowBlue:Ti,0,248+n*13,-930,225-n*26,14,354-n*35,6)
  batch(g,false)
}
function furnishings(g:T.Group,sign:T.Group){
 const glass=new T.MeshStandardMaterial({color:0x58b6c2,emissive:0x1e4d6c,transparent:true,depthWrite:false,opacity:.18,roughness:.12,metalness:.58,side:T.DoubleSide})
 function window(x:number,y:number,z:number,w:number,h:number,angle:number){
  const pane=new T.Mesh(new T.PlaneGeometry(w,h),glass)
  pane.rotation.y=angle;pane.position.set(x,y,z);sign.add(pane)
 }
 for(const [i,y] of [68,96].entries()){
  const c=i?amber:ice
  // Glazed gallery, slotted deck, paired instrument stations and reading lights.
  window(116,y+7,464,50,14,0)
  window(93,y+6,337,238,12,Math.PI/2)
  for(let n=-2;n<=2;n++){
   panel(g,n%2?carbon:joint,116+n*9,y-.102,334,8.89,.23,229,0)
   panel(g,Ti,116+n*9,y+17.5,334,8.75,.6,225,0)
   panel(g,nickel,116+n*9,y+7,464,.24,14,.49,.1)
   if(n!==0)strip(g,c,116+n*9,y+17,334,.13,.1,219)
  }
  for(let j=0;j<11;j++){
   const z=222+j*21.5
   panel(g,nickel,116,y+16,z,47,1,1.2)
   for(const k of sides){
    panel(g,Ti,116+k*22,y+8,z,.65,16,1,.23)
    panel(g,carbon,116+k*18,y+13.5,z,.86,10.6,1.2,.18).rotation.z=k*.91
    strip(g,c,116+k*12,y+15.35,z,8,.17,.25)
    strip(g,ice,116+k*4.3,y+.047,z,.16,.032,17)
    strip(g,c,116+k*3.5,y+.05,z+6,.17,.04,2.4).rotation.y=k*.58
    if(!i||j===0||j===10)continue
    const x=116+k*11
    panel(g,nickel,x,y+.4,z,5.7,.8,1.8,.28)
    panel(g,joint,x,y+1,z,6,.32,2.5,.15)
    for(const m of [-1,0,1]){
     const px=x+m*1.86
     panel(g,windowBlue,px,y+1.66,z+.51,1.79,1.14,.19,.08).rotation.x=.32
     for(let v=0;v<4;v++)strip(g,v===3?amber:ice,px-.19,y+1.38+v*.13,z+.32+v*.04,.9-(v%3)*.13,.038,.052)
    }
    panel(g,carbon,x,y+.71,z-1.98,1.6,.36,1.52,.17)
    panel(g,carbon,x,y+1.5,z-2.6,1.6,1.95,.45,.19).rotation.x=-.13
    panel(g,Au,x,y+2.05,z-2.94,1.39,.1,.1)
    part(g,nickel,disc,x,y+.35,z-1.98,.37,.7,.37)
   }
  }
  label(sign,i?'COMMAND    /    02':'OBSERVATION    /    01',116,y+9,457,29,true)
  for(const z of [232,276,320,364,408,454]){
   panel(g,windowBlue,140,y+5,z,1,9,23)
   for(let j=0;j<10;j++)strip(g,j%2?ice:c,139.42,y+4+j*.31,z-2, .08,.075,3+j*.61)
  }
 }
 // Glowing traffic markings at eye level. Narrow textured seams break up the large bays.
 for(const k of sides){
  for(let i=0;i<17;i++){
   const z=86+20.5*i
   panel(g,joint,k*134,1,z,2.6,2,5,.43)
   strip(g,i%3?ice:amber,k*134,2.05,z,2.1,.22,3)
   for(let j=0;j<3;j++){
    strip(g,mint,115+k*(2.2+j*.78),.085,z,.5,.04,1.8).rotation.y=k*.45
    panel(g,carbon,k*82,.021,z+j*2,9,.05,.27,0)
   }
  }
  label(sign,'01    •    FORTRESS',k*41,12,72.2,55)
 }
 label(sign,'LIFT    ↑    BRIDGE',116,11,232,23,true)
 label(sign,'LIFT    ↑    BRIDGE',116,11,234,23)
}
function hangar(g:T.Group){
 const trim=layer(g),sign=layer(g)
 panel(trim,carbon,0,-4,261,300,8,378)
 panel(trim,nickel,0,65,69,300,130,6)
 panel(trim,joint,0,132,260,300,6,380)
 for(const k of sides){
  panel(trim,carbon,k*154,64,177,8,130,216);panel(trim,carbon,k*154,64,403,8,130,94)
  panel(trim,Ti,k*124,29,445,48,58,9,2)
  for(let i=0;i<13;i++){
   const z=85+29*i
   if(z>287&&z<353)continue
   panel(trim,nickel,k*148,51,z,3,102,24,1.1)
   panel(trim,joint,k*146,13,z,1.4,22,19,.5)
   for(let j=0;j<4;j++)strip(trim,j===1?amber:ice,k*145,25+j*19,z,1,.55,15)
   panel(trim,Au,k*129,114,z,4,47,3,.8).rotation.z=k*.82
   panel(trim,carbon,0,125,z,254,6,6,1.4)
   strip(trim,ice,65*k,121.8,z,95,.48,1.6)
   for(let j=0;j<5;j++)panel(trim,(i+j)%2?0x41576a:0x485c70,k*(15+j*30),-.21,z,29.86,.4,28.86,0)
  }
  for(let z=104;z<445;z+=14){
   strip(trim,mint,75*k,.043,z,.64,.04,7)
   for(const d of sides)strip(trim,amber,k*54+1.2*d,.055,z,.6,.05,3.4).rotation.y=-d*.77
  }
  for(const z of [94,254])panel(trim,Au,0,.02,z,150,.03,1,0)
  for(const y of [17,42,82,111])strip(trim,ice,k*63,y,72.1,109,1,.6)
 }
 const [fx,,fz]=berth,[x,,z]=pad
 deckRing(trim,fx-CX,.07,fz-CZ,70,amber,.86)
 deckRing(trim,x-CX,.07,z-CZ,25,ice,.64)
 deckRing(trim,x-CX,.072,z-CZ,22,ice,.14)
 label(sign,'01    /    FORTRESS',0,55,72.2,108)
 label(sign,'02    /    STARSHIP',114,19,438,28,true)
 // Continuous lit trail from the rear ramp and both pads to the lift.
 strip(trim,ice,47,.08,273,139,.04,.55)
 strip(trim,ice,116,.08,253,.55,.04,40)
 strip(trim,ice,0,.08,320,613,.04,1)
 for(const level of [0,1,2]){
  const y=heights[level]-FLOOR
  const x=liftX-CX,l=liftZ-CZ
  if(level){
   panel(trim,carbon,116,y-1.1,331,50,2.2,233,.5)
   panel(trim,nickel,116,y+9,215,50,18,1)
   panel(trim,nickel,141,y+9,332,1,18,234)
   for(const k of sides){
    panel(trim,Au,116+k*23,y+.84,332,.13,.13,231)
    strip(trim,ice,116+k*21,y+.035,332,.16,.04,230)
    for(let n=0;n<12;n++){
     panel(trim,Ti,116+k*23,y+.41,218+n*20,.15,.82,.15,0)
     if(n%3===0)panel(trim,carbon,116+k*23,y+12,218+n*20,.76,24,1.5)
    }
   }
   // Bow gallery steps out in front of the jamb, with a view over the threshold.
   panel(trim,nickel,117,y-1,455,52,2,20,.6)
   panel(trim,Au,117,y+1,464,52,.2,.19)
   for(const k of sides)panel(trim,Au,117+k*25,y+1,455,.19,.2,19)
   strip(trim,mint,116,y+.028,340,.15,.04,191)
   label(sign,level===1?'01    /    OBSERVATION':'02    /    COMMAND',116,y+7,216,31)
   if(level===2){
    for(const z of [249,436]){
     part(trim,carbon,disc,x,y+.55,z,2.9,1.1,2.9)
     deckRing(trim,x,y+1.12,z,2.85,ice,.2)
     const chart=part(trim,ice,new T.IcosahedronGeometry(1.13,1),x,y+2.8,z,1,1,1,true)
     chart.material=new T.MeshBasicMaterial({color:ice,wireframe:true,fog:false})
     label(sign,'T   WARP     /     R   RECALL',x,y+5.1,z,9)
     label(sign,'T   WARP     /     R   RECALL',x,y+5.1,z-.02,9,true)
    }
   }
  }
  for(const k of sides){
   panel(trim,carbon,x+5*k,y+4,l,1,8,6)
   strip(trim,mint,x+5*k,y+3.7,l+3.1,.4,7,.3)
  }
  panel(trim,carbon,x,y+7.5,l,11,1.5,6)
  label(sign,'E    /    LIFT',x,y+7.48,l+3.03,9)
  label(sign,'E    /    LIFT',x,y+7.48,l-3.03,9,true)
  deckRing(trim,x,y+.09,l,4.5,mint)
 }
 furnishings(trim,sign)
 batch(trim,false)
}
// A returning pilot can see Meridian from over 25 km away. Use its real
// hull sections without constructing the station interiors and doors on
// the frame that flight control returns from a lunar crossing.
export function carrierHull(scene:T.Scene){
 const root=layer(scene,'Meridian • distant hull')
 panel(root,carbon,0,8,252,912,23,402)
 panel(root,Ti,0,165,250,910,31,400)
 panel(root,joint,0,82,-134,893,148,402)
 for(const x of [-450,-150,150,450])panel(root,nickel,x,82,252,17,148,402)
 crown(root,true)
 return {root}
}
export function mothership(scene:T.Scene){
 const root=layer(scene,'Meridian • orbital carrier'),outer=layer(root),hall=layer(root),skin=layer(root)
 root.position.set(CX,KEEL,CZ);hall.position.y=FLOOR-KEEL
 crown(skin)
 // Three independent stern throats with a connecting transverse gallery.
 panel(outer,carbon,0,8,252,912,23,402,6)
 panel(outer,Ti,0,165,250,910,31,400,9)
 panel(outer,joint,0,82,-134,893,148,402,16)
 for(const n of [-1,0,1]){
   const x=n*300
   // Continuous wayfinding through all three bays. Recessed white cores,
   // cyan edge glow and shorter amber threshold bars face the deck.
   for(const k of sides)for(let row=0;row<8;row++){
     const z=102+row*45
     strip(outer,0x367b9c,x+k*55,141,z,6,1,36)
     strip(outer,0xcffaff,x+k*55,140.4,z,3.5,.5,34)
     strip(outer,row===7?amber:mint,x+k*96,20.13,z,.56,.08,31)
   }
   if(n){
    panel(outer,nickel,x,85,69,297,130,6)
    for(let i=0;i<13;i++){
      const z=91+i*28
      panel(outer,nickel,x,19.6,z,290,.8,27.7,0)
      panel(outer,carbon,x,147,z,294,6,5,1)
      for(const k of sides){
        strip(outer,n===1?amber:ice,x+k*79,20.12,z,1.1,.09,21)
        strip(outer,ice,x+k*71,143,z,89,.7,2)
      }
    }
    deckRing(outer,x,20.1,n===1?174:308,n===1?70:29,n===1?amber:ice,.76)
   }
   for(const k of sides){
     panel(outer,carbon,x+k*126,85,443,47,130,16,4)
     for(let j=0;j<9;j++){
       panel(outer,nickel,x+k*126,28+j*14,453,43,11,5,2)
       strip(outer,n===1?amber:ice,x+k*103,28+j*14,456,2,9,1)
     }
     panel(outer,Au,x+k*101,85,450,3,130,5,1)
   }
   for(let j=0;j<7;j++){
     for(let k=0;k<7;k++){
       const u=x-126+j*42,z=106+k*46
       panel(outer,(k+j)%4?Ti:nickel,u,184,z,38,6,43,2)
       if(j===1||j===5)panel(outer,carbon,u,190,z,21,9,26,3)
     }
     panel(outer,nickel,x-126+j*42,173,249,40,20,346,5)
     panel(outer,carbon,x-126+j*42,-8,247,39,23,343,5)
   }
 }
 for(const k of sides)panel(outer,carbon,k*449,85,253,10,139,391,4)
 const doors=[-300,0,300].flatMap(lane=>sides.map(k=>{
  const door=layer(root);door.userData.lane=lane
  panel(door,joint,0,85,432,100,130,5,1)
  for(let i=-2;i<=2;i++){
   panel(door,nickel,i*19.7,85,435,19,124,3,.8)
   strip(door,amber,i*19.7,85+9*i*k,437,20,2,1).rotation.z=k*.43
  }
  panel(door,Au,-48*k,85,438,2,129,2);batch(door,false);return door
 }))
 batch(outer,false);hangar(hall)
 const charts=layer(root)
 label(charts,'01    /    ALPHA',0,163,454,104)
 label(charts,'02    /    STARSHIP',-300,163,454,125)
 label(charts,'03    /    BRAVO',300,163,454,104)
 const mats=new Map<T.Material,T.Material>()
 root.traverse(o=>{
  if(!(o instanceof T.Mesh)||!o.material.fog)return
  if(!mats.has(o.material)){
   const m=o.material.clone();m.fog=false
   if(m.isMeshStandardMaterial){m.emissive.copy(m.color);m.emissiveIntensity=.24}
   mats.set(o.material,m)
  }
  o.material=mats.get(o.material)
 })
 const rift=layer(scene,'Warp aperture')
 const disk=new T.Mesh(new T.CircleGeometry(1,96),new T.MeshBasicMaterial({color:0x322297,transparent:true,opacity:.52,depthWrite:false,fog:false,side:T.DoubleSide}))
 rift.add(disk)
 if(document.body){
  // Phase-shifted spiral filaments, fading into a dark optical centre.
  const c=document.createElement('canvas');c.width=c.height=512
  const ctx=c.getContext('2d')!,grad=ctx.createRadialGradient(256,256,3,256,256,256)
  for(const [t,s] of [[0,'#01042b'],[.47,'#151565'],[.77,'#3925a6'],[.89,'#36ceff'],[.94,'#bbf6ff'],[1,'#3211a2']] as const)grad.addColorStop(t,s)
  ctx.fillStyle=grad;ctx.fillRect(0,0,512,512)
  for(let i=0;i<510;i++){
   const a=i*2.399,r=57+169*((i*.618)%1)
   ctx.beginPath()
   for(let j=0;j<55;j++){
    const t=j/54,d=r+(242-r)*t+Math.sin(i+j*.42)*4
    ctx.lineTo(256+d*Math.sin(a+t*.95),256+d*Math.cos(a+t*.95))
   }
   ctx.lineWidth=i%6?.75:3.5;ctx.strokeStyle=i%6?'#7afaff40':'#8e43ff66';ctx.stroke()
  }
  disk.material.map=new T.CanvasTexture(c);disk.material.map.colorSpace=T.SRGBColorSpace
  disk.material.opacity=.96;disk.material.color.setHex(0xffffff)
 }
 for(let i=0;i<10;i++){
  const t=new T.Mesh(new T.TorusGeometry(.76+i*.034,.002+.002*(i%3),8,96,5.66),new T.MeshBasicMaterial({color:i%2?0x6cefff:0x8370ff,fog:false,blending:T.AdditiveBlending,transparent:true}))
  t.rotation.z=i*2.4;t.scale.y=.96;rift.add(t)
 }
 let near=false
 return {root,show(p:T.Vector3,open:number,present:boolean,portal:number,arrival:number,time:number){
  const d=root.position.distanceTo(p)
  root.visible=present&&p.y>970
  if(d<(near?1540:1300))near=true;else near=false
  hall.visible=near
  doors.forEach((door,i)=>door.position.x=door.userData.lane+sides[i%2]*(50+101*open))
  rift.visible=portal>0||arrival>0
  if(rift.visible){
   const big=arrival>0
   rift.position.set(CX,big?KEEL+693:FLOOR+60,CZ+(big?-260:982))
   const size=big?990*Math.sin(Math.PI*arrival/2):159*Math.min(1,portal,.5*(9-portal))
   rift.scale.setScalar(Math.max(.01,size));rift.rotation.z=time*.39
   rift.children.forEach((o,i)=>o.rotation.z=i*2.4+time*(i%2?1:-1))
  }
 }}
}
