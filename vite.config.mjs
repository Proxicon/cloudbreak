import { existsSync } from 'node:fs'
import { developmentBuild } from './development-build.mjs'

// Some existing installations retain a local, untracked 5.2 build.
const hasClassic = existsSync(new URL('./public/classic/index.html', import.meta.url))
export default {
  base: './',
  // Keep Gelatin's optional WASM kernels relative to their source modules in dev.
  optimizeDeps: { exclude: ['@gelatin/engine'] },
  define: {'import.meta.env.VITE_CLOUDBREAK_DEBUG': JSON.stringify(developmentBuild ? '1' : '0')},
  // Keep hashed worker bundles available for tabs open during an update.
  build: { emptyOutDir: false, rollupOptions: {input: {main:'index.html',crew:'crew.html'}} },
  plugins: [{
    name:'cloudbreak-development-marker',
    transformIndexHtml(html){
      // A tab can outlive a switch back to an ordinary build. Check this
      // live entry page before solo commands, never a retained hashed asset.
      return developmentBuild
        ?html.replace('</head>','<meta name="cloudbreak-development" content="1"></head>'):html
    }
  },{
    name: 'cloudbreak-local-archive',
    transformIndexHtml(html) {
      return hasClassic ? html : html.replace('id="load-classic"', 'id="load-classic" hidden')
    },
  }],
}
