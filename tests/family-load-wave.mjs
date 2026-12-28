import assert from 'node:assert/strict'
import {expandColumns} from '../src/crew-caves.js'

// Retain the same absolute row offsets as the viewer without allocating
// an additional copy of a multi-million-row world for each socket.
export function gaugeReader(shafts){
  let rows=0,next=0,revision,layout=[]
  const levels=[]
  function add(x,y,z,h,n){
    while(next<shafts.length&&shafts[next]<rows+n){
      assert(x===160&&y+shafts[next]-rows===-3&&z===946-10*next,'Wrong observation shaft in received terrain')
      levels[next++]=h
    }
    rows+=n
  }
  return f=>{
    if(f.map){
      if(f.editOffset===undefined){
        rows=next=0
        layout=[]
      }
      assert.equal(f.offset,rows,'Cave delta without its base')
      revision=f.map.revision
      const batch=f.caveColumns?expandColumns(f.caveColumns):f.caveRuns
      if(batch)for(let i=0;i<batch.length;i+=5)add(batch[i],batch[i+1],batch[i+2],batch[i+3],batch[i+4])
      else for(const [x,y,z,h] of f.excavations??[])add(x,y,z,h,1)
      assert.equal(next,shafts.length,'Missing observation shaft')
    }
    if(f.streamReset||f.waterDiscard)layout=[]
    if(f.waterRuns)layout=f.waterRuns
    if(!f.waterHeads)return
    if(f.waterRevision!==undefined)assert.equal(f.waterRevision,revision,'Water before corresponding terrain')
    assert(layout.length%3===0&&(!f.waterHeads.length||layout.length),'Missing water layout')
    for(let i=0,j=0;i<layout.length;i+=3){
      const start=layout[i],end=start+layout[i+1],h=f.waterHeads[layout[i+2]]
      assert(start>=0&&end<=rows&&Number.isFinite(h),'Invalid water run')
      while(j<shafts.length&&shafts[j]<end){
        if(shafts[j]>=start)levels[j]=h
        j++
      }
    }
    return levels.slice()
  }
}

// The protocol sends snapshots. A lagging viewer may receive a later
// pressure state in place of an intermediate one. Count these separately
// and prove every wet/dry transition reached the same physical gauge.
export function checkWave(samples,reference,begin){
  const arrivals=[],expected=new Map(reference.map(([v,...heads])=>[v,heads]))
  const seen=new Set()
  let mismatched=0
  const states=[],truth=[]
  function record(list,heads){
    const mask=heads.reduce((m,h,i)=>m|(Number(h>=-11.9)<<i),0)
    if(mask!==(list.at(-1)??0))list.push(mask)
  }
  for(const heads of expected.values())record(truth,heads)
  for(const [v,at,heads] of samples){
    const match=expected.get(v)
    if(!match)continue
    seen.add(v)
    if(heads.some((h,i)=>h!==match[i]))mismatched++
    record(states,heads)
    for(let k=0;k<heads.length;k++)if(heads[k]>=-11.9)arrivals[k]??=at-begin
  }
  return {arrivals,matched:seen.size,superseded:reference.length-seen.size,mismatched,
    transitions:states.length,allTransitions:states.length===truth.length&&states.every((mask,i)=>mask===truth[i])}
}
