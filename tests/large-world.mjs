import {cell} from '../src/flow.ts'

// Reproduce the combined cost of a long-running game with generated terrain.
// The inland basin is deliberately outside the 200 m observation area.
export function largeWorld(w,cold){
 cold.p.modules=[0,1,2].map((k,i)=>({k,r:0,x:500+i*12,z:1070,y:12,hp:100,open:false}))
 function caverns(world,target,width){
  let n=world.cells.size
  for(let i=0;n<target;i++){
   const batch=[]
   for(let j=0;j<40&&n<target;j+=5)for(let k=0;k<width&&n<target;k++){
    const x=i+100,z=1000+k
    for(let y=j-55;y<j-50&&n<target;y++,n++)batch.push([x,y,z,-61])
   }
   world.append(batch)
  }
 }
 function shore(world,count,wet,maxDepth){
  const side=Math.floor(Math.sqrt(count))
  for(let i=0;i<count;i++){
   const x=10002+4*(i%side),z=9002+4*Math.floor(i/side)
   const c=world.local.ensure(x,z)
   if(i<wet){
     const h=maxDepth*(.54+.45*Math.cos(x*.072)*Math.cos(z*.13))
     Object.assign(c,{bed:.6-h,h:h+.04*Math.sin(x*.1+z*.16),wet:1,lid:false})
   }else if(!c.lid){
     Object.assign(c,{bed:Math.max(3,c.bed),h:0,wet:0,pack:world===cold?.009:0})
   }
  }
 }
 caverns(w,2045412,226)
 caverns(cold,121273,56)
 shore(w,42823,9980,161)
 shore(cold,66071,32169,368)
 {
  const water=[],sources=[],key=(x,z)=>cell(4*x,4*z)
  for(let i=0;i<590525;i++){
    const ocean=i>=584338
    const x=ocean?1100+i%71:-15+i%365,z=ocean?960+Math.floor((i-584338)/71):-1150+Math.floor(i/365)
    const h=w.terrain.vertex(x,z)
    water.push(key(x,z),Math.max(.04,(ocean?.6:20)-h+.005*Math.sin(x+z)))
  }
  for(let i=0;i<12476;i++)sources.push(key(1100+i%144,1050+Math.floor(i/144)))
  w.flow.restore({ticks:1,version:1,cells:water,sources})
 }
}
