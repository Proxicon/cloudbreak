import * as T from 'three'
import {panel,Ti,carbon,Au} from './forge'
import {label} from './mothership'
import {stops} from './transit'
const mint=0x64fff1

export function stations(root){
  for(const [i,{x,z,name}] of stops.entries()){
    const pad=new T.Group()
    root.add(pad);pad.position.set(x,20,z)
    for(const side of [-1,1]){
      panel(pad,carbon,side*3,1.2,0,.42,2.4,.5)
      panel(pad,mint,side*3,2.42,0,.46,.18,.54)
      panel(pad,Au,side*2.55,.09,0,.11,.04,6)
      label(pad,'P'+(i+1)+'   /   '+name.toUpperCase(),0,3.8,side*.05,6,side<0)
    }
    for(let k=-2;k<=2;k++)panel(pad,mint,0,.085,k,2.5,.05,.13)
  }
}
export function pod(scene){
  const root=new T.Group()
  scene.add(root)
  panel(root,Ti,0,-.19,0,2.4,.38,3,.18)
  panel(root,carbon,0,.55,1.17,1.7,1.36,.42)
  for(const side of [-1,1]){
    panel(root,carbon,side*1.12,.22,0,.34,.92,3.2)
    panel(root,mint,side*1.12,.69,0,.28,.06,2.9)
    panel(root,Au,side*.87,1.1,.99,.11,1.6,.14)
    panel(root,mint,side*.72,.28,-1.52,.39,.26,.18)
  }
  panel(root,Ti,0,2.2,.24,2.19,.18,2.62)
  return {root}
}
