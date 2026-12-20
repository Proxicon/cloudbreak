import { build } from 'vite'

// Compile the same TypeScript terrain and water modules that the client uses.
// Keep ws external so Node uses the server implementation of the library.
await build({
  configFile: false, publicDir: false, ssr:{noExternal:['three']},
  build:{ssr:'server/index.mjs',outDir:'dist-server',emptyOutDir:true,
    rollupOptions:{output:{entryFileNames:'index.mjs'}}}
})
