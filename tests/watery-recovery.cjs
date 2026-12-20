const {chromium}=require('playwright'),assert=require('node:assert/strict')
const fs=require('node:fs'),http=require('node:http'),path=require('node:path')
const {WWQA,RESTORE,URLS,BASELINE}=process.env
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 const server=http.createServer((req,res)=>{
   const url=new URL(req.url,'http://localhost').pathname
   if(!/^\/(main|companion)\/[a-z0-9_./-]+$/i.test(url)||url.includes('..'))return res.writeHead(404).end()
   const file=path.join(RESTORE,url)
   if(!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end()
   res.setHeader('Content-Type',({'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.ogg':'audio/ogg'})[path.extname(file)]||'application/octet-stream')
   fs.createReadStream(file).pipe(res)
 })
 try{
 if(!URLS)await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
 for(const [i,name] of ['companion','main'].entries()){
 const url=URLS?URLS.split(',')[i]:'http://127.0.0.1:'+server.address().port+'/'+name+'/index.html'
 const p=await browser.newPage({viewport:{width:740,height:410}}),errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 const ready=()=>p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:95000})
 await p.goto(url+'?qa')
 await ready()
 const check=await p.evaluate(async text=>{
 const q=cloudbreakQA,s=await q.saves.import(new File([text],'valley.json'))
 q.restore(s)
 return [q.snapshot().seed,q.snapshot().world.count,await q.save()]
 },fs.readFileSync(path.join(RESTORE,name+'.json'),'utf8'))
 assert.deepEqual(check,[2841,2351,true])
 await p.reload();await ready()
 assert.equal(await p.evaluate(()=>cloudbreakQA.snapshot().world.count),2351)
 await p.click('#play')
 await p.waitForTimeout(1350)
 console.log(name,url,check,await p.evaluate(()=>[cloudbreakQA.state().pacing.graphics,cloudbreakQA.state().world.water.engine]))
 if(BASELINE&&i===1){
 const start=await p.evaluate(()=>{let q=cloudbreakQA;q.reset(2841);q.jumpTo(0,72,3480);q.frameView([0,203,3410,0,-12,3648]);q.damage(0,3648,145,160);return performance.now()})
 let data=[]
 do{
 await p.waitForTimeout(data.length>0&&data.at(-1)[2]<.88?3500:600)
 const a=await p.evaluate(start=>{
 const q=cloudbreakQA,f=q.snapshot().world.flood
 let v=0
 for(let i=0;i<f.cells.length;i+=2){
 const k=f.cells[i],x=(k%8192-4096)*4,z=((k>>13)-4096)*4
 if(Math.abs(x)<=160&&Math.abs(z-3648)<=160&&z<3684+180*Math.sin(x/480)+80*Math.sin(x/127))v+=16*f.cells[i+1]
 }
 return [(performance.now()-start)/1e3,f.ticks,v/1682020.852,q.tideWater(0,3648)]
 },start)
 data.push(a);fs.writeFileSync(WWQA+'/frontier-browser.json',JSON.stringify(data))
 }while(data.at(-1)[2]<.9&&data.at(-1)[0]<480)
 console.log('Frontier retention',data.at(-1));assert(data.at(-1)[2]>=.9)
 }
 assert.deepEqual(errors,[])
 await p.close()
 }
 }finally{server.close();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
