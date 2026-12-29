import './fixture.mjs'
import {createScene,defineMaterial,geom,constrain,solveConstraints,renderSoftware,encodePNG} from '@gelatin/engine'
const {starship}=await import('../src/starship.ts')
const {terrainMesh,TerrainData}=await import('../src/terrain-data.ts')
import {Group,Matrix4} from 'three'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const dir=(process.env.WWQA||'planning/gelatin/evidence')+'/'
const scene=createScene({preset:'coastal'})
const rock=defineMaterial(({pos,fbm,mix,color})=>{
  const grain=fbm(pos.mul(.55),3)
  return {color:mix(color('#38584d'),color('#a49677'),grain),roughness:.76,height:grain.mul(.048)}
},{id:'rock'})
const terrain=new TerrainData(2841,new Float32Array(289*265))
const x=1550,z=-3312,y=terrain.height(x,z)
const {conflicts,resolvedNodes}=solveConstraints([
 {id:'ridge',size:[22,2,20],pos:[x,y-1,z]},
 {id:'ship',size:[32,11,34],pos:[x,y+22,z]}],
 [constrain.clearance('ship','ridge',{minDistance:5})])
assert.deepEqual(conflicts,[])
for(let i=11;i<=12;i++)for(let j=-27;j<=-26;j++){
 const {positions,indices,normals}=terrainMesh(terrain,i,j,4)
 scene.add('terrain'+i+'-'+j,{positions,indices,normals},rock,{pickId:10+(i-11)*2+j+27})
}
const craft=new Group();starship(craft)
craft.matrix.fromArray(resolvedNodes.ship.matrix)
craft.matrixAutoUpdate=false;craft.updateMatrixWorld(true)
let id=100
const matrix=new Matrix4()
craft.traverseVisible(o=>{
 if(!o.isMesh)return
 const g=o.geometry,a=g.attributes,m=o.material
 const mesh={positions:a.position.array,normals:a.normal?.array,indices:g.index?.array??Uint32Array.from({length:a.position.count},(_,i)=>i)}
 for(let i=0;i<(o.count??1);i++){
  if(o.isInstancedMesh){o.getMatrixAt(i,matrix);matrix.premultiply(o.matrixWorld)}else matrix.copy(o.matrixWorld)
  scene.add('kestrel'+id,mesh,{id:'metal'+m.id,color:m.color.toArray(),roughness:m.roughness??.6,metallic:m.metalness??0},{matrix:matrix.toArray(),pickId:id++})
 }
})
const camera={eye:[x-39,y+37,z+44],target:[x,y+19,z],fovDeg:46,far:1400}
for(const aov of ['beauty','pickId']){
 const r=renderSoftware(scene,camera,{width:640,height:360,aov})
 const ids=new Set(r.pickIds)
 assert([...ids].some(i=>i>=100),'missing ship')
 assert([...ids].some(i=>i>=10&&i<=13),'missing terrain')
 writeFileSync(dir+aov+'.png',encodePNG(r.rgba,r.width,r.height))
 console.log(aov,ids.size,'visible IDs')
}
