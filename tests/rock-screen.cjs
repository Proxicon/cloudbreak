// Run against a staged index URL in GAME with an empty WWQA output folder.
// Set ROCK_BASELINE=1 on the old build. For the candidate unset it, change
// WWQA and set ROCK_REFERENCE to the old WWQA folder. Optional renderer argv[2].
// Set ROCK_RELIEF=1 on both builds only when comparing different terrain
// generations. This keeps the camera clearance and compares common roots.
// Keep both captures at native pixels. Set ADAPTIVE=1 on both builds to
// observe the normal resolution budget instead (compare scales separately).
const assert=require('node:assert/strict'),{chromium}=require('playwright')
const fs=require('node:fs'),path=require('node:path')
const {WWQA,GAME:game,ROCK_REFERENCE}=process.env
const renderer=process.argv[2]||'native',quality='balanced'
assert(WWQA&&game,'Set GAME and WWQA')
const out=path.resolve(WWQA),reference=ROCK_REFERENCE&&path.resolve(ROCK_REFERENCE)
assert.notEqual(out,reference,'Use a separate candidate output folder')
fs.mkdirSync(out,{recursive:true})
const write=(name,data)=>fs.writeFileSync(path.join(out,name+'.json'),JSON.stringify(data,null,2))
// X and Z locate the same seeded instance in both builds. These radius and
// angle pairs give a clear terrain sightline through the fade on Balanced.
// Tsingy is a negative control. Its size threshold is unreachable for this seed.
const changedRelief=process.env.ROCK_RELIEF==='1'
const shots=[
 {id:1,kind:'stone',x:649.0457,z:-591.2869,d:130.966,angle:6,size:.873},
 {id:1,kind:'hoodoo',x:507.0578,z:-595.2518,d:136.395,angle:10,size:.913},
 {id:2,kind:'concretion',x:-1100.9509,z:-1329.0801,d:132.308,angle:2,size:1.613},
 {id:3,kind:'tsingy',x:580,z:-480},
 {id:4,kind:'basalt',x:667.0628,z:-586.6029,d:140.5,angle:4,size:1.54},
 {id:5,kind:'moss',x:501.0124,z:-586.7372,d:132.785,angle:9,size:.454}
]

// A whole transformed mesh inside one terrain triangle admits an exact
// minimum gap at a vertex. Else this reports only the vertex sample.
function inspect({kind,point}){
 const q=cloudbreakQA,s=q.state(),prefix='Habitat · '+kind
 const list=[],a=q.frames(true).sort((x,y)=>x-y)
 // Compare each seeded family across every visible mesh, including the
 // different erosion stages rendered as separate instanced batches.
 for(const obj of q.scene.children){
  if(!obj.visible||obj.name!==prefix&&!obj.name.startsWith(prefix+':'))continue
  const p=obj.geometry.attributes.position.array,m=obj.instanceMatrix.array
  for(let i=0;i<obj.count;i++){
   const j=16*i,x=m[j+12],y=m[j+13],z=m[j+14]
   if(point&&Math.hypot(x-point.x,z-point.z)>.002)continue
   const size=Math.hypot(m[j],m[j+2]),d=Math.hypot(x-s.camera[0],z-s.camera[2])
   const X=4*Math.floor(x/4),Z=4*Math.floor(z/4),lower=x-X+z-Z<=4
   const ax=lower?X:X+4,az=lower?Z:Z+4,h=q.bedAt(ax,az),step=lower?4:-4
   const dx=(q.bedAt(ax+step,az)-h)/step,dz=(q.bedAt(ax,az+step)-h)/step
   const slope=Math.hypot(dx,dz)
   let min=Infinity,plane=true
   for(let k=0;k<p.length;k+=3){
    const u=p[k],v=p[k+1],w=p[k+2]
    const px=x+m[j]*u+m[j+4]*v+m[j+8]*w
    const py=y+m[j+1]*u+m[j+5]*v+m[j+9]*w
    const pz=z+m[j+2]*u+m[j+6]*v+m[j+10]*w
    const inside=px>=X&&px<=X+4&&pz>=Z&&pz<=Z+4&&(px-X+pz-Z<=4)===lower
    if(!inside)plane=false
    const bed=inside?h+dx*(px-ax)+dz*(pz-az):q.bedAt(px,pz)
    min=Math.min(min,py-bed)
   }
   list.push({x,y,z,batch:obj.name,bed:q.bedAt(x,z),size,yaw:Math.atan2(m[j+8],m[j]),d,min,plane,slope,dx,dz,matrix:point?Array.from(m.slice(j,j+16)):undefined})
  }
 }
 return {kind,planet:q.trip.planet,seed:q.trip.state.visit?.seed??s.seed,mode:s.pacing.graphics,
  backend:s.backend,quality:s.quality,scale:s.pixelRatio,camera:s.camera,hour:s.hour,weather:q.weatherTime(),
  frames:a.length,fps:1000*a.length/a.reduce((t,n)=>t+n,0),p95:a[Math.floor(.95*a.length)],
  field:q.scene.userData.fieldStats,list}
}

;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try{
  const errors=[],page=await browser.newPage({viewport:{width:1280,height:720}})
  page.on('pageerror',e=>{console.error(e);errors.push(e.message)})
  await page.addInitScript(quality=>localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality,drag:true,fog:25})),quality)
  await page.goto(game+'?qa&renderer='+renderer+(process.env.ADAPTIVE?'':'&nativePixels'))
  await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:100000})
  await page.click('#play')
  const qa=(fn,arg)=>page.evaluate(fn,arg)
  await qa(fixed=>{
   const q=cloudbreakQA
   q.trip.board();document.querySelector('#run-clock').checked=false
   // A stopped sun alone leaves weather advancing. Use the existing
   // menu pause for weather and water in the fixed camera test only.
   // Keep the HUD closed and use ordinary simulation in adaptive runs.
   if(fixed)Object.defineProperty(q.trip,'menu',{get:()=>true})
  },!process.env.ADAPTIVE)

  const output=[]
  const photo=name=>page.screenshot({path:path.join(out,name+'.png'),timeout:50000})
  const waitFrames=async n=>{
   const start=await qa(()=>cloudbreakQA.state().renderCount)
   await page.waitForFunction(start=>cloudbreakQA.state().renderCount>=start,start+n,{timeout:60000})
  }
  const read=async(kind,point)=>{
   await qa(()=>cloudbreakQA.frames(true));await page.waitForTimeout(1050)
   const data=await qa(inspect,{kind,point})
   assert.equal(data.quality,quality)
   assert.ok(data.frames>0)
   return data
  }
  for(const shot of shots){
   const {id,kind}=shot
   const view=await qa(({id,x,z,d,angle,size})=>{
    const q=cloudbreakQA,t=q.trip,random=Math.random
    if(t.planet!==id){
     // Only the destination seed, not all the engine's later random draws.
     Math.random=()=>{Math.random=random;return .02841}
     try{t.travel(id)}finally{Math.random=random}
     if(t.planet!==id||t.state.visit?.seed!==-2841010-id)throw Error('Unexpected planet or seed')
    }
    q.setTime(12);q.weatherTime(0)
    const y=q.bedAt(x,z)
    t.ship.set(x+24,Math.max(y+45,55),z+18)
    Object.assign(t.state,{dock:-1,flight:'hover',view:0,yaw:0,pitch:0,velocity:0})
    if(!d){
     const survey=[x,y+5,z,x,y,z-45]
     q.frameView(survey)
     return {survey}
    }
    const u=Math.cos(angle*Math.PI/12),v=Math.sin(angle*Math.PI/12)
    const range=r=>{
     const X=x+u*r,Z=z+v*r
     return [X,q.bedAt(X,Z)+4.6,Z,x,y+.18*size,z]
    }
    const close=(r,h)=>[x+r*u,Math.max(y+.44*size,q.bedAt(x+r*u,z+r*v)+h),z+r*v,x,y+h,z]
    const survey=range(d)
    q.frameView(survey)
    return {survey,play:close(8*size,1.45*size),near:close(2.75*size,.52*size),
     diagnostic:close(Math.max(.52,.56*size),.21*size),
     motion:[d-30,d-10,d,d+5,d,d-10,d-30].map(range)}
   },shot)
   await waitFrames(58)
   const {list,...survey}=await read(kind)
   if(!process.env.ADAPTIVE){
    assert.equal(survey.scale,1)
    assert.equal(survey.weather,0)
   }
   const certified=list.filter(p=>p.plane&&p.size>.03)
   const gaps=certified.filter(p=>p.min>.001)

   if(reference){
    const old=JSON.parse(fs.readFileSync(path.join(reference,kind+'-survey.json'),'utf8'))
    const roots=rows=>rows.map(({x,z,size,yaw})=>[x,z,size,yaw]).sort((a,b)=>a[0]-b[0]||a[1]-b[1])
    const camera=state=>changedRelief?[state.camera[0],state.camera[2]]:state.camera
    assert.deepEqual([survey.seed,survey.mode,survey.hour,camera(survey)],[old.seed,old.mode,old.hour,camera(old)])
    if(!process.env.ADAPTIVE)assert.equal(survey.scale,old.scale)
    if(survey.scale!==old.scale)console.log(kind,'adaptive pixel ratio',old.scale,'to',survey.scale)
    if(changedRelief){
     // The camera follows the ground at a fixed height. New slopes can
     // exclude scatter. Common roots must still agree in yaw and size.
     const key=q=>q.x+','+q.z
     const now=new Set(list.map(key)),was=new Set(old.list.map(key))
     const common=list.filter(q=>was.has(key(q)))
     assert.ok(common.length>=.7*Math.max(now.size,was.size),kind+' lost most of its seeded sites (prior '+was.size+', current '+now.size+', common '+common.length+')')
     assert.deepEqual(roots(common),roots(old.list.filter(q=>now.has(key(q)))))
     console.log('terrain comparison',kind,{prior:was.size,current:now.size,common:common.length,
       cameraRise:survey.camera[1]-old.camera[1]})
    }else assert.deepEqual(roots(list),roots(old.list),kind+' seeded roots, yaw or scale changed')
   }
   write(kind+'-survey',{view,...survey,list})
   const sample={kind,view,survey,count:list.length,certified:certified.length,gaps:gaps.length}
   output.push(sample)
   write('summary',output)
   console.log(kind,survey.mode,JSON.stringify({fps:survey.fps,p95:survey.p95,count:list.length,certified:certified.length,gaps:gaps.length}))
   await photo(kind+'-far')
   if(!shot.d)continue
   assert.ok(certified.length,kind+' has no measurable samples')
   const find=async()=>{
    const {list}=await qa(inspect,{kind,point:shot})
    assert.equal(list.length,1,kind+' missing')
    return list[0]
   }
   const far=await find()
   sample.far=far
   assert(far.plane&&far.size>.03)
   if(process.env.ROCK_BASELINE==='1')assert.ok(far.min>.001,kind+' baseline gap did not reproduce')
   sample.motion=[]
   for(const pose of view.motion){
    await qa(pose=>cloudbreakQA.frameView(pose),pose)
    await waitFrames(4)
    sample.motion.push(await find())
   }
   for(let i=0;i<3;i++)assert.deepEqual(sample.motion[i],sample.motion[6-i],kind+' changed on return')
   for(const key of ['play','near']){
    await qa(pose=>{cloudbreakQA.weatherTime(0);cloudbreakQA.frameView(pose)},view[key])
    await waitFrames(22)
    sample[key]=await read(kind,shot)
    assert.equal(sample[key].list.length,1)
    await photo(kind+'-'+key)
   }
   console.log(kind,'far gap (m)',far.min,'near vertex minimum (m)',sample.near.list[0].min)
   write('summary',output)
   // Diagnostic only. With all real measurements finished for this site,
   // present the recorded distant matrix at a close viewpoint on its own
   // terrain. Restore the mesh immediately. This is not a gameplay capture.
   await qa(({far,pose})=>{
    const q=cloudbreakQA,mesh=q.scene.getObjectByName(far.batch)
    const original=mesh.setMatrixAt
    const recorded=mesh.matrix.clone().fromArray(far.matrix)
    mesh.setMatrixAt=function(i,m){
     const a=m.elements
     const match=Math.hypot(a[12]-far.x,a[14]-far.z)<.002
     original.call(this,i,match?recorded:m)
    }
    q.finishReplay=()=>{mesh.setMatrixAt=original;delete q.finishReplay}
    q.weatherTime(0);q.frameView(pose)
   },{far,pose:view.diagnostic})
   try{
    await waitFrames(8)
    const replay=await find()
    assert.equal(replay.batch,far.batch)
    assert.deepEqual(replay.matrix,far.matrix)
    await photo(kind+'-diagnostic-replay')
   }finally{await qa(()=>cloudbreakQA.finishReplay())}
  }
  assert.deepEqual(errors,[])
  if(process.env.ROCK_BASELINE!=='1')for(const s of output)if(s.far){
   assert.equal(s.gaps,0,s.kind+' has an unsupported instance')
   assert(s.motion.every(row=>!row.plane||row.min<=.001),s.kind+' lifts during fade')
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
