// Entire route uses the public entry, real keys and HUD observations only.
const {chromium}=require('playwright'),assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 const p=await browser.newPage({viewport:{width:1440,height:780}})
 const errors=[],out=process.env.WWQA,key=k=>p.keyboard.press(k),hud=()=>p.locator('#mode-title').textContent()
 p.on('pageerror',e=>errors.push(e.message))
 async function until(text){
   await p.waitForFunction(s=>document.querySelector('#mode-title')?.textContent.includes(s),text,{timeout:125000})
   console.log(await hud())
 }
 async function start(){
   await p.goto(process.env.GAME)
   await p.locator('#play:enabled').waitFor({timeout:90000})
   await p.click('#play')
   await p.waitForTimeout(900)
 }
 async function boost(){
   await p.keyboard.down('Shift');await p.keyboard.down('Space')
   await p.waitForFunction(()=>/hover.*?([2-9]\d{3}|\d{5}) m/.test(document.querySelector('#mode-title').textContent),null,{timeout:110000})
   await p.keyboard.up('Space');await p.keyboard.up('Shift')
   console.log('launch',await hud())
 }
 async function shot(name){
   await p.screenshot({path:out+'/pilot-'+name+'.jpg',quality:86})
 }
 try{
   await start()
   await key('y')
   await until('Home /')
   await boost()
   await key('k')
   await key('f')
   await until('cruise')
   await shot('cruise')
   await key('f');await until('hover');await key('k')
   const names=['Home','Ember','Frostfall','Lumina','Inferno','Verdara','Ocean World']
   for(const id of [1,2,3,4,5,6,0]){
     await key('t');await p.waitForTimeout(420);await key(String(id+1))
     await until(names[id]+' / hover')
     await p.waitForTimeout(1200)
     if(id===6){
       // Ocean World's arrival point is the 8 m island. Fly north into
       // the shipping lane before requesting touchdown on the floats.
       await p.keyboard.down('Shift');await p.keyboard.down('w')
       await p.waitForTimeout(6800)
       await p.keyboard.up('w');await p.keyboard.up('Shift')
       await p.waitForTimeout(650)
     }
     await key('l')
     await until(names[id]+' / park')
     await shot('landing-'+id)
     if(id===6){
       await key('e')
       await p.keyboard.down('q')
       await p.waitForFunction(()=>document.querySelector('#key-guide').textContent.includes('Swim'),null,{timeout:30000})
       await p.waitForTimeout(1600);await p.keyboard.up('q')
       assert.ok(((await p.locator('#key-guide').innerText()).match(/5 Modules/g)||[]).length<=1)
       await shot('dive')
       await p.keyboard.down('Space');await p.waitForTimeout(2000);await p.keyboard.up('Space')
       await key('e');await until('Ocean World / park')
     }
     if(id)await boost()
   }
   await p.waitForFunction(()=>document.querySelector('#save-status').textContent.includes('Saved'),null,{timeout:30000})
   await start();await until('Home / park')
   assert.deepEqual(errors,[])
   console.log('public key journey with seven landings, dive and reload passed')
 }catch(e){
   console.log('last screen',await p.locator('body').innerText({timeout:4000}))
   await shot('error');throw e
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
