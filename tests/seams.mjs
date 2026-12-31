import {registerHooks,stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three'
registerHooks({
 resolve(s,ctx,next){
   if(ctx.parentURL?.endsWith('.ts')&&s.startsWith('.')&&!s.endsWith('.ts'))s+='.ts'
   return next(s,ctx)
 },
 load(url,ctx,next){
   if(url.endsWith('.ts'))return {format:'module',shortCircuit:true,source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})}
   return next(url,ctx)
 }
})
const {TerrainData,track}=await import('../src/terrain-data.ts')
const {radii,flightStep,canonical}=await import('../src/globe.ts')
for(let id=0;id<7;id++){
 const land=new TerrainData(id?-28410-id:2841,new Float32Array(289*265))
 const half=Math.round(Math.PI*radii[id])
 const check=(x,z,u,v)=>{
   const a=land.height(x,z),b=land.height(u,v)
   land.deform(x,z,145,160)
   const left=a-land.height(x,z),right=b-land.height(u,v)
   assert.ok(Math.abs(left-160)<.25&&Math.abs(right-160)<.25,JSON.stringify({id,left,right}))
   const reloaded=new TerrainData(land.seed,land.home);reloaded.edits=structuredClone(land.edits)
   assert.equal(land.height(u,v),reloaded.height(u,v))
 }
 check(half-1,3000,-half-1,3000)
 check(-half+1,-3000,half+1,-3000)
 check(100,half/2-1,100-half,half/2+1)
 check(-100,-half/2+1,half-100,-half/2-1)
 for(const sign of [-1,1]){
   for(const polar of [false,true]){
     const u=polar?84:sign*half,v=polar?sign*half/2:120
     // Approach a facility from each direction. The local grid must remain
     // continuous when crossing and when entering from the opposite chart.
     const dx=polar?0:sign,dz=polar?sign:0
     const near=(x,z)=>Math.min(1800**2,(x-u)**2+(z-v)**2)
     const R=radii[id]
     for(const reverse of [false,true]){
       const start=reverse?1:-1
       let {x,z}=canonical(u+start*dx*90,v+start*dz*90,R)
       let yaw=Math.atan2(dx*start,dz*start)
       if(reverse&&polar)yaw=Math.PI-yaw
       for(let n=0;n<184;n++){
         const at=flightStep(x,z,-Math.sin(yaw),-Math.cos(yaw),R,35,yaw,near)
         x=at.x;z=at.z;yaw+=at.turn
         const along=(90-(n+1)*R/(R+35))*start
         assert.ok(Math.hypot(x-u-dx*along,z-v-dz*along)<.1,JSON.stringify({id,polar,reverse,sign,n,x,z,u,v,yaw,along}))
       }
     }
     const before=land.height(u,v)
     land.deform(u,v,145,160)
     assert.ok(Math.abs(before-land.height(u,v)-160)<1)
   }
 }
 console.log('seams',id,'pass')
}
