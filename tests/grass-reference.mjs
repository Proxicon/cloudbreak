import test from 'node:test'
import assert from 'node:assert/strict'

// Blueprint Bin's progressive clumped tufts, WeedsJS ceb06436. These two
// numerical examples describe the reference only. Cloudbreak uses its own scale.
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<=.001,
  `expected ${expected} ± 0.001, got ${actual}`)

test('reference meadow separates candidate demand, eligible instances and blade visibility',()=>{
  const count=1287, range=22
  function demand(distance){
    const near=Math.max(0,Math.min(distance,9)-2.6)
    const far=.58*Math.max(0,distance-9)
    return count/(1+.11*(near+far)**2)
  }

  // Solve each half-rank crossing numerically from the continuous demand.
  const ends=Float32Array.from({length:count},(_,index)=>{
    let lo=0, hi=range
    for(let step=0;step<40;step++){
      const mid=(lo+hi)/2
      if(demand(mid)>index+.5)lo=mid
      else hi=mid
    }
    return hi
  })
  const eligible=distance=>ends.filter(end=>end>distance).length
  assert.equal(eligible(2.6),count)
  assert.equal(eligible(range),0)
  for(const [distance,wanted,submitted,last,next] of [
    [6,567,567,6.0003,5.995],
    [12,156,155,12.040,11.989]
  ]){
    // The loader can build ahead of this target on an unmasked tile.
    assert.equal(Math.ceil(demand(distance)),wanted)
    assert.equal(eligible(distance),submitted)
    const cutoff=ends[submitted-1]
    close(cutoff,last)
    close(ends[submitted],next)
    assert.equal(eligible(cutoff),submitted-1,'equality retires this candidate')
    // A root 10 cm beyond the tile centre is already fully faded at this rank.
    assert.ok(distance<cutoff && distance+.1>cutoff)
  }
})

test('reference single straight clump pulls towards its centre and lays along the tangent',()=>{
  // Unit spacing and radius, zero bow and elongation, no edge or overlap.
  // The offset is purely normal, so the two normal terms sum to the offset.
  const axis=[1,0], offset=.3, strength=.5
  const weight=1-(1.14*offset)**2
  const core=.85*weight**2*(1+.56*(1-weight))
  const move=axis.map(component=>component*offset*strength*core)
  const lay=[-axis[1],axis[0]].map(component=>component*strength*core)
  close(core,.70620)
  close(move[0],.10593)
  close(move[1],0)
  close(lay[0],0)
  close(lay[1],.35310)
})
