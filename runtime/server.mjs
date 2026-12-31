// Local lifecycle only. The built multiplayer server owns the world, HTTP,
// login, sockets and checkpoint writer, just as it does on the family host.
import {randomBytes,createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {existsSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync,unlinkSync,writeFileSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'

const folder=dirname(fileURLToPath(import.meta.url)),dist=resolve(folder,'..','dist')
const data=resolve(folder,'..','.cloudbreak')
export const identity=createHash('sha256').update(dist.toLowerCase()).digest('hex')
const secret=()=>randomBytes(24).toString('base64url')

export function localConfig(env){
  const port=Number(env.CLOUDBREAK_QA_PORT||4173)
  if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid local port')
  return {port,temporary:!!(env.CLOUDBREAK_QA_PORT||env.CI)}
}

// Windows protects the new directory and encrypts the passphrase for the
// signed-in account. Nothing sensitive goes in arguments or console output.
function protect(dir,password){
  if(process.platform!=='win32'){
    writeFileSync(join(dir,'parent.txt'),password,{mode:0o600,flag:'wx'})
    return
  }
  const shell=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
  const saved=spawnSync(shell,['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass',
    '-File',join(folder,'access.ps1'),'-ProtectDirectory',dir],{windowsHide:true,input:password})
  if(saved.status!==0||!existsSync(join(dir,'parent.dpapi')))throw Error('Local passphrase protection failed')
}

export async function localWorld({store,firstWorld,pinHash},temporary,password=secret()){
  mkdirSync(data,{recursive:true,mode:0o700})
  const world=join(data,'local-4173')
  // A partial or damaged save must be recovered, never silently replaced.
  if(!temporary&&existsSync(world))return world
  const dir=mkdtempSync(join(data,temporary?'rehearsal-':'setup-'))
  try{
    if(!temporary)protect(dir,password)
    const db=store(dir,{admin:await pinHash(password),world:firstWorld()})
    try{db.checkpoint()}finally{db.close()}
    if(temporary)return dir
    // Publish only the complete database and its matching private access file.
    renameSync(dir,world)
    return world
  }catch(error){
    rmSync(dir,{force:true,recursive:true})
    throw error
  }
}

export function launcherRoutes(port,token,temporary,stop){
  return (req,res)=>{
    if(req.headers.host!=='127.0.0.1:'+port){res.writeHead(403).end();return true}
    if(req.url==='/__cloudbreak/health'){
      res.writeHead(200,{'Content-Type':'application/json'})
      res.end(JSON.stringify({app:'cloudbreak-works',identity,pid:process.pid,multiplayer:true,temporary}))
      return true
    }
    if(req.url!=='/__cloudbreak/stop')return false
    if(req.method!=='POST'||req.headers['x-cloudbreak-token']!==token){
      res.writeHead(403).end()
      return true
    }
    res.end('Stopped')
    stop()
    return true
  }
}

export async function startLocal({port,temporary},testPassword){
  if(!temporary&&(port!==4173||testPassword!==undefined))throw Error('Invalid local configuration')
  const service=await import('../dist-server/index.mjs')
  const origin='http://127.0.0.1:'+port
  const dir=await localWorld(service,temporary,testPassword)
  const token=randomBytes(32).toString('hex')
  const state=join(folder,port===4173?'server-state.json':'server-state-'+port+'.json')
  let server,closing
  async function shutdown(){
    try{await server?.close()}finally{
      if(server){
        try{
          const current=JSON.parse(readFileSync(state,'utf8'))
          if(current.pid===process.pid&&current.token===token)unlinkSync(state)
        }catch{}
      }
      if(temporary)rmSync(dir,{recursive:true,force:true})
    }
  }
  function close(){return closing??=shutdown()}
  function stop(){close().catch(()=>{console.error('Local checkpoint failed. Check the world before restarting.');process.exitCode=1})}
  try{
    server=await service.run(dir,port,origin,{dist,localRequest:launcherRoutes(port,token,temporary,stop)})
    writeFileSync(state,JSON.stringify({pid:process.pid,identity,token}),{mode:0o600})
    return {origin,close,stop}
  }catch(error){
    await close()
    throw error
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  process.umask(0o077)
  try{
    const config=localConfig(process.argv.includes('--local')?{}:process.env)
    const server=await startLocal(config)
    for(const signal of ['SIGINT','SIGTERM'])process.on(signal,server.stop)
    console.log('Cloudbreak multiplayer ready on '+server.origin+'/')
    if(!config.temporary)console.log('Manage pilots & devices with '+(process.platform==='win32'?
      'Local Parent Access.cmd':'.cloudbreak/local-4173/parent.txt'))
  }catch(error){
    console.error(error.code==='EADDRINUSE'?'Local game port is in use. No other service was stopped.':
      'Local multiplayer startup failed. Check the build and local world. No existing world was replaced.')
    process.exitCode=1
  }
}
