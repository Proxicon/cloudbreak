import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Au, Ti, carbon, ice, joint, nickel, windowBlue, layer, line, loft, metal, oval, panel, part, ring, sides, type XYZ } from './forge'
import { profiles, type RoadKind } from './driving'

// Body axes match the existing quad. +Z points through the headlights,
// +X is the driver's left. All stations and clearances are in metres.
const pi=Math.PI, tide=0x208c8b, rust=0xeb642d, frost=0xe3edf0, slate=0x30475b, red=0xff4121
const glazing=metal(windowBlue).clone()
glazing.transparent=true;glazing.opacity=.54;glazing.depthWrite=false
glazing.color.set(0x226587)
const plate=metal(Ti).clone(),rubber=metal(joint).clone()
plate.color.set(0xffffff);plate.vertexColors=true;plate.metalness=.56
rubber.color.set(0xffffff);rubber.vertexColors=true;rubber.metalness=.12;rubber.roughness=.81
const bulbs=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})

// Bake fixed pieces once per design. Use vertex colour for inlays and fasteners
// so they do not each add a draw. The two renderers share the same attributes.
function finish(g:T.Group,tyre=false){
 const sets=new Map<T.Material,T.BufferGeometry[]>()
 for(const o of [...g.children]){
  if(!(o instanceof T.Mesh))continue
  const m=o.material,mat=m===glazing?glazing:m.isMeshBasicMaterial?bulbs:tyre&&m===metal(joint)?rubber:plate
  const geo:T.BufferGeometry=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone()
  o.updateMatrix();geo.applyMatrix4(o.matrix)
  if(mat!==glazing){
   const n=geo.attributes.position.count,color=new Float32Array(n*3)
   for(let i=0;i<n;i++)m.color.toArray(color,i*3)
   geo.setAttribute('color',new T.BufferAttribute(color,3))
  }
  if(!sets.has(mat))sets.set(mat,[])
  sets.get(mat)!.push(geo)
  g.remove(o)
 }
 for(const [mat,pieces] of sets){
  const mesh=new T.Mesh(mergeGeometries(pieces),mat)
  mesh.castShadow=mat!==glazing&&mat!==bulbs;mesh.receiveShadow=mat!==bulbs
  g.add(mesh)
  for(const p of pieces)p.dispose()
 }
 return g
}

export function seatEye(kind:RoadKind,chair=0):XYZ{
 const s=chair%2?-1:1
 switch(kind){
  case 'Kudu':return [.57*s,2.11,chair<2?.32:-.91]
  case 'Springbok':return [.435*s,1.81,-.25]
  case 'Pangolin':return [.54*s,2.04,1.12]
  case 'ATV':return [0,2.62,chair? -1.03:-.18]
 }
}

const templates=new Map<string,T.Group>()
export function shape(key:string,make:()=>T.Group){
 if(!templates.has(key))templates.set(key,make())
 return templates.get(key)!.clone()
}

// Sweep rounded rectangular sections upward, keeping the fore and aft
// edges independent. Useful for sloping windscreens and tapered roofs.
type Station=[y:number,width:number,back:number,front:number]
function canopy(g:T.Group,c:number,sections:Station[],curve=.36,n=32){
 const o=loft(g,c,sections.map(([y,w,b,f])=>[y,-(b+f)/2,w,(f-b)/2]),curve,n)
 o.rotation.x=-pi/2
 return o
}
function strip(g:T.Group,c:number,x:number,y:number,z:number,w:number,h:number,d:number){
 const m=panel(g,c,x,y,z,w,h,d,.025)
 m.material=bulbsFor(c)
 return m
}
const lights=new Map<number,T.MeshBasicMaterial>()
function bulbsFor(c:number){
 if(!lights.has(c))lights.set(c,new T.MeshBasicMaterial({color:c}))
 return lights.get(c)!
}

function cabin(g:T.Group,bottom:Station,top:Station,near:boolean,curve:number){
 const [h,r,z1,z2]=bottom,[y,w,a,b]=top
 const n=near?48:20
 const glass=canopy(g,windowBlue,[bottom,[(y+h)/2,(w+r)/2+.018,(a+z1)/2-.026,(b+z2)/2+.034],top],curve,n)
 if(near)glass.material=glazing
 for(const [j,[l,v,f,t]] of [bottom,top].entries()){
  const d=j?1:-1
  canopy(g,carbon,[[l-.045,v+.012,f-.022,t+.022],[l+.045,v+.012,f-.022,t+.022]],curve,n)
  if(near)canopy(g,Au,[[l+d*.043,v+.019,f-.03,t+.03],[l+d*.065,v+.019,f-.03,t+.03]],curve,n)
 }
 for(const s of sides)for(const k of sides){
  const u=k<0?z1:z2,v=k<0?a:b,edge=.5**(curve/2)
  const p:XYZ=[s*edge*r,h,(z2+z1)/2+edge*(u-(z2+z1)/2)]
  const q:XYZ=[s*edge*w,y,(b+a)/2+edge*(v-(b+a)/2)]
  const rail:XYZ[]=[p,[(p[0]+q[0])*.505,(y+h)/2,(p[2]+q[2])/2+.02*k],q]
  line(g,joint,rail,.066)
  if(near)line(g,Ti,rail.map(([x,Y,z])=>[x+s*.041,Y,z+k*.034]),.038)
 }
}

// Keep both dials within the narrower family lens. The back of the pod
// is embedded in the dash on all three cabin shapes.
const gaugeY=-.27,gaugeZ=.574
function seats(g:T.Group,kind:RoadKind){
 for(let i=0;i<profiles[kind].seats;i++){
  const [x,y,z]=seatEye(kind,i)
  panel(g,joint,x,y-.82,z,.71,.16,.68,.07)
  panel(g,carbon,x,y-.48,z-.28,.69,.8,.18,.09).rotation.x=-.19
  panel(g,joint,x,y-.12,z-.32,.45,.27,.18,.08)
  for(const s of sides)line(g,nickel,[[x+s*.29,y-.76,z+.2],[x+s*.31,y-.62,z-.14],[x+s*.27,y-.3,z-.18]],.042)
  if(i===0){
   line(g,carbon,[[x,y-.395,z+.49],[x,y-.512,z+.82]],.047)
   panel(g,nickel,.129,y+gaugeY,z+gaugeZ+.106,.499,.203,.129,.048)
   panel(g,joint,.129,y+gaugeY,z+gaugeZ+.033,.438,.174,.039,.018)
   for(const s of sides){
    ring(g,Au,.129+s*.099,y+gaugeY,z+gaugeZ+.008,.07,.8)
    for(let j=-4;j<=4;j++){
     const a=j*.52
     strip(g,j===-4?red:ice,.129+s*.099+Math.sin(a)*.054,y+gaugeY+Math.cos(a)*.054,z+gaugeZ+.006,.007,.013,.005).rotation.z=-a
    }
   }
  }
 }
}

// Steering wheel, road speed and motor load share the driver's pose.
export function cockpit(root:T.Group,kind:RoadKind){
 const [x,y,z]=seatEye(kind,0)
 const steering=shape('wheel rim',()=>{
  const g=new T.Group()
  part(g,joint,new T.TorusGeometry(.197,.021,8,48))
  for(const s of sides){
   line(g,nickel,[[s*.197,.01,0],[s*.063,-.023,.018],[0,0,.018],[0,-.195,0]],.024)
   panel(g,carbon,s*.13,0,-.007,.079,.046,.029,.013)
   strip(g,ice,s*.13,.004,-.022,.041,.008,.005)
  }
  panel(g,Au,0,.197,0,.038,.046,.047,.009)
  oval(g,slate,0,0,0,.069,.061,.044)
  ring(g,Au,0,0,-.041,.029,.73)
  return finish(g)
 })
 steering.position.set(x,y-.389,z+.493)
 steering.rotation.x=.29
 root.add(steering)
 const needles=sides.map(s=>{
  const pivot=layer(root,s>0?'Speed':'Load')
  pivot.position.set(.129+s*.099,y+gaugeY,z+gaugeZ)
  strip(pivot,0xffb75a,0,.022,0,.006,.047,.004)
  return pivot
 })
 return {steering,needles}
}

export function pilot(kind:RoadKind,chair:number){
 const g=shape('crew-'+kind+'-'+Number(chair===0),()=>{
  const g=new T.Group()
  oval(g,frost,0,-.025,0,.196,.214,.201)
  oval(g,carbon,0,-.029,.045,.204,.159,.198)
  oval(g,windowBlue,0,-.026,.08,.19,.134,.18)
  part(g,carbon,new T.CylinderGeometry(.159,.211,.19,14),0,-.233,0)
  ring(g,Au,0,-.205,0,.159,1.45).rotation.x=pi/2
  loft(g,slate,[[-.19,-.48,.19,.22],[-.067,-.5,.28,.3],[.12,-.51,.24,.27],[.17,-.53,.17,.21]],.55,14)
  for(const s of sides){
   line(g,Ti,[[s*.19,-.31,0],[s*.318,-.55,.13],[s*.22,-.42,chair===0?.46:.24]],.073)
   oval(g,nickel,s*.22,-.42,chair===0?.46:.24,.08,.076,.1)
   panel(g,Au,s*.206,-.022,0,.052,.12,.11)
   line(g,carbon,[[s*.14,-.66,0],[s*.19,-.66,.39],[s*.21,-1,.51]],.104)
  }
  return finish(g)
 })
 g.position.fromArray(seatEye(kind,chair))
 return g
}

// The tread follows the round shoulder down onto both sidewalls. The wheel
// is authored once facing +X, then mirrored by rotating the second bank.
export function tyre(kind:RoadKind,near:boolean){
 return shape('wheel-'+kind+near,()=>{
  const g=new T.Group(),{radius:r,halfWidth,track}=profiles[kind],w=halfWidth-track-.012
  const tube=(c:number,profile:[number,number][],segments=near?48:16)=>{
   const path=profile.map(([x,y])=>new T.Vector2(y*r,-x*w))
   const o=part(g,c,new T.LatheGeometry(path,segments))
   o.rotation.z=pi/2
  }
  // The driving mesh rolls on the tyre itself once the tread blocks
  // disappear. Keep the outer diameter and the contact patch unchanged.
  const crown=near?.951:1
  tube(joint,[[.72,.45],[.86,.49],[.965,.67],[.95,.82],[.78,.916],[.53,crown],[-.53,crown],[-.78,.916],[-.95,.82],[-.965,.67],[-.86,.49],[-.72,.45],[.72,.45]],near?44:16)
  tube(nickel,[[.8,0],[.78,.32],[.88,.43],[.93,.51],[.82,.53],[-.82,.53],[-.84,.32],[-.84,0]],near?30:12)
  tube(Au,[[.94,.423],[.98,.442],[.984,.489],[.90,.494]])
  const bladeCount=kind==='Springbok'?5:kind==='Kudu'?7:9
  for(let j=0;j<bladeCount;j++){
   const a=2*pi*j/bladeCount
   const o=panel(g,Ti,w*.9,r*.29*Math.cos(a),r*.29*Math.sin(a),w*.13,r*.34,r*.091,0)
   o.rotation.x=a-.22
  }
  tube(carbon,[[.985,0],[.984,.146],[.91,.225],[.75,.225]],near?16:8)
  if(near){
   tube(joint,[[.95,.58],[1,.6],[.95,.614]])
   tube(joint,[[.96,.745],[1,.775],[.94,.805]])
   tube(Au,[[.985,.08],[1,.096],[.989,.12]],12)
   tube(nickel,[[1,0],[1,.077],[.95,.085]],6)
   const n=kind==='Pangolin'?28:kind==='Springbok'?21:26
   for(let i=0;i<n;i++)for(const s of sides){
    const a=(i+(s>0?.19:0))*2*pi/n
    const bend=s*(kind==='Pangolin'?.36:.52)
    const lug=panel(g,0x1b202a,w*s*.39,r*.95*Math.cos(a),r*.95*Math.sin(a),w*.98,r*.093,r*2.83/n,0)
    lug.rotation.set(a,bend,0,'XYZ')
    const lip=panel(g,0x1b202a,w*s*.79,r*.868*Math.cos(a),r*.868*Math.sin(a),w*.42,r*.142,r*2.21/n,0)
    lip.rotation.set(a,0,-s*.32)
   }
   for(let j=0;j<bladeCount;j++){
    const a=2*pi*j/bladeCount
    part(g,Ti,new T.IcosahedronGeometry(.022),w*.99,r*.16*Math.cos(a),r*.16*Math.sin(a))
    for(let b=0;b<2;b++){
     const u=a+(b+.5)*pi/bladeCount
     const bolt=part(g,nickel,new T.CylinderGeometry(.013,.013,.018,6),w*.99,r*.463*Math.cos(u),r*.463*Math.sin(u))
     bolt.rotation.z=pi/2
    }
   }
  }
  return finish(g,true)
 })
}

// Both rails pass through the skid plates, with an open tunnel for the axles.
function frame(g:T.Group,kind:RoadKind,near:boolean){
 const {halfLength:z,axles,radius:r}=profiles[kind],end=z-.26
 loft(g,carbon,[[-end,r+.32,.41,.08],[-end+.41,r+.1,.67,.245],[-.9,r-.05,.67,.29],[.9,r-.05,.67,.29],[end-.39,r+.1,.67,.235],[end,r+.34,.43,.091]],.44,near?20:10)
 for(const s of sides){
  line(g,nickel,[[s*.53,r+.31,-end],[s*.53,r-.084,-end+.5],[s*.53,r-.19,0],[s*.53,r-.084,end-.5],[s*.53,r+.31,end]],.098)
  if(near){
   line(g,Ti,[[s*.33,r+.2,-end],[s*.33,r-.195,-end+.55],[s*.33,r-.36,0],[s*.33,r-.195,end-.55],[s*.33,r+.2,end]],.041)
   for(const e of sides){
    panel(g,nickel,s*.72,r+.22,e*(end-.075),.26,.145,.24,.031)
    ring(g,Au,s*.72,r+.1,e*end,.094,2.1).rotation.x=.25*e
   }
  }
 }
 for(const a of axles){
  oval(g,joint,0,r-.068,a,.39,.266,.289)
  if(near)panel(g,nickel,0,r-.092,a,1.47,.187,.27,.052)
 }
 if(near)for(let j=-3;j<=3;j++)panel(g,nickel,0,r-.36+.046*Math.abs(j),j*.354,.91,.041,.121,.021)
}

function fender(g:T.Group,s:number,z:number,near:boolean){
 const {track,halfWidth}=profiles.Kudu
 const width=halfWidth-track+.072
 const samples=near?24:12,edge:XYZ[]=[]
 const liner=part(g,joint,new T.CylinderGeometry(.976,.976,.112,samples*2),s*.987,.909,z,.88,1,1)
 liner.rotation.z=Math.PI/2;liner.scale.z=.886
 // Sweep the outer arch and its inner liner on different radii. The
 // cross section stays perpendicular to the arch, even at the end caps.
 for(const [c,ro,ri,w] of [[joint,1.035,.967,width-.025],[Ti,1.097,1.042,width]]){
  const section=[[w-.039,ri],[w,ri+.016],[w,ro-.017],[w-.039,ro],[-w+.04,ro],[-w,ro-.02],[-w,ri+.022],[-w+.04,ri]]
  const vertices:number[]=[],uv:number[]=[],faces:number[]=[]
  for(let i=0;i<=samples;i++){
   const angle=(i/samples-.5)*2.85,t=Math.sin(angle),u=Math.cos(angle),x=(halfWidth-width)*s
   for(let j=0;j<8;j++){
    const [l,r]=section[j],k=i*8+j,m=i*8+(j+1)%8
    vertices.push(x+l,.918+r*u,z+r*.822*t);uv.push(j/8,i/samples)
    if(i)faces.push(k-8,m-8,k,m-8,m,k)
   }
   if(c===Ti)edge.push([x+s*w,.918+(ro-.029)*u,z+(ro-.029)*.822*t])
  }
  for(let j=1;j<=6;j++){
   const end=8*samples
   faces.push(0,j+1,j,end,end+j,end+j+1)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(faces);geo.computeVertexNormals()
  part(g,c,geo)
 }
 if(near)line(g,carbon,edge,.013,false,false)
}

// A long glazed four-door cabin, short bonnet and squared arch extensions.
function kudu(g:T.Group,near:boolean){
 const n=near?32:14
 loft(g,carbon,[[-2.78,1.21,.9,.3],[-2.52,1.23,1.095,.45],[-1.09,1.24,1.11,.48],[-.87,1.18,1.21,.54],[.79,1.18,1.21,.54],[1.14,1.22,1.05,.47],[2.46,1.24,1.04,.38],[2.76,1.25,.88,.31]],.3,n)
 loft(g,Ti,[[-2.74,1.48,.87,.157],[-2.56,1.47,1.16,.23],[-1.14,1.45,1.19,.26],[-.94,1.32,1.22,.41],[.85,1.32,1.22,.41],[1.14,1.42,1.17,.291],[2.52,1.4,1.06,.272],[2.72,1.42,.98,.166]],.27,n)
 cabin(g,[1.72,1.207,-2.48,1.5],[2.48,1.049,-2.27,.93],near,.29)
 canopy(g,Ti,[[2.52,1.07,-2.31,1],[2.572,1.131,-2.35,1.05],[2.63,1.07,-2.31,.976],[2.654,.97,-2.21,.894]],.29,n)
 // Raised bonnet spine folds into the transverse running lights.
 loft(g,tide,[[1.43,1.757,.74,.055],[1.62,1.752,.82,.092],[2.35,1.716,.68,.088],[2.62,1.64,.49,.079],[2.71,1.548,.41,.038]],.43,n)
 panel(g,joint,0,1.355,2.715,2.06,.51,.17,.1)
 panel(g,carbon,0,.999,2.661,2.19,.224,.37,.09)
 panel(g,nickel,0,.858,2.694,1.028,.304,.278,.08).rotation.x=.35
 panel(g,joint,0,1.264,-2.751,2.14,.51,.15,.082)
 panel(g,Ti,0,1.535,-2.788,1.3,.497,.169,.041)
 panel(g,nickel,0,1.002,-2.69,2.08,.23,.34,.065)
 for(const s of sides){
  for(const a of profiles.Kudu.axles)fender(g,s,a,near)
  line(g,carbon,[[s*1.184,1.675,-.316],[s*1.066,2.55,-.316]],.087)
  line(g,Ti,[[s*1.169,1.708,-1.59],[s*1.038,2.54,-1.538]],.072)
  line(g,nickel,[[s*1.099,.894,-1.031],[s*1.271,.667,-.8],[s*1.271,.667,.789],[s*1.11,.894,1.049]],.084)
  panel(g,carbon,s*.773,2.668,-.658,.092,.097,3.167,.041)
  panel(g,tide,s*1.211,1.082,-.01,.078,.204,1.998,.038)
  strip(g,ice,s*.762,1.443,2.812,.436,.079,.035)
  strip(g,ice,s*.954,1.356,2.813,.064,.174,.036)
  strip(g,red,s*.86,1.356,-2.839,.27,.078,.035)
  strip(g,red,s*.957,1.283,-2.839,.054,.194,.037)
  if(!near)continue
  line(g,Au,[[s*1.21,1.497,-1.13],[s*1.23,1.511,-.45],[s*1.23,1.511,.75],[s*1.192,1.554,1.04]],.019)
  for(const z of [-.77,-.287,.815]){
   line(g,joint,[[s*1.193,1.706,z],[s*1.221,1.521,z],[s*1.223,1.219,z],[s*1.187,.964,z+.06]],.009)
  }
  for(const z of [-.667,-.056]){
   panel(g,joint,s*1.229,1.434,z,.028,.095,.224,.014)
   panel(g,nickel,s*1.25,1.444,z,.036,.037,.183,.016)
  }
  line(g,carbon,[[s*1.142,1.786,1.07],[s*1.286,1.818,1.079],[s*1.356,1.955,1.042]],.037)
  panel(g,tide,s*1.367,1.951,1.031,.29,.174,.154,.079)
  panel(g,windowBlue,s*1.367,1.951,.961,.253,.145,.034,.017)
  for(let j=0;j<5;j++)panel(g,joint,s*.55,1.844,1.653+j*.068,.179,.024,.033,.01)
  for(let j=0;j<8;j++)panel(g,carbon,s*1.279,.757,j*.18-.609,.277,.042,.121,.015)
  strip(g,0xffbd64,s*1.612,1.49,2.598,.019,.048,.119)
 }
 if(near){
  seats(g,'Kudu')
  panel(g,joint,0,1.692,.999,2.048,.187,.357,.069)
  panel(g,windowBlue,0,2.655,-.55,1.34,.021,2.365,.01)
  for(let j=0;j<4;j++)panel(g,nickel,0,2.714,-1.891+j*.86,1.656,.056,.071,.024)
  for(let j=-4;j<=4;j++)panel(g,nickel,j*.114,1.362,2.808,.034,.312,.043,.017)
  for(let j=0;j<3;j++)panel(g,joint,0,.814+j*.078,2.822,.508,.035,.038,.014)
  line(g,Au,[[-.264,1.437,2.838],[0,1.293,2.842],[.264,1.437,2.838]],.027,false,false)
  panel(g,carbon,0,2.242,-2.338,1.368,.072,.149,.031)
  strip(g,red,0,2.236,-2.419,.941,.028,.031)
  for(let j=0;j<6;j++)panel(g,carbon,0,1.465+j*.057,-2.877,.824,.026,.032,.012)
 }
}

// Low, open cockpit. The cage rises from a narrow keel and braces the
// shock towers. Wide wheels and long control arms define the silhouette.
function springbok(g:T.Group,near:boolean){
 const n=near?28:12
 loft(g,carbon,[[-2.654,1.234,.393,.113],[-2.155,1.14,.717,.31],[-1.321,1.009,.951,.372],[-.641,.951,1.025,.365],[.592,.932,.906,.35],[1.39,.904,.633,.288],[2.241,.943,.494,.19],[2.61,1.082,.374,.081]],.48,n)
 loft(g,rust,[[.49,1.254,.911,.225],[.981,1.238,.794,.211],[1.276,1.251,.612,.191],[1.79,1.176,.538,.159],[2.415,1.137,.474,.189],[2.652,1.139,.404,.088]],.41,n)
 loft(g,Ti,[[-2.506,1.358,.749,.137],[-2.331,1.484,.88,.197],[-1.518,1.634,.922,.248],[-1.17,1.725,.748,.159]],.44,n)
 loft(g,carbon,[[-2.28,1.567,.47,.15],[-1.96,1.824,.527,.119],[-1.27,1.887,.349,.1]],.48,n)
 for(const s of sides){
  const arch:XYZ[]=[[s*.881,.863,-1.617],[s*.832,1.834,-1.16],[s*.701,2.231,-.801],[s*.702,2.264,-.264],[s*.775,2.14,.074],[s*.89,1.34,.742],[s*.892,.929,.868]]
  line(g,Ti,arch,.072)
  line(g,rust,[[s*.74,2.229,-.837],[s*.727,2.068,-1.298],[s*.737,1.675,-2.155],[s*.575,1.33,-2.547]],.068)
  line(g,carbon,[[s*.94,1.279,-1.214],[s*1.123,.791,-.835],[s*1.101,.798,.58],[s*.834,1.382,.92]],.076)
  line(g,Au,[[s*.86,1.747,-1.147],[s*.952,1.201,-.27],[s*.907,1.348,.745]],.045)
  line(g,nickel,[[s*.918,1.388,.697],[s*.72,1.653,1.818],[s*.622,1.36,2.115],[s*.414,.959,2.677]],.059)
  line(g,rust,[[s*.921,.858,.833],[s*.837,1.392,1.47],[s*.704,1.643,1.79],[s*.46,1.638,1.831]],.044)
  loft(g,rust,[[-1.232,1.223,.145,.305,s*.984],[-.813,1.179,.179,.227,s*.993],[-.212,1.068,.152,.129,s*.994],[.7,1.13,.091,.189,s*.954]],.46,n)
  panel(g,joint,s*.587,1.439,1.974,.266,.159,.146,.064)
  strip(g,ice,s*.582,1.439,2.045,.211,.073,.036)
  panel(g,carbon,s*.623,1.38,-2.427,.467,.159,.239,.05)
  strip(g,red,s*.623,1.382,-2.554,.321,.053,.019)
  line(g,Ti,[[s*.907,.921,-1.15],[s*.648,1.062,-1.853],[s*.659,1.031,-2.512]],.096)
  if(!near)continue
  line(g,carbon,[[s*.842,1.947,-1.082],[s*.066,1.268,-1.023],[-s*.778,1.003,-.986]],.052)
  line(g,Au,[[s*.116,1.46,.907],[s*.119,1.456,.981],[s*.13,1.449,1.276],[s*.147,1.342,1.79],[s*.189,1.332,2.384]],.02,false,false)
  panel(g,carbon,s*1.121,1.251,-.932,.056,.221,.369,.028).rotation.x=-.163
  for(let j=0;j<4;j++)panel(g,nickel,s*1.16,1.247,-1.065+.078*j,.048,.199,.028,.011).rotation.x=-.163
  const pipe=part(g,joint,new T.CylinderGeometry(.086,.086,.097,16),s*.656,1.031,-2.539)
  pipe.rotation.x=pi/2
  ring(g,Au,s*.658,1.031,-2.587,.084,2.4)
 }
 line(g,Ti,[[-.792,1.528,1.84],[0,1.558,1.721],[.792,1.528,1.84]],.058)
 line(g,carbon,[[-.64,1.303,2.332],[-.425,1.036,2.682],[0,.979,2.74],[.425,1.036,2.682],[.64,1.303,2.332]],.058)
 panel(g,nickel,0,.939,2.609,.734,.121,.268,.04).rotation.x=.41
 for(const z of [-.854,-.276])line(g,Ti,[[-.731,2.213,z],[0,2.258,z],[.731,2.213,z]],.047)
 panel(g,carbon,0,2.29,-.614,1.343,.065,.922,.03)
 panel(g,Ti,0,2.338,-.438,1.322,.046,.64,.022)
 panel(g,joint,0,2.418,-.161,1.21,.12,.143,.045)
 for(let i=-4;i<=4;i++)strip(g,ice,i*.126,2.419,-.083,.091,.058,.021)
 if(near){
  seats(g,'Springbok')
  panel(g,carbon,0,1.337,.473,1.61,.248,.212,.071)
  for(let j=0;j<6;j++)panel(g,nickel,0,1.708+j*.046,-2.212+j*.111,.831,.042,.082,.014).rotation.x=-.4
  line(g,carbon,[[-.572,1.079,-2.469],[0,.86,-2.736],[.572,1.079,-2.469]],.074)
 }
}

// A forward observation pod over the first axle. Shingled equipment bays
// over the other two axles give the rover its low, ridged back.
function pangolin(g:T.Group,near:boolean){
 const n=near?32:14
 loft(g,nickel,[[-3.1,1.177,.624,.172],[-2.792,1.23,.958,.352],[-.652,1.255,1.051,.365],[.782,1.151,1.049,.496],[2.551,1.174,.965,.369],[3.038,1.273,.652,.165]],.4,n)
 loft(g,frost,[[-.265,1.58,.804,.138],[.176,1.432,1.027,.344],[1.182,1.207,1.113,.499],[1.717,1.254,1.101,.419],[2.434,1.386,.988,.241],[2.927,1.382,.76,.142],[3.115,1.357,.526,.096]],.55,n)
 cabin(g,[1.607,1.084,-.097,2.876],[2.419,.936,.124,2.277],near,.58)
 canopy(g,frost,[[2.439,.951,.072,2.317],[2.508,.935,.041,2.223],[2.572,.699,.317,1.991]],.56,n)
 for(let j=0;j<4;j++){
  const z=-2.98+j*.696,h=1.46+j*.08
  loft(g,joint,[[z,h,.95,.093],[z+.343,h+.059,1.063,.118],[z+.722,h+.06,1.034,.129]],.37,n)
  loft(g,frost,[[z,h+.08,.674,.035],[z+.158,h+.106,.984,.084],[z+.58,h+.121,1.113,.12],[z+.7,h+.135,.985,.098]],.33,n)
  if(near){
   loft(g,slate,[[z+.163,h+.193,.356,.021],[z+.49,h+.237,.44,.038]],.35,12)
   for(let i=0;i<5;i++)panel(g,nickel,0,h+.222+i*.009,z+.216+i*.063,.692,.022,.026,.01)
  }
 }
 for(const s of sides){
  for(const z of profiles.Pangolin.axles){
   panel(g,carbon,s*1.016,1.268,z,.208,.51,.764,.1)
   line(g,Au,[[s*1.105,1.096,z-.276],[s*1.142,1.383,z],[s*1.105,1.096,z+.276]],.039)
  }
  for(const z of [-1.119,1.119]){
   panel(g,carbon,s*1.146,1.042,z,.455,.631,.47,.091)
   panel(g,frost,s*1.293,1.126,z,.307,.567,.419,.086)
   strip(g,ice,s*1.456,1.203,z,.035,.051,.253)
   if(near)for(let j=0;j<3;j++)panel(g,Au,s*1.45,.958+j*.062,z,.03,.028,.221,.009)
  }
  line(g,carbon,[[s*1.038,1.522,.857],[s*1.099,1.716,.872],[s*.943,2.481,.713]],.072)
  line(g,Ti,[[s*.736,1.513,2.72],[s*.84,1.325,2.874],[s*.741,.963,2.92],[s*.497,.724,2.589]],.072)
  panel(g,carbon,s*.686,1.451,2.825,.456,.296,.279,.115)
  strip(g,ice,s*.68,1.464,2.973,.317,.099,.045)
  strip(g,red,s*.516,1.208,-3.094,.216,.123,.041)
  if(!near)continue
  line(g,Au,[[s*.841,1.317,2.922],[s*.929,1.489,2.551],[s*1.01,1.679,1.991]],.023)
  line(g,nickel,[[s*.719,1.643,-2.819],[s*.825,1.792,-2.689],[s*.854,2.035,-.284],[s*.736,1.88,.127]],.044)
  for(let j=0;j<4;j++)strip(g,ice,s*.822,1.641+j*.086,-2.784+j*.693,.092,.041,.186)
  line(g,slate,[[s*.746,2.484,1.636],[s*.912,2.408,1.731],[s*.99,2.392,1.912]],.038)
  oval(g,Au,s*.982,2.391,1.958,.12,.09,.137)
 }
 panel(g,carbon,0,1.241,3.037,.984,.256,.213,.089)
 strip(g,ice,0,1.292,3.141,.721,.038,.021)
 panel(g,carbon,0,1.177,-3.096,.646,.376,.124,.054)
 if(near){
  seats(g,'Pangolin')
  panel(g,carbon,0,1.591,1.936,1.856,.213,.456,.082)
  strip(g,ice,0,1.679,1.709,.619,.048,.031)
  ring(g,nickel,0,2.557,.893,.388,1).rotation.x=pi/2
  ring(g,Au,0,2.561,.893,.311,1).rotation.x=pi/2
  for(let i=-3;i<=3;i++)panel(g,Ti,i*.072,1.177,-3.164,.036,.221,.024,.012)
 }
}

type GarageKind=Exclude<RoadKind,'ATV'>
export function body(kind:GarageKind,near:boolean){
 return shape(kind+near,()=>{
  const g=new T.Group()
  frame(g,kind,near)
  ;({Kudu:kudu,Springbok:springbok,Pangolin:pangolin})[kind](g,near)
  return finish(g)
 })
}

// Preserve the outline and wheel spacing when only a few pixels remain.
export function distant(kind:RoadKind){
 return shape(kind+' distant',()=>{
  const g=new T.Group(),p=profiles[kind],r=p.radius,l=p.halfLength
  const cab=kind==='Kudu',rover=kind==='Pangolin',buggy=kind==='Springbok'
  const w=buggy?.91:cab?1.224:rover?1.084:.84
  loft(g,buggy?rust:Ti,[[-l,r+.313,w*.6,.274],[-l+.57,r+.382,w,.468],[l-.48,r+.372,w,.437],[l,r+.416,w*.58,.212]],.43,8)
  if(kind!=='ATV'){
   const a=cab?-2.434:rover?-.04:-1.19,b=cab?1.376:rover?2.766:.666
   canopy(g,windowBlue,[[1.423,w,a,b],[p.height-.184,w*.84,a+.262,b-.577]],.38,8)
   panel(g,buggy?carbon:frost,0,p.height-.14,(a+b-.316)/2,w*1.66,.144,b-a-.786,0)
  }
  for(const s of sides)for(const z of p.axles){
   const o=part(g,joint,new T.CylinderGeometry(r,r,(p.halfWidth-p.track)*2,12),p.track*s,r,z)
   o.rotation.z=pi/2
  }
  return finish(g)
 })
}

// Both ends of an arm are live. The ball joint follows the upright. The
// chassis bushing and spring cup stay fixed even at full droop.
export function linkage(spring:boolean){
 return shape(spring?'damper':'fork',()=>{
  const g=new T.Group()
  if(spring){
   const helix:XYZ[]=[]
   for(let j=0;j<=54;j++){
    const a=j*Math.PI/4
    helix.push([.071*Math.cos(a),.17+.664*j/54,.071*Math.sin(a)])
   }
   line(g,Au,helix,.017,false,false)
   part(g,nickel,new T.CylinderGeometry(.051,.051,.546,10),0,.648,0)
   part(g,Ti,new T.CylinderGeometry(.032,.032,.484,10),0,.247,0)
   for(const y of [.131,.879])part(g,carbon,new T.CylinderGeometry(.098,.098,.067,12),0,y,0)
  }else{
   for(const s of sides){
    line(g,Ti,[[0,0,.325*s],[0,.54,.206*s],[0,.908,.068*s],[0,1,0]],.046,false,false)
    const b=part(g,carbon,new T.CylinderGeometry(.078,.078,.124,8),0,0,.325*s)
    b.rotation.x=pi/2
   }
   panel(g,nickel,0,.735,0,.084,.085,.299,.024)
   part(g,carbon,new T.IcosahedronGeometry(.089,1),0,1,0)
  }
  return finish(g)
 })
}
