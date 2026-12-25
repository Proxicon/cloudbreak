import { build } from 'vite'

// Every process must run from the release alone, without a sibling src/.
// Bundle worker dependencies just like the main entry, keeping ws external.
for(const entry of ['index','checkpoint','hydrology']){
  await build({
    configFile:false,publicDir:false,ssr:{noExternal:['three']},
    build:{ssr:'server/'+entry+'.mjs',outDir:'dist-server',emptyOutDir:entry==='index',
      rollupOptions:{output:{entryFileNames:entry+'.mjs'}}}
  })
}
