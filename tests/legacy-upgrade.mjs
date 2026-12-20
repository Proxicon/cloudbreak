// Reuse the original 7.4 checkpoint test on the archived release, outside the family origin.
import {preview} from 'vite'
import {spawn} from 'node:child_process'
import {resolve} from 'node:path'
import {access} from 'node:fs/promises'
const host='127.0.0.1'
const instances=[]
try{
 for(const [port,folder] of [[4817,'planning/phase-8/baseline/dist'],[4818,'dist']]){
  const root=resolve(folder)
  await access(resolve(root,'index.html'))
  instances.push(await preview({configFile:false,root,build:{outDir:'.'},preview:{host,port,strictPort:true,open:false}}))
 }
 const child=spawn(process.execPath,['tests/rollback80.cjs'],{stdio:'inherit',
  env:{...process.env,GAME:'http://127.0.0.1:4818/index.html',BASELINE:'http://127.0.0.1:4817/index.html'}})
 process.exitCode=await new Promise((ok,fail)=>{child.on('error',fail);child.on('exit',code=>ok(code??1))})
}finally{for(const instance of instances)await instance.close()}
