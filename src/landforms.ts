import {rockProfiles} from './rock-profiles.js'
// Interpolate the baked cliff and gorge traverses in world space. Sampling
// in arc metres keeps each ledge aligned across jobs and quality settings.
function sample(a:number[],u:number){
  const i=Math.floor(u)
  return a[i&63]+(a[(i+1)&63]-a[i&63])*(u-i)
}
function ease(a:number,b:number,x:number){
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)))
  return t*t*(3-2*t)
}
type Survey=keyof typeof rockProfiles
function ledge(name:Survey,u:number,t:number){
  const s=rockProfiles[name],q=sample(s.mid,u)
  return t<.5?sample(s.toe,u)*(1-2*t)+q*2*t:q*(2-2*t)+sample(s.crest,u)*(2*t-1)
}
const sides:Survey[]=['saxony','slot','alpine','slate','sandstone','saxony','chalk','slate']
const height=[11,21,18,15,19,15,10,12]
const period=[9,6.5,10,7,6,8,8,9]
// The relief is part of the height lattice. Water queries, tyres, ledges,
// excavation and distant meshes sample these same heights.
export function landform(x:number,z:number,y:number,id:number,seed:number,river:number,coast:number,range:number){
  const ax=Math.abs(x),az=Math.abs(z)
  if(y<=-3||range<=0)return y
  const origin=Math.max(ax,az)
  let allow=ease(id?460:720,id?800:1020,origin)*range
  if(!id){
    // Retain existing dam, headwater runs, rail corridors and fortress exits.
    allow*=1-ease(-1650,-1800,z)*ease(-5170,-5020,z)*ease(150,300,x)*ease(3850,3700,x)
    const rail=Math.min(Math.abs(x+160),Math.abs(ax-8704),Math.abs(z-148),Math.abs(az-7936))
    allow*=ease(46,96,rail)*ease(65,128,Math.abs(x-155))*ease(72,144,Math.abs(z-65))
  }else if(id===6)allow*=ease(190,410,Math.abs(x-42))
  if(allow===0||id===4&&y<17)return y
  const phase=(seed%2791)*.047
  const warp=Math.sin(x*.0093+z*.005+phase)+.44*Math.sin(z*.0185-x*.0123)
  // The wet cross section never narrows. The outer bank is cut back at
  // beaches and raised at bluffs. Keep a low inside bend opposite each bluff.
  const edge=Math.abs(x-river)
  if(!id&&edge<149&&z> -1800&&z<coast-125){
    const bend=Math.sin(z/310)*(x>river?1:-1)
    const bluff=ease(-.5,.84,bend)
    const t=ease(27,95,edge)
    const u=z*.095+phase,blend=ease(.34,.56,bluff)
    const a=ledge('loess',u,t)*(1-blend)+ledge('saxony',u,t)*blend
    const scarp=ease(38,57,edge+9*a+warp*4)
    const bank=ease(.6,3,y)*bluff*(11+8*Math.sin(z*.012)**2)*scarp*(1+.26*a)
    // The inside bend retreats into the original bank. Keep the ford
    // sill and the old deepest line even where the channel shifts.
    const strand=Math.min(Math.max(0,y+1.1),5.2)*(1-bluff)*ease(16,32,edge)*(1-t)*ease(.3,.58,Math.abs(Math.sin(z/260)))
    return y+allow*ease(-1800,-1530,z)*ease(coast-125,coast-295,z)*ease(149,86,edge)*(bank-strand)
  }
  if(!id&&Math.abs(z-coast)<160){
    const bay=ease(-.48,.67,Math.cos(x*.012+phase))
    const t=ease(0,78,coast-z)
    const a=ledge('chalk',x*.11,t)
    const cliff=ease(.65,3,y)*ease(6,26,coast-z+9*a)*bay*(14+7*warp+5*a)
    const beach=-(1-bay)*Math.min(Math.max(0,y+.9),2.2+1.45*Math.sin(x*.026))
    return y+allow*ease(160,87,Math.abs(z-coast))*ease(80,155,edge)*(Math.max(0,cliff)+beach)
  }
  // Strata follow broad, folded ridges. Incise a dry slot into sandstone,
  // raise jointed scarps in the other provinces and round the talus apron.
  if(!id){
    // Smooth the surrounding uplands into the river and coastal traverses.
    if(z> -1800&&z<coast-125)allow*=ease(149,212,edge)
    allow*=ease(160,222,Math.abs(z-coast))
  }
  if(id===6&&y<4){
    // Tidal scallops widen existing coves without adding a reef to a fairway.
    return y-allow*ease(-2,.45,y)*ease(4,1,y)*ease(-.5,1,warp)*1.8
  }
  if(y<=1)return y
  const wet=ease(id===4?17:id===6?4:1,id===4?35:14,y)
  const s=x*.0037+z*.0019+phase+warp*.31
  const run=z*.0063-x*.0017+warp*.14
  const axis=Math.abs(Math.sin(s))
  const t=ease(.03,.44,axis)
  const side=ledge(sides[id],(z-.34*x)/period[id]+phase,t)
  const shoulder=ease(.10,.21,axis+.064*side)*(1-ease(.22,.64,axis))
  const outcrop=shoulder*(.5+.5*Math.cos(run))*(1+side*.26)
  const beds=(y+warp*3.4+side*1.7)/period[id]
  const frac=beds-Math.floor(beds)
  const terrace=period[id]*(ease(.33,.67,frac)-frac)
  const cut=id===1?(1-ease(.005,.128,axis))*(14+5*side)*ease(12,34,y):0
  const uplift=height[id]*outcrop+terrace*(id===4?1.6:1)-cut
  return y+allow*wet*Math.max((id===4?16.1:1)-y,uplift)
}
