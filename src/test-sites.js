// Keep the saved variants readable in ordinary builds after a development run.
import {lithicForms} from './outcrop-data.js'
export const specimens={
  tree:['oak','beech','birch','scotsPine','sycamore','cypress','riverGum','spruce','fir','larch','burOak',
    'camelThorn','marula','pohutukawa','stonePine','datePalm','fanPine','fanTree','dragon','willow','jacaranda',
    'cedar','kapok','rainbowGum','fig','banyan','loopRoot','poinciana','seaGrape','coconut','almond','breadfruit','royalPalm'],
  rock:['ironOre','copperOre','nickelOre','titaniumOre','tungstenOre','cobaltOre','manganeseOre','crystal','granite','stone','obsidian','basalt'],
  formation:lithicForms.map(f=>f.name).filter(n=>n!=='boulder')
}
export function validSpecimens(sites){
  if(!Array.isArray(sites)||sites.length>128)return false
  const seen=new Set()
  for(const v of sites){
    if(!v||typeof v.kind!=='string'||!Object.hasOwn(specimens,v.kind)||!specimens[v.kind].includes(v.name)||
      ![v.x,v.y,v.z].every(Number.isFinite)||Math.abs(v.x)>260000||Math.abs(v.z)>260000||Math.abs(v.y)>10000)return false
    const width=v.kind==='tree'?4:v.kind==='rock'?64:128
    const id=v.kind+Math.floor(v.x/width)+','+Math.floor(v.z/width)
    if(seen.has(id))return false
    seen.add(id)
  }
  return true
}
