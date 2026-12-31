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
 const capture=async name=>{
 await page.waitForTimeout(1300)
 console.log(name,await qa(()=>{const s=cloudbreakQA.state();return [s.at,s.camera,s.pacing.graphics,s.quality,s.pacing.fps,document.querySelector('#save-status')?.textContent]}))
 await page.screenshot({path:out+'/'+name+'-'+backend+'-'+quality+'.jpg',quality:86})
 }
 await capture('home')
 await qa(()=>{const q=cloudbreakQA,t=q.trip;t.board();t.ship.set(2100,470,3400);Object.assign(t.state,{flight:'hover',view:0,yaw:0,pitch:-.55,dock:-1})})
 await capture('coast')
 await qa(()=>{const t=cloudbreakQA.trip;t.ship.set(50,18110,-330);t.state.pitch=-.055})
 await capture('stern')
 await qa(()=>{const t=cloudbreakQA.trip;t.ship.set(840,18630,-500);t.state.view=.54;t.state.pitch=-.46})
 await capture('carrier')
 await qa(()=>{const t=cloudbreakQA.trip;t.state.view=t.state.yaw=0})
 const result=await qa(()=>{const t=cloudbreakQA.trip;t.ship.set(420,3400,-8399);t.state.flight='cruise';t.state.pitch=.42;for(let n=0;n<100;n++)t.step(.02,new Set(),false);t.state.flight='hover';t.state.velocity=0;return t.ship.toArray()})
 assert.ok(result[1]>3500&&result[2]<-8448)
 await qa(()=>{const t=cloudbreakQA.trip;t.ship.set(10000,47500,2000);t.state.pitch=-1.41})
 await capture('orbit')
 await qa(()=>{const t=cloudbreakQA.trip;t.ship.set(48317,580,32000);t.state.pitch=-.36})
 await capture('remote')
 const a=await qa(async ()=>{const q=cloudbreakQA;let x=48317,z=32000,original=q.bed(x,z);q.damage(x,z,55,160)
 let copy=q.snapshot();let save=await q.saves.save(copy)
 return {original,bed:q.bed(x,z),save,where:copy.player}})
 console.log('remote save',a);assert.ok(a.save&&a.original-a.bed>159)
 await page.reload();await ready();await page.click('#play');await page.waitForTimeout(700)
 const recovery=await qa(()=>[cloudbreakQA.bed(48317,32000),cloudbreakQA.state().at])
 console.log('restore',recovery);assert.equal(recovery[0],a.bed);assert.ok(Math.abs(recovery[1][0]-48317)<3)
 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
