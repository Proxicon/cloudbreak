import * as T from 'three'
import {completeAssembly} from './vehicle-assembly'
import {Au,Ti,ice,joint,nickel,carbon,windowBlue,halfTurn,sides,panel,loft,layer,line,ring,oval,part,range,batchAssembly,type XYZ} from './forge'

// A continuous cambered surface. The chord narrows outboard and the
// trailing edge turns downward near the tip. Trim follows the same loft.
function wingPoint(s:number,t:number,u:number,upper=true,offset=0):XYZ {
 const sweep=4.3*t+1.3*t*t
 const chord=11.9-8.7*t
 const crown=6.25-.61*t-2.75*t**2.7+.46*Math.sin(t*Math.PI)
 const thick=(.94-.67*t)*(.105+.895*Math.sin(u*Math.PI)**.58)
 return [s*(3.18+12.05*t),crown+(upper?thick:-thick)+offset-.42*u,sweep-5.45+chord*u]
}
function foil(g:T.Group,c:number,s:number,t0:number,t1:number,u0:number,u1:number,height:number,solid=false){
 const a:number[]=[],ix:number[]=[],uv:number[]=[]
 const nx=solid?30:Math.max(3,Math.ceil((t1-t0)*22)),ny=solid?20:Math.max(3,Math.ceil((u1-u0)*18))
 for(const upper of solid?[true,false]:[true]){
  const start=a.length/3
  for(let i=0;i<=nx;i++)for(let j=0;j<=ny;j++){
   const t=t0+(t1-t0)*i/nx,u=u0+(u1-u0)*j/ny
   a.push(...wingPoint(s,t,u,upper,height));uv.push(t,u)
   const k=start+i*(ny+1)+j
   if(i&&j){
    const A=k-ny-2,B=k-ny-1,D=k-1
    if((s===1)===upper)ix.push(A,B,k,A,k,D)
    else ix.push(A,k,B,A,D,k)
   }
  }
 }
 if(solid){
  const bottom=(nx+1)*(ny+1)
  const edge=(a:number,b:number)=>{if(s<0)[a,b]=[b,a];ix.push(a,a+bottom,b,b,a+bottom,b+bottom)}
  for(let i=0;i<nx;i++){const k=i*(ny+1);edge(k+ny,k+ny*2+1);edge(k+ny+1,k)}
  for(let j=0;j<ny;j++){const k=nx*(ny+1)+j;edge(j,j+1);edge(k+1,k)}
 }
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(a,3))
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(ix);geo.computeVertexNormals()
 part(g,c,geo)
}
export function starship(ship:T.Group){
 return completeAssembly(starshipAssembly(ship))
}
export function* starshipAssembly(ship:T.Group){
 const lift=layer(ship,'Kestrel • flight frame');lift.position.y=4
 const hull=layer(lift,'Kestrel • pressurised hull');hull.position.y=-4
 // The miner swaps the airframe as a unit. The ramp, landing gear, floats
 // and exhaust stay attached to the same flight and boarding pivots.
 const shell=layer(hull,'Kestrel • flight surfaces')
 const skin=layer(shell,'Armour'),fine=layer(shell,'Service details'),trim=layer(shell,'Trim')
 range(fine,96,57);range(trim,205,63)
 // Forward observation blister and stepped nose glazing.
 loft(skin,carbon,[[-16.6,4.14,.45,.3],[-16.32,4.13,1.52,.69],[-15.3,4.1,2.61,1.14],[-13.5,4.28,3.08,1.44],[-11.4,4.58,2.88,1.47],[-9.6,4.94,2.08,1.2],[-7.8,5.04,1.65,1.07]],.83,40)
 loft(skin,Au,[[-16.68,4.4,.42,.065],[-16.4,4.43,1.55,.123],[-15.3,4.5,2.64,.145],[-13.5,4.6,3.13,.16],[-11.4,4.87,2.96,.157],[-9.7,5.1,2.21,.13]],.84)
 loft(skin,Ti,[[-16.52,4.58,.73,.1],[-16.05,4.75,1.87,.35],[-14.86,4.96,2.53,.67],[-13,5.08,2.87,1.13],[-11.3,5.28,2.66,1.16],[-9,5.39,1.96,.79],[-7,5.28,1.74,.64]],.88)
 loft(skin,windowBlue,[[-16.12,4.99,1.44,.14],[-15.13,5.27,2.35,.51],[-13.36,5.63,2.62,.92],[-11.53,5.86,2.22,.9],[-10.3,5.91,1.33,.6]],.91,40)
 loft(skin,carbon,[[-15.43,5.74,.18,.06],[-13.52,6.37,1.19,.26],[-11.45,6.46,1.41,.46],[-9.43,6.12,1.43,.41],[-6,6.05,1.24,.26]],.8)
 line(trim,Au,[[0,5.14,-16.1],[0,5.94,-15],[0,6.62,-13.5],[0,6.92,-11.6],[0,6.6,-9.49]],.07)
 loft(skin,nickel,[[-11,5,1.85,1.12],[-8,5.1,1.86,1.19],[-5.4,5.07,2.46,1.39],[-2.2,4.94,3.57,1.72],[2.4,4.83,3.9,1.77],[5.9,4.66,3.42,.76]],.55)
 // Leave the cargo bay floor and ramp at their simulation coordinates.
 yield
 panel(skin,carbon,0,.52,0,6.65,.4,10.15)
 panel(skin,nickel,0,2.6,-5.04,6.4,3.9,.38)
 panel(skin,carbon,0,4.48,0,7.2,.76,10.1)
 panel(fine,Au,0,4.06,4.97,6.2,.09,.12)
 for(let n=0;n<12;n++)panel(fine,n%3?nickel:Ti,0,.723,n*.79-4.4,5.84,.025,.68,0)
 loft(skin,Ti,[[-6.22,5.65,.97,.47],[-5.2,5.9,2.6,.89],[-3,6.1,4.74,1.49],[.27,6.35,5.02,1.6],[3,6.47,4.69,1.39],[5.47,6.22,4.36,1.16],[6.7,6.05,3.26,.57]],.71,40)
 loft(skin,carbon,[[-5.71,6.59,.26,.28],[-3.5,7.13,1.27,.67],[.16,7.53,1.65,.73],[4,7.05,1.69,.73],[6,6.42,1.44,.43]],.6)
 for(let i=0;i<10;i++){
  const z=-1.9+i*.67,y=8.22-.038*z-.018*z*z
  panel(trim,i%4?nickel:Au,0,y,z,2.25,.12,.38,.05).rotation.x=.041*z
 }
 const ramp=layer(hull,'Boarding ramp');ramp.position.set(0,.72,5)
 panel(ramp,nickel,0,0,2.7,6,.16,5.4)
 for(let i=0;i<10;i++)panel(ramp,joint,0,.089,.27+i*.53,5.12,.06,.21,0)
 // A recessed exterior face stays on the moving door and clears the walkable side.
 yield
 panel(ramp,carbon,0,-.103,2.81,5.62,.096,4.92)
 panel(ramp,joint,0,-.178,2.85,4.43,.085,2.91)
 for(let j=0;j<7;j++)panel(ramp,j===3?Au:nickel,0,-.229,1.8+j*.344,3.92,.108,.181,.05)
 for(const k of sides){
  panel(ramp,Au,k*2.54,-.154,2.82,.071,.11,4.7)
  panel(ramp,Ti,k*2.79,-.169,2.82,.23,.19,4.64)
  ring(ramp,Au,k*2.81,0,.2,.22,.75).rotation.y=Math.PI/2
  line(trim,Ti,[[k*.48,6.06,6.67],[k*2.44,6.1,6.8],[k*3.53,6.12,6.11]],.088)
  line(fine,ice,[[k*.64,5.97,6.72],[k*2.24,5.99,6.83]],.069,true)
  for(let i=0;i<5;i++){
   const z=-3.84+i*1.84
   panel(trim,carbon,k*3.72,1.75,z,.16,1.87,1.69)
   panel(fine,Au,k*3.81,1.23,z,.083,.12,1.58,0)
   for(let j=0;j<3;j++)panel(fine,nickel,k*3.82,1.68+j*.24,z,.12,.14,1.41,0)
  }
  for(let j=0;j<3;j++)line(fine,j===0?Au:carbon,[[k*(1.54+.35*j),7.87,-1.34],[k*(1.85+.42*j),7.96,.15],[k*(2.11+.41*j),7.81,2.26],[k*(2.35+.42*j),7.53,4.1],[k*(2.6+.3*j),7.12,5.61]],.057)
 }
 const legs:T.Mesh[]=[],jets:T.Mesh[]=[]
 for(const s of sides){
  panel(ramp,Au,s*2.81,.12,2.7,.23,.17,5.33)
  line(fine,Au,[[s*.31,3.8,-16.6],[s*1.64,3.68,-16.05],[s*2.46,3.69,-15.31],[s*2.99,3.81,-13.64],[s*2.86,4.21,-11.64]],.053)
  line(fine,Ti,[[s*.66,3.42,-15.92],[s*2.03,3.34,-15.02],[s*2.58,3.37,-13.4],[s*2.44,3.72,-11.73]],.105)
  for(let j=0;j<6;j++)panel(fine,windowBlue,s*(3.02-.02*j),4.17+j*.05,-13.68+j*.328,.13,.136,.207,0)
  // Recessed rails frame the ATVs and give the doors a panel break at deck height.
  yield
  for(const z of [-3.98,-1.98,.02,2.02,4.02]){
   panel(trim,Ti,s*3.05,1.67,z,.15,1.67,1.73)
   panel(trim,nickel,s*2.958,1.64,z,.033,1.31,1.52,0)
   panel(trim,Au,s*2.924,2.17,z,.027,.067,1.36,0)
  }
  panel(skin,Ti,s*3.38,2.6,0,.61,4.21,10.05)
  panel(skin,carbon,s*3.73,2.86,0,.35,1.4,9.2)
  line(fine,ice,[[s*2.99,3.48,-4.42],[s*2.99,3.48,4.8]],.067,true)
  line(trim,Au,[[s*1.42,4.97,-16.11],[s*2.37,5.24,-15.12],[s*2.67,5.61,-13.38],[s*2.21,5.98,-11.47],[s*1.5,6.26,-10.17]],.073)
  for(const k of [0,1]){
   const z=-14.96+k*1.8
   line(trim,nickel,[[s*(2.44+.21*k),5.38+.25*k,z],[s*(2.21+.24*k),5.66+.4*k,z+.17],[s*(1.44+.32*k),6.08+.45*k,z+.41],[s*.51,6.22+.55*k,z+.6]],.064)
  }
  for(let j=0;j<7;j++)panel(fine,j===3?ice:Au,s*(1.92+.079*j),5.3,-9.3+j*.49,.15,.65,.19,0).rotation.x=.27
  for(let j=0;j<4;j++)line(fine,j?nickel:Au,[[s*1.46,6.11,-9+j*.31],[s*2.08,5.75,-8.81+j*.32],[s*2.28,4.36,-8.5+j*.45]],.06)
  oval(skin,Ti,s*2.78,6.64,-2.34,1.37,1.31,3.51)
  line(trim,Au,[[s*1.19,6.44,-6.2],[s*1.74,7.42,-4.2],[s*1.72,7.95,-1],[s*1.82,7.71,2.1],[s*1.77,7,5.2]],.086)
  // Compound wing with flush inlaid panels and a rolled leading edge.
  yield
  foil(skin,Ti,s,0,1,0,1,0,true)
  foil(trim,Au,s,.21,.985,.052,.096,.042)
  foil(trim,carbon,s,.24,.966,.23,.82,.042)
  for(let j=0;j<6;j++){
   const t=.265+j*.115
   foil(fine,j===0||j===5?nickel:carbon,s,t,t+.107,.28,.8,.08)
   line(fine,j===2?Au:nickel,Array.from({length:9},(_,k)=>wingPoint(s,t+.01,.29+.06*k,true,.091)),.033)
  }
  for(const u of [.02,.87])line(trim,u===.02?Au:carbon,Array.from({length:14},(_,k)=>wingPoint(s,.17+k*.063,u,true,.028)),.06)
  // Outboard housings sit on the tips, with recessed tracking lights.
  const x=15.06*s
  loft(skin,nickel,[[-3,2.17,.31,.31,x],[-2.5,2.26,.54,.56,x],[-.68,2.54,.65,.72,x],[1,2.86,.76,.96,x],[3.19,2.74,.58,.59,x],[3.56,2.72,.32,.32,x]],.76,24)
  for(const [r,z,c] of [[.44,-2.68,Ti],[.38,-2.91,Au],[.23,-3.03,ice]])ring(trim,c,x,2.18,z,r,1.9,c===ice)
  oval(trim,joint,x,2.18,-3.01,.29,.29,.055)
  line(fine,Ti,[[x-s*.51,2.66,-1.87],[x-s*.69,2.85,.63],[x-s*.55,2.94,2.64]],.096)
  ring(trim,Au,x,2.72,3.48,.36);oval(skin,ice,x,2.72,3.56,.21,.15,.065,true)
  line(trim,Au,[[x,2.68,-2.9],[x,3.39,-.53],[x,3.86,1.22],[x,3.46,2.87]],.078)
  // Curved nacelles and independently ribbed shoulders.
  yield
  const e=6*s
  loft(skin,carbon,[[-5.96,4.83,.51,.47,e],[-5.11,4.8,1.41,1.37,e],[-3.48,4.94,2.11,2.07,e],[.53,5,2.32,2.37,e],[4.83,4.71,2.34,2.32,e],[6.42,4.41,2.05,2.04,e],[7.56,4,1.61,1.63,e]],.82,36)
  for(const [r,z,c] of [[1.37,-5.13,nickel],[1.18,-5.48,Ti],[.98,-5.73,Au],[.81,-5.83,carbon],[.61,-5.99,Au]])ring(trim,c,e,4.83,z,r,2)
  oval(trim,joint,e,4.83,-5.94,.65,.65,.104)
  for(let j=-2;j<=2;j++)panel(fine,nickel,e,4.83+j*.174,-6.028,1.03-Math.abs(j)*.102,.086,.07,0)
  for(let j=0;j<15;j++){
   const z=-3.43+j*.57
   const y=4.94-Math.max(z,0)*.053
   const r=2.15+.26*Math.sin((j+.4)/16*Math.PI)
   line(fine,j===0||j===14?Au:joint,Array.from({length:13},(_,i)=>[e+Math.cos(i*Math.PI/12)*r,y+Math.sin(i*Math.PI/12)*(r+.36),z] as XYZ),j===0||j===14?.12:.088)
  }
  for(const a of [-1,1])line(trim,Ti,[[e+a*1.21,6.11,-4.5],[e+a*1.73,6.94,-1.49],[e+a*1.8,6.96,2.4],[e+a*1.7,6.58,4.71],[e+a*1.4,5.91,6.16]],.099)
  for(const [r,z,c] of [[1.82,7.04,Ti],[1.68,7.43,Au],[1.51,7.69,nickel],[1.31,7.72,ice],[.77,7.72,ice]])ring(skin,c,e,4,z,r,1.62,c===ice)
  oval(skin,joint,e,4,7.54,1.58,1.58,.18)
  for(let j=0;j<24;j++){
   const a=j*Math.PI/12
   panel(fine,nickel,e+Math.cos(a)*1.06,4+Math.sin(a)*1.06,7.75,.35,.062,.16,0).rotation.z=a+.22
  }
  // Fair the lift fans into the wing undersides and frame the moving pads.
  yield
  oval(skin,carbon,s*9,4.67,2,.99,1.28,1.3)
  for(const y of [3.63,3.89,4.08])ring(trim,y===3.89?Au:nickel,9*s,y,2,.808).rotation.x=halfTurn
  for(const z of [-4,4]){
   const foot=part(hull,carbon,new T.CylinderGeometry(.57,.82,.4,24),s*3.6,.2,z)
   legs.push(foot)
   part(foot,Ti,new T.CylinderGeometry(.23,.29,1.38,20),0,.86,0)
   part(foot,Au,new T.CylinderGeometry(.41,.42,.18,20),0,.44,0)
   for(const a of [-1,1])line(foot,nickel,[[0,.32,0],[s*.41,1.56,.84*a]],.107)
  }
 }
 for(const section of [skin,trim,fine,ramp]){
  yield
  yield* batchAssembly(section,section===skin||section===ramp)
 }
 return {hull,lift,ramp,legs,jets}
}
