const {chromium}=require('playwright')
;(async()=>{const browser=await chromium.launch({channel:'msedge'})
try{
const p=await browser.newPage({viewport:{width:1152,height:576}})
p.on('pageerror',e=>console.log(e.message.slice(0,400)));p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,350))})
await p.goto('http://127.0.0.1:4831/tests/watery-pool.html')
await p.waitForFunction(()=>window.ready,null,{timeout:60000})
for(const [i,y] of [1.4,.02,-.74,1.4].entries()){
await p.evaluate(([y,i])=>window.show(y,i+2,i===3?920:1152),[y,i])
await p.screenshot({path:'planning/gelatin/watery/evidence/pool-'+i+'.jpg'})}
}finally{await browser.close()}})()
