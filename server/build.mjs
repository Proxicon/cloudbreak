import { build } from 'vite'
import { readFileSync } from 'node:fs'
import { compileString } from 'assemblyscript/asc'
import { developmentBuild } from '../development-build.mjs'

// Compile once per build and inline the bytes in each entry that uses
// them. No compiler, file lookup or separate WASM asset on the host.
async function kernel(name){
  const source=readFileSync(new URL(name+'.ts',import.meta.url),'utf8')
  const {binary,error,stderr}=await compileString({[name+'.ts']:source},
    {optimizeLevel:3,runtime:'stub',noAssert:true,...(name==='inland'?
      {importMemory:true,sharedMemory:true,maximumMemory:32768,enable:['threads']}: {})})
  if(error)throw Error(stderr.toString(),{cause:error})
  if(!WebAssembly.validate(binary))throw Error('Invalid WASM kernel '+name)
  return JSON.stringify(Buffer.from(binary).toString('base64'))
}
const define={__SWASH_WASM__:await kernel('swash'),__INLAND_WASM__:await kernel('inland'),
  __CLOUDBREAK_DEBUG__:JSON.stringify(developmentBuild)}

// Every process must run from the release alone, without a sibling src/.
// Bundle worker dependencies just like the main entry, keeping ws external.
for(const entry of ['index','checkpoint','hydrology','inland-lane']){
  await build({
    configFile:false,publicDir:false,define,ssr:{noExternal:['three','@gelatin/engine']},
    build:{ssr:'server/'+entry+'.mjs',outDir:'dist-server',emptyOutDir:entry==='index',
      rollupOptions:{output:{entryFileNames:entry+'.mjs'}}}
  })
}
