import * as T from 'three'
import {inflateSync} from 'three/addons/libs/fflate.module.js'
import {crowns,tiles} from './tree-bank.js'

// Only expand a mesh when it enters the active view. The owner caches and
// disposes returned geometries. No network, canvas or editor dependency.
export const treeSpecies=Object.keys(crowns)
export function treeVariants(species:string){return crowns[species]?.length??0}
// Native decoding avoids a large intermediate string on current browsers.
const base64=(Uint8Array as typeof Uint8Array & {fromBase64?:(s:string)=>Uint8Array}).fromBase64
function unpack(s:string){
  if(base64)return inflateSync(base64(s))
  const raw=atob(s),bytes=new Uint8Array(raw.length)
  for(let i=0;i<bytes.length;i++)bytes[i]=raw.charCodeAt(i)
  return inflateSync(bytes)
}

const linear=Array.from({length:16},(_,i)=>Math.round(255*new T.Color(i/15,0,0).convertSRGBToLinear().r))
export function* treeTextureTiles(){
  const width=1024,height=9*128
  const data=new Uint8Array(width*height*4)
  for(let j=0;j<tiles.length;j++){
    const packed=tiles[j]
    if(!packed)continue
    const tile=unpack(packed),ox=j%8*128,oy=(j>>3)*128
    for(let i=0;i<128*128;i++){
      const d=((oy+(i>>7))*width+ox+(i&127))*4
      const a=tile[2*i],b=tile[2*i+1]
      data[d]=linear[a&15];data[d+1]=linear[a>>4];data[d+2]=linear[b&15];data[d+3]=(b>>4)*17
    }
    yield
  }
  const texture=new T.DataTexture(data,width,height)
  texture.name='Tree bark and foliage'
  texture.magFilter=T.LinearFilter
  texture.minFilter=T.LinearFilter
  texture.channel=1
  texture.needsUpdate=true
  return texture
}

// Direct entry and a fast descent finish the very same buffer on demand.
export function treeTexture(pending=treeTextureTiles()){
  for(;;){
    const step=pending.next()
    if(step.done)return step.value
  }
}

export function treeModel(species:string,variant:number,detail:0|1|2):T.BufferGeometry{
  const count=treeVariants(species)
  if(!count)throw new Error('Unknown tree '+species)
  const bytes=unpack(crowns[species][((variant%count)+count)%count][detail])
  const b=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const n=b.getUint16(0,true),m=b.getUint32(2,true)
  const cardStart=6+15*n+2*m,number=b.getUint16(cardStart,true)
  const total=n+4*number
  const p=new Float32Array(3*total),norm=new Float32Array(3*total),color=new Float32Array(3*total)
  const uv=new Float32Array(2*total),surface=new Float32Array(2*total),indices=new Uint16Array(m+6*number)
  let offset=6
  for(let a=0;a<3;a++)for(let i=a;i<3*n;i+=3){
    p[i]=b.getInt16(offset,true)/16384;offset+=2
  }
  for(let a=0;a<3;a++)for(let i=a;i<3*n;i+=3)norm[i]=bytes[offset++]/127.5-1
  for(let i=0;i<n;i++){
    const q=b.getUint16(offset,true);offset+=2
    color[i*3]=2*((q&31)/31)**2
    color[i*3+1]=2*(((q>>5)&63)/63)**2
    color[i*3+2]=2*((q>>11)/31)**2
  }
  const tileStart=offset+n*2
  for(let i=0;i<n;i++){
    const tile=bytes[tileStart+i]
    surface[i*2]=((tile%8)*128+.5+bytes[offset+i]*(127/255))/1024
    surface[i*2+1]=((tile>>3)*128+.5+bytes[offset+n+i]*(127/255))/1152
    uv[i*2]=tile<(tiles.length>>1)||tile===tiles.length-1?1:0
    uv[i*2+1]=p[i*3+1]<.001?0:bytes[offset+n*3+m*2+i]/255
  }
  offset+=n*3
  let last=0
  for(let i=0;i<m;i++){
    last=(last+b.getUint16(offset,true))&65535
    indices[i]=last;offset+=2
  }
  // The cluster planes use local X,Z axes, so the stored triangle order
  // points down. Face their tops upwards or two-sided lighting reverses
  // the crown normals in flight. Vertical accents and real leaves keep
  // their own winding, as does every close mesh used by the atlas.
  if(detail!==0)for(let i=0;i<m;i+=3){
    if(bytes[tileStart+indices[i]]!==tiles.length-1)continue
    const a=3*indices[i],b=3*indices[i+1],c=3*indices[i+2]
    const up=(p[b+2]-p[a+2])*(p[c]-p[a])-(p[b]-p[a])*(p[c+2]-p[a+2])
    if(up<0){
      const next=indices[i+1]
      indices[i+1]=indices[i+2]
      indices[i+2]=next
    }
  }
  // Leaf cards share a single tint and normal. Expand from a fixed corner
  // and three small vectors, retaining both the taper and the tilt.
  const tile=bytes[cardStart+2]
  offset=cardStart+3
  for(let j=0;j<number;j++){
    const first=n+j*4,start=first*3
    for(let k=0;k<3;k++){p[start+k]=b.getInt16(offset,true)/16384;offset+=2}
    for(let v=1;v<4;v++){
      const scale=bytes[offset++]/(127*1024),base=v===3?start+6:start
      for(let k=0;k<3;k++)p[start+v*3+k]=p[base+k]+(bytes[offset++]-127)*scale
    }
    let x=bytes[offset++]/127.5-1,y=bytes[offset++]/127.5-1
    const z=1-Math.abs(x)-Math.abs(y)
    if(z<0){
      const side=x
      x=Math.sign(x)*(1-Math.abs(y))
      y=Math.sign(y)*(1-Math.abs(side))
    }
    const tint=b.getUint16(offset,true);offset+=2
    for(let k=0;k<4;k++){
      const i=first+k,r=3*i
      norm[r]=x;norm[r+1]=y;norm[r+2]=z
      color[r]=2*((tint&31)/31)**2
      color[r+1]=2*(((tint>>5)&63)/63)**2
      color[r+2]=2*((tint>>11)/31)**2
      uv[i*2]=1;uv[i*2+1]=p[r+1]<.001?0:bytes[offset+4+(k>>1)]/255
      surface[i*2]=((tile%8)*128+.5+bytes[offset+(k&1)]*(127/255))/1024
      surface[i*2+1]=((tile>>3)*128+.5+bytes[offset+2+(k>>1)]*(127/255))/1152
    }
    offset+=6
    const u=m+j*6
    indices[u]=first;indices[u+1]=first+1;indices[u+2]=first+3
    indices[u+3]=first;indices[u+4]=first+3;indices[u+5]=first+2
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(p,3))
  g.setAttribute('normal',new T.BufferAttribute(norm,3))
  g.setAttribute('color',new T.BufferAttribute(color,3))
  g.setAttribute('uv',new T.BufferAttribute(uv,2))
  g.setAttribute('uv1',new T.BufferAttribute(surface,2))
  g.setIndex(new T.BufferAttribute(indices,1))
  g.userData.treeSurface=true
  g.normalizeNormals()
  g.computeBoundingBox();g.computeBoundingSphere()
  return g
}
