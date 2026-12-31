// Frame the real models in the current world using the QA build in an isolated profile.
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict')
const path=require('node:path'),out=path.resolve(process.env.WWQA||'planning/phase-7/7.3/evidence')
fs.mkdirSync(out,{recursive:true})
;(async()=>{
 const b=await chromium.launch({channel:'msedge'}),errors=[],records=[]
 try{
 const p=await b.newPage({viewport:{width:1080,height:624}})
 const ev=(f,a)=>p.evaluate(f,a),wait=n=>p.waitForTimeout(n),key=k=>p.keyboard.press(k)
 p.on('pageerror',e=>errors.push(e.message))
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,240))})
 await p.goto((process.env.GAME||'http://127.0.0.1:4891/index.html')+'?qa')
 await p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:60000})
 await p.click('#play');await wait(580)
 await p.addStyleTag({content:'body *:not(canvas):not(:has(canvas)),#minimap,#expedition{visibility:hidden!important}'})
 await ev(()=>{
  const q=cloudbreakQA,t=q.trip
  q.setTime(10);document.querySelector('#run-clock').checked=false
  window.findSubject=label=>{
   let target
   q.scene.traverseVisible(o=>{if(o.name.startsWith(label)&&!target&&o.scale.x>.1)target=o})
   return label==='Rover fairing'?target?.parent:target
  }
  const original=q.scene.onBeforeRender
  q.scene.onBeforeRender=function(...args){
    original.apply(this,args);const cam=args[2]
    if(!cam.isPerspectiveCamera)return
    window.cabin=cam
    if(!window.framePose)return
    const [label,x,y,z,h]=framePose,obj=findSubject(label)
    if(!obj)return
    const to=(x,y,z)=>obj.localToWorld(obj.position.clone().set(x,y,z))
    cam.position.copy(to(x,y,z));cam.lookAt(to(0,h,0));cam.updateMatrixWorld()
  }
 })
 const shot=async(tag,label,x,y,z,h)=>{
  if(label)await p.waitForFunction(label=>window.findSubject(label),label,{timeout:12000})
  if(['rover','sol','nova'].includes(tag))await ev(label=>{
   const q=cloudbreakQA,o=findSubject(label),pt=o.localToWorld(o.position.clone().set(3,1,-4))
   q.jumpTo(pt.x,pt.y,pt.z)
  },label)
  await ev(args=>window.framePose=args,label?[label,x,y,z,h]:null)
  await wait(450)
  const entry=await ev(tag=>{
    const q=cloudbreakQA,s=q.state(),a=q.audioReport(),counts={geometry:new Set(),textures:new Set(),materials:new Set()}
    q.scene.traverse(o=>{
      if(o.geometry)counts.geometry.add(o.geometry)
      if(o.material){counts.materials.add(o.material);if(o.material.map)counts.textures.add(o.material.map)}
    })
    return {tag,planet:q.trip.planet,at:s.at,sky:s.hour,graphics:s.pacing.graphics,triangles:s.render.triangles,
     geometry:counts.geometry.size,textures:counts.textures.size,materials:counts.materials.size,
     audio:a.loops,voices:a.voices,foam:q.ocean.wake.foam.count}
  },tag)
  console.log(tag,entry.planet,entry.geometry,entry.materials,entry.textures,entry.foam)
  records.push(entry)
  await p.screenshot({path:path.join(out,'field-'+tag+'.jpg'),quality:91})
  await ev(()=>window.framePose=null)
 }
 await shot('rover','Rover fairing',-3.6,2.8,3.9,.82)
 await shot('sol','Sol',-10,6,-12,5.2)
 await shot('nova','Nova',9,9,-12,5.2)
 await ev(()=>{const q=cloudbreakQA;q.jumpTo(-640,q.sample(-640,720)+6,720,1,-.1)})
 await wait(1600);await shot('valley')
 await ev(()=>{const q=cloudbreakQA;q.setTime(19);q.jumpTo(43,3,105,0,.07)})
 await shot('yard')
 const travel=async n=>ev(n=>{
  const q=cloudbreakQA,t=q.trip
  t.state.sea.pilot=-1
  if(!t.state.ride)t.board()
  t.state.flight='hover';t.ship.y=1650;t.state.dock=-1
  if(t.planet!==n){t.key('KeyT');t.key('Digit'+(n+1))}
  if(t.planet!==n)throw Error('transfer '+n)
  q.setTime(11);t.ship.y=120;t.state.pitch=-.5
 },n)
 const labels=['','Sand crawler','Ice beast','Sky sentinel','Magma walker','Jungle runner']
 for(const n of [0,1,2,3,4,5,6]){
  await travel(n);await wait(760);await shot('sky'+n)
  if(n>0&&n<6){
   await ev(()=>{
     const q=cloudbreakQA,t=q.trip,goal=t.finds.find(o=>o.visible).position
     t.state.ride='';q.jumpTo(goal.x+5,q.sample(goal.x+5,goal.z),goal.z,0,0)
   })
   await shot('species'+n,labels[n],5.8,2.34,5.4,1.35)
  }
 }
 const dive=async (x,z,depth)=>{
  await ev(([x,z,depth])=>{
   const q=cloudbreakQA,t=q.trip,o=q.ocean
   t.state.ride='';t.state.sea.pilot=-1
   const y=q.tideWater(x,z)-depth
   if(q.sample(x,z)>y-2.5)throw Error('depth at '+[x,z,y,q.sample(x,z)])
   Object.assign(t.state.sea.craft[1],{x,y,z,place:t.planet,yaw:0})
   o.action('Tab','explore',0);o.action('Digit2','explore',0)
   if(t.state.sea.pilot!==1)throw Error('seat')
  },[x,z,depth])
  await wait(800)
 }
 const scan=async (name,n)=>{
  await shot('fish'+n,name,2,.65,3.3,0)
  for(let i=0;i<5;i++){
   await ev(name=>{
     const q=cloudbreakQA,o=q.ocean
     // Point the cockpit itself at the animal. An override at draw time runs
    // after the scanner and can leave the simulation looking straight ahead.
    const track=()=>{
      const fish=findSubject(name)
      if(!window.aimAtFish)return
      if(fish&&window.cabin){
       const v=fish.position.clone().sub(cabin.position)
       const yaw=Math.atan2(-v.x,-v.z),pitch=Math.atan2(v.y,Math.hypot(v.x,v.z))
       o.look(cabin.rotation.y-yaw,cabin.rotation.x-pitch)
      }
      requestAnimationFrame(track)
    }
    window.aimAtFish=name;track();o.life.scan()
   },name)
   await wait(1660)
   const got=await ev(n=>{window.aimAtFish='';return cloudbreakQA.trip.state.sea.journal.includes(n)},n)
   if(got)return
  }
  throw Error('missed '+name)
 }
 await dive(42,350,7);await scan('Prismfin',1);await scan('Reefback',3)
 await dive(42,1700,118);await scan('Lantern jelly',2)
 await travel(0)
 const home=await ev(()=>{const q=cloudbreakQA;q.reset(2841);const c=q.trip.state.sea.craft[1];return [c.x,c.z]})
 await dive(...home,5);await scan('River bass',0)
 console.log('All four journal species detected')
 for(let i=0;i<4;i++){
   await travel(6);await wait(1400);await shot('back'+i)
   await travel(0);await wait(1400);await shot('home'+i)
 }
 const homeRuns=records.filter(e=>e.tag.startsWith('home'))
 assert(homeRuns.every(e=>!e.foam&&e.voices<=32))
 for(const key of ['materials','geometry','textures']){
   const values=homeRuns.map(e=>e[key])
   assert(values.at(-1)<=Math.max(...values.slice(0,2))*1.15+10,key+' '+values)
 }
 assert.deepEqual(errors,[]);console.log('World visits, scans and scene resource counts PASS')
 }finally{
  fs.writeFileSync(path.join(out,'habitats73.json'),JSON.stringify({errors,records},null,2))
  await b.close()
 }
})().catch(e=>{console.error(e);process.exitCode=1})
