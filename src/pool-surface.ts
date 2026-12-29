import * as T from 'three'
import {cellId,trappedAir} from './cave-water'
import {edges,segments,writeSheet,type Spill,type SeaHeight} from './spill-sheet'
import {WaterHeight} from './water-motion'
import type {VoidCell} from './caverns'

// The column model stores pressure, not four independent surface corners.
// Neighbouring wet columns share a vertex unless a solid ceiling separates
// their pools. The outside patch relinquishes the square at a river inlet.
export type Inlets={
  surfaceChanged?:(x:number,z:number)=>void
  openHead?:(x:number,z:number)=>number|undefined
  riverLip?:(x:number,z:number)=>boolean
  dryLip?:(x:number,z:number)=>void
  columnChanged?:(x:number,z:number)=>void
  start(tile:number):void
  join(x:number,z:number,head:number,owner:boolean):boolean
  edge(x:number,z:number,head:number,bed:number,owner:boolean):number
  finish():void
}

export function riverUV(x:number,z:number){
  return [(x+.8*Math.sin(z*.09))/40,(z+.46*Math.sin(x*.072+z*.15))/46]
}

// Low four bits identify the contributing faces at a corner.
const inlet=16,sharedBands=32
export type PoolView={x:number,z:number,now:number,previous?:number}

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
  let joins=new Map<number,number>(),prior=new Map<number,number>()
  const open=new Set<number>()
  const columns=new Map<number,number>(),drops:Spill[]=[]
  // A packet may reorder faces or replace the whole vertex buffer. Transfer
  // motion by welded lattice corner and pressure layer, never by buffer slot.
  const tracks:WaterHeight[]=[],moving:number[]=[]
  const from:(number|WaterHeight)[]=[],faces:number[]=[]
  let flat=0,drawn=-Infinity
  const sheets:Spill[]=[],coastal:Spill[]=[]
  let next=new Int32Array(),layers=new Int32Array(),corners=new Uint32Array()
  let weights=new Uint8Array(),flags=new Uint8Array(),ledge=new Float32Array()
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
    weights=new Uint8Array(cap*4);flags=new Uint8Array(cap*4);ledge=new Float32Array(cap*4)
  }
  function colour(i:number,h:number){
    const d=T.MathUtils.clamp((h-floor.getX(i))/4,0,1)
    tint.setXYZ(i,.091-.085*d,.429-.342*d,.402-.261*d)
  }
  function crest(sample:SeaHeight){
    if(!mesh.visible||!coastal.length)return
    for(const drop of coastal)writeSheet(drop,corners,pos,uv,floor,sample)
    mesh.geometry.computeVertexNormals()
    pos.needsUpdate=uv.needsUpdate=floor.needsUpdate=true
  }
  function advance(now:number,x:number,z:number){
    if(drawn===now)return moving.length>0
    let changed=false,n=0
    for(const i of moving){
      const track=tracks[i]
      const near=Math.abs(pos.getX(i)-x)<=128&&Math.abs(pos.getZ(i)-z)<=128
      const h=Math.fround(track.advance(near?now:Infinity))
      if(track.moving)moving[n++]=i
      if(pos.getY(i)===h)continue
      pos.setY(i,h);colour(i,h);changed=true
    }
    if(changed){
      for(const drop of sheets)writeSheet(drop,corners,pos,uv,floor)
      mesh.geometry.computeVertexNormals()
      pos.needsUpdate=tint.needsUpdate=true
      if(sheets.length)uv.needsUpdate=floor.needsUpdate=true
    }
    moving.length=n
    return n>0
  }
  function draw(rows:VoidCell[],cells:Map<number,VoidCell>,inlets?:Inlets,view?:PoolView,
    rims?:Spill[],walls?:Set<number>[]){
    inlets?.start(tile)
    if(view&&mesh.visible&&rows.length){
      const spare=prior;prior=joins;joins=spare
      for(let i=0;i<flat;i++){
        from[i]=tracks[i]??pos.getY(i)
        faces[i]=flags[i]
      }
    }
    moving.length=tracks.length=sheets.length=coastal.length=0
    mesh.geometry.userData.fallSheets=0
    mesh.visible=!!rows.length
    if(!rows.length){inlets?.finish();return false}
    joins.clear()
    open.clear()
    columns.clear()
    drops.length=0
    if(rims)for(const drop of rims){
      const [x,,z]=rows[drop.receiver/4]
      drop.owner=owns(x,z)
      drops.push(drop)
    }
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
      if(rows[i][3]<=4*y)continue
      for(const edge of edges){
        const [dx,dz]=edge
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
        if(walls?.[dx?0:2].has(cellId(Math.min(x,u),y,Math.min(z,v))))continue
        while(level<=y){
          const id=cellId(u,level,v),air=cells.get(id)
          if(!air||air[3]===trappedAir||walls?.[1].has(id-1))break
          level++
        }
        if(level<=y)continue
        drops.push({source:4*i,receiver:4*lower,edge,owner:owns(x,z)})
      }
    }
    let owned=0
    for(const drop of drops)if(drop.owner)owned++
    reserve(rows.length+segments*2*owned)
    let n=0,count=0
    function corner(x:number,y:number,z:number,h:number,bed:number,link:boolean,face:number){
      const key=cellId(x,y,z)
      let i=joins.get(key)
      if(i===undefined){
        if(open.has(key))i=joins.get(key+1)
        if(i===undefined&&open.has(key-1))i=joins.get(key-1)
        // A weld across two open bands is a topology change at the sill.
        if(i!==undefined)flags[i]|=sharedBands
      }
      if(i===undefined){
        i=n++
        pos.setXYZ(i,4*x,h,4*z)
        floor.setX(i,bed)
        ledge[i]=Math.min(h,bed+.06)
        weights[i]=1
        flags[i]=0
      }else{
        pos.setY(i,pos.getY(i)+h)
        floor.setX(i,floor.getX(i)+bed)
        ledge[i]=Math.max(ledge[i],Math.min(h,bed+.06))
        weights[i]++
      }
      joins.set(key,i)
      flags[i]|=link?face|inlet:face
      return i
    }
    let cursor=0
    for(const [x,y,z,head] of rows){
      const h=Math.min(head,y*4+4)
      const id=cellId(x,y,z),down=cells.has(id-1)
      const bed=4*(y-(down?cells.has(id-2)?2:1:0))
      const owner=owns(x,z)
      const dry=head<=4*y
      const link=!dry&&(inlets?.join(x*4,z*4,h,owner)??false)
      const layer=layers[cursor/4]
      const a=corner(x,layer,z,h,bed,link,1),b=corner(x+1,layer,z,h,bed,link,2)
      const c=corner(x,layer,z+1,h,bed,link,4),d=corner(x+1,layer,z+1,h,bed,link,8)
      corners[cursor++]=a;corners[cursor++]=b;corners[cursor++]=c;corners[cursor++]=d
      if(!owner||dry)continue
      ix.setXYZ(count,a,c,b);ix.setXYZ(count+3,b,c,d);count+=6
    }
    let low=Infinity,high=-Infinity
    for(let i=0;i<n;i++){
      const x=pos.getX(i),z=pos.getZ(i),head=Math.max(ledge[i],pos.getY(i)/weights[i]),bed=floor.getX(i)/weights[i]
      const h=flags[i]&inlet?inlets!.edge(x,z,head,bed,owns(x/4,z/4)):head
      floor.setX(i,bed);pos.setY(i,h)
      low=Math.min(low,h);high=Math.max(high,h)
      const [u,v]=riverUV(x,z)
      uv.setXY(i,u,v)
      colour(i,h)
    }
    inlets?.finish()
    flat=n
    if(view&&prior.size){
      for(const [key,i] of joins){
        if(flags[i]&(inlet|sharedBands)||Math.abs(pos.getX(i)-view.x)>128||Math.abs(pos.getZ(i)-view.z)>128)continue
        const slot=prior.get(key)
        if(slot===undefined||faces[slot]!==flags[i])continue
        const previous=from[slot],h=pos.getY(i)
        if(previous===h)continue
        const track=typeof previous==='number'?new WaterHeight(previous):previous
        if(track.value<ledge[i])continue
        track.set(h,view.previous??view.now)
        if(!track.moving)continue
        low=Math.min(low,track.value);high=Math.max(high,track.value)
        tracks[i]=track
        moving.push(i)
      }
      prior.clear();from.length=faces.length=0
    }
    // Decide topology from the current packet. An opening or a drain is
    // effective immediately, even while a wetted vertex is in transition.
    // Gather neighbours from the apron before emitting owned triangles.
    // At an inside bend two streams enter the same open cell. Share
    // the diagonal trajectory. Never bow out into an unknown solid.
    const ends=new Map<number,{drop:Spill,side:'left'|'right'}>()
    for(const drop of drops){
      const {source,receiver,edge,rim}=drop
      const fall=(s:number)=>(rim??pos.getY(corners[source+edge[2+s]]))-pos.getY(corners[receiver+edge[4+s]])
      if(Math.max(fall(0),fall(1))<=.1)continue
      for(let s=0;s<2;s++){
        const high=rim===undefined?corners[source+edge[2+s]]+1:0
        const key=high*flat+corners[receiver+edge[4+s]]
        const side=s?'right':'left'
        const other=ends.get(key)
        if(other){
          const bend=other.drop.edge===edge?'straight':other.drop.receiver===receiver?'turn':undefined
          if(bend)other.drop[other.side]=drop[side]=bend
          ends.delete(key)
        }else ends.set(key,{drop,side})
      }
      if(!drop.owner)continue
      drop.start=n
      sheets.push(drop)
      if(drop.sea)coastal.push(drop)
      for(let step=0;step<=segments;step++){
        const t=step/segments
        for(let s=0;s<3;s++)tint.setXYZ(n++,.035+.10*t,.24+.18*t,.28+.21*t)
        if(step){
          for(let i=n-6;i<n-4;i++){
            ix.setXYZ(count,i,i+1,i+3);ix.setXYZ(count+3,i+3,i+1,i+4);count+=6
          }
        }
      }
    }
    drawn=view?.now??-Infinity
    for(const i of moving){
      const h=tracks[i].advance(drawn)
      pos.setY(i,h);colour(i,h)
    }
    for(const drop of sheets){
      writeSheet(drop,corners,pos,uv,floor)
      if(drop.rim!==undefined)high=Math.max(high,drop.rim+2)
    }
    if(sheets.length)low-=.13
    mesh.visible=count>0
    if(tx!==undefined&&tz!==undefined){
      const bounds=mesh.geometry.boundingSphere??=new T.Sphere()
      bounds.center.set(tx*64+32,(low+high)/2,tz*64+32)
      bounds.radius=Math.hypot(48,(high-low)/2)
    }
    // Three computes normals over the entire index buffer, including the
    // unused capacity. Retired faces must stop contributing immediately.
    ix.array.fill(0,count)
    mesh.geometry.userData.liveVertices=n
    mesh.geometry.userData.fallSheets=sheets.length
    mesh.geometry.setDrawRange(0,count)
    mesh.geometry.computeVertexNormals()
    for(const a of [ix,pos,uv,tint,floor]){
      a.clearUpdateRanges();a.addUpdateRange(0,a===ix?count:n*a.itemSize);a.needsUpdate=true
    }
    return mesh.visible&&moving.length>0
  }
  return {draw,advance,crest,get coastal(){return coastal.length>0},dispose(){
    scene.remove(mesh)
    mesh.geometry.dispose()
    if(!skin)mat.dispose()
  }}
}
