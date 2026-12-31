// Import the same TypeScript modules as the client and server. No generated
// qa-* files, browser entry point, storage, or animation loop are needed.
import {registerHooks,stripTypeScriptTypes} from 'node:module'
import {readFileSync,existsSync} from 'node:fs'
registerHooks({
  resolve(specifier,context,next){
    if(specifier.startsWith('.')&&context.parentURL?.startsWith('file:')&&
      !/\.[cm]?[jt]s$/.test(specifier)&&existsSync(new URL(specifier+'.ts',context.parentURL)))
      specifier+='.ts'
    return next(specifier,context)
  },
  load(url,context,next){
    if(url.endsWith('.ts'))return {format:'module',shortCircuit:true,
      source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})}
    return next(url,context)
  }
})

// Exercise the actual multiplayer terrain meshes without starting a
// renderer. Only tests that need those meshes install these tiny shims.
export async function terrainFixture(){
  const {Scene}=await import('three')
  const {TerrainData,terrainMesh}=await import('../src/terrain-data.ts')
  const {patch}=await import('../src/globe-patch.ts')
  const ctx=new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)})},
    {get:(o,k)=>o[k]??(()=>ctx)})
  globalThis.document={body:{append(){}},createElement:()=>({getContext:()=>ctx})}
  globalThis.Worker=class {
    constructor(url){this.globe=url.pathname.endsWith('/globe-worker.ts')}
    postMessage(m){
      if(m.home){
        this.data=new TerrainData(m.seed,m.home,m.geology)
        if(this.globe)this.data.edits=m.edits
        return
      }
      if(!this.globe)this.data.edits=m.edits
      const mesh=this.globe?patch(this.data,m.tile,m.n):terrainMesh(this.data,m.cx,m.cz,m.step)
      this.onmessage({data:{...m,...mesh}})
    }
    terminate(){}
  }
  const {createWorld}=await import('../src/world.ts')
  const scene=new Scene(),world=createWorld(scene,2841,false,true)
  return {scene,world}
}
