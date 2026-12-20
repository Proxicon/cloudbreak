import { existsSync } from 'node:fs'

// Some existing installations retain a local, untracked 5.2 build.
const hasClassic = existsSync(new URL('./public/classic/index.html', import.meta.url))
export default {
  base: './',
  // Keep hashed worker bundles available for tabs open during an update.
  build: { emptyOutDir: false, rollupOptions: {input: {main:'index.html',crew:'crew.html'}} },
  plugins: [{
    name: 'cloudbreak-local-archive',
    transformIndexHtml(html) {
      return hasClassic ? html : html.replace('id="load-classic"', 'id="load-classic" hidden')
    },
  }],
}
