import * as T from 'three'
import {cellId} from './cave-water'
import type {VoidCell} from './caverns'

// The column model stores pressure, not four independent surface corners.
// Neighbouring wet columns share a vertex unless a solid ceiling separates
// their pools. The outside patch relinquishes the square at a river inlet.
export type Inlets={
  surfaceChanged?:(x:number,z:number)=>void
  openHead?:(x:number,z:number)=>number|undefined
  columnChanged?:(x:number,z:number)=>void
  start(tile:number):void
  join(x:number,z:number,head:number,owner:boolean):boolean
  edge(x:number,z:number,head:number,bed:number,owner:boolean):number
  finish():void
}

export function riverUV(x:number,z:number){
  return [(x+.8*Math.sin(z*.09))/40,(z+.46*Math.sin(x*.072+z*.15))/46]
}

// Offsets and clockwise corner pairs on the two sides of a shared lip.
const edges=[
  [1,0,1,3,0,2],[-1,0,2,0,3,1],
  [0,1,3,2,1,0],[0,-1,0,1,2,3]
]
const steps=5

export function poolSurface(scene:T.Scene,skin?:T.Material,tile=0,tx?:number,tz?:number){
  const owns=(x:number,z:number)=>tx===undefined||x>>4===tx&&z>>4===tz
  const mat=skin??new T.MeshStandardMaterial({vertexColors:true,transparent:true,opacity:.8,side:T.DoubleSide})
  if(!skin)mat.userData.surface=21
  const mesh=new T.Mesh(new T.BufferGeometry(),mat)
  mesh.name='Flooded passages'
  mesh.userData.flowing=true
  mesh.frustumCulled=tx!==undefined
  mesh.receiveShadow=true
  mesh.visible=false
  scene.add(mesh)
  let cap=0,pos:T.BufferAttribute,tint:T.BufferAttribute,uv:T.BufferAttribute,floor:T.BufferAttribute,ix:T.BufferAttribute
  const joins=new Map<number,number>()
  const open=new Set<number>()
  const columns=new Map<number,number>(),drops:number[]=[]
  let next=new Int32Array(),layers=new Int32Array(),corners=new Uint32Array()
  let weights=new Uint8Array(),mouth=new Uint8Array(),ledge=new Float32Array()
  function reserve(n:number){
    if(cap>=n)return
    cap=Math.ceil(n*1.25)
    const attrs=(size:number)=>new T.BufferAttribute(new Float32Array(cap*4*size),size)
    mesh.geometry.dispose()
    mesh.geometry=new T.BufferGeometry()
      .setAttribute('position',pos=attrs(3)).setAttribute('normal',attrs(3))
      .setAttribute('color',tint=attrs(3)).setAttribute('uv',uv=attrs(2))
      .setAttribute('seabed',floor=attrs(1))
      .setIndex(ix=new T.BufferAttribute(new Uint32Array(cap*6),1))
    weights=new Uint8Array(cap*4);mouth=new Uint8Array(cap*4);ledge=new Float32Array(cap*4)
  }
  function draw(rows:VoidCell[],cells:Map<number,VoidCell>,inlets?:Inlets){
    inlets?.start(tile)
    mesh.visible=!!rows.length
    if(!rows.length){inlets?.finish();return}
    joins.clear()
    open.clear()
    columns.clear()
    drops.length=0
    if(next.length<rows.length){
      next=new Int32Array(Math.ceil(rows.length*1.25))
      layers=new Int32Array(next.length)
      corners=new Uint32Array(next.length*4)
    }
    // Collect open faces before welding. Flood updates can arrive in
    // either order and an overhanging lip may only be open on one side.
    for(let i=0;i<rows.length;i++){
      const [x,y,z,head]=rows[i],k=x*160001+z
      next[i]=columns.get(k)??-1
      columns.set(k,i)
      const above=cells.has(cellId(x,y+1,z))
      // A blast can lower the ground through several layers of one
      // pressurised pool. Weld exposed outlets by pressure band, while
      // still drawing at the local sill until the outside flood arrives.
      layers[i]=above?y:Math.max(y,Math.ceil(head/4)-1)
      if(!above)continue
      open.add(cellId(x,y,z));open.add(cellId(x+1,y,z))
      open.add(cellId(x,y,z+1));open.add(cellId(x+1,y,z+1))
    }
    // The pressure solver sends overflow straight to the bottom of a
    // shaft. Span the intervening air only if the entire path is clear.
    // The upper patch owns the sheet, including at a patch boundary.
    for(let i=0;i<rows.length;i++){
      const [x,y,z]=rows[i]
      if(!owns(x,z))continue
      for(const [dx,dz,a,b,c,d] of edges){
        const u=x+dx,v=z+dz
        let lower=-1
        for(let j=columns.get(u*160001+v)??-1;j>=0;j=next[j]){
          const h=rows[j][1]
          if(h<=y&&(lower<0||h>rows[lower][1]))lower=j
        }
        if(lower<0||rows[lower][1]>=y||layers[i]===layers[lower])continue
        let level=rows[lower][1]+1
        // Adjacent layers normally share a pair of corners already.
        if(level===y&&cells.has(cellId(u,y,v)))continue
        while(level<=y&&cells.has(cellId(u,level,v)))level++
        if(level<=y)continue
        drops.push(4*i+a,4*i+b,4*lower+c,4*lower+d,dx,dz)
      }
    }
    reserve(rows.length+steps*drops.length/6)
    let n=0,count=0
    function corner(x:number,y:number,z:number,h:number,bed:number,link:boolean){
      const key=cellId(x,y,z)
      let i=joins.get(key)
      if(i===undefined&&open.has(key))i=joins.get(key+1)
      if(i===undefined&&open.has(key-1))i=joins.get(key-1)
      if(i===undefined){
        i=n++
        pos.setXYZ(i,4*x,h,4*z)
        floor.setX(i,bed)
        ledge[i]=Math.min(h,bed+.06)
        weights[i]=1
        mouth[i]=0
      }else{
        pos.setY(i,pos.getY(i)+h)
        floor.setX(i,floor.getX(i)+bed)
        ledge[i]=Math.max(ledge[i],Math.min(h,bed+.06))
        weights[i]++
      }
      joins.set(key,i)
      if(link)mouth[i]=1
      return i
    }
    let cursor=0
    for(const [x,y,z,head] of rows){
      const h=Math.min(head,y*4+4)
      const id=cellId(x,y,z),down=cells.has(id-1)
      const bed=4*(y-(down?cells.has(id-2)?2:1:0))
      const owner=owns(x,z)
      const link=inlets?.join(x*4,z*4,h,owner)??false
      const layer=layers[cursor/4]
      const a=corner(x,layer,z,h,bed,link),b=corner(x+1,layer,z,h,bed,link)
      const c=corner(x,layer,z+1,h,bed,link),d=corner(x+1,layer,z+1,h,bed,link)
      corners[cursor++]=a;corners[cursor++]=b;corners[cursor++]=c;corners[cursor++]=d
      if(!owner)continue
      ix.setXYZ(count,a,c,b);ix.setXYZ(count+3,b,c,d);count+=6
    }
    let low=Infinity,high=-Infinity
    for(let i=0;i<n;i++){
      const x=pos.getX(i),z=pos.getZ(i),head=Math.max(ledge[i],pos.getY(i)/weights[i]),bed=floor.getX(i)/weights[i]
      const h=mouth[i]?inlets!.edge(x,z,head,bed,owns(x/4,z/4)):head
      floor.setX(i,bed);pos.setY(i,h)
      low=Math.min(low,h);high=Math.max(high,h)
      const [u,v]=riverUV(x,z)
      uv.setXY(i,u,v)
      const d=T.MathUtils.clamp((h-bed)/4,0,1)
      tint.setXYZ(i,.091-.085*d,.429-.342*d,.402-.261*d)
    }
    inlets?.finish()
    // Independent normals keep the flat pool calm. Horizontal throw is
    // linear in flight time, vertical travel is quadratic. Submerge the
    // toe slightly so waves cannot open a crack above the landing.
    for(let j=0;j<drops.length;j+=6){
      const dx=drops[j+4],dz=drops[j+5]
      const fall=(s:number)=>pos.getY(corners[drops[j+s]])-pos.getY(corners[drops[j+2+s]])
      const height=Math.max(fall(0),fall(1))
      if(height<=.1)continue
      const reach=Math.min(1.6,.45*Math.sqrt(height))
      for(let step=0;step<=steps;step++){
        const t=step/steps
        for(let s=0;s<2;s++){
          const a=corners[drops[j+s]],b=corners[drops[j+2+s]]
          const x=pos.getX(a)+dx*t*reach,z=pos.getZ(a)+dz*t*reach
          const y=T.MathUtils.lerp(pos.getY(a),pos.getY(b)-.13,t*t)
          pos.setXYZ(n,x,y,z)
          floor.setX(n,y-1.4)
          uv.setXY(n,(dz*x-dx*z)/11,-y/12)
          tint.setXYZ(n,.08+.18*t,.39+.21*t,.43+.19*t)
          low=Math.min(low,y)
          n++
        }
        if(step){
          ix.setXYZ(count,n-4,n-3,n-2);ix.setXYZ(count+3,n-2,n-3,n-1);count+=6
        }
      }
    }
    mesh.visible=count>0
    if(tx!==undefined&&tz!==undefined){
      const bounds=mesh.geometry.boundingSphere??=new T.Sphere()
      bounds.center.set(tx*64+32,(low+high)/2,tz*64+32)
      bounds.radius=Math.hypot(46,(high-low)/2)
    }
    // Three computes normals over the entire index buffer, including the
    // unused capacity. Retired faces must stop contributing immediately.
    ix.array.fill(0,count)
    mesh.geometry.setDrawRange(0,count)
    mesh.geometry.computeVertexNormals()
    for(const a of [ix,pos,uv,tint,floor]){
      a.clearUpdateRanges();a.addUpdateRange(0,a===ix?count:n*a.itemSize);a.needsUpdate=true
    }
  }
  return {draw,dispose(){
    scene.remove(mesh)
    mesh.geometry.dispose()
    if(!skin)mat.dispose()
  }}
}
