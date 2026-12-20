const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),http=require('node:http')
const dir=path.resolve(process.argv[2]||'dist'),label=process.argv[3]||'candidate',qa=path.resolve('planning/phase-7/evidence')
const server=http.createServer((req,res)=>{
 const file=path.resolve(dir,'.'+new URL(req.url,'http://localhost').pathname)
 if(!file.startsWith(dir+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end()
 res.setHeader('Content-Type',({'.js':'application/javascript','.html':'text/html','.css':'text/css','.ogg':'audio/ogg','.wav':'audio/wav','.json':'application/json'})[path.extname(file)]||'application/octet-stream')
 fs.createReadStream(file).pipe(res)
})
server.listen(0,'127.0.0.1',async()=>{
 let b
 try{
 b=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader','--mute-audio']})
 const samples=[]
 for(let i=0;i<3;i++){
 const p=await b.newPage({viewport:{width:960,height:600}}),start=Date.now()
 p.on('pageerror',e=>console.error(e.message))
 await p.goto('http://127.0.0.1:'+server.address().port+'/index.html?qa&renderer=webgl')
 await p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:90000})
 await p.click('#play')
 const init=Date.now()-start
 await p.evaluate(()=>{const q=window.cloudbreakQA;q.setTime(10);q.trip.key('KeyY');q.trip.state.flight='hover';q.trip.ship.set(685,18,65);q.damage(690,70,51,7)})
 await p.waitForTimeout(3500)
 await p.evaluate(()=>cloudbreakQA.frames(true))
 await p.waitForTimeout(7000)
 await p.evaluate(()=>cloudbreakQA.trip.ship.set(35,27,87))
 await p.waitForTimeout(5000)
 const r=await p.evaluate(()=>{const q=cloudbreakQA,a=q.frames().sort((x,y)=>x-y),s=q.state();return {frames:a.length,renderer:s.backend,quality:s.quality,median:a[Math.floor(a.length*.5)],p95:a[Math.floor(a.length*.95)],audio:q.audioReport?.()}})
 console.log(label,i,init,r);samples.push({init,...r});fs.mkdirSync(qa,{recursive:true});fs.writeFileSync(path.join(qa,label+'-performance.json'),JSON.stringify(samples,null,2));await p.close()
 }
 }catch(e){console.error(e);process.exitCode=1}finally{if(b)await b.close();server.close()}
})
