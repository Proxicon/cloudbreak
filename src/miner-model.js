import * as T from 'three'
import {Ti,Au,nickel,metal,layer,sides} from './forge.ts'

// Both the lunar cutter and the orbital tractor read these points on the
// actual aperture planes. Negative Z is forward in the flight frame.
export const mounts=[[-5.4,3.05,-14],[5.4,3.05,-14],[-10.95,4.54,-10.7],[10.95,4.54,-10.7]]

const porcelain=0xe9e4db,ash=0xcec8bd,ochre=0xffae1c,bronze=0xa26119
const black=0x11161c,edge=0x454952,slate=0x33383f,ink=0x20242b
const teal=0x42f4ed,ice=0xb5ffff,amber=0xff9221,hot=0xffeabe
const tau=Math.PI*2
const colour=new T.Color()
const clipped=(x,y,z,w,h,b)=>{
  const a=w/2,d=h/2
  return [[-a+b,-d],[a-b,-d],[a,-d+b],[a,d-b],[a-b,d],[-a+b,d],[-a,d-b],[-a,-d+b]]
    .map(([u,v])=>[x+u,y+v,z])
}

// Batch the clipped panels into shared indexed castings. Duplicate the
// vertices across machined edges, smooth only around turned surfaces.
class Casting {
  points=[]
  colours=[]
  indices=[]
  add(c,points){
    const start=this.points.length/3
    colour.setHex(c)
    for(const p of points){
      this.points.push(...p)
      this.colours.push(colour.r,colour.g,colour.b)
    }
    return start
  }
  face(c,points){
    const k=this.add(c,points)
    for(let i=1;i<points.length-1;i++)this.indices.push(k,k+i,k+i+1)
  }
  band(c,a,b){
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length
      this.face(c,[a[i],a[j],b[j],b[i]])
    }
  }
  // Sections list station, height of centre, breadth, depth and shoulder cut.
  shell(c,x,sections){
    let previous
    for(const [z,y,w,h,cut] of sections){
      const row=clipped(x,y,z,w,h,cut)
      if(previous)this.band(c,previous,row)
      else this.face(c,row.slice().reverse())
      previous=row
    }
    this.face(c,previous)
  }
  block(c,x,y,z,w,h,d,b=.09,roll=0){
    const bevel=Math.min(b,w*.29,h*.29,d*.29)
    const row=(offset,i)=>{
      const loop=clipped(0,0,z+offset,w-i*2,h-i*2,Math.min(b-i*.56,(w-i*2)*.4,(h-i*2)*.4))
      const cos=Math.cos(roll),sin=Math.sin(roll)
      return loop.map(([u,v,t])=>[x+u*cos-v*sin,y+u*sin+v*cos,t])
    }
    const a=row(-d/2,bevel),b1=row(d/2,bevel)
    this.face(c,a.slice().reverse())
    if(bevel>.04){
      const front=row(-d/2+bevel,0),back=row(d/2-bevel,0)
      this.band(c,a,front);this.band(c,front,back);this.band(c,back,b1)
    }else this.band(c,a,b1)
    this.face(c,b1)
  }
  // Flush maintenance hatch on a sloped deck, with a recessed perimeter,
  // rolled lip and four hex drivers. The incline is dy/dz in hull space.
  hatch(c,x,y,z,w,d,slope){
    const loop=(height,inset)=>clipped(0,0,0,w-inset*2,d-inset*2,.16)
      .map(([a,b])=>[x+a,y+height-slope*b,z-b])
    const outline=loop(0,0),seal=loop(.015,.041),plate=loop(.054,.087)
    this.band(ink,outline,seal)
    this.band(ash,seal,plate)
    this.face(c,plate)
    for(const s of sides)for(const t of sides){
      const u=(w/2-.22)*s,v=(d/2-.22)*t
      this.face(edge,Array.from({length:6},(_,i)=>{
        const a=u+.064*Math.cos(i*tau/6),b=v+.064*Math.sin(i*tau/6)
        return [x+a,y+.074-slope*b,z-b]
      }))
    }
  }
  // The final colour of each ring is the finish of the next annulus.
  turn(x,y,z,profile,down=false,n=40){
    let previous,finish
    for(const [depth,r,c] of profile){
      const row=Array.from({length:n},(_,i)=>{
        const u=r*Math.cos(tau*i/n),v=r*Math.sin(tau*i/n)
        return down?[x+u,y-depth,z+v]:[x+u,y+v,z+depth]
      })
      if(previous){
        const start=this.add(finish,previous)
        this.add(finish,row)
        for(let j=0;j<n;j++){
          const a=start+j,b=start+(j+1)%n
          this.indices.push(a,b,b+n,a,b+n,a+n)
        }
      }
      previous=row;finish=c
    }
  }
  rail(c,r,waypoints){
    const curve=new T.CatmullRomCurve3(waypoints.map(p=>new T.Vector3(...p)))
    const tube=new T.TubeGeometry(curve,waypoints.length*3,r,8)
    const offset=this.points.length/3
    const a=tube.attributes.position
    for(let i=0;i<a.count;i++)this.add(c,[[a.getX(i),a.getY(i),a.getZ(i)]])
    for(const i of tube.index.array)this.indices.push(i+offset)
    tube.dispose()
  }
  mesh(name,material,shadow=false){
    const g=new T.BufferGeometry()
    const uv=[]
    for(let i=0;i<this.points.length;i+=3){
      const x=this.points[i],y=this.points[i+1],z=this.points[i+2]
      uv.push(.31*(x+.72*z),.31*(y+.41*z))
    }
    g.setAttribute('position',new T.Float32BufferAttribute(this.points,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.colours,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setIndex(this.indices)
    g.computeVertexNormals()
    const o=new T.Mesh(g,material)
    o.name=name;o.castShadow=shadow;o.receiveShadow=material.isMeshStandardMaterial
    return o
  }
}

function projector({body,detail,fine,lit},x,y,z,circular){
  if(!circular){
    body.shell(edge,x,[[z+.49,y,3.24,2.67,.72],[z+.6,y,3.62,2.97,.8],
      [-11.75,3.14,3.84,3.33,.77],[-8,3.52,4.03,4.4,.82],[-4,3.75,4.31,4.8,.83]])
    body.shell(porcelain,x,[[z+1.02,3.69,3.35,2.22,.66],[-10.1,4.01,3.72,2.92,.67],
      [-8.61,4.21,3.77,3.04,.68],[-7.32,4.3,3.71,2.98,.72]])
    detail.shell(ochre,x,[[-11.88,3.36,3.95,3.53,.73],[-11.41,3.41,3.96,3.58,.76]])
    detail.block(slate,x,5.56,-9.6,1.76,.47,1.9,.2)
    detail.block(ochre,x,5.82,-9.6,.86,.1,.82)
    // The stepped baffle recedes from the graphite lens hood.
    let last
    for(const [d,w,h,b,c] of [[.55,3.24,2.61,.7,ink],[.06,3.12,2.46,.64,edge],
      [-.03,2.97,2.34,.61,black],[-.035,2.46,1.89,.51,nickel],[.07,2.29,1.68,.46,0x1b5760],
      [.27,1.96,1.3,.28,0x218e94],[.34,1.59,.98,.18,teal],[.42,1.39,.76,.14,0x136e75]]){
      const loop=clipped(x,y,z+d,w,h,b)
      if(last)(c===teal?lit:detail).band(c,loop,last)
      last=loop
    }
    detail.face(black,last.reverse())
    lit.block(ice,x,y-.25,z+.32,1.22,.19,.11)
    for(const s of sides){
      fine.block(Ti,x+.97*s,y+.87,z-.07,.47,.08,.13,.035,-.6*s)
      fine.block(Ti,x+.97*s,y-.87,z-.07,.47,.08,.13,.035,.6*s)
    }
    return
  }
  body.turn(x,y,z,[[.25,.68,ink],[.07,.96,nickel],[0,1.05,edge],[.06,1.19,black],
    [.4,1.31,edge],[.58,1.42,slate],[1.25,1.52]])
  detail.turn(x,y,z,[[.4,.05,bronze],[.22,.43,Au],[.17,.53,black],[.25,.62,ochre],
    [.26,.73,bronze],[.12,.82,Ti],[.06,.87]])
  lit.turn(x,y,z,[[.28,.03,hot],[.2,.33,amber],[.18,.46]])
  for(let i=0;i<20;i++){
    const a=tau*i/20
    lit.block(i%5?amber:hot,x+.735*Math.cos(a),y+.735*Math.sin(a),z+.11,.11,.13,.08,.02,a)
    if(i%2===0)fine.block(nickel,x+1.16*Math.cos(a),y+1.16*Math.sin(a),z+.16,.13,.12,.3,.04,a)
  }
  for(const a of [-.86,0,.86]){
    const u=x-1.68*Math.sin(a),v=y+1.68*Math.cos(a)
    detail.block(ink,u,v,z+.71,1.14,.48,.5,.14,a)
    lit.block(amber,u,v,z+.44,.84,.19,.11,.045,a)
    lit.block(hot,u,v,z+.375,.6,.072,.04,.02,a)
  }
}

function turbine({body,detail,fine,lit},x){
  // The burner is anchored at (±6,4,7.6), with the lip ahead of the plume.
  body.turn(x,4,7.6,[[-4,2.41,ink],[-1.5,2.31,edge],[-.52,2.22,black],[-.38,2.21,nickel],
    [-.13,2.15,Ti],[0,2.02,edge],[.04,1.91,black],[-.16,1.76,ink],[-1,1.59]])
  body.turn(x,4,7.6,[[-1.35,1,black],[-.42,.88,edge],[-.29,.73,ink],[-.26,.64,black],[-.41,.02]])
  lit.turn(x,4,7.6,[[-.76,1.72,0x147c89],[-.5,1.49,teal],[-.57,1.26,0x2594a4],[-.99,.81]])
  for(let i=0;i<30;i++){
    const a=tau*i/30
    detail.block(slate,x+Math.cos(a)*1.34,4+Math.sin(a)*1.34,7.1,.95,.097,.67,.044,a+.27)
    if(!(i%3))fine.block(nickel,x+Math.cos(a)*.93,4+Math.sin(a)*.93,7.05,.14,.09,.34,.03,a)
  }
}

// Side stencils are cut as geometry so they have the same weight and
// correct reading direction on either side in both rendering paths.
const strokes={
  K:[[0,0,0,1],[.03,.4,.57,1],[.2,.6,.58,0]],
  E:[[0,0,0,1],[0,0,.55,0],[0,.5,.43,.5],[0,1,.55,1]],
  S:[[.55,1,0,1],[0,1,0,.52],[0,.52,.55,.52],[.55,.52,.55,0],[.55,0,0,0]],
  T:[[-.03,1,.58,1],[.28,1,.28,0]],
  R:[[0,0,0,1],[0,1,.49,1],[.53,.98,.53,.51],[.53,.51,0,.51],[.22,.5,.57,0]],
  L:[[0,1,0,0],[0,0,.56,0]]
}
function livery({detail,fine},s){
  const paint=(c,x,points)=>detail.face(c,points.map(([z,y])=>[s*x,y,z]).reverse())
  // Side cheeks are planar between two raised yellow retaining straps.
  const plate=[[-5.91,4.2],[3.45,4.2],[4.58,5.86],[4.58,6.73],[-5.91,6.73]]
  paint(porcelain,14.07,s>0?plate:plate.reverse())
  const stripe=[[-5.91,4.2],[-2.13,4.2],[-2.99,6.73],[-5.91,6.73]]
  paint(ochre,14.09,s>0?stripe:stripe.reverse())
  const stroke=(x1,y1,x2,y2,w)=>{
    const r=w*.5/Math.hypot(x2-x1,y2-y1)
    const a=(x2-x1)*r,b=(y2-y1)*r
    const outline=[[x1-a+b,y1-b-a],[x2+a+b,y2+b-a],[x2+a-b,y2+b+a],[x1-a-b,y1-b+a]]
    paint(ink,14.115,outline.reverse().map(([u,v])=>[.62-s*(.97*(u+.19*v)),4.95+v*1.12]))
  }
  for(let i=0;i<7;i++){
    for(const [x,y,u,v] of strokes['KESTREL'[i]]){
      const z=(i-3.35)*.85
      stroke(z+x,y,z+u,v,.185)
    }
  }
  for(let i=0;i<3;i++){
    const u=s===1?3.88+i*.56:-5.07+i*.56
    stroke(u,0,u,1,.275)
  }
  for(const z of [-5.49,-1.9,3.27]){
    for(const y of [4.44,6.49])fine.block(edge,14.13*s,y,z,.09,.115,.116,.028)
  }
}

function gondola(parts,s){
  const {body,detail,fine,lit}=parts,x=s*10.95
  // Independent upper casings and armoured battery trays allow a deep
  // break in the silhouette below the enamelled cheek.
  body.shell(ink,x,[[-9.95,4.88,3.84,3.58,1.02],[-9.12,4.88,4.61,4.37,1.09],
    [-6.68,4.82,5.94,5.17,1.15],[-3.89,4.88,6.12,5.7,1.26],[4.3,4.88,6.12,5.7,1.26],
    [6.82,4.86,5.91,5.22,1.12],[7.34,4.81,5.31,4.73,1.05]])
  body.shell(porcelain,x,[[-8.99,5.49,4.3,3.16,.79],[-8.68,5.48,4.79,3.43,.92],
    [-6.71,5.77,5.92,3.82,1.01],[-3.79,5.99,6.12,4.1,1.12],
    [4.47,5.99,6.12,4.1,1.12],[5.63,5.8,5.89,3.87,1.07]])
  for(const z of [-6.27,4.97]){
    const y=z<0?5.79:5.97
    body.shell(ochre,x,[[z-.46,y,6.15,4.05,1.06],[z-.37,y,6.29,4.37,1.12],
      [z+.33,y,6.29,4.37,1.12],[z+.45,y,6.15,4.09,1.06]])
    for(const a of sides){
      fine.block(edge,x+a*2.15,y+1.46,z,.32,.53,.17,.07,-a*.65)
      fine.block(black,x+a*3.15,y-.24,z,.16,.69,.35,.1)
    }
  }
  fine.hatch(porcelain,x,7.45,-7.79,2.64,1.59,.257)
  fine.hatch(porcelain,x,7.9,-5.19,2.93,.58,.12)
  detail.block(black,x,8,-.04,3.84,.34,8.42,.17)
  detail.block(edge,x,8.13,.08,3.55,.17,8.13,.07)
  for(let j=0;j<11;j++){
    const z=-3.65+.73*j
    detail.block(ink,x,8.28,z,3.49,.38,.53,.1)
    fine.block(edge,x,8.45,z-.15,3.25,.09,.24,.035)
    for(const a of sides)fine.block(nickel,x+a*1.73,8.23,z,.17,.21,.23,.055)
  }
  for(const z of [-4.63,4.51]){
    detail.rail(ochre,.126,[[x-1.33,7.94,z],[x-1.13,8.42,z],[x-.85,8.52,z],
      [x+.85,8.52,z],[x+1.13,8.42,z],[x+1.33,7.94,z]])
    for(const a of sides)fine.block(slate,x+1.23*a,8.13,z,.41,.27,.45)
  }
  for(const dz of [-3.48,.32,3.6]){
    detail.block(dz===.32?edge:slate,x+2.61*s,3.27,dz,1.04,1.12,3.18,.19)
    fine.block(nickel,x+3.15*s,3.31,dz,.064,.51,2.41)
  }
  body.shell(slate,x,[[-8.77,2.81,3.59,1.22,.4],[-6.88,2.21,5.01,1.99,.54],
    [5.83,2.19,5.37,2.13,.61],[6.74,2.64,4.6,1.82,.58]])
  for(const z of [-5.83,4.41]){
    body.turn(x,0,z,[[-1.85,2.16,ink],[-1.19,2.13,edge],[-.93,1.93,black],
      [-.87,1.55,nickel],[-.69,1.49,black],[-.65,1.28,0x166570],[-.43,1.05,ink],[-.4,.02]],true,28)
    lit.turn(x,0,z,[[-.65,1.28,teal],[-.49,1.12,ice],[-.46,.71]],true,28)
    fine.turn(x,0,z,[[-1.06,2.06,nickel],[-1.01,2.06]],true,28)
  }
  // The compact fracture cannon is faired into the outboard battery tray.
  // Its bore follows the existing weapon mount, independently of mining.
  const gun=15.06*s
  body.shell(slate,gun,[[-3.03,2.18,1.21,1.19,.33],[-2.23,2.23,1.4,1.41,.38],
    [.18,2.4,1.54,1.59,.43],[2.8,2.56,1.18,1.17,.32]])
  body.block(ink,14.06*s,2.35,-.16,1.42,1.27,4.91,.23)
  body.shell(slate,14.21*s,[[-2.54,2.56,1.57,1.09,.26],[-1.47,2.91,2.01,1.33,.36],
    [1.63,2.97,1.96,1.39,.39],[2.31,2.79,1.87,1.08,.38]])
  detail.turn(gun,2.18,-3.18,[[.34,.08,black],[.14,.33,bronze],[0,.41,ochre],[0,.55,edge],[.19,.62]])
  detail.block(edge,gun,2.49,2.77,1.08,.93,.25,.13)
  detail.block(ink,gun,2.49,2.94,.78,.57,.13)
  for(const z of [-1.8,1.62])detail.block(nickel,gun,2.33,z,1.55,1.54,.2,.3)
  // Triple rear running lamps with independent gaskets and reflector cups.
  body.shell(edge,x,[[6,5.1,5.63,5.09,1],[7.36,5.1,5.12,4.58,.87],[7.67,5.1,4.83,4.27,.81]])
  body.block(black,x,5.1,7.72,4.01,3.55,.37,.48)
  for(const a of sides){
    detail.block(ink,x+a*2.01,5.1,7.74,.22,2.74,.17,.055)
    fine.block(nickel,x+a*2.01,5.1,7.84,.093,1.34,.075,.024)
    for(const t of sides)fine.block(ash,x+a*1.96,5.1+t*1.21,7.87,.128,.12,.11,.03)
  }
  detail.block(slate,x,5.1,7.96,3.62,3.23,.23,.38)
  for(const y of [4.16,5.1,6.04]){
    detail.block(black,x,y,8.14,3.28,.84,.32,.18)
    detail.block(bronze,x,y,8.27,3.06,.64,.16,.13)
    lit.block(amber,x,y,8.34,2.88,.5,.13,.11)
    lit.block(hot,x,y,8.42,2.71,.37,.08,.09)
    for(const a of sides)fine.block(nickel,x+1.74*a,y,8.14,.134,.13,.1,.03)
  }
  livery(parts,s)
}

function drive(parts,s){
  const {body,detail,fine}=parts,x=6*s
  body.shell(slate,x,[[-9.61,3.84,3.05,3.7,.74],[-7.39,3.95,3.94,4.51,.8],
    [-4.45,4.39,4.36,5.41,1.11],[3.87,4.27,4.45,5.19,1.04],[5.65,4.13,4.15,4.43,.91]])
  body.block(ink,x,6.76,.04,3.56,.71,10.9,.26)
  for(let i=0;i<11;i++){
    const z=-3.55+.66*i
    detail.block(ink,x,7.25,z,3.04,.96,.43,.22)
    fine.block(edge,x,7.63,z,2.21,.17,.41,.075)
  }
  for(const z of [-5.45,4.77]){
    body.block(edge,x,6.74,z,3.96,1.42,2.05,.41)
    detail.block(slate,x,7.39,z,2.25,.33,1.59,.12)
    detail.block(ochre,x,7.57,z,.86,.12,.43)
    for(const a of sides){
      detail.block(ink,x+a*1.52,7.23,z,.35,.49,1.78,.09)
      fine.block(ochre,x+a*1.52,7.51,z,.23,.11,.57,.05)
    }
    for(const a of sides)fine.block(nickel,x+a*.89,7.56,z,.12,.11,.11,.03)
  }
  turbine(parts,x)
}

function cabin({body,detail,fine,lit,glass}){
  body.shell(ink,0,[[-16.52,2.21,3.97,1.34,.32],[-15.62,2.13,5.58,2.06,.58],
    [-14,2.04,6.32,2.53,.67],[-7,2.19,7.19,2.87,.61],[-4.85,2.34,7.4,3.5,.57]])
  body.shell(porcelain,0,[[-16.39,2.86,3.83,.39,.17],[-15.53,3.05,5.1,.54,.21],
    [-13.87,3.22,6.21,.5,.19],[-7,3.43,7.16,.58,.2],[-5,3.75,6.87,.62,.19]])
  body.block(black,0,3.42,-10.3,5.54,.51,8.97,.17)
  detail.block(slate,0,3.69,-12.53,4.64,.67,1.01,.2)
  detail.block(black,0,4,-12.59,3.15,.25,.72,.12)
  for(let j=-2;j<=2;j++)lit.block(j===2?amber:teal,j*.54,4.117,-12.59,.42,.062,.22)
  body.block(black,0,5.02,-5.62,6.39,3.81,1.09,.41)
  // Bent windshield. Barrel hoop and sill follow the same glass corners.
  const ribs=[[-15.83,3.09,1.16,3.32,1.51],[-13.61,3.48,1.55,4.82,2.8],
    [-7.73,3.71,2.06,6.71,3.14],[-6.09,3.78,1.86,6.75,3.27]]
    .map(([z,y,a,h,w])=>[[-w,y,z],[-a,h,z],[a,h,z],[w,y,z]])
  for(let i=1;i<ribs.length;i++){
    for(let j=0;j<3;j++){
      const [a,b]=ribs[i-1].slice(j,j+2),[u,v]=ribs[i].slice(j,j+2)
      glass.face(0x1b4d5a,[a,u,v,b])
    }
  }
  for(let i=0;i<ribs.length;i++){
    const [a,b,c,d]=ribs[i]
    for(const pair of [[a,b],[b,c],[c,d]])detail.rail(slate,i===1?.087:.15,pair)
  }
  for(const i of [0,1,2,3]){
    const points=ribs.map(r=>r[i])
    body.rail(ink,i===1||i===2?.15:.22,points)
    detail.rail(Ti,.075,points.map(([x,y,z])=>[x,y+.112,z]))
  }
  detail.block(edge,0,4.56,-8.53,2.14,2.26,.69,.32)
  detail.block(ink,0,3.91,-9.47,2.03,.57,2.31,.23)
  detail.block(slate,0,5.71,-8.64,1.66,.93,.63,.25)
  detail.block(nickel,0,5.79,-8.96,1.37,.66,.21,.16)
  for(const s of sides){
    fine.block(ochre,.66*s,4.87,-8.89,.18,1.25,.13)
    fine.block(Au,.66*s,4.14,-9.57,.19,.18,1.13)
    detail.block(slate,s*1.26,4.09,-9.69,.39,1.02,2.28,.14)
    detail.block(ink,s*2.33,3.79,-10.27,.58,.75,4.15,.13)
    for(const z of [-11.63,-10.53,-9.43]){
      fine.block(nickel,s*2.33,4.17,z,.53,.09,.86)
      lit.block(teal,s*2.33,4.22,z,.28,.06,.61)
    }
    detail.block(edge,2.07*s,2.42,-15.78,1.37,1.02,.91,.24,s*.19)
    detail.block(black,2.07*s,2.42,-16.24,1.21,.86,.17,.13,s*.19)
    lit.block(amber,2.07*s,2.42,-16.34,1.03,.61,.09,.09,s*.19)
    lit.block(hot,2.07*s,2.42,-16.39,.91,.49,.07,.07,s*.19)
  }
  body.block(slate,0,1.41,-16.35,4.8,.84,.73,.23)
  detail.block(ochre,0,1.42,-16.74,4.36,.62,.09,.07)
  for(let i=-2;i<=2;i++)detail.face(ink,[[-.4,-.27],[0,-.27],[.4,.27],[0,.27]]
    .map(([u,v])=>[u+i*.82,v+1.42,-16.81]).reverse())
  detail.block(black,0,2.18,-16.51,2.02,.63,.37,.13)
  detail.block(nickel,0,2.18,-16.76,1.43,.16,.21,.08)
}

function cargo({body,detail,fine,lit,door}){
  // Common ramp pivot is at (0,.72,5). Its raised outer face clears the
  // frame at y=6.12 and its walkable face remains unchanged when down.
  body.block(ink,0,.52,0,6.65,.4,10.15,.13)
  body.block(ink,0,2.6,-5.04,6.39,3.9,.37,.18)
  body.block(slate,0,5.63,0,7.2,1.12,9.99,.28)
  detail.block(black,0,2.7,-4.76,4.76,3.38,.33,.22)
  detail.block(edge,0,2.6,-4.52,4.32,2.89,.2,.17)
  lit.block(hot,0,4.47,-4.54,2.88,.11,.12)
  door.block(ink,0,-.177,2.73,5.68,.21,5.23,.08)
  for(let i=0;i<12;i++)detail.block(nickel,0,.72,i*.79-4.4,5.94,.042,.7)
  for(const s of sides){
    body.block(slate,s*3.46,2.93,0,.83,5.43,10.08,.22)
    for(let i=0;i<5;i++){
      const z=2*i-4
      detail.block(ink,3.02*s,2.84,z,.22,3.78,1.92,.12)
      fine.block(edge,2.9*s,2.95,z,.12,2.51,1.71,.11)
      fine.block(ochre,2.83*s,2.76,z,.08,.17,1.26)
      fine.block(nickel,2.81*s,3.41,z,.06,.22,.55)
      lit.block(hot,2.89*s,1.34,z,.09,.095,1.46)
    }
    lit.block(hot,2.92*s,4.5,0,.13,.14,9.12)
    body.block(ink,s*3.46,3.48,5.21,.84,5.76,.77,.17)
    detail.block(edge,s*3.47,3.38,5.66,.51,5.33,.29,.13)
    for(const y of [1.04,2.57,4.16,5.83]){
      detail.block(black,s*3.5,y,5.86,.66,.52,.28,.099)
      fine.block(nickel,s*3.5,y,6.03,.19,.22,.08)
    }
    door.block(ochre,s*2.64,-.285,2.76,.38,.09,4.99)
    for(let i=0;i<6;i++)door.block(ink,s*2.64,-.354,.72+.78*i,.38,.09,.32)
  }
  for(let i=0;i<6;i++){
    const z=.91+.735*i
    door.block(edge,0,-.31,z,4.83,.23,.72,.14)
    door.block(black,0,-.441,z,4.23,.07,.39)
    for(let j=-7;j<=7;j++)door.block(slate,.266*j,-.47,z,.054,.058,.34)
  }
  body.block(ink,0,6.34,5.45,7.21,.67,1.33,.15)
  detail.block(nickel,0,6.39,6.11,5.82,.31,.34,.087)
  for(const s of sides)detail.block(ochre,s*2.38,6.39,6.32,.25,.36,.17)
}

function roof({body,detail,fine,lit}){
  body.shell(porcelain,0,[[-6.58,6.36,5.92,1.48,.51],[-5.71,6.52,7.24,2.06,.68],
    [-3.14,6.81,7.8,2.47,.91],[3.81,6.82,7.93,2.57,.89],
    [5.97,6.76,7.51,1.46,.51],[6.12,6.72,7.25,1.31,.43]])
  body.block(slate,0,6.99,-6.69,2.59,.99,1.06,.18)
  detail.block(black,0,7.03,-7.21,2.09,.76,.2,.13)
  lit.block(hot,0,7.04,-7.36,1.77,.49,.12)
  body.block(ink,0,8.01,-.86,4.98,.35,7.3,.23)
  detail.block(edge,0,8.16,-.86,4.49,.23,6.72,.11)
  for(let i=0;i<8;i++)detail.block(ink,0,8.36,-3.51+i*.74,3.59,.32,.52,.11)
  body.block(slate,0,8.02,4.13,4.82,.76,2.45,.25)
  detail.block(ink,0,8.37,4.12,4.15,.27,1.73,.16)
  detail.block(edge,0,8.56,4.13,2.08,.32,1.62,.15)
  detail.block(ink,0,8.68,4.14,.58,.18,.66,.11)
  detail.block(black,0,8.85,4.14,.14,.26,.15)
  for(const s of sides){
    const x=1.62*s
    fine.hatch(porcelain,2.14*s,7.77,5.12,2.02,1.24,-.286)
    fine.hatch(porcelain,2.01*s,7.82,-4.29,1.68,2.09,.19)
    detail.rail(ochre,.126,[[x,8,-3.72],[x,8.62,-3.37],[x,8.69,-2.74],
      [x,8.69,.95],[x,8.62,1.51],[x,8,1.88]])
    for(const z of [-3.63,1.74])fine.block(slate,x,8.38,z,.47,.29,.49,.098)
    detail.block(ink,s*1.61,6.95,6.21,.72,.91,.28,.11)
    detail.block(ochre,s*1.61,6.96,6.4,.33,.76,.25,.084)
    fine.block(nickel,s*1.61,6.82,6.53,.18,.18,.11,.05)
    fine.block(ash,s*2.62,7.05,6.11,.73,.39,.19)
    for(const z of [-3,0,3]){
      fine.block(ash,2.79*s,7.91,z,.43,.22,2.8)
      fine.block(edge,2.76*s,8.07,z+1.11,.125,.11,.135,.04)
    }
  }
}

function underside({detail,fine},s){
  // Heat shields around the outboard lift jets. Keep the central jets
  // clear of the extending feet, ramp hinge and boarding lane.
  detail.turn(9*s,1.14,2,[[-.71,.95,slate],[-.17,.96,nickel],[-.07,.91,ink],
    [0,.82,Au],[.01,.75,edge],[-.04,.69,black],[-.03,.03]],true,20)
  const x=s*10.95
  detail.block(ink,x,1.14,-.66,3.34,.26,5.58,.12)
  detail.block(edge,x,1,-.66,2.77,.18,5.1,.07)
  for(let i=0;i<6;i++){
    const z=-2.57+.72*i
    fine.block(black,x,.92,z,2.34,.14,.52,.06)
    fine.block(nickel,x,.84,z+.19,2.08,.06,.095,.03)
  }
  detail.block(slate,s*1.58,.29,0,2.56,.22,7.39,.09)
  detail.block(ink,s*1.58,.17,0,2.12,.09,6.94)
  for(const z of [-2.23,0,2.23]){
    fine.block(edge,s*1.58,.12,z,1.91,.13,2.09,.06)
    fine.block(ochre,s*1.07,.058,z-.68,.45,.053,.23,.023)
  }
  detail.block(slate,s*1.3,.69,-10.21,2.32,.42,6.71,.15)
  detail.block(ink,s*1.3,.46,-10.21,1.7,.14,5.79,.053)
  for(let i=0;i<7;i++)fine.block(edge,s*1.3,.35,i*.7-12.31,1.48,.14,.51,.05)
  detail.rail(nickel,.12,[[s*5.81,1.73,-11.04],[s*5.81,1.27,-10.2],
    [s*5.81,1.26,-6],[s*5.81,1.8,-4.58]])
}

function cast(){
  const parts=Object.fromEntries(['body','detail','fine','lit','glass','door'].map(k=>[k,new Casting()]))
  const paint=metal(Ti).clone()
  paint.color.setHex(0xffffff);paint.vertexColors=true
  paint.metalness=.38;paint.roughness=.53
  const pane=paint.clone()
  pane.transparent=true;pane.opacity=.46;pane.depthWrite=false;pane.roughness=.19
  pane.roughnessMap=null;pane.envMapIntensity=.4
  const light=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})
  for(const [x,y,z] of mounts)projector(parts,x,y,z,Math.abs(x)>8)
  for(const s of sides){gondola(parts,s);drive(parts,s);underside(parts,s)}
  cabin(parts);cargo(parts);roof(parts)
  return {
    body:parts.body.mesh('Miner • pressure hull',paint,true),
    detail:parts.detail.mesh('Miner • vents and optics',paint),
    fine:parts.fine.mesh('Miner • clips and seals',paint),
    lit:parts.lit.mesh('Miner • running lights',light),
    glass:parts.glass.mesh('Miner • canopy',pane),
    door:parts.door.mesh('Miner • ribbed door',paint)
  }
}

let mould
const kits=new WeakMap()
export function fitMiner(hull,active,d){
  let kit=kits.get(hull)
  if(!kit&&active){
    mould??=cast()
    const rack=layer(hull,'Miner • twin ore gondolas')
    const original=hull.getObjectByName('Kestrel • flight surfaces')
    const ramp=hull.getObjectByName('Boarding ramp')
    const {body,detail,fine,lit,glass,door}=Object.fromEntries(
      Object.entries(mould).map(([k,v])=>[k,v.clone()]))
    rack.add(body,detail,fine,lit,glass)
    ramp?.add(door)
    kit={rack,original,detail,fine,door}
    kits.set(hull,kit)
  }
  if(!kit)return
  if(kit.original)kit.original.visible=!active
  kit.rack.visible=!!active
  kit.detail.visible=d<(kit.detail.visible?340:295)
  kit.fine.visible=d<(kit.fine.visible?112:94)
  kit.door.visible=!!active&&kit.detail.visible
}
