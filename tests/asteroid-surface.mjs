import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Vector3} from 'three'
import {fields} from '../src/asteroids.js'
import {orbitalArt} from '../src/asteroid-art.js'

test('fractures share the rendered surface, survive a fresh snapshot and release their meshes',()=>{
  const scene=new Scene(),art=orbitalArt(scene)
  for(const [index,x,y,z] of [[1,0,.86,0],[8,1,0,0],[0,0,.45,0],[0,0,-.84,0]]){
    const b=fields(0)[0].rocks[index]
    const face=new Vector3(x,y,z).multiplyScalar(b.r).add(b)
    const draw=(mask,distance=200)=>{
      art.begin()
      art.body(b,distance+b.r,{mask,face:{x:face.x,y:face.y,z:face.z}},0xfb8157)
      art.end(0,false)
      return scene.getObjectByName('Fractured asteroid '+b.id)
    }
    const rock=draw(0)
    assert.equal(rock,draw(0))
    assert.ok(rock.userData.orbital)
    const {position,color,normal}=rock.geometry.attributes
    const local=rock.worldToLocal(art.anchor(b.id).clone()),v=new Vector3()
    let joined=false,visible=false
    for(let i=0;i<position.count;i++){
      if(v.fromBufferAttribute(position,i).distanceTo(local)<1e-6)joined=true
      if(color.getX(i)>1.5)visible=true
      assert.ok(Number.isFinite(v.lengthSq()+normal.getX(i)+color.getY(i)))
    }
    assert.ok(joined&&visible)
    let disposed=0
    rock.geometry.addEventListener('dispose',()=>disposed++)
    const spent=draw(1)
    assert.notEqual(rock,spent)
    assert.equal(disposed,1)
    assert.ok(spent.geometry.attributes.color.array.every(channel=>channel<1.5))
    assert.equal(spent,draw(1,960))
    spent.geometry.addEventListener('dispose',()=>disposed++)
    assert.equal(draw(1,1100),undefined)
    assert.equal(disposed,2)
    assert.equal(art.anchor(b.id),undefined)
    const rebuilt=draw(0)
    assert.deepEqual(rebuilt.geometry.attributes.position.array,position.array)
    rebuilt.geometry.addEventListener('dispose',()=>disposed++)
    art.reset()
    assert.equal(disposed,3)
  }
})
