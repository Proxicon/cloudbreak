process.env.WWQA ||= 'planning/phase-6/local-checks';require('node:fs').mkdirSync(process.env.WWQA,{recursive:true})
const {chromium}=require('playwright'), assert=require('node:assert/strict'),fs=require('node:fs')
const folder=process.env.WWQA+'/', mode=process.argv[2]||'',kind=process.argv[3]||'full'
;(async()=>{
 const b=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']})
 const movie=!!process.env.MOVIE, size=movie?{width:1440,height:860}:{width:1220,height:730}
 const p=await b.newPage({viewport:size,...(movie?{recordVideo:{dir:folder+'video',size}}:{})})
 const errors=[]
 p.on('pageerror',e=>{errors.push(e);console.log('ERROR',e.message)})
 p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,220))})
 const wait=t=>p.waitForTimeout(t),key=k=>p.keyboard.press(k),qa=(f,a)=>p.evaluate(f,a)
 const hold=async(k,t)=>{await p.keyboard.down(k);await wait(t);await p.keyboard.up(k)}
 const shot=async n=>{await wait(400);await p.screenshot({path:folder+mode+n+'.jpg',quality:87});console.log(n,await qa(()=>{let q=cloudbreakQA,s=q.trip.state;return [q.state().at.map(Math.round),s.ride,s.sea.pilot,s.sea.craft.map(v=>v.place),s.sea.hydro.lock.phase,s.cargo,document.querySelector('#notice').textContent,q.state().backend]}))}
 const until=(f,t=18000)=>p.waitForFunction(f,null,{timeout:t})
 const tab=async n=>{await key('Tab');await wait(100);await key(''+n);await wait(350)}
 const start=async()=>{await until(()=>window.cloudbreakQA,60000);await p.click('#play');await wait(650)}
 try{
  await p.goto((process.env.GAME||'http://127.0.0.1:4173/index.html')+'?qa&renderer='+mode)
  if(movie){
   await until(()=>window.cloudbreakQA,60000)
   await qa(async text=>{const q=cloudbreakQA,copy=await q.saves.import(new File([text],'home.json'));q.restore(copy);if(!await q.save())throw Error('migration save')},fs.readFileSync('tests/phase3-home.json','utf8'))
   await p.reload()
  }
  await start()
  await key('Tab');await shot('fleet');await key('1')
  await until(()=>cloudbreakQA.trip.state.sea.craft[0].place===-1)
  await tab(5);await shot('reservoir')
  await key('h');await p.locator('[data-command="board0"]').click();await until(()=>cloudbreakQA.trip.state.sea.pilot===0);await shot('boat')
  await key('e');await wait(3450);await shot('lock');if(movie){await until(()=>cloudbreakQA.trip.state.sea.hydro.lock.phase===4,20000);await wait(1250);await shot('change')}
  await until(()=>!cloudbreakQA.trip.state.sea.hydro.lock.phase,35000)
  assert.ok(await qa(()=>cloudbreakQA.state().at[2]>-2010))
  await shot('below')
  if(kind==='short')return
  if(movie){await hold('w',1200);await shot('wake')}
  await key('e');await wait(1700);await until(()=>!cloudbreakQA.trip.state.sea.hydro.lock.phase,35000)
  assert.ok(await qa(()=>cloudbreakQA.state().at[2]<-2090))
  await key('p');await until(()=>!cloudbreakQA.ocean.phase);await tab(2);await shot('sub')
  await hold('q',1100);await shot('bass')
  await key('c');await until(()=>cloudbreakQA.trip.state.sea.craft[1].place===-1)
  await key('k');await shot('bridge')
  await p.keyboard.down('Shift');await p.keyboard.down('Space');await until(()=>cloudbreakQA.trip.ship.y>650&&!cloudbreakQA.trip.menu);await key('m');await until(()=>cloudbreakQA.trip.menu==='space')
  await p.keyboard.up('Space');await p.keyboard.up('Shift')
  await shot('orbit');await key('7');await until(()=>cloudbreakQA.trip.planet===6,30000)
  await tab(6);await shot('lagoon');await key('l');await wait(600)
  assert.ok(await qa(()=>cloudbreakQA.trip.state.sea.afloat))
  await key('h');await p.locator('[data-command="board1"]').click();await until(()=>cloudbreakQA.trip.state.sea.pilot===1);await shot('reef')
  for(let i=0;i<3;i++){
   await key('f');await until(()=>cloudbreakQA.ocean.life.collect>=0,50000)
   await shot('relic'+i);await key('e');await wait(300)
   assert.equal(await qa(()=>cloudbreakQA.trip.state.cargo.length),i+1)
   if(!i){await key('r');await wait(1200);await key('n');await shot('journal');await key('n')}
  }
  // The ship now covers the 1.4 km from the reef before Bubble climbs from the trench.
  await key('p');await until(()=>cloudbreakQA.trip.state.ride==='ship'&&!cloudbreakQA.ocean.phase,65000)
  assert.equal(await qa(()=>cloudbreakQA.trip.state.sea.craft[1].place),6)
  await wait(550)
  await p.keyboard.down('Shift');await p.keyboard.down('Space');await until(()=>cloudbreakQA.trip.ship.y>650&&!cloudbreakQA.trip.menu);await key('m');await until(()=>cloudbreakQA.trip.menu==='space')
  await p.keyboard.up('Space');await p.keyboard.up('Shift');await key('1');await until(()=>cloudbreakQA.trip.planet===0)
  await key('l');await until(()=>cloudbreakQA.trip.state.flight==='park',30000)
  await shot('delivered');assert.equal(await qa(()=>cloudbreakQA.trip.state.gallery.length),3)
  await tab(3);await shot('mech');if(movie)await hold('w',1850);await hold('Space',900);await shot('flight');await key('3');await p.mouse.click(590,320);await shot('fire')
  await key('p');await until(()=>!cloudbreakQA.ocean.phase);await key('e');await key('j');await shot('pack')
  assert.equal(errors.length,0)
 }catch(e){await shot('failed').catch(()=>{});throw e}finally{await p.context().close();if(movie)await p.video().saveAs(folder+'Waterworld.webm');await b.close()}
})()
