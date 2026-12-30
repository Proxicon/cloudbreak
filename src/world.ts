import {homeStones,frontierChunk} from './stone-sites'
import {recheckRadius} from './bore-stations.js'
import {createImpactStore} from './fire-impacts'
import {wheelRocks} from './wheel-rocks'
import {drawChunkStones} from './stone-draw'
import type {Pull} from './harvest'
import {PlanetFluids} from './planet-fluids.js'
import {phaseView,snowTint,coastTint} from './phase-view'
import {magma} from './magma'
import {squall} from './squall'
import {livingField,specimen} from './field'
import {lunarCover} from './field-tile'
import {climate} from './climate'
import {skyLight} from './sky-light'
import {fleetReflection} from './reflection.js'
import {icePack,type IceState} from './pack'
import {amplitude,crest} from './swell'
import {sound} from './audio'
import {surfaceMotion} from './surface-motion'
import {frontier} from './frontier'
import {orbitalSurface} from './planet-lod'
import {habitat,type Module} from './habitat'
import {moonParts} from './modules'
import {undermines} from './outpost'
import {unsafeCrater} from './crater-risk'
import type {Grade} from './cutter'
import {caverns,type VoidCell} from './caverns'
import {homeRegion,advance,radii} from './globe'
import {setGlobe} from './projection'
import {bendSurface} from './projection'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {distantCanopy} from './canopy'
import {rockfall} from './rockfall.js'
import {rainfall,routeGuard,settle,runoffSound,type Wash} from './runoff'
import {upgradeGround} from './geology.js'
import {Prospect,type Hit,type ProspectState} from './prospect'
import {prospectView} from './prospect-view'
import {heliosView} from './helios-view'
import {islandGroves} from './coast'
import {mountainFlow,type TributaryPatch} from './headwaters'
import {ravine} from './ravine'
import {lakeWidth,shore} from './terrain-data'
import {swallowFlight} from './growth'
import {riverSkin} from './river-skin';
import {planet,surfaceColor,groundTint} from './terrain-data';
import * as THREE from 'three';
import {spillMap} from './floodplain'
import {level,newSea,breach,wave} from './tides'
import {damX,damZ} from './terrain-data'
import {waterways} from './water';
import {natural,type Flood} from './flow';
import {createValley} from './valley';
import {TerrainData,terrainMesh,LIMITS,oceanAt,key,hash,biome,riverX,type Edits} from './terrain-data';
type Chunk={group:THREE.Group;mesh:THREE.Mesh;step:number;cx:number;cz:number};
type MeshData=ReturnType<typeof terrainMesh>&{cx:number;cz:number;step:number;generation:number};
export function createWorld(scene:THREE.Scene,seed:number,modern=false,authoritative=false) {
  const original=createValley(scene,seed,authoritative),ground=new THREE.Group(); ground.name='Streamed 256-region world';scene.add(ground);
  original.ground.visible=false;const scatter=scene.getObjectByName('Ground scatter and saltbush');if(scatter)scatter.visible=false;
  const sky=scene.getObjectByName('Clouds, canyon haze and sky')!;
  const {sun,bounce,fill,solarRig,zenith,horizon:rim}=original
  const lightField=skyLight(),groundLight=new THREE.Color()
  scene.userData.surfaceLight=lightField.data
  let previousPlanet=-1,probeAge=0
  function centreShadows(x:number,y:number,z:number){
    solarRig.position.set(x,y,z)
    sun.target.position.copy(solarRig.position)
    sun.target.updateMatrixWorld()
  }
  scene.add(sun.target);
  function home(){const values=new Float32Array(289*265);for(let z=0;z<=264;z++)for(let x=0;x<=288;x++)values[z*289+x]=original.heightAt(-576+x*4,-672+z*4);return values;}
  let data=new TerrainData(seed,home()),generation=0,edits=0,busy=false,paused=false,horizonDirty=true;
  const distant=orbitalSurface(scene)
  let remoteHome:TerrainData|undefined,remoteVersion=-1,remoteCount=0,remotePreserved=0
  function orbitalFocus(p:THREE.Vector3){
    // A late survey can be one or two frames behind on a first visit.
    // Keep the current globe opaque until its own ring has been installed.
    const waiting=horizonSeed!==data.seed&&p.y>3100&&p.y<5750
    if(waiting&&p.y<3500)refreshHorizon()
    scene.userData.awaitHorizon=waiting&&horizonSeed!==data.seed
    distant.update(p,data,homeLand,ice.state)
    if(planet(data.seed)!==7)return
    const body=scene.userData.orbitalSurfaces?.get(0)
    if(body&&!body.preserving&&remoteVersion!==body.editVersion){
      remoteVersion=body.editVersion
      if(!remoteHome||remoteHome.seed!==body.seed||remoteHome.geology!==body.geology||
        remoteCount>body.changes.length||remotePreserved!==body.geology.preserved.length){
        remoteHome=new TerrainData(body.seed,homeLand.home,body.geology)
        remoteCount=0
        remotePreserved=body.geology.preserved.length
      }
      for(;remoteCount<body.changes.length;remoteCount++){
        const c=body.changes[remoteCount]
        remoteHome.deform(c.x,c.z,c.radius,c.depth,c.drift)
        distant.invalidate(c.x,c.z,c.radius)
        if(c.drift)distant.invalidate(c.drift[0],c.drift[1],8)
      }
    }
    distant.remote(body&&!body.preserving&&remoteHome?remoteHome:homeLand)
  }
  const {waterMat,clock,waterNormal}=riverSkin(modern)
  const river=new THREE.Group();scene.add(river)
  const flow=waterways(river,waterMat,modern,authoritative);flow.init(data)
    const baseworks=habitat(scene)
    baseworks.lunar(planet(seed)===7)
    function supportRisk(rows:VoidCell[],profiles:Grade[]=[]){
      const parts=baseworks.save()
      if(planet(data.seed)!==7||!parts.length)return
      for(const cells of [rows,profiles]){
        for(const cell of cells){
          const [i,j,k]=cell
          const box={x:i*4+2,z:k*4+2,w:2,d:2,y:cell.length===6?cell[3]:j*4+2,
            h:cell.length===6?4+2*(Math.abs(cell[4])+Math.abs(cell[5])):2}
          if(undermines(parts,box)){
            const part=parts.find(m=>undermines([m],box))!
            return 'Protect the '+moonParts[part.k].toLowerCase()+' supports'
          }
        }
      }
    }
    const bare=caverns(scene,()=>data,water,baseworks.save,authoritative,waterMat,flow.inlets,
      (x,z)=>local.id===2&&(local.lookup(x,z)?.lid||ice.top(x,z)>.6)?-10000:source(x,z,true))
    const ice=icePack(scene,()=>data,(x,z,r)=>{
      motion.hit(x,.6,z,Math.min(7,.45+r*.091))
      if(r>=10)sound.play('debris','environment',.71,r>30?.76:1.17,{x,z},660,.14)
      else sound.play('paddle','environment',.32,.81,{x,z},95)
    },(x,z)=>local?.level(x,z)??.6,authoritative?undefined:(x,z,r)=>prospect.releaseOre(x,z,r+6))
    function localState(){
      const id=planet(data.seed)
      const store=new PlanetFluids(data,id,radii[id])
      store.lid=ice.top
      store.shore=(x,z,t)=>amplitude(id,x,z)*crest(x,z,t,id)
      store.shelter=(x,y,z)=>baseworks.floor(x,z,Infinity)>y+.1
      store.wall=(a,b)=>baseworks.blocked((a.x+b.x)/2,Math.max(a.low??a.bed,b.low??b.bed),(a.z+b.z)/2,.1,.2)
      return store
    }
    let local:PlanetFluids=localState(),coating=-1,observed=-1
    const snowWork:THREE.BufferGeometry[]=[]
    const phases=phaseView(scene,bare.floor,waterMat)
    let parked=(x:number,z:number,y:number,top:number,r=0)=>false
    const homeExchange=(x:number,z:number,q:number,head?:number)=>streams.exchange(x,z,q,head)??flow.exchange(x,z,q,head)
    const exchange=(x:number,z:number,q:number,head?:number)=>local.owns(x,z)?local.exchange(x,z,q,head):!planet(data.seed)?homeExchange(x,z,q,head):0
    let cleared=new Set<string>();
    const substrate=(x:number,y:number,z:number)=>bare.solid(x,y,z)||ice.solid(x,y,z)||!!local.rock.solid(x,y,z)
    let observerX=0,observerZ=0
    const hazard=(x:number,y:number,z:number,r:number)=>routeGuard(data,x,z,r)||
      Math.hypot(observerX-x,observerZ-z)<r+1.5||parked(x,z,y-r,y+r,r)||
      trees.reserved(x,z,r)||baseworks.save().some(m=>m.hp&&Math.hypot(m.x-x,m.z-z)<r+10)
    const prospect:Prospect=new Prospect({
      hazard,
      support:(x,z,y)=>Math.max(bare.support(x,z,y),local.rock.floor(x,z,y),
        y>=ice.bottom?ice.top(x,z):-Infinity,baseworks.floor(x,z,y)),
      data:()=>data,solid:substrate,opened:bare.opened,cleared:()=>cleared,wet:water,fits:bare.fits,
      dug:(i,j,k)=>bare.passages(i,k)?.has(j)??false,liquid:bare.liquid,
      forest:(x,z,r)=>trees.exclude(x,z,r),
      treeRecovery:t=>trees.recovery(t),
      wall:(x,y,z)=>baseworks.blocked(x,y-.15,z,.05,.3),
      occupied:(x,y,z,r)=>parked(x,z,y-r,y+r),
      blocked:(x,y,z,r)=>trees.reserved(x,z,r)||planet(data.seed)===7&&undermines(baseworks.save(),{x,y,z},r)||baseworks.save().some(m=>
        m.hp&&Math.abs(m.y-y)<r+7&&(m.x-x)**2+(m.z-z)**2<(r+9)**2)
    })
    function oreLanding(x:number,y:number,z:number,drop:number){
      // A single contact per patch. Free fall itself has no motor or scrape.
      const weight=Math.min(1,Math.sqrt(drop/12))
      sound.play('oreland','environment',.42+.48*weight,1.24-.34*weight,{x,y,z},135,.14)
    }
    const mining=prospectView(scene,prospect,oreLanding)
    const helios=heliosView(scene)
    const rubble=authoritative?null:rockfall(scene,{caves:bare,water,get motion(){return motion}},sound)
    let runSound:ReturnType<typeof runoffSound>|undefined
    const fell=(blocks:unknown[])=>{
      if(blocks.length)rubble?.add({planet:planet(data.seed),blocks,tick:weatherTime*20})
    }
    function clearedForRunoff(x:number,z:number,r:number){
      if(hazard(x,data.height(x,z),z,r))return true
      for(let i=Math.floor((x-r)/4);i<=Math.ceil((x+r)/4);i++)
        for(let k=Math.floor((z-r)/4);k<=Math.ceil((z+r)/4);k++){
          if(bare.passages(i,k)?.size||cleared.has(key(i,k)))return true
          const n=data.edits[key(i>>5,k>>5)]?.[(k&31)*32+(i&31)]
          if(Number.isFinite(n)&&data.geology.wear[key(i*4,k*4)]===undefined)return true
        }
      return false
    }
    function runoff(e:Wash){
      const {x,z,radius,drift}=e,here=new THREE.Vector3(x,drift[2],z)
      const inland=!planet(data.seed)&&homeRegion(x,z)
      const before=inland?flow.before(x,z,radius):[]
      const tiles=data.deform(x,z,radius,0,drift)
      settle(data,e)
      if(!authoritative){
        if(local.owns(x,z))local.patch(x,z,radius)
        fell(prospect.recheck(x,z,radius))
        runSound=runoffSound(e)
      }
      if(inland){
        // Runoff can move a bank after it was sampled for the next flood.
        spill?.edit(x,z,radius)
        streams.edit(x,z,radius);streamDirty=true
        if(authoritative)flow.refresh(x,z,radius)
        else flow.edit(x,z,radius,Object.fromEntries([...tiles].map(id=>[id,data.edits[id]])),before)
      }
      rebuild(tiles,here,radius)
      bare.invalidate(x,z,radius)
      distant.invalidate(x,z,radius)
      coastRevision++
    }
    const caves={...bare,
      flow:(dt:number,transfer?:typeof exchange)=>bare.flow(dt,transfer,(x,z)=>source(x,z,true)),
      floor:(x:number,z:number,y:number)=>Math.max(bare.floor(x,z,y),local.rock.floor(x,z,y),prospect.floor(x,z,y),y>=ice.bottom?ice.top(x,z):-Infinity),
      roof:(x:number,y:number,z:number)=>Math.min(bare.roof(x,y,z),prospect.roof(x,y,z),y<ice.bottom&&ice.top(x,z)>ice.bottom?ice.bottom:Infinity),
      solid:(x:number,y:number,z:number)=>substrate(x,y,z)||prospect.solid(x,y,z)
    }
  const lava=magma(scene)
  let lavaRevision=0
  let coastRevision=0
  const chunks=new Map<string,Chunk>(),want=new Map<string,{cx:number;cz:number;step:number}>();
  const terrainMat=new (modern?MeshStandardNodeMaterial:THREE.MeshStandardMaterial)({vertexColors:true,roughness:.95,map:((original.ground.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial).map});
  terrainMat.userData.surface=1
  bendSurface(terrainMat)
  const rockGeo=specimen('stone')
  const rockMat=new THREE.MeshStandardMaterial({color:'#ded4c7',roughness:1,vertexColors:true})
  const coverAt=lunarCover(baseworks.save)
  const rockRise=wheelRocks(()=>data,()=>cleared,water,bare.opened,bare.exterior,()=>weatherTime,prospect.stoneGone,prospect,coverAt)
  prospect.bindStones(rockRise)
  const field=livingField(scene,water,bare.opened,modern,bare.exterior,prospect.stoneGone,coverAt)
  rockMat.userData.surface=25
  const dummy=new THREE.Object3D();
  const horizonGeometry=new THREE.PlaneGeometry(6144,6144,192,192);horizonGeometry.rotateX(-Math.PI/2);
  // Streaming removes triangles from the draw list. Compute lighting on the
  // full grid so uncovered vertices already have valid normals on the next frame.
  const fullGrid=horizonGeometry.index!.clone()
  function lightHorizon(){
    // A height change needs normals from every face, but does not change
    // which faces are covered by streamed tiles. Preserve the draw index.
    const masked=horizonGeometry.index!
    horizonGeometry.setIndex(fullGrid)
    try{horizonGeometry.computeVertexNormals()}
    finally{horizonGeometry.setIndex(masked)}
    horizonGeometry.computeBoundingSphere()
    maskHorizon()
  }
  const huv=horizonGeometry.getAttribute('uv'),hp=horizonGeometry.getAttribute('position')
  // Full 32 m cells cover all streamed chunks even just before recentering.
  // Coarser rings extend past the most distant visible orbital tangent.
  const stretch=(a:number)=>{
    const ring=Math.max(0,(Math.abs(a)-1536)/32)
    // Power-of-two strides keep the far relief anchored when streaming.
    const extra=Math.min(12,ring)*32+Math.min(8,Math.max(0,ring-12))*96+
      Math.min(8,Math.max(0,ring-20))*224+Math.max(0,ring-28)**2*313
    return a+Math.sign(a)*extra
  }
  for(let i=0;i<hp.count;i++){hp.setX(i,stretch(hp.getX(i)));hp.setZ(i,stretch(hp.getZ(i)))}
  for(let i=0;i<hp.count;i++)huv.setXY(i,hp.getX(i)/12,hp.getZ(i)/12)
  const horizonColors=new Float32Array(hp.count*3);horizonGeometry.setAttribute('color',new THREE.BufferAttribute(horizonColors,3));
  const horizon=new THREE.Mesh(horizonGeometry,terrainMat);horizon.receiveShadow=false;scene.add(horizon);
  let hx=0,hz=0,horizonSeed=data.seed
  // Build the next ring in slices while the train is moving. Don't
  // expose a new origin with the previous ring's elevations or colours.
  let survey:{x:number;z:number;index:number}|undefined
  const elevations=new Float32Array(hp.count),tints=new Float32Array(hp.count*3)
  function sampleRing(hx:number,hz:number,start:number,end:number){
   const id=planet(data.seed),R=radii[id]
   for(let i=start;i<end;i++){
    const x=hx+hp.getX(i),z=hz+hp.getZ(i)
    const r2=hp.getX(i)**2+hp.getZ(i)**2
    const far=r2>3000**2
    const at=far?advance(hx,hz,hp.getX(i),hp.getZ(i),R):{x,z}
    const bed=data.vertex(Math.round(at.x/4),Math.round(at.z/4))
    const sea=oceanAt(id,at.x,at.z)&&bed<.6
    // The wide water grid has longer chords than the terrain mesh. A
    // second surface at sea level clips through those chords in bands.
    const wide=id===2||id===6||Math.abs(hx)>8150||Math.abs(hz)>7300
    elevations[i]=sea&&!wide ? .46 : bed-.3
    const region=homeRegion(at.x,at.z)?biome(at.x,at.z):'Grasslands',t=THREE.MathUtils.clamp(elevations[i]/120,0,1)
    const rgb=sea?[.026,.22,.32]:planet(data.seed)?surfaceColor(planet(data.seed),elevations[i]):region==='Desert valley'?[.63+t*.14,.4+t*.19,.24+t*.16]:region==='Riverlands'?[.25,.3,.22]:[.24+t*.3,.34+t*.17,.16+t*.18]
    const tint=.82+.16*hash(at.x,at.z,data.seed)
    const colour=sea?rgb:groundTint(at.x,at.z,data.seed,bed,region,rgb)
    for(let k=0;k<3;k++)tints[i*3+k]=colour[k]*tint
   }
  }
  function finishRing(){
   survey=undefined
   for(let i=0;i<hp.count;i++)hp.setY(i,elevations[i])
   horizon.position.set(hx,0,hz)
   horizonColors.set(tints)
   horizonSeed=data.seed
   horizonDirty=true
   hp.needsUpdate=true;horizonGeometry.getAttribute('color').needsUpdate=true;lightHorizon()
  }
  function refreshHorizon(){
    setGlobe(planet(data.seed))
    sampleRing(hx,hz,0,hp.count)
    finishRing()
  }
  function surveyStep(){
    if(!survey)return
    const s=survey,until=performance.now()+3
    do{
      const end=Math.min(s.index+512,hp.count)
      sampleRing(s.x,s.z,s.index,end)
      s.index=end
    }while(s.index<hp.count&&performance.now()<until)
    if(s.index===hp.count){hx=s.x;hz=s.z;finishRing()}
  }
  function maskHorizon(){
    if(!horizonDirty)return
    horizonDirty=false
    const index=horizonGeometry.index!,stride=horizonGeometry.parameters.widthSegments+1
    let count=0
    for(let z=0;z<stride-1;z++)for(let x=0;x<stride-1;x++){
      const a=z*stride+x
      const wx=hx+hp.getX(a),wz=hz+hp.getZ(a)
      if(Math.abs(wx-hx)<=1536&&Math.abs(wz-hz)<=1536&&chunks.get(key(Math.floor(wx/128),Math.floor(wz/128)))?.group.visible)continue
      for(let i=0;i<6;i++)index.setX(count++,fullGrid.array[6*(a-z)+i])
    }
    index.needsUpdate=true;horizonGeometry.setDrawRange(0,count)
  }
  refreshHorizon();
  let worker=new Worker(new URL('./terrain-worker.ts',import.meta.url),{type:'module'});
  let result:MeshData|null=null;
  const initWorker=()=>worker.postMessage({type:'init',seed:data.seed,home:data.home,geology:data.geology});initWorker();
  worker.onmessage=e=>{busy=false;if(e.data.generation===generation)result=e.data;};
  worker.onerror=e=>{console.error('Terrain worker',e.message);busy=false;};
  const trees=distantCanopy(scene,modern,(x,z,r)=>{
    if(bare.opened(x,z))return true
    for(const m of baseworks.save()){
      if(m.hp&&m.k<11&&(m.x-x)**2+(m.z-z)**2<(r+7)**2&&Math.abs(m.y-data.height(x,z))<16)return true
    }
    return false
  },mining)
  function forestNear(x:number,z:number,r:number){
    const result:import('./forest').ForestTree[]=[]
    trees.nearby(x,z,r,data,cleared,t=>{result.push(t);return false})
    return result
  }
  function treeOccupied(x:number,z:number,r:number){
    return trees.nearby(x,z,r+18,data,cleared,t=>(x-t.x)**2+(z-t.z)**2<(r+t.crown)**2)
  }
  const grove=islandGroves(),wilds=frontier(prospect.stoneGone)
  function vegetation(chunk:Chunk) {
    fillVegetation(chunk)
    drawChunkStones(chunk.group,prospect.stoneGone,scene.userData.harvestPulls)
  }
  function fillVegetation(chunk:Chunk){
    if(frontierChunk(chunk.cx,chunk.cz,data.seed)){
      wilds.populate(chunk.group,chunk.cx,chunk.cz,chunk.step===4,data,cleared,bare.opened);return
    }
    if(!planet(data.seed)&&grove(chunk.group,chunk.cx,chunk.cz,chunk.step===4,(x,z)=>data.height(x,z),cleared,bare.opened))return
    if(planet(data.seed)||chunk.step!==4)return;
    const rocks=new THREE.InstancedMesh(rockGeo,rockMat,15)
    const positions:{x:number,z:number,visible:boolean,stoneId:string}[]=[]
    const r=homeStones(chunk.cx,chunk.cz,data,cleared,bare.opened,(matrix,visible,index,stoneId)=>{
      const e=matrix.elements
      positions.push({x:e[12],z:e[14],visible,stoneId})
      rocks.setMatrixAt(index,matrix)
    })
    if(!r){rocks.dispose();return}
    rocks.count=r
    rocks.userData.fadeDistance=510
    rocks.userData.positions=positions
    rocks.computeBoundingSphere()
    rocks.castShadow=true
    chunk.group.add(rocks)
  }
  function drop(k:string,nextVisible=false){
    const c=chunks.get(k)
    // Replacing a visible tile after a blast or LOD change leaves the
    // same hole in the horizon. Only a coverage change needs a new mask.
    if((c?.group.visible??false)!==nextVisible)horizonDirty=true
    if(!c)return
    wilds.unload(k);ground.remove(c.group);c.mesh.dispose();c.mesh.geometry.dispose()
    c.group.traverse(o=>{if(o instanceof THREE.InstancedMesh)o.dispose()})
    chunks.delete(k)
  }
  function install(m:MeshData){const k=key(m.cx,m.cz);if(want.get(k)?.step!==m.step)return;drop(k,!arriving);caves.cut(m.cx,m.cz,m.step,m.indices);const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(m.positions,3));geometry.setAttribute('color',new THREE.BufferAttribute(m.colors,3));geometry.setIndex(new THREE.BufferAttribute(m.indices,1));geometry.setAttribute('normal',new THREE.BufferAttribute(m.normals,3));const uvs=new Float32Array(m.positions.length/3*2);for(let i=0;i<uvs.length/2;i++){uvs[i*2]=m.positions[i*3]/12;uvs[i*2+1]=m.positions[i*3+2]/12;}geometry.setAttribute('uv',new THREE.BufferAttribute(uvs,2));geometry.computeBoundingSphere();const mesh=new THREE.Mesh(geometry,terrainMat);mesh.castShadow=m.step===4;mesh.receiveShadow=true;const group=new THREE.Group();group.visible=!arriving;group.add(mesh);const c={group,mesh,step:m.step,cx:m.cx,cz:m.cz};vegetation(c);chunks.set(k,c);ground.add(group);}
  let centerX=NaN,centerZ=NaN;
  function select(x:number,z:number){const cx=Math.floor(x/128),cz=Math.floor(z/128);if(cx===centerX&&cz===centerZ)return;const distance=Math.max(Math.abs(x-hx),Math.abs(z-hz))
    if(distance>512){
      const a=Math.round(x/512)*512,b=Math.round(z/512)*512
      if(authoritative&&distance<=1152)survey??={x:a,z:b,index:0}
      else{hx=a;hz=b;refreshHorizon()}
    }
    centerX=cx;centerZ=cz;want.clear();
    for(let ring=0;ring<=LIMITS.far;ring++)for(let dz=-ring;dz<=ring;dz++)for(let dx=-ring;dx<=ring;dx++){
      if(Math.max(Math.abs(dx),Math.abs(dz))!==ring)continue;const a=cx+dx,b=cz+dz;want.set(key(a,b),{cx:a,cz:b,step:ring<=LIMITS.near||caves.detailed(a,b)?4:16});}
    for(const k of chunks.keys())if(!want.has(k)){drop(k);redraw.delete(k)}
  }
  // Multiple shots in one tile coalesce. Only the current generation
  // can install geometry, and stale completions leave the request queued.
  const redraw=new Set<string>()
  // Above the basin the horizon already covers the surrounding slopes.
  // Reveal close tiles in distance order to spread first-time buffer uploads
  // across the descent. A fast manual descent still exposes all near ground.
  let arriving=false
  function detailAt({x,y,z}:THREE.Vector3){
    if(orbitalHome&&y>=12500){
      const a=Math.round(x/512)*512,b=Math.round(z/512)*512
      if(!survey&&Math.max(Math.abs(x-hx),Math.abs(z-hz))>512)survey={x:a,z:b,index:0}
      if(survey?.index===0){survey.x=a;survey.z=b}
      surveyStep()
    }
    const near=y<6000
    if(near&&arriving){
      let budget=y<3200?Infinity:3
      arriving=false
      for(const key of want.keys()){
        const c=chunks.get(key)
        if(!c||c.group.visible)continue
        if(budget<=0){arriving=true;break}
        c.group.visible=true
        horizonDirty=true
        budget--
      }
    }else if(!near&&!arriving){
      for(const c of chunks.values())c.group.visible=false
      horizonDirty=true
      arriving=true
    }
    // A fast handoff may reach the surface before the new ring is ready.
    // Keep local tiles visible, but never fill gaps with another world's relief.
    ground.visible=near
    horizon.visible=near&&horizonSeed===data.seed
  }
  // On a return flight Home can still be receiving its underground map.
  // Only prepare the horizon here. The detailed ground stays out of the
  // scene until before the globe fades, even on a fast manual descent.
  let orbitalHome=false
  function tick(x:number,z:number,y=0){
    if(paused)return
    if(orbitalHome&&y>=12500)return
    orbitalHome=false
    if(!planet(data.seed))(spill??=spillMap(data)).prepare()
    select(x,z);surveyStep();ice.stream(x,z);caves.stream(x,z);
    trees.invalidateStructures(baseworks.save())
    trees.step(x,z,data,cleared)
    if(result){
      const k=key(result.cx,result.cz)
      redraw.delete(k)
      install(result)
      result=null
    }
    // Keep the immediate collision surface visible even at cruise speed.
    const center=want.get(key(centerX,centerZ))
    if(center&&chunks.get(key(centerX,centerZ))?.step!==4){
      install({...terrainMesh(data,centerX,centerZ,4),...center,generation})
    }
    maskHorizon()
    if(!busy){
      const pending=redraw.values().next().value
      const next=(pending&&want.get(pending))||[...want.entries()].find(([k,v])=>chunks.get(k)?.step!==v.step)?.[1]
      if(next){
        busy=true
        const nearby:Edits={}
        for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){
          const k=key(next.cx+a,next.cz+b)
          if(data.edits[k])nearby[k]=data.edits[k]
        }
        worker.postMessage({...next,generation,edits:nearby})
      }
    }
    sky.position.set(x,0,z);centreShadows(x,0,z)
  }
  select(4,77);for(const v of want.values())if(Math.max(Math.abs(v.cx),Math.abs(v.cz))<=2)install({...terrainMesh(data,v.cx,v.cz,v.step),...v,generation});
  const midnight=new THREE.Color('#274765'),noon=new THREE.Color('#ffffff');
  let spill:ReturnType<typeof spillMap>|undefined
  let hyd=newSea().hydro
  const gorge=ravine(river,waterMat)
  const bank=(z:number)=>riverX(z)+lakeWidth(z)
  let homeLand=data,streams=mountainFlow((x,z)=>homeLand.height(x,z),bank,undefined,undefined,authoritative)
  let streamDirty=true
  function hydro(v:typeof hyd){
    hyd=v
    if(!planet(data.seed))homeLand=data
    streams=mountainFlow((x,z)=>homeLand.height(x,z),bank,v.streams,(x,z)=>{
      const a=Math.floor(x/128),b=Math.floor(z/128)
      return Number.isFinite(homeLand.edits[key(a,b)]?.[(z/4-b*32)*32+x/4-a*32])
    },authoritative)
    streamDirty=true
  }
  function feed(){
    streamDirty=true
    return streams.step()
  }
  function reaches(x:number,z:number,q:number){
    return (spill??=spillMap(data))(x,z,q)
  }
  function water(x:number,z:number){
    return source(x,z,false)
  }
  const fires=createImpactStore({
    terrain:()=>data,cleared:()=>cleared,water,opened:(x,z)=>bare.opened(x,z),
    ice:(x,z)=>ice.top(x,z),rock:(x,z)=>local.rock.floor(x,z)
  })
  function source(x:number,z:number,pressure:boolean){
    const place=planet(data.seed)
    if(local.owns(x,z))return local.level(x,z)
    if(place)return -10000
    const stream=pressure?streams.pressure(x,z):streams.sample(x,z)
    const base=Math.max(flow.level(x,z),stream)
    const top=level(hyd,0,x,z,base)
    if(!pressure&&(streams.upland(x,z)||z>damZ&&natural(x,z)&&z<shore(x)-26))return bare.openDrop(x,z)?.water??top
    if(z>damZ+80&&top>.608&&top>base&&Math.abs(x-riverX(z))>32&&wave(hyd,z)>.008&&!reaches(x,z,top))return base
    return top
  }
  const motion=surfaceMotion(scene,()=>planet(data.seed),(x,z)=>data.height(x,z),water,()=>[flow.spills(),streams.edges],caves.roof,()=>local,ice.shelf)
  type Deck={overHull:(x:number,z:number)=>boolean,root:THREE.Object3D,deck:number}
  let decks:Deck[]=[]
  const branches:{x:number,y:number,z:number,r:number}[]=[]
  const shower=squall(scene,(x,z,canopy=true)=>{
    let y=Math.max(data.height(x,z),water(x,z),ice.top(x,z),baseworks.floor(x,z,Infinity))
    for(const d of decks)if(d.overHull(x,z))y=Math.max(y,d.root.position.y+d.deck)
    if(canopy)for(const b of branches)if((x-b.x)**2+(z-b.z)**2<b.r*b.r)y=Math.max(y,b.y)
    return y
  },
    (x,y,z)=>y<water(x,z)||Number.isFinite(caves.roof(x,y,z))||baseworks.dry(x,y,z),modern,
    (x,z)=>{
      // A rain collector (roof, canopy or moving deck) cannot emit grit.
      const y=data.height(x,z)
      if(y<=water(x,z)||baseworks.dry(x,y+.2,z)||bare.opened(x,z))return NaN
      for(const deck of decks)if(deck.overHull(x,z))return NaN
      return y
    })
  const skyModel=climate(scene)
  const birdGeo=swallowFlight(),birdMat=new THREE.MeshBasicMaterial({color:'#293f4d',side:THREE.DoubleSide});const birds=Array.from({length:12},()=>{const b=new THREE.Mesh(birdGeo[0],birdMat);scene.add(b);return b;});let time=0,windTime=0;
  let baseFog=.0012,weatherTime=0
  function update(dt:number,hour:number,quality:'low'|'balanced'|'high',fog=1,simulation=dt,light=false,wind=1,seconds=weatherTime+simulation,observer=sky.position,reduced=false,advection=seconds){
    if(planet(data.seed)===4&&!paused)lava.step(data,bare.passages,observer.x,observer.z,lavaRevision,simulation,local.rock)
    weatherTime=seconds
    if(local.id===2)local.weatherTime=seconds
    observerX=observer.x;observerZ=observer.z
    if(!paused&&!authoritative&&simulation>0&&Math.floor(seconds/10)>data.geology.last){
      const event=rainfall(data,seconds,[observer],prospect,clearedForRunoff)
      if(event)runoff(event)
    }
    const id=planet(data.seed)
    scene.userData.orbitalHour=hour
    const air=skyModel(data.seed,id,hour,dt,wind,seconds,observer.x,observer.z,radii[id],reduced,advection)
    if(!paused&&!authoritative&&simulation>0){
      if((id===2||id===6)&&observer.y<200&&observed!==Math.floor(seconds)){
        observed=Math.floor(seconds)
        local.observe(observer.x,observer.z,seconds)
      }
      if(id===4)local.occupied=(x,z,y,top)=>Math.hypot(x-observer.x,z-observer.z)<8&&observer.y>=y-12&&observer.y<top+3||
        parked(x,z,y,top)||baseworks.blocked(x,y,z,2,Math.max(.1,top-y))
      local.step(simulation,seconds,hour,wind)
    }
    phases.update(local,observer.x,observer.z,lava.crust(),paused?0:dt,id===4?lava.center:undefined)
    if(id===2){
      // A front changes many thousands of vertices together. Spread just
      // their colour uploads over frames, leaving contact and time alone.
      if(!snowWork.length&&coating!==Math.floor(seconds*2)){
        coating=Math.floor(seconds*2)
        for(const c of chunks.values())if(c.step<=8&&Math.abs(c.cx-centerX)<=3&&Math.abs(c.cz-centerZ)<=3)
          snowWork.push(c.mesh.geometry)
        ice.coat(g=>snowWork.push(g))
      }
      if(snowWork.length){
        const until=performance.now()+1.4
        do snowTint(snowWork.pop()!,local,seconds)
        while(snowWork.length&&performance.now()<until)
      }
    }else if(local.water.size&&coating!==Math.floor(seconds*4)){
      coating=Math.floor(seconds*4)
      for(const c of chunks.values())if(c.step===4&&Math.abs(c.cx-centerX)<=1&&Math.abs(c.cz-centerZ)<=1)
        coastTint(c.mesh.geometry,local)
    }
    const below=1-THREE.MathUtils.smoothstep(observer.y,air.base,air.top)
    if(id===7)fog=0
    fog*=1+air.fog*1.8*below
    original.update(dt,hour,quality,fog);baseFog=fog*THREE.MathUtils.lerp(.0018,.00121,THREE.MathUtils.smoothstep(Math.sin((hour-6)*Math.PI/12),-.22,.44));river.visible=!planet(data.seed);time+=dt;const sunLevel=THREE.MathUtils.smoothstep(Math.sin((hour-6)*Math.PI/12),-.22,.44);
    // Valley caches the light while the clock is stopped. Derive the
    // weather adjustment from daylight each frame so it cannot compound.
    const daylight=THREE.MathUtils.smoothstep(Math.sin((hour-6)*Math.PI/12),-.27,.48)
    const vacuum=id===7?1:THREE.MathUtils.smoothstep(observer.y,1200,9000)
    const cover=id===7?0:below*THREE.MathUtils.clamp(air.cloud,0,1)
    const changed=id!==previousPlanet
    probeAge+=dt
    if(changed||probeAge>=.12){
      const {x,z}=observer,bed=data.height(x,z),region=homeRegion(x,z)?biome(x,z):'Grasslands'
      const earth=id?surfaceColor(id,bed):region==='Desert valley'?[.59,.37,.19]:[.22,.31,.12]
      const depth=water(x,z)-bed
      if(depth>.12){
        const deep=THREE.MathUtils.smoothstep(depth,.35,id===6?21:6)
        groundLight.setRGB(.006,.339-.176*deep,.328-.147*deep)
      }else groundLight.fromArray(groundTint(x,z,data.seed,bed,region,earth))
      if(id===2&&ice.top(x,z)>ice.bottom)groundLight.setRGB(.61,.76,.86)
      groundLight.lerp(noon,THREE.MathUtils.smoothstep(observer.y,800,14000)*.26)
      groundLight.multiplyScalar(1-.85*THREE.MathUtils.smoothstep(observer.y,8000,40000))
    }
    const shelter=observer.y<1200&&Number.isFinite(caves.roof(observer.x,observer.y+1,observer.z))
    const open=shelter ? .14 : 1
    sun.intensity=(.76+2.28*daylight)*(1+below*.36*air.flash-.18*cover)
    lightField.update(sun,zenith,rim,groundLight,daylight,cover,air.tint,vacuum,open,dt,changed)
    previousPlanet=id
    if(!scene.userData.nativeOcean){
      const day=.12+.88*daylight
      sun.intensity*=(1-.35*cover)*open
      bounce.color.copy(lightField.sky).multiplyScalar(.8).addScalar(.038+.22*day*open*(1-vacuum))
      bounce.groundColor.copy(lightField.ground)
      bounce.intensity=1.52
      fill.intensity=(.22+.09*cover)*open*(1-.77*vacuum)
      if(changed||probeAge>=.12)fleetReflection.paint(lightField)
    }
    if(changed||probeAge>=.12)probeAge=0
    waterMat.color.copy(midnight).lerp(noon,sunLevel);
    clock.value=time
    scene.userData.riverTime=time
    windTime+=dt*wind
    scene.userData.windTime=windTime
    for(const c of chunks.values()){
      if(c.step!==4)continue
      const distance=Math.max(Math.abs(centerX-c.cx),Math.abs(centerZ-c.cz))
      for(const mesh of c.group.children)if(mesh instanceof THREE.InstancedMesh){
        mesh.visible=mesh.count>0&&(!light||distance<=(mesh.name==='Grass'?1:3))
        mesh.castShadow=mesh.name!=='Grass'&&distance<=1
      }
    }
    gorge.spray.visible=gorge.mesh.visible=!planet(data.seed)&&centerZ<-9&&centerZ> -44&&Math.abs(centerX-11)<17
    if(gorge.mesh.visible&&streamDirty){gorge.refresh(streams,time,centerX*128,centerZ*128,bare.openDrop);streamDirty=false}
    gorge.animate(time,sunLevel,light||quality==='low')
    ice.tick(paused?0:simulation)
    motion.tick(paused?0:simulation,seconds)
    flow.prepareRiver(id!==0||observer.y>=6000)
    flow.step(paused?0:simulation,seconds,centerX*128,centerZ*128,sunLevel,light||quality==='low');
    if(!authoritative&&!paused&&simulation>0)fires.step(seconds)
    birds.forEach((b,i)=>{b.visible=!planet(data.seed)&&biome(centerX*128||0,centerZ*128||0)!=='Desert valley';b.position.set(centerX*128+Math.sin(time*.12+i)*140,55+Math.sin(time*.5+i)*8,centerZ*128+Math.cos(time*.12+i)*140);b.rotation.y=-time*.12-i;b.geometry=birdGeo[Math.floor((time*3.6+i*.32)%1*birdGeo.length)];b.rotation.z=-.23+.19*Math.sin(time*.42+i);});
  }
  function rayHit(origin:THREE.Vector3,direction:THREE.Vector3,range=1500){
    const at=(d:number)=>caves.solid(origin.x+direction.x*d,origin.y+direction.y*d,origin.z+direction.z*d)
    for(let d=1;d<range;d+=1){
      if(!at(d))continue
      let a=d-1,b=d
      for(let n=0;n<7;n++){const m=(a+b)/2;if(!at(m))a=m;else b=m}
      return origin.clone().addScaledVector(direction,b)
    }
    return null
  }
  function rebuild(touched:Set<string>,impact?:THREE.Vector3,radius=0,openings?:Set<string>){
    // Ramp-only edits can change rock support without changing the terrain mask.
    if(touched.size||openings?.size){
      field.invalidate(touched,impact,radius,openings)
      rockRise.invalidate()
      prospect.invalidateTrees()
    }
    // A ramp can expose roots without changing any terrain indices.
    // Refresh nearby trees and cached landing probes across tile edges.
    if(openings)for(const column of openings){
      const [i,j]=column.split(',').map(Number)
      if(!touched.has(key(i>>5,j>>5)))trees.invalidate(i*4+2,j*4+2,10)
    }
    if(!touched.size)return;
    lavaRevision++
    for(const id of touched){
      const [x,z]=id.split(',').map(Number)
      trees.invalidate(x*128+64,z*128+64,68)
    }
    if(openings){
      // A cave append changes only the index mask. Keep the installed
      // terrain buffers, vegetation and outstanding terrain worker jobs.
      for(const id of touched){
        const c=chunks.get(id),target=want.get(id)
        if(target)target.step=4
        if(!c||c.step!==4)continue
        const index=c.mesh.geometry.index!
        caves.cut(c.cx,c.cz,c.step,index.array as Uint32Array|Uint16Array)
        index.needsUpdate=true
        for(const obj of c.group.children){
          if(!(obj instanceof THREE.InstancedMesh)||!obj.userData.positions)continue
          obj.userData.positions.forEach((p:{x:number,z:number,visible:boolean},i:number)=>{
            if(!p.visible||!bare.opened(p.x,p.z))return
            p.visible=false
            obj.setMatrixAt(i,dummy.matrix.makeScale(0,0,0))
            obj.instanceMatrix.needsUpdate=true
          })
        }
      }
      return
    }
    // Keep local cuts synchronous. For impacts several tiles away, use the
    // family redraw queue. Collision and water see the edit immediately.
    const distantHit=impact&&radius>=80&&Math.hypot(impact.x-centerX*128-64,impact.z-centerZ*128-64)>radius+224
    generation++;
    result=null;
    for(const c of [...chunks.values()]){
      if(radius<0&&!touched.has(key(c.cx,c.cz)))continue
      // Include a vertex halo for shared normals, including across LOD edges.
      if(impact){
        const dx=Math.max(0,Math.abs(impact.x-c.cx*128-64)-64);
        const dz=Math.max(0,Math.abs(impact.z-c.cz*128-64)-64);
        if(dx*dx+dz*dz>(radius+4)**2)continue;
      }
      const target=want.get(key(c.cx,c.cz))
      if(!target)continue
      if(caves.detailed(c.cx,c.cz))target.step=4
      if(authoritative||distantHit||impact&&radius>=80&&Math.max(Math.abs(c.cx-centerX),Math.abs(c.cz-centerZ))>1)redraw.add(key(c.cx,c.cz))
      else{
        redraw.delete(key(c.cx,c.cz))
        install({...terrainMesh(data,c.cx,c.cz,target.step),...target,generation})
      }
    }
  }
  const fieldView=new THREE.Frustum(),projection=new THREE.Matrix4()
  let stoneRevision=-1,movingStone=false
  function landscapes(camera:THREE.Camera,dt:number,low:boolean,light:boolean,people:Parameters<typeof field.draw>[7],surfaces:Deck[]=[],inside=false,flying=false,urgent=false){
   const eye=camera.position
   if(helios.update(eye)&&!low)original.refreshShadows()
   camera.updateMatrixWorld()
   fieldView.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),camera.coordinateSystem)
   decks=surfaces
   branches.length=0
   mining.begin(eye,low)
   const pulls:Map<string,Pull>|undefined=scene.userData.harvestPulls
   const moving=!!pulls?.size&&[...pulls.values()].some(p=>p.hit.shape.type==='stone'&&p.hit.id[0]!=='f')
   if(moving||movingStone||stoneRevision!==prospect.revision){
    for(const c of chunks.values())drawChunkStones(c.group,prospect.stoneGone,pulls)
    stoneRevision=prospect.revision;movingStone=moving
   }
   trees.draw(camera,fieldView,cleared,windTime,low,light,branches,scene.userData.atmosphere?.rain>0&&eye.y<230)
   if(mining.end()&&!low)original.refreshShadows()
   shower.draw(eye,dt,scene.userData.atmosphere,low||light,inside)
   const casterChanged=field.draw(data,cleared,eye,dt,scene.userData.atmosphere?.flow??{x:1,z:.32,gust:0},low,light,people,fieldView,flying,Number.isFinite(bare.roof(eye.x,eye.y,eye.z)),urgent)
   if(casterChanged&&!low)original.refreshShadows()
  }
  function bend(p:THREE.Vector3,strength:number){
   for(const c of chunks.values()){
    if(strength<.025&&!c.group.userData.bent)continue
    const g=(c.group.getObjectByName('Grass')??c.group.getObjectByName('Riverbank rosettes')) as THREE.InstancedMesh
    if(!g)continue
    const near=strength>.025&&Math.abs(c.cx*128+64-p.x)<96&&Math.abs(c.cz*128+64-p.z)<96
    if(!near&&!g.userData.bent)continue
    const a=g.instanceMatrix.array
    for(let i=0;i<g.count*16;i+=16){
     if(a[i+13]<-20)continue
     const x=a[i+12]-p.x,z=a[i+14]-p.z,d=Math.hypot(x,z),f=near?Math.max(0,1-d/29)*strength/(1+d):0
     a[i+4]=g.userData.rest[i+4]+x*f*1.8;a[i+6]=g.userData.rest[i+6]+z*f*1.8
     a[i+5]=g.userData.rest[i+5]*(1-Math.min(.8,d*f))
    }
    g.instanceMatrix.needsUpdate=true;c.group.userData.bent=g.userData.bent=near
   }
  }
  let previousScars=0
  function scorch(patches:{x:number,z:number,t:number}[]){
    if(!patches.length&&!previousScars)return
    previousScars=patches.length
    trees.scorch(patches)
    for(const chunk of chunks.values())for(const obj of chunk.group.children){
      if(!(obj instanceof THREE.InstancedMesh)||obj.geometry===rockGeo||!obj.userData.positions||obj.userData.positions[0]?.stoneId)continue
      const info=obj.userData
      if(!info.scars&&!patches.some(q=>Math.abs(q.x-chunk.cx*128-64)<83&&Math.abs(q.z-chunk.cz*128-64)<83))continue
      const saved:Map<number,number[]>=info.scars??=new Map()
      const a=obj.instanceMatrix.array
      info.positions.forEach((v:{visible:boolean,x:number,z:number},i:number)=>{
        if(!v.visible){saved.delete(i);return}
        const patch=patches.find(q=>(q.x-v.x)**2+(q.z-v.z)**2<10)
        if(!patch&&!saved.has(i))return
        if(!saved.has(i))saved.set(i,Array.from(a.slice(i*16,i*16+16)))
        const data=saved.get(i)!
        const u=patch?THREE.MathUtils.smoothstep(patch.t,113,160):1
        for(let j=0;j<12;j++)a[i*16+j]=data[j]*u
        obj.instanceMatrix.needsUpdate=true
        if(!patch)saved.delete(i)
      })
    }
  }
  function sampleWater(x:number,y:number,z:number,t=weatherTime){
    const id=planet(data.seed),bed=caves.floor(x,z,Math.min(y,ice.bottom-1)),level=caves.level(x,y,z)
    const ceiling=caves.roof(x,y,z),lid=ice.top(x,z)
    const sea=!local.lookup(x,z)&&level===.6&&oceanAt(id,x,z)
    const body=level<=bed?'dry':Number.isFinite(bare.roof(x,y,z))?'room':sea?'ocean':'inland'
    const swell=body==='ocean'&&lid<level?amplitude(id,x,z)*crest(x,z,t,id)+motion.waveAt(x,z):0
    const c=local.lookup(x,z),basalt=local.rock.floor(x,z,y)
    const support=Number.isFinite(basalt)?'basalt':lid>bed&&y>=ice.bottom?'ice':'terrain'
    return {planet:id,body,level,bed,swell,height:Math.min(ceiling,level+swell),current:motion.current(x,y,z),ceiling,lid,
      support,grip:local.grip(x,y,z),snow:id===2?local.snowDepth(x,z):0,wetness:c?.wet??(level>bed?1:0)}
  }
  return {prospect,runoff,fires,helios,terrainVersion:()=>edits,
    rock:(x:number,y:number,z:number)=>bare.solid(x,y,z)||!!local.rock.solid(x,y,z),
    geologySound(){
      rubble?.draw(weatherTime)
      if(runSound){sound.erosion(runSound.bank,runSound.bar,runSound.volume);runSound=undefined}
    },
    awayRunoff(x:number,z:number,land:TerrainData,radius:number){
      const before=flow.before(x,z,radius)
      return (tiles:Set<string>)=>{
        flow.edit(x,z,radius,Object.fromEntries([...tiles].map(k=>[k,land.edits[k]])),before)
        streams.edit(x,z,radius)
      }
    },
    rockRise,tracks:field.tracks,industryTime:mining.time,protectedSite:(x:number,z:number)=>data.protected(x,z),
    strikeResource(hit:Hit,now:number){
      if(authoritative)return
      const result=prospect.strike(hit,now)
      if(!result)return
      edits++
      if(result.falls?.length)fell(result.falls)
      if(result.rows.length){
        const openings=new Set<string>()
        lavaRevision++
        rebuild(bare.receive(result.rows,[],openings),undefined,-1,openings)
        prospect.releaseOre(hit.x,hit.z,hit.r)
      }
      return result
    },
    forestNear,treeOccupied,reserveTrees:trees.reserve,treeRecovery:trees.recovery,protect:(check:typeof parked)=>{parked=check},fluids:()=>local,grip:(x:number,y:number,z:number)=>local.grip(x,y,z),cutSpeed:Infinity,sampleWater,ice,bedAt:(x:number,z:number)=>data.height(x,z),motion,ridge:(x:number,y:number,z:number,r:number,h:number)=>wilds.obstructs(x,y,z,r,h)||prospect.obstructs(x,y,z,r,h),exchange,homeExchange,homeLevel:(x:number,z:number)=>Math.max(flow.level(x,z),streams.sample(x,z)),baseworks,caves,drill(at:THREE.Vector3,dir:THREE.Vector3,titan=false){if(ice.solid(at.x,at.y,at.z))return ice.cut(at.x,at.z,titan?55:15);if(local.rock.mine(at.x,at.y,at.z,titan?12:4)){prospect.releaseOre(at.x,at.z,titan?18:10);edits++;return true}const changed=caves.carve(at,dir,titan,planet(data.seed)===4?row=>local.rock.cut([row]):undefined,rows=>!supportRisk(rows)&&prospect.safeCut(rows));if(!changed.size)return false;edits++;rebuild(changed,at,40);fell(prospect.recheck(at.x,at.z,40));return true},modern,coastRevision:()=>coastRevision,lightFocus:(p:THREE.Vector3)=>{orbitalFocus(p);detailAt(p);sky.position.y=Math.max(0,p.y-800);sky.position.x=p.x;sky.position.z=p.z;centreShadows(p.x,p.y,p.z)},spills:()=>flow.spills(),tributarySpills:()=>streams.edges,birds,homeData:()=>data.home,scorch,grows:(x:number,z:number)=>!bare.opened(x,z)&&!cleared.has(key(Math.floor(x/4),Math.floor(z/4)))&&Math.abs(data.raw(x,z)-data.height(x,z))<1,waterMat,displace:(x:number,z:number,yaw:number,amount:number)=>local.owns(x,z)?local.disturb(x,z,amount):flow.push(x,z,yaw,amount),air:()=>scene.userData.atmosphere as ReturnType<typeof skyModel>,weatherTime:(seconds=weatherTime)=>weatherTime=seconds,haze:()=>baseFog,bend,landscapes,wash:field.wash,hydro,feed,streamStats:()=>streams.stats(),saveStreams:()=>streams.save(),water,reaches,flood:flow.snapshot,seed:()=>data.seed,sky,prepare(x:number,z:number){select(x,z);for(const v of want.values())if(v.step===4&&!chunks.has(key(v.cx,v.cz)))install({...terrainMesh(data,v.cx,v.cz,v.step),...v,generation})},ground,heightAt:(x:number,z:number)=>Math.max(data.height(x,z),ice.top(x,z),local.rock.floor(x,z)),rayHit,update,tick,
    settled:()=>!busy&&!result&&[...want.entries()].every(([k,v])=>!redraw.has(k)&&chunks.get(k)?.step===v.step),
    ready:(x:number,z:number)=>chunks.get(key(Math.floor(x/128),Math.floor(z/128)))?.step===4,
    // A server edit already chose the seabed or the ice and advanced the water.
    // Reuse the normal tile/halo rebuild without triggering another local impact.
    deform(point:THREE.Vector3,radius=52,depth=65,fromServer=false,weapon=false){
      if(!fromServer&&(planet(data.seed)===7&&baseworks.save().length&&
        unsafeCrater(data,point.x,point.z,radius,depth,(q,r)=>undermines(baseworks.save(),q,r))||
        !prospect.safeErosion(point.x,point.z,radius,depth))){
        const before=data.height(point.x,point.z)
        return {before,after:before}
      }
      const lid=ice.top(point.x,point.z)
      if(!fromServer&&lid>data.height(point.x,point.z)&&point.y>=ice.bottom&&point.y<=lid+1){
        if(weapon)fires.ice(point.x,lid,point.z)
        ice.cut(point.x,point.z,radius)
        return {before:lid,after:Math.max(data.height(point.x,point.z),ice.top(point.x,point.z))}
      }
      const impact=weapon&&!fromServer?fires.prepare(point,radius):undefined
      if(!fromServer&&!planet(data.seed)&&Math.abs(point.z-damZ)<radius+12&&Math.abs(point.x-damX)<115+radius)breach(hyd,Math.min(210,2*Math.sqrt(Math.max(0,radius**2-Math.max(0,Math.abs(point.z-damZ)-12)**2))));const before=data.height(point.x,point.z);const remote=planet(data.seed)||!homeRegion(point.x,point.z);const previous=remote||fromServer?[]:flow.before(point.x,point.z,radius);const touched=data.deform(point.x,point.z,radius,depth,undefined,impact?.changed);const half=Math.PI*radii[planet(data.seed)]
    const seam=Math.abs(point.x)+radius+4>=half||Math.abs(point.z)+radius+4>=half/2
    rebuild(touched,seam?undefined:point,radius);if(touched.size){
    if(seam){spill=undefined;trees.invalidateTerrain()}
    else if(!remote)spill?.edit(point.x,point.z,radius)
    if(!remote)streamDirty=true
    edits++;
    ice.invalidate(point.x,point.z,radius);
    if(!fromServer&&remote){
      if(planet(data.seed)===4)local.rock.mine(point.x,point.y,point.z,radius)
      local.patch(point.x,point.z,radius)
    }
    if(!fromServer)fell(prospect.recheck(point.x,point.z,radius))
    if(planet(data.seed)===6||planet(data.seed)===2||point.z+radius>3200)coastRevision++;
    distant.invalidate(point.x,point.z,radius);if(!fromServer)baseworks.damage(point,radius)
    if(fromServer&&!seam)bare.invalidate(point.x,point.z,radius)
    else caves.mesh()
    if(survey)survey.index=0
    if(!remote)streams.edit(point.x,point.z,radius);if(!remote&&fromServer)flow.refresh(point.x,point.z,radius);if(!remote&&!fromServer)flow.edit(point.x,point.z,radius,Object.fromEntries([...touched].map(k=>[k,data.edits[k]])),previous);const p=horizonGeometry.getAttribute('position')
    let relight=false
    for(let i=0;i<p.count;i++){
      const x=hx+p.getX(i),z=hz+p.getZ(i)
      if((x-point.x)**2+(z-point.z)**2<(radius+64)**2){
        const y=Math.fround(data.height(x,z)-.3)
        if(y!==p.getY(i)){p.setY(i,y);relight=true}
      }
    }
    if(relight){p.needsUpdate=true;lightHorizon()}
    }
    impact?.finish()
    original.refreshShadows();return {before,after:data.height(point.x,point.z)};},
    reset(seed:number,orbital=false){fires.reset(weatherTime);rubble?.clear();runSound=undefined;field.reset();lava.reset();redraw.clear();ice.restore();motion.clear();trees.reset();coastRevision++;spill=undefined;generation++;baseworks.restore();caves.restore()
      const body=planet(seed)
      baseworks.lunar(body===7)
      orbitalHome=orbital&&body===0
      if(body===7||orbitalHome&&homeLand.seed===seed){
        // The Moon has its own relief. Its TerrainData never samples
        // Home's elevation grid, which stays immutable between visits.
        original.skyBody(seed)
        data=new TerrainData(seed,homeLand.home)
      }else{
        original.reset(seed)
        data=new TerrainData(seed,home())
      }
      if(!body&&!orbitalHome){homeLand=data;flow.init(data)}
      prospect.restore();local=localState();coating=observed=-1;snowWork.length=0;cleared.clear();edits=0
      // The globe covers the approach. Let tick stream the terrain in rings
      // instead of building 81 close tiles on the frame we change worlds.
      arriving=false
      if(orbital){
        setGlobe(planet(seed))
        hx=hz=0;survey={x:0,z:0,index:0}
      }else refreshHorizon()
      initWorker();result=null
      for(const k of [...chunks.keys()])drop(k)
      centerX=NaN;centerZ=NaN;select(4,77)
      if(!orbital)for(const v of want.values())if(v.step===4)install({...terrainMesh(data,v.cx,v.cz,v.step),...v,generation})
    },
    snapshot:()=>({geology:data.geology,prospect:prospect.save(),waterVersion:1,fluids:local.save(),ice:ice.save(),modules:baseworks.save(),caves:caves.save(),gradeVersion:1,ramps:caves.ramps(),flood:planet(data.seed)?undefined:flow.snapshot(),seed:data.seed,edits:data.edits,count:edits,cleared:[...cleared]}),
    restore(saved:{geology?:import('./terrain-data').Geology;prospect?:ProspectState;fluids?:ReturnType<PlanetFluids["save"]>;ice?:IceState;modules?:Module[];caves?:VoidCell[];ramps?:import("./cutter").Grade[];flood?:Flood;seed:number;edits:Edits;count:number;cleared?:string[]},orbital=false){field.reset();lava.reset();trees.reset();coastRevision++;spill=undefined
      // In solo, Home's solver continues through the flight. Resume the
      // exact terrain it owns only when restoring that same live snapshot.
      // Imported saves and family checkpoints always install their own map.
      const resumeHome=orbital&&!authoritative&&!planet(data.seed)&&homeLand.seed===data.seed&&homeLand.edits===saved.edits
      if(resumeHome)data=homeLand
      data.edits=saved.edits;ice.restore(saved.ice);motion.clear();
      fires.reset(weatherTime)
      data.restoreGeology(upgradeGround(saved))
      initWorker();distant.invalidate();rubble?.clear();runSound=undefined
      local=localState();coating=observed=-1;snowWork.length=0
      local.restore(saved.fluids)
      if(!authoritative&&planet(data.seed)===4)local.rock.cut(saved.fluids?[]:saved.caves??[],saved.ramps)
      if(!authoritative&&!saved.fluids&&[0,2,4,6].includes(planet(data.seed))){
        for(const [key,tile] of Object.entries(data.edits)){
          const [a,b]=key.split(',').map(Number)
          for(let i=0;i<tile.length;i++)if(Number.isFinite(tile[i])){
            const x=a*128+(i%32)*4,z=b*128+(i>>5)*4
            if(local.owns(x,z)||local.id===4)local.patch(x,z,2,true)
          }
        }
      }
      if(!authoritative)prospect.restore(saved.prospect,saved.caves,saved.modules)
      baseworks.lunar(planet(data.seed)===7)
      baseworks.restore(saved.modules)
      if(!planet(data.seed)){
        homeLand=data
        if(!resumeHome)flow.init(data,saved.flood,orbital)
      }
      caves.restore(saved.caves,saved.ramps)
      edits=saved.count;cleared=new Set(saved.cleared??[]);centerX=NaN
      if(!orbital||chunks.size)rebuild(new Set([...chunks.keys(),...Object.keys(saved.edits)]))
      if(orbital)survey={x:0,z:0,index:0}
      else refreshHorizon()
    },
    crush(position:THREE.Vector3,yaw:number){trees.crush(position,yaw,data,cleared);const sin=Math.sin(yaw),cos=Math.cos(yaw);for(const c of chunks.values()){if(Math.hypot(c.cx*128+64-position.x,c.cz*128+64-position.z)>180)continue;c.group.traverse(o=>{if(!(o instanceof THREE.InstancedMesh))return;const positions=o.userData.positions as {x:number;z:number;visible:boolean}[];positions.forEach((p,i)=>{if(!p.visible)return;const dx=p.x-position.x,dz=p.z-position.z,x=dx*cos-dz*sin,z=dx*sin+dz*cos;if(x < -51.24||x>45.36||z < -37||z>57)return;cleared.add(key(Math.floor(p.x/4),Math.floor(p.z/4)));trees.invalidate(p.x,p.z);p.visible=false;dummy.position.set(p.x,-50,p.z);dummy.scale.setScalar(0);dummy.updateMatrix();o.setMatrixAt(i,dummy.matrix);o.instanceMatrix.needsUpdate=true;});});}},
    stats:()=>({water:flow.stats(),edits,regions:256,tiles:chunks.size,pending:Number(busy),editedChunks:Object.keys(data.edits).length,samples:[...chunks.values()].reduce((n,c)=>n+c.mesh.geometry.getAttribute('position').count,0)}),
    receiveFlood:flow.receive,
    receiveStreams(patch:TributaryPatch){streams.view(patch);streamDirty=true},
    homePressure:(x:number,z:number)=>Math.max(flow.level(x,z),streams.pressure(x,z)),
    excavate(pose:import("./cutter").Pose){
      if(local.rock.drill(pose,bare.solid)){
        if(pose.strike)prospect.releaseOre(pose.strike[0],pose.strike[2],Math.max(2,pose.width)+6)
        edits++
        return 'cut'
      }
      const {rows,profiles,reason}=bare.excavate(pose)
      if(reason||!rows.length&&!profiles.length)return reason
      const risk=supportRisk(rows,profiles)
      if(risk)return risk
      if(!prospect.safeCut(rows,profiles))return 'Unsafe rockfall'
      edits++
      lavaRevision++
      const openings=new Set<string>()
      rebuild(bare.receive(rows,profiles,openings),undefined,-1,openings)
      if(planet(data.seed)===4)local.rock.cut(rows,profiles)
      if(pose.strike)fell(prospect.recheck(pose.strike[0],pose.strike[2],recheckRadius(pose)))
      return 'cut'
    },
    extendCaves(rows:VoidCell[],profiles:import("./cutter").Grade[]=[]){
      lavaRevision++
      const openings=new Set<string>()
      rebuild(bare.receive(rows,profiles,openings),undefined,-1,openings)
      if(openings.size)streamDirty=true
    },
    pause(value:boolean){paused=value;},refreshShadows:original.refreshShadows,
    dispose(){mining.dispose();phases.dispose();shower.dispose();field.dispose();lava.dispose();ice.dispose();motion.dispose();wilds.dispose();scene.userData.planetLight?.dispose();distant.dispose();trees.dispose();worker.terminate();for(const k of [...chunks.keys()])drop(k);original.dispose();scene.remove(ground,river,horizon,...birds);flow.dispose();gorge.dispose();for(const a of [waterNormal,horizonGeometry,terrainMat,rockGeo,rockMat,waterMat,...birdGeo,birdMat])a.dispose();}
  };
}
