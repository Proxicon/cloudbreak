import * as T from 'three'

// CPU-baked WeedsJS / GeoloJS prototypes. Decode each species only on first use.
export function rockMesh(encoded:string){
 const bytes=decode(encoded)
 const data=new DataView(bytes.buffer),n=data.getUint16(0,true)
 const p=new Float32Array(n*3),c=new Float32Array(n*3)
 for(let i=0;i<p.length;i++){
  p[i]=data.getInt16(2+i*2,true)/2048
  c[i]=(bytes[2+6*n+i]/255)**2
 }
 const start=2+n*9,ix=new Uint16Array((bytes.length-start)/2)
 for(let i=0;i<ix.length;i++)ix[i]=data.getUint16(start+2*i,true)
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.BufferAttribute(p,3));g.setAttribute('color',new T.BufferAttribute(c,3))
 g.setIndex(new T.BufferAttribute(ix,1));g.computeVertexNormals()
 return g
}

function decode(encoded:string){
 const binary=atob(encoded),bytes=new Uint8Array(binary.length)
 for(let i=0;i<bytes.length;i++)bytes[i]=binary.charCodeAt(i)
 return bytes
}

// Tool scoring belongs to the material, so scars follow a fallen block in
// its new pose. The imprint follows uneven bedding, even on the underside.
export function weatheredRock(encoded:string,wear:number){
 const g=rockMesh(encoded)
 if(!wear)return g
 const p=g.getAttribute('position'),c=g.getAttribute('color')
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),z=p.getZ(i),y=p.getY(i)
  const plane=y+.31*x-.24*z+.14*Math.sin(3*x+z)+.035*Math.sin(y*8+z*6)
  const d=Math.abs(Math.sin(plane*3.1))
  if(d>wear*.29)continue
  const tone=d<wear*.12?.34:1.72
  c.setXYZ(i,tone*c.getX(i),tone*c.getY(i),tone*c.getZ(i))
 }
 return g
}

// Linear reflectance multipliers. Leave the baked minerals visible under
// the local dust, frost, iron stain, violet inclusions and marine patina.
export const rockTint=[
 [1.08,1.04,.92],[1.32,.85,.68],[.73,1.04,1.42],[.95,.7,1.55],
 [1.01,.79,.85],[.9,1.18,.92],[.87,1.18,1.23],[.87,.98,1.19]
]
