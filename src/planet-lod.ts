import * as T from 'three'
import {planet,type TerrainData} from './terrain-data'
import {direction,patch} from './globe-patch'
import {radii} from './globe'

export function orbitalSurface(scene:T.Scene){
 const mat=new T.MeshStandardMaterial({vertexColors:true,transparent:true,depthWrite:false,fog:false,roughness:.96,emissive:0x05080d})
 mat.userData.surface=17
 const surface=new T.Group()
 surface.name='Planet • orbital terrain';surface.visible=false;scene.add(surface)
 scene.userData.orbitalSurface=surface
 const basis=new T.Matrix4(),axis=new T.Vector3()
 const roots=Array.from({length:96},(_,tile)=>{
   const node=new T.Mesh(new T.BufferGeometry(),mat)
   node.renderOrder=3;surface.add(node)
   return {node,normal:new T.Vector3().fromArray(direction(tile,.5,.5)).normalize(),n:0,version:-1}
 })
 let last:TerrainData|undefined,generation=0,busy=false,failed=false
 const worker=new Worker(new URL('./globe-worker.ts',import.meta.url),{type:'module'})
 const grids=new Map<number,Uint16Array>()
 function install({n,tile,positions,colors}:ReturnType<typeof patch>){
   if(!grids.has(n)){
     const idx=[]
     for(let y=0;y<n;y++)for(let x=0;x<n;x++){
       const k=y*(n+1)+x
       idx.push(k,k+1,k+n+1,k+1,k+n+2,k+n+1)
     }
     grids.set(n,new Uint16Array(idx))
   }
   const g=new T.BufferGeometry()
   g.setAttribute('position',new T.BufferAttribute(positions,3))
   g.setAttribute('color',new T.BufferAttribute(colors,3))
   g.setIndex(new T.BufferAttribute(grids.get(n)!,1))
   g.computeVertexNormals();g.computeBoundingSphere()
   const r=roots[tile]
   r.node.geometry.dispose();r.node.geometry=g;r.n=n;r.version=generation
 }
 worker.onmessage=({data})=>{busy=false;if(data.generation===generation)install(data)}
 worker.onerror=()=>{failed=true;busy=false}
 let dirty=false,warming:TerrainData|undefined
 // Prepare Home before takeoff, also after loading a save on the Moon.
 // Even the first flight can use full resolution tiles without generating
 // 60,000 positions and colours on the frame that first sees the globe.
 function warm(data:TerrainData){
   if(last||busy||failed||planet(data.seed))return
   if(warming!==data){
     generation++
     warming=data
     worker.postMessage({home:data.home,geology:data.geology,seed:data.seed,edits:data.edits})
   }
   const tile=roots.findIndex(r=>r.version!==generation)
   if(tile===-1){last=data;warming=undefined;return}
   busy=true
   worker.postMessage({tile,n:24,generation})
 }
 return {invalidate(){dirty=true},
   dispose(){worker.terminate();delete scene.userData.orbitalSurface;scene.remove(surface);for(const r of roots)r.node.geometry.dispose();mat.dispose()},
   update(p:T.Vector3,data:TerrainData,home:TerrainData){
     mat.opacity=T.MathUtils.smoothstep(p.y,3250,5750)
     // The Moon shares its textured shell with the crossing and uses local
     // editable terrain on descent. Avoid a second sphere and 96 patch jobs.
     surface.visible=p.y>3100&&planet(data.seed)!==7
     if(!surface.visible){
       if(!last&&(planet(data.seed)===7||p.y>40))warm(home)
       return
     }
     if(last!==data||dirty){
       const prepared=warming?.seed===data.seed?generation:-2
       generation++
       // A lunar trip leaves Home's tiles intact. Keep them on screen while
       // the new generation refreshes edits and relief, nearest tile first.
       if(last?.seed!==data.seed||roots.some(r=>!r.n)){
         for(let i=0;i<roots.length;i++)if(roots[i].version!==prepared)install(patch(data,i,24))
       }
       warming=undefined
       worker.postMessage({home:data.home,geology:data.geology,seed:data.seed,edits:data.edits})
       last=data;dirty=false
     }
     const R=radii[planet(data.seed)],lon=p.x/R,lat=p.z/R
     const a=Math.sin(lon),b=Math.cos(lon),c=Math.sin(lat),d=Math.cos(lat)
     basis.set(b,-a,0,0,a*d,b*d,c,0,-a*c,-b*c,d,0,0,0,0,1)
     surface.quaternion.setFromRotationMatrix(basis)
     surface.position.set(p.x,-R,p.z)
     if(busy)return
     axis.set(a*d,b*d,c)
     let tile=-1,n=0,best=-Infinity
     for(const [i,r] of roots.entries()){
       const dot=r.normal.dot(axis)
       const want=p.y<(r.n===96?17500:15000)&&dot>(r.n===96?.925:.945)?96:
         p.y<(r.n>=48?52000:46000)&&dot>(r.n>=48?.78:.82)?48:24
       if((r.version!==generation||r.n!==want)&&dot>best){tile=i;n=want;best=dot}
     }
     if(tile<0)return
     if(failed)install(patch(data,tile,n))
     else{busy=true;worker.postMessage({tile,n,generation})}
   }}
}
