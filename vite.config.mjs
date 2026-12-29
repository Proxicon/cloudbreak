import { developmentBuild } from './development-build.mjs'
import {existsSync,readFileSync,unlinkSync} from 'node:fs'

export default {
  base: './',
  // Keep Gelatin's optional WASM kernels relative to their source modules in dev.
  optimizeDeps: { exclude: ['@gelatin/engine'] },
  define: {'import.meta.env.VITE_CLOUDBREAK_DEBUG': JSON.stringify(developmentBuild ? '1' : '0')},
  // Keep hashed worker bundles available for tabs open during an update.
  build: { emptyOutDir: false, rollupOptions: {input: {crew:'crew.html'}} },
  plugins: [{
    name:'cloudbreak-development-marker',
    // Older checkouts retained the solo page between builds. Retire only
    // that generated entry after a successful write, preserving user files.
    writeBundle(){
      const old=new URL('./dist/index.html',import.meta.url)
      if(existsSync(old)&&/<script [^>]*src="\.\/assets\/main-[\w-]+\.js"/.test(readFileSync(old,'utf8')))unlinkSync(old)
    },
    transformIndexHtml(html){
      return developmentBuild
        ?html.replace('</head>','<meta name="cloudbreak-development" content="1"></head>'):html
    }
  }],
}
