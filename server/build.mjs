import { build } from 'vite'
import { copyFileSync } from 'node:fs'

// Compile the same TypeScript terrain and water modules that the client uses.
// Keep ws external so Node uses the server implementation of the library.
await build({
  configFile: false, publicDir: false, ssr:{noExternal:['three']},
  build:{ssr:'server/index.mjs',outDir:'dist-server',emptyOutDir:true,
    rollupOptions:{output:{entryFileNames:'index.mjs'}}}
})
for(const name of ['checkpoint.mjs','storage.mjs','cave-runs.mjs'])copyFileSync('server/'+name,'dist-server/'+name)
await build({
  configFile:false,publicDir:false,ssr:{noExternal:['three']},
  build:{ssr:'server/hydrology.mjs',outDir:'dist-server',emptyOutDir:false,
    rollupOptions:{output:{entryFileNames:'hydrology.mjs'}}}
})
