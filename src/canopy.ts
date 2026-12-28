import * as T from 'three'
import { forestTile, planted, type ForestTree } from './forest'
import { createImpostors } from './impostors'
import { treeBatches } from './forest-view'
import { treeVariants } from './tree-models'
import { rootSink } from './tree-section'
import { flightProjection } from './projection'
import { key, planet, type TerrainData } from './terrain-data'
import {streamDistance} from './terrain-stream'

type Instance = {
  tree: ForestTree
  variant: number
  tint: T.Color
  level: 0 | 1 | 2
}
type Tile = {cx:number, cz:number, trees:Instance[], bounds:T.Sphere,arrival?:number}
type Scar = {x:number,z:number,t:number}
type Cover = {x:number,y:number,z:number,r:number}
type Reservation = {x:number,z:number,r:number}
type Harvest = {growth:(t:ForestTree)=>number,draw:(t:ForestTree)=>{scale:number,tilt:number,angle:number,flatten?:number,fade?:number,
  stump?:T.BufferGeometry,crown?:T.BufferGeometry}|undefined}
type Blocked = (x:number,z:number,r:number)=>boolean

// One grid for every view. A tile owns only stable planting records. Draw
// batches can change every frame without disturbing gameplay or neighbours.
export function distantCanopy(scene:T.Scene,modern:boolean,blocked?:Blocked,harvest?:Harvest){
  const tiles=new Map<string,Tile>()
  // Repeated landing probes and a parked fortress may be outside the camera grid.
  const probes=new Map<string,Tile>()
  const models=treeBatches(scene,modern)
  const cards=createImpostors(scene,modern)
  const sphere=new T.Sphere(),eye=new T.Vector3()
  const queue:{cx:number,cz:number,urgent:boolean,score:number}[]=[]
  let viewX=0,viewZ=0,clock=0
  let homeX=Infinity,homeZ=Infinity,world=-1,dirty=true
  const scars=new Map<string,Scar[]>()
  let reservations:Reservation[]=[]
  const stats={tiles:0,queued:0,close:0,play:0,coarse:0,distant:0,landmarks:0}
  scene.userData.forestStats=stats
  let buildings:(Reservation & {y:number})[]=[]
  function reset(){
    models.reset()
    cards.reset()
    tiles.clear()
    probes.clear()
    scars.clear()
    reservations=[]
    buildings=[]
    for(const key of Object.keys(stats) as (keyof typeof stats)[])stats[key]=0
    queue.length=0
    clock=viewX=viewZ=0
    dirty=true
    homeX=homeZ=Infinity
    world=-1
  }
  function reserved(x:number,z:number,r:number){
    for(const q of reservations)if((q.x-x)**2+(q.z-z)**2<(q.r+r)**2)return true
    return false
  }
  function exclude(x:number,z:number,r:number){
    return reserved(x,z,r)||(blocked?.(x,z,r)??false)
  }
  function reserve(list:Reservation[]){
    if(reservations.length===list.length&&list.every((p,i)=>{
      const q=reservations[i]
      return q.x===p.x&&q.z===p.z&&q.r===p.r
    }))return
    for(const p of [...list,...reservations])invalidate(p.x,p.z,p.r+22)
    reservations=list
  }
  function invalidateStructures(list:ReadonlyArray<{x:number,y:number,z:number,hp:number}>){
    if(!list.length&&!buildings.length)return
    let n=0,different=false
    for(const m of list)if(m.hp){
      const old=buildings[n++]
      if(!old||old.x!==m.x||old.z!==m.z||old.y!==m.y)different=true
    }
    if(!different&&n===buildings.length)return
    for(const q of buildings)invalidate(q.x,q.z,q.r)
    buildings=[]
    for(const m of list)if(m.hp){
      buildings.push({x:m.x,y:m.y,z:m.z,r:32})
      invalidate(m.x,m.z,32)
    }
  }
  function invalidate(x:number,z:number,r=0){
    for(let i=Math.floor((x-r)/128);i<=Math.floor((x+r)/128);i++)
      for(let j=Math.floor((z-r)/128);j<=Math.floor((z+r)/128);j++)
        {
          const id=key(i,j)
          probes.delete(id)
          if(tiles.delete(id))dirty=true
        }
  }
  function probe(data:TerrainData,cleared:ReadonlySet<string>,cx:number,cz:number){
    const id=key(cx,cz)
    const cached=tiles.get(id)??probes.get(id)
    if(cached)return cached
    const tile=sample(data,cleared,cx,cz)
    if(probes.size>=64)probes.delete(probes.keys().next().value!)
    probes.set(id,tile)
    return tile
  }
  function sample(data:TerrainData,cleared:ReadonlySet<string>,cx:number,cz:number):Tile{
    const trees:Instance[]=[]
    let floor=Infinity,top=-Infinity
    for(const tree of forestTile(data,cx,cz,cleared,exclude)){
      floor=Math.min(floor,tree.y)
      top=Math.max(top,tree.y+tree.height)
      const tone=.82+.32*((tree.seed>>>8)&255)/255
      const warmth=((tree.seed>>>16)&255)/255-.5
      const tint=new T.Color(tone*(1+warmth*.22),tone,tone*(1-warmth*.24))
      trees.push({tree,tint,variant:tree.seed%treeVariants(tree.species),level:2})
    }
    const bounds=new T.Sphere(new T.Vector3(cx*128+64,trees.length?(floor+top)*.5:0,cz*128+64),
      trees.length?Math.hypot(116,(top-floor)*.5):0)
    return {cx,cz,trees,bounds}
  }
  let plantings:ReturnType<typeof planted>
  function step(x:number,z:number,data:TerrainData,cleared:ReadonlySet<string>,view={x:0,z:0}){
    world=planet(data.seed)
    if(plantings!==planted(data)){plantings=planted(data);invalidateTerrain()}
    if(!plantings&&(world===1||world===2||world===4))return
    const cx=Math.floor(x/128),cz=Math.floor(z/128)
    if(dirty||cx!==homeX||cz!==homeZ||queue.length&&(viewX-view.x)**2+(viewZ-view.z)**2>.8){
      viewX=view.x;viewZ=view.z
      homeX=cx;homeZ=cz;dirty=false
      queue.length=0
      for(const [id,tile] of tiles){
        if((tile.cx-cx)**2+(tile.cz-cz)**2>16*16)tiles.delete(id)
      }
      for(let i=-15;i<=15;i++)for(let j=-15;j<=15;j++){
        const d=i*i+j*j
        if(d>225||tiles.has(key(cx+i,cz+j)))continue
        const dx=cx+i+.5-x/128,dz=cz+j+.5-z/128
        // Include the diagonal tile beside a pilot standing at a corner.
        const urgent=Math.max(Math.abs(dx),Math.abs(dz))<.68
        queue.push({cx:cx+i,cz:cz+j,urgent,score:urgent?-1:streamDistance(dx,dz,view)})
      }
      queue.sort((a,b)=>b.score-a.score)
    }
    // Keep the landing tile ready. Bound work on a fast flight or a large cut.
    const until=performance.now()+1.4
    for(let n=0;n<18&&queue.length;n++){
      const p=queue[queue.length-1]
      if(n>0&&!p.urgent&&performance.now()>=until)break
      queue.pop()
      const id=key(p.cx,p.cz)
      const tile=probes.get(id)??sample(data,cleared,p.cx,p.cz)
      tile.arrival=clock
      tiles.set(id,tile)
      probes.delete(id)
    }
    stats.tiles=tiles.size
    stats.queued=queue.length
  }
  // Queries do not depend on what is visible, loaded or in the shadow pass.
  function nearby(x:number,z:number,r:number,data:TerrainData,cleared:ReadonlySet<string>,visit:(t:ForestTree)=>boolean,includeFelled=false){
    for(let i=Math.floor((x-r)/128);i<=Math.floor((x+r)/128);i++)
      for(let j=Math.floor((z-r)/128);j<=Math.floor((z+r)/128);j++){
        const tile=probe(data,cleared,i,j)
        for(const instance of tile.trees){
          const t=instance.tree
          if(!cleared.has(t.cell)&&(x-t.x)**2+(z-t.z)**2<=r*r&&(includeFelled||!harvest||harvest.growth(t)>0)&&visit(t))return true
        }
      }
    return false
  }
  function crush(p:T.Vector3,yaw:number,data:TerrainData,cleared:Set<string>){
    const s=Math.sin(yaw),c=Math.cos(yaw)
    nearby(p.x,p.z,78,data,cleared,t=>{
      const dx=t.x-p.x,dz=t.z-p.z,u=dx*c-dz*s,v=dx*s+dz*c
      if(u>=-51.24&&u<=45.36&&v>=-37&&v<=57)cleared.add(t.cell)
      return false
    },true)
  }
  // Each fire overlaps at most four 32 m squares. Avoid testing every
  // distant tree against all the player's active burns every frame.
  function scorch(patches:Scar[]){
    scars.clear()
    for(const p of patches){
      for(let i=Math.floor((p.x-3.17)/32);i<=Math.floor((p.x+3.17)/32);i++)
        for(let j=Math.floor((p.z-3.17)/32);j<=Math.floor((p.z+3.17)/32);j++){
          const id=key(i,j),group=scars.get(id)
          if(group)group.push(p)
          else scars.set(id,[p])
        }
    }
  }
  function recovery(t:ForestTree){
    if(!scars.size)return 1
    const group=scars.get(key(Math.floor(t.x/32),Math.floor(t.z/32)))
    if(group)for(const p of group)if((p.x-t.x)**2+(p.z-t.z)**2<10)return T.MathUtils.smoothstep(p.t,113,160)
    return 1
  }
  const pose={} as ForestTree
  function draw(camera:T.Camera,frustum:T.Frustum,cleared:ReadonlySet<string>,time:number,
                low:boolean,light:boolean,branches:Cover[],rain:boolean,foliage=1,dt=1/60){
    clock+=dt
    eye.copy(camera.position)
    const native=!!scene.userData.nativeOcean
    const [radius,,limit]=flightProjection(eye.y)
    const bend=T.MathUtils.smoothstep(eye.y,55,260)
    const range=low?1190:light&&foliage===1?1430:1790
    // Vertical screen fraction remains meaningful looking directly down.
    const focal=camera.projectionMatrix.elements[5]*.5
    const budget=foliage*(low?.67:light?.81:1)
    stats.close=stats.play=stats.coarse=stats.distant=stats.landmarks=0
    models.begin(time,world===3,low)
    cards.begin(camera)
    if(eye.y<range+480)for(const tile of tiles.values()){
      if(!tile.trees.length)continue
      const center=tile.bounds.center
      const horizontal=(eye.x-center.x)**2+(eye.z-center.z)**2
      if(horizontal>(range+120)**2)continue
      if(horizontal>230*230){
        sphere.copy(tile.bounds)
        sphere.radius+=bend*horizontal/(1.8*radius)
        if(!frustum.intersectsSphere(sphere))continue
      }
      // Blend in newly streamed stands using the existing coverage mask.
      // Never hide a reachable trunk or an obstacle on a landing approach.
      const arrival=horizontal<320*320?1:T.MathUtils.smoothstep(clock-(tile.arrival??0),0,.32)
      for(const inst of tile.trees){
        const t=inst.tree,dx=t.x-eye.x,dz=t.z-eye.z,flat=dx*dx+dz*dz
        const d2=flat+(t.y+t.height*.5-eye.y)**2
        const far=range*(t.landmark?1:.92)
        if(d2>far*far||cleared.size&&cleared.has(t.cell))continue
        const state=harvest?.draw(t)
        if(state?.stump){
          Object.assign(pose,t)
          pose.y-=rootSink(t.height)
          models.add(pose,inst.variant,0,inst.tint,0,0,0,undefined,state.stump)
        }
        const live=recovery(t)*(state?.scale??1)
        if(live<=0)continue
        if(rain&&flat<32**2&&!state?.tilt)branches.push({x:t.x,y:t.y+t.height*live*.88,z:t.z,r:t.crown*live})
        const h=t.height*live
        const sink=rootSink(h)
        let x=t.x,y=t.y-sink,z=t.z
        // Three's terrain bends about the camera. Curve a complete tree
        // around the same anchor. Gelatin performs this in its vertex shader.
        if(bend&&flat>1){
          const r=Math.sqrt(flat),angle=Math.min(limit,r/radius)
          const height=y*(1-T.MathUtils.smoothstep(angle,limit*.91,limit))
          const k=bend*((radius+height)*Math.sin(angle)/r-1)
          x+=dx*k;z+=dz*k
          y+=bend*((radius+height)*Math.cos(angle)-radius-y)
        }
        if(d2>90*90||low){
          if(state?.tilt){
            const shift=.5*h*Math.sin(state.tilt)
            sphere.center.set(x+shift*Math.sin(state.angle),y+.5*h*Math.cos(state.tilt),z+shift*Math.cos(state.angle))
          }else sphere.center.set(x,y+.5*h,z)
          sphere.radius=Math.max(.65*h,t.crown*1.22)
          if(!frustum.intersectsSphere(sphere))continue
        }
        const d=Math.max(1,Math.sqrt(d2))
        const coverage=h*focal/d*budget*(t.landmark?1.24:1)
        const variant=inst.variant
        // A landmark keeps its individual silhouette deeper into the view.
        const card=T.MathUtils.smoothstep(.063-coverage,0,.019)
        const horizon=arrival*(1-T.MathUtils.smoothstep(d,far*.82,far))
        // One scratch pose. The receiving batches copy its fields immediately.
        pose.x=native?t.x:x;pose.y=native?t.y-sink:y;pose.z=native?t.z:z
        pose.height=h;pose.yaw=t.yaw;pose.species=t.species;pose.habitat=t.habitat
        pose.landmark=t.landmark;pose.seed=t.seed;pose.key=t.key
        pose.cell=t.cell;pose.crown=t.crown;pose.scale=t.scale;pose.trunk=t.trunk
        if(t.landmark)stats.landmarks++
        const useCard=!state?.tilt&&card>0&&cards.add(pose,variant,card*horizon,inst.tint)
        if(useCard){
          stats.distant++
          if(card===1)continue
        }
        const level=coverage>(inst.level===0?.26:.31)?0:coverage>(inst.level===2?.092:.077)?1:2
        inst.level=level
        const fade=Math.max(state?.fade??0,useCard?card:0,1-horizon)
        const drawn=models.add(pose,variant,level,inst.tint,fade,state?.tilt,state?.angle,state?.flatten,state?.crown)
        if(drawn===0)stats.close++
        else if(drawn===1)stats.play++
        else stats.coarse++
      }
    }
    models.end()
    cards.end()
  }
  function invalidateTerrain(){
    tiles.clear()
    probes.clear()
    dirty=true
  }
  return {step,draw,reset,exclude,reserved,invalidate,invalidateTerrain,invalidateStructures,crush,reserve,nearby,recovery,
    scorch,
    dispose(){reset();models.dispose();cards.dispose();delete scene.userData.forestStats}}
}
