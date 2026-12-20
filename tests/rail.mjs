// Run after replay.mjs, which compiles the TypeScript test modules.
import { motion, nodes, freshRail } from './qa-rail.mjs';
import assert from 'node:assert/strict';
const points = [...nodes, [-108, 148], [-160, 2400], [8704, -4000], [3400, 7936]];
for (const [x, z] of points)
  for (const goal of points) {
    const r = { ...freshRail(), x, z, goal, calling: true };
    let i = 0;
    while (r.goal && i++ < 1000) motion(r, 0.045, 0, false, () => {});
    assert.deepEqual([r.x, r.z], goal, JSON.stringify({ x, z, r, goal }));
  }
for (const dir of [-1, 1])
  for (const turn of [-1, 1]) {
    const r = { ...freshRail(), dx: dir, x: -160 - dir * 3, speed: 150, turn };
    motion(r, 0.04, 0, false, () => {});
    assert.equal(r.dz, turn * dir);
    motion(r, 0.04, 0, true, () => {});
    assert.equal(r.speed, 0);
  }
console.log('169 route pairs, branch selection and braking passed');
// A flood around the middle of the underground express line. Test both approach modes.
for(const auto of [false,true]){
 const r={...freshRail(),x:-160,z:2200,dx:0,dz:1,speed:40,goal:auto?[-160,7936]:null}
 const level=(_x,z)=>z>=2260?0:-100
 for(let i=0;i<100;i++)motion(r,.04,auto?0:1,false,()=>{},level)
 assert(r.z>2200&&r.z<2260&&r.speed===0&&!r.goal)
 const before=r.z
 motion(r,.04,-1,false,()=>{},level)
 assert(r.z<before)
}
const r={...freshRail(),speed:162}
motion(r,.045,1,false,()=>{},()=>3.4)
assert(r.speed<=11)
console.log('Flooded tunnel, manual and automatic stops, reverse and shallow speed PASS')

// Compare each tyre to the actual rendered rail cap, independently of the
// track height helper. Include both bridge ramps and the express tunnel.
const T=await import('three')
const {models}=await import('./qa-models.mjs')
const {railway,followGrade}=await import('./qa-rail.mjs')
const {track,riverX}=await import('./qa-terrain-data.mjs')
const bank=new T.Group(),draw=railway(bank,()=>0),rail=bank.children[1]
const {train,coachBody,axles}=models(new T.Group())
assert.equal(axles.length,10)
let maximumGap=0,samples=0,tilt=0
for(const [x,z,vertical] of [
  [-108,148,false],[-160,148,true],[-160,148,false],[-160,-610,true],
  ...[1500,1560,1700,1760,1920,2012,2300,2780,3040,3220,3280,3370,3500].map(z=>[-160,z,true]),
  ...[-230,-105,0,105,230].map(d=>[riverX(148)+d,148,false])
]){
  train.position.set(x,track(x,z).y,z)
  draw(train.position,2841)
  const caps=[]
  for(let i=0;i<rail.count;i++){
    const matrix=new T.Matrix4()
    rail.getMatrixAt(i,matrix)
    if(Math.abs(new T.Vector3().setFromMatrixScale(matrix).y-.09)>.0001)continue
    const top=new T.Vector3(0,.5,0).applyMatrix4(matrix)
    if(top.distanceTo(train.position)>25)continue
    const normal=new T.Vector3(0,1,0).transformDirection(matrix)
    caps.push({top,normal,inverse:matrix.invert()})
  }
  for(const sign of [-1,1]){
    const dx=vertical?0:sign,dz=vertical?sign:0
    train.rotation.y=Math.atan2(-dx,-dz)
    followGrade({x,z,dx,dz},coachBody,axles)
    train.updateMatrixWorld(true)
    tilt=Math.max(tilt,Math.abs(coachBody.rotation.x))
    for(const axle of axles)for(const wheel of axle.children){
      const center=wheel.getWorldPosition(new T.Vector3())
      let error=Infinity
      for(const {top,normal,inverse} of caps){
        const pt=center.clone().addScaledVector(normal,-1)
        const local=pt.clone().applyMatrix4(inverse)
        if(Math.abs(local.x)<.1&&Math.abs(local.z)<=.51)
          error=Math.min(error,Math.abs(pt.sub(top).dot(normal)))
      }
      assert(error<.005,JSON.stringify({x,z,dx,dz,center,error}))
      maximumGap=Math.max(maximumGap,error)
      samples++
    }
  }
}
assert(tilt>.09)
console.log('Rendered wheel to rail contact PASS',{samples,maximumGap,tilt})
