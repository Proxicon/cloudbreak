import assert from 'node:assert/strict'
import fs from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import * as T from 'three'
for(const file of fs.readdirSync('src').filter(f=>f.endsWith('.ts'))){
 let s=fs.readFileSync('src/'+file,'utf8').replace(/from '\.\/([^']+)'/g,(_,name)=>name.endsWith('.js')?"from '../src/"+name+"'":"from './qa-"+name+".mjs'").replace("import './style.css';",'')
 if(file==='main.ts')s=s.replace('await getRenderer()','globalThis.mock').replace(/const saves=await createSaves.*\r?\n/,'const saves={load:async()=>null,save:async()=>true};\n').replace('const dev = {','const dev = {drive,dismount,vehicles,fortressObj:fortress, effects, valley,fordRun,navigation,').replace('startGame().catch','await startGame().catch')
 fs.writeFileSync('tests/qa-'+file.replace('.ts','.mjs'),stripTypeScriptTypes(s,{mode:'transform'}))
}
const {TerrainData,terrainMesh}=await import('./qa-terrain-data.mjs')
const {patch}=await import('./qa-globe-patch.mjs')
const ctx=new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)})},{get:(o,k)=>o[k]??(()=>ctx)})
const nodes={},listeners={}
const node=()=>new Proxy({parentElement:ctx,textContent:'',style:{},classList:ctx,dataset:{},getContext:()=>ctx,checked:false,open:false,hidden:false},{get:(o,k)=>o[k]??(()=>{})})
Object.assign(globalThis,{document:{body:node(),getElementById:id=>nodes[id]??=node(),querySelectorAll:()=>[],createElement:node,addEventListener(){},hidden:false},location:{search:'?qa&renderer=webgl'},matchMedia:()=>({matches:false}),devicePixelRatio:1,innerHeight:720,innerWidth:1280,window:globalThis,addEventListener:(n,fn)=>listeners[n]=fn,requestAnimationFrame:queueMicrotask,
 Worker:class {
   constructor(url){this.globe=url.pathname.endsWith('/globe-worker.ts')}
   postMessage(m){
     if(this.globe){
       if(m.home){
         this.data=new TerrainData(m.seed,m.home,m.geology)
         this.data.edits=m.edits
       }else this.onmessage({data:{...patch(this.data,m.tile,m.n),generation:m.generation}})
       return
     }
     if(m.type==='init'){this.data=new TerrainData(m.seed,m.home,m.geology);return}
     this.data.edits=m.edits
     this.onmessage({data:{...m,...terrainMesh(this.data,m.cx,m.cz,m.step)}})
   }
   terminate(){}
 },
 mock:{domElement:node(),shadowMap:{},setSize(){},setPixelRatio(){},getPixelRatio:()=>1,render(scene){scene.updateMatrixWorld()},info:{},compileAsync(){},setAnimationLoop(fn){globalThis.step=fn}}})
await import('./qa-main.mjs')
const q=globalThis.cloudbreakQA
assert(q)
export {q,listeners}
