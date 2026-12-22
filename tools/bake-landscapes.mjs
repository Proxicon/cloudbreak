// Offline art source. Pass source checkouts at the revisions in THIRD-PARTY-NOTICES.
// They must be able to resolve the game's version of three. Builds use the checked-in atlas.
import {writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import * as T from 'three'
const source=(folder,file)=>import(pathToFileURL(resolve(folder,'src',file)))
const weeds=await source(process.argv[2],'geometry.js')
const {compile}=await source(process.argv[3],'index.js')
const atlas={}
// A single unlit colour and metre position per vertex. Rebuild normals after
// decompression. Each index stays local to its species to allow instancing.
function bake(name,p,c,ix){
 const n=p.length/3,data=Buffer.alloc(2+n*9+ix.length*2)
 if(!n||n>65535||ix.length%3)throw Error(name)
 data.writeUInt16LE(n)
 for(let i=0;i<n*3;i++){
  if(!Number.isFinite(p[i]+c[i]))throw Error('bad geometry '+name)
  data.writeInt16LE(Math.round(p[i]*2048),2+i*2)
  data[2+6*n+i]=Math.round(255*Math.sqrt(T.MathUtils.clamp(c[i],0,1)))
 }
 ix.forEach((k,i)=>data.writeUInt16LE(k,2+n*9+i*2))
 atlas[name]=data.toString('base64')
}
for(const name of ['poppy','cornflower','oxeyeDaisy','cattail','reeds','floweringRush','woodFern','ivy','clematis','whiteWaterLily','duckweed','seaFan','reefRose','turtleGrass','tableCoral','redOgo','seaAnemone','brainCoral']){
 const {attributes:a,index}=weeds.getPlantData(name,{lod:'far',maturity:.64,variant:0})
 bake(name,a.position,a.color,index)
}
for(const kind of ['stone','basalt','hoodoo','tsingy','concretion']){
 const stone=kind==='stone'
 const opt={id:kind,x:0,z:0,size:[2,1.6,2]}
 const cell=compile({seed:375,lod:stone?'mid':'far',...(stone?{pieces:[opt]}:{formations:[{id:kind,x:0,z:0,kind}]})}).cells[0]
 const {positions:p,colors:c,indices}=cell
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.BufferAttribute(p,3));geo.setIndex(new T.BufferAttribute(indices,1))
 geo.computeBoundingBox()
 const bounds=geo.boundingBox,size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3())
 geo.translate(-center.x,-center.y,-center.z).scale(2/size.x,1.65/size.y,2/size.z)
 geo.computeVertexNormals()
 bake(kind,p,c,indices)
 if(stone){
  const field=weeds.createSurfaceField({geometry:geo,spacing:.17,wetness:.78,shade:.67,seed:990})
  const {attributes:a,index}=weeds.getSurfaceData(field,{lod:'mid',maxTufts:0})
  for(let i=0;i<a.color.length;i++){
   const y=a.normal[i-i%3+1]
   const k=Math.min(1,Math.max(0,a.layer[Math.floor(i/3)*4]*2+y*.22))
   a.color[i]=T.MathUtils.lerp([.19,.156,.13][i%3]*(.85+.22*y),a.color[i],k)
  }
  bake('moss',a.position,a.color,index)
 }
}
const colonies={}
for(const biome of ['lagoon','reef','coralGarden']){
 const {roots}=weeds.getLagoonPlan({biome,seed:571,extent:4})
 colonies[biome]=Object.entries(roots).filter(([name])=>atlas[name]).flatMap(([name,rows])=>
   rows.slice(0,4).map(r=>[name,+r.x.toFixed(2),+r.z.toFixed(2),+r.scale.toFixed(2)]))
}
const header='// Baked by tools/bake-landscapes.mjs from WeedsJS and GeoloJS. See THIRD-PARTY-NOTICES.txt.\n'
writeFileSync(new URL('../src/specimens.js',import.meta.url),header+'export const specimens='+JSON.stringify(atlas,null,1)+'\nexport const colonies='+JSON.stringify(colonies)+'\n')
console.log(Object.keys(atlas).length,'specimens',Object.values(colonies).map(v=>v.length),'lagoon roots')
