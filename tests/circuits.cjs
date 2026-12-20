const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs')
const base=process.env.GAME||'http://127.0.0.1:4818/index.html'
const out=process.env.WWQA||'planning/gelatin/globes/evidence'
const backend=process.argv[2]||'native'
const quality=process.argv[3]||'balanced'
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try {
 const page=await browser.newPage({viewport:{width:1280,height:620}})
 const errors=[]
 page.on('pageerror',e=>{console.error(e);errors.push(e.message)})
 page.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,220))})
 const qa=(f,v)=>page.evaluate(f,v)
 const ready=()=>page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:60000})
 await page.addInitScript(quality=>localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality,drag:true})),quality)
 await page.goto(base+'?qa&renderer='+backend);await ready()
 if(process.env.FIXTURE){
 const a=await qa(async txt=>{const q=cloudbreakQA; const data=await q.saves.import(new File([txt],'source.json'));q.restore(data);return [q.snapshot().seed,q.snapshot().world.count,await q.saves.save(q.snapshot())]},fs.readFileSync(process.env.FIXTURE,'utf8'))
 console.log('import',a);assert.deepEqual(a,[2841,2351,true])
 }
 await page.click('#play')


 for(const [id,minutes] of [30,20,35,15,25,40,45].entries()){
  for(const east of [false,true]){
   const result=await qa(async ({id,minutes,east})=>{
    const q=cloudbreakQA,t=q.trip
    if(!east){if(id)t.travel(id);else t.board()}
    const yaw=east?-Math.PI/2:0,circ=minutes*60*185,R=circ/(2*Math.PI)
    t.ship.set(0,145,0)
    Object.assign(t.state,{flight:'hover',view:yaw,yaw,pitch:0,velocity:185,dock:-1})
    t.state.sky.shipBay=false;t.key('KeyF')
    const keys=new Set(),checkpoints=[]
    let arc=0,n=0,peak=0,frames=0
    while(arc<circ){
     for(let i=0;i<320&&arc<circ;i++){
      t.step(.04,keys);n++
      const {x,y,z}=t.ship
      let a=east?x:R*Math.atan2(-Math.sin(z/R),Math.cos(x/R)*Math.cos(z/R))
      if(a<0||arc>circ*.9&&a<circ*.1)a+=circ
      peak=Math.max(peak,y)
      if(!(a>arc&&a-arc<28&&Number.isFinite(y)&&t.state.flight==='cruise'&&Math.abs(t.state.velocity-185)<.01))throw Error(JSON.stringify({id,east,n,a,arc,x,y,z,mode:t.state.flight,velocity:t.state.velocity}))
      if(Math.floor(a*4/circ)>Math.floor(arc*4/circ))checkpoints.push([x,y,z,t.state.view])
      arc=a
     }
     if(arc<circ){await new Promise(requestAnimationFrame);frames++}
    }
    t.key('KeyF')
    return {id,east,minutes,arc,circ,n,peak,frames,checkpoints,saved:await q.save()}
   },{id,minutes,east})
   console.log(JSON.stringify(result))
   assert.ok(result.saved&&result.checkpoints.length===4&&result.arc-result.circ<28)
   await page.screenshot({path:out+'/lap-'+id+'-'+(east?'east':'north')+'.jpg',quality:80})
  }
 }
 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
