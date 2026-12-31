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

 const records=[]
 for(let k=0;k<=6;k++){
  const rec=await qa(async id=>{
    const q=cloudbreakQA,t=q.trip
    if(!id)t.board()
    else t.travel(id)
    const s=t.state
    const tick=n=>{for(let i=0;i<n;i++)t.step(.025,new Set())}
    Object.assign(s,{dock:-1,flight:'cruise',yaw:0,view:0,pitch:.66,velocity:185})
    t.ship.set(32004,800,13000)
    tick(100)
    const rise=t.ship.y-800
    t.key('KeyF')
    s.pitch=-.785
    const height=t.ship.y
    for(let n=0;n<20;n++)t.step(.025,new Set(['KeyD']))
    const drift=t.ship.y-height
    t.key('KeyL')
    tick(530)
    const landed=s.flight==='park'
    const p=t.ship.clone();p.x+=60;p.y=q.bed(p.x,p.z)-40
    const dir=p.clone().set(1,0,0)
    const cut=q.excavate(p,dir,id%2===1)
    const bed=(x,z)=>q.bed(x,z)
    p.y=bed(p.x,p.z)
    q.habitat.key('Digit5')
    q.habitat.update(p,dir,bed)
    q.habitat.place(p,()=>{})
    q.habitat.key('Digit5')
    const marks=[q.habitat.save().length,q.caves.save().length]
    const saved=await q.saves.save(q.snapshot())
    return {id:t.planet,landed,rise,drift,water:s.sea.afloat,cut,marks,issue:q.checkpointIssue(q.snapshot()),saved}
  },k)
  console.log(rec);records.push(rec)
  assert.ok(rec.id===k&&rec.cut&&rec.marks[0]>0&&rec.marks[1]>0&&rec.saved&&rec.rise>260&&Math.abs(rec.drift)<.001&&rec.landed)
 }
 await page.reload();await ready();await page.click('#play')
 for(let k=6;k>=0;k--){
  const verify=await qa(id=>{const q=cloudbreakQA,t=q.trip;t.travel(id);return [t.planet,q.habitat.save().length,q.caves.save().length]},k)
  console.log('revisit',verify)
  assert.deepEqual(verify,[k,...records[k].marks])
 }
 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
