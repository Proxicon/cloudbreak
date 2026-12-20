// Private smoke route with no writes to the normal playground or runtime.
const {spawn}=require('node:child_process'),http=require('node:http'),fs=require('node:fs'),path=require('node:path')
const dir=path.resolve(process.argv[2]||'dist')
const server=http.createServer((req,res)=>{
 const file=path.resolve(dir,'.'+new URL(req.url,'http://localhost').pathname)
 if(!file.startsWith(dir+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end()
 res.setHeader('Content-Type',({'.js':'application/javascript','.html':'text/html','.css':'text/css','.ogg':'audio/ogg','.wav':'audio/wav','.json':'application/json'})[path.extname(file)]||'application/octet-stream')
 fs.createReadStream(file).pipe(res)
})
server.listen(0,'127.0.0.1',()=>{
 const env={...process.env,WWQA:path.resolve('planning/phase-7/evidence'),GAME:'http://127.0.0.1:'+server.address().port+'/index.html'}
 const child=spawn(process.execPath,process.argv.slice(3),{env,stdio:'inherit'})
 child.on('exit',code=>{process.exitCode=code??1;server.close()})
})
