import * as T from 'three'
import {veinRadius} from './space-mining.js'
import {sequence} from './asteroids.js'

const V=T.Vector3
const smooth=T.MathUtils.smoothstep
const up=new V(0,1,0)

// Shots hit the simulation shell. Find the corresponding facet on this
// particular rock, including the underside, landing shelf and cavern walls.
function facet(positions,impact,giant){
  const triangle=new T.Triangle(),point=new V(),center=new V(),normal=new V()
  let best=Infinity
  for(let i=0;i<positions.count;i+=3){
    triangle.a.fromBufferAttribute(positions,i)
    triangle.b.fromBufferAttribute(positions,i+1)
    triangle.c.fromBufferAttribute(positions,i+2)
    triangle.closestPointToPoint(impact,point)
    const d=impact.distanceToSquared(point)
    if(d>=best||triangle.getArea()<1e-12)continue
    best=d
    center.copy(point)
    triangle.getNormal(normal)
  }
  if(!giant&&normal.dot(center)<0)normal.negate()
  return {center,normal}
}

// Rebuild only a fractured host, retaining the actual rock triangles.
// Carve the fault into that mesh so even edge-on there is no floating decal.
export function fracturedStone(source,b,face,ore,spent){
  const giant=b.size==='giant',turn=giant?0:b.seed
  const hit=new V().subVectors(face,b).divideScalar(b.r).applyAxisAngle(up,-turn)
  const {position,color}=source.attributes
  const {center,normal}=facet(position,hit,giant)
  const random=sequence(b.seed)
  const along=new V().crossVectors(Math.abs(normal.y)>.95?new V(1,0,0):up,normal)
    .normalize().applyAxisAngle(normal,(random()-.5)*1.65)
  const across=new V().crossVectors(normal,along)
  const size=veinRadius(b)/b.r,phase=random()*6
  const points=[],tints=[],uv=[],grain=giant?11:1.7
  const tint=new T.Color(),metal=new T.Color(ore)
  const chip=new T.Color(0xffedcb),slate=new T.Color(0x382f31)
  const delta=new V(),tip=new V(),dark=new T.Color(0x201e23)
  let nearest=Infinity
  // A tapering, kinked mineral lens with two fine subsidiary faults. The
  // centreline passes through the impact regardless of the rock's seed.
  function vertex(p){
    // Each split creates a midpoint shared by two or more subtriangles.
    // Keep the flat normals but evaluate the mineral pattern just once.
    if(p.sample!==undefined){
      const i=p.sample,j=i/3*2
      points.push(points[i],points[i+1],points[i+2])
      tints.push(tints[i],tints[i+1],tints[i+2])
      uv.push(uv[j],uv[j+1])
      return
    }
    p.sample=points.length
    delta.subVectors(p,center).divideScalar(size)
    const x=delta.dot(along),y=delta.dot(across),z=delta.dot(normal)
    const d2=delta.lengthSq()
    let depth=0
    tint.copy(p.tint)
    if(d2<7){
      const jog=.18*Math.sin(3.4*x)+.084*Math.sin(8*x)+.039*Math.sin(17*x)+.025*Math.sin(33*x)
      const sample=Math.sin(39*x+18*y+phase)*Math.sin(47*y-15*x)+.5*Math.sin(86*x+11*y)
      const edge=y-jog*(.81+.19*Math.cos(phase+x))-.036*sample
      const extent=(1-smooth(d2,2,6.85))*(1-smooth(Math.abs(z),.65,1.4))
      const width=extent*(.275+.071*Math.sin(6*x+phase)+.064*Math.cos(10*x)+.045*sample)
      const fork=Math.abs(y-.5*x+.085*Math.sin(9*x)-.018*sample)
      const seam=Math.min(Math.abs(edge)/Math.max(.001,width),fork/Math.max(.001,.088*extent*(1-smooth(Math.abs(x),.45,1.6))))
      const blend=extent*(1-smooth(seam,1.15,1.87))
      const core=1-smooth(seam,.48,.93)
      if(blend>0){
        // The split lips cast a dark border. Removing the ore leaves a
        // recessed, broken face with no bright mineral or pickup marker.
        const cut=1-smooth(seam,.84,1.4)
        depth=blend*((.21+.046*sample)*cut-.045-(spent?0:.132*core))
        tint.multiplyScalar(1+.4*blend).lerp(slate,blend*cut).lerp(dark,core*blend)
        if(!spent&&core>0){
          const glint=smooth(sample,.25,1.38)
          tint.lerp(metal,core*blend).lerp(chip,glint*core*blend*.8)
          tint.multiplyScalar(1+core*blend*(2.1+sample*1.25))
        }
      }
    }
    const h=-depth*size
    const a=p.x+normal.x*h,c=p.y+normal.y*h,e=p.z+normal.z*h
    if(d2<nearest){nearest=d2;tip.set(a,c,e)}
    points.push(a,c,e)
    tints.push(tint.r,tint.g,tint.b)
    uv.push((a+.53*c)*grain,(e+.76*c)*grain)
  }
  // Split long edges near the seam. Choose using only the edge and its
  // position so neighbouring facets share the same boundary vertices.
  const mid=new V()
  function split(a,b,c){
    const ab=a.distanceToSquared(b),bc=b.distanceToSquared(c),ca=c.distanceToSquared(a)
    if(bc>ab&&bc>=ca)[a,b,c]=[b,c,a]
    else if(ca>ab&&ca>bc)[a,b,c]=[c,a,b]
    const len=Math.sqrt(Math.max(ab,bc,ca))
    if(len>size*.104){
      mid.lerpVectors(a,b,.5).sub(center)
      const margin=len*.5
      if(mid.length()<2.65*size+margin&&Math.abs(mid.dot(across))<size*1.2+margin&&
         Math.abs(mid.dot(normal))<size*1.4+margin){
        const m=new V().lerpVectors(a,b,.5)
        m.tint=a.tint.clone().lerp(b.tint,.5)
        split(a,m,c);split(m,b,c)
        return
      }
    }
    vertex(a);vertex(b);vertex(c)
  }
  const a=new V(),q=new V(),r=new V()
  for(let i=0;i<position.count;i+=3){
    a.tint=new T.Color().fromBufferAttribute(color,i)
    q.tint=new T.Color().fromBufferAttribute(color,i+1)
    r.tint=new T.Color().fromBufferAttribute(color,i+2)
    a.sample=q.sample=r.sample=undefined
    split(a.fromBufferAttribute(position,i),q.fromBufferAttribute(position,i+1),r.fromBufferAttribute(position,i+2))
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(tints,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.computeVertexNormals()
  const anchor=tip.applyAxisAngle(up,turn).multiplyScalar(b.r).add(b)
  return {geo,anchor}
}
