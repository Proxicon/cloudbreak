// Node 24. Verify the shipped data without any authoring dependencies.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {treeSpecies,treeModel,treeVariants,treeTexture} from '../src/tree-models.ts'
import {crowns,tiles} from '../src/tree-bank.js'

const map=treeTexture()
assert.equal(map.channel,1)
assert.equal(treeSpecies.length,33)
assert.equal(tiles.length,treeSpecies.length*2+1)
const sum=value=>createHash('sha256').update(value).digest('hex')
const manifest=process.argv[2]&&JSON.parse(readFileSync(process.argv[2]))
const counts=[[],[],[]]
const coverage=new Set()
let total=0
for(const [s,species] of treeSpecies.entries()){
  const forms=new Set()
  for(let form=0;form<treeVariants(species);form++){
    const prefix=species+' '+form
    const digest=sum(crowns[species][form].join(''))
    forms.add(digest)
    if(manifest)assert.equal(manifest.notes.find(x=>x.key===species&&x.form===form)?.sha256,digest,prefix)
    let box
    for(const level of [0,1,2]){
      const g=treeModel(species,form,level)
      const label=prefix+' level '+level
      const {position,normal,color,uv,uv1}=g.attributes
      for(const a of [position,normal,color,uv,uv1]){
        assert.equal(a.count,position.count,label)
        assert(a.array.every(Number.isFinite),label)
      }
      assert(g.index.count>0&&g.index.count%3===0&&g.index.array.every(i=>i<position.count),label)
      const b=g.boundingBox
      if(!level)box=b
      assert(b.min.y>=-.001&&b.min.y<.025,label+' root '+b.min.y)
      assert(b.max.y<=1.001&&(level||b.max.y>=.999),label+' height '+b.max.y)
      for(const k of ['x','y','z']){
        assert(b.min[k]>=box.min[k]-.001&&b.max[k]<=box.max[k]+.001,label+' extent '+k)
      }
      let leaf=0,root=Infinity
      for(let i=0;i<position.count;i++){
        const tile=Math.floor(uv1.getX(i)*8)+Math.floor(uv1.getY(i)*9)*8
        const foliage=uv.getX(i)
        coverage.add(tile)
        if(foliage){
          assert(tile===s||tile===2*treeSpecies.length,label+' wrong leaf cell '+tile)
          leaf++
        }else{
          assert.equal(tile,s+treeSpecies.length,label+' wrong bark cell')
          root=Math.min(root,position.getY(i))
        }
        assert(uv.getY(i)>=0&&uv.getY(i)<=1,label+' wind')
        if(position.getY(i)<.001)assert.equal(uv.getY(i),0,label+' wind at root')
      }
      assert(leaf>0&&root<.025,label+' missing crown or trunk at ground '+root)
      counts[level].push(g.index.count/3)
      g.dispose();total++
    }
  }
  assert(forms.size>=2,species+' duplicate form')
}
assert.equal(coverage.size,tiles.length)
map.dispose()
console.log(total,'meshes,',coverage.size,'surface tiles. Triangle ranges',counts.map(a=>[Math.min(...a),Math.max(...a)]))
