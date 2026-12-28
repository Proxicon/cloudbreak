import {beds} from './soil-beds.js'

// Strata use world metres, including the undersides of shelves. Triangles on
// either side of a tile edge sample the same undisturbed column.
const mantle=[
  [1,1,1],[1.23,.72,.48],[.64,1.12,1.86],[.99,.76,1.49],
  [.52,.43,.44],[.83,1.03,.7],[1.09,1.12,1.18],[.93,.96,1.08]
]
const basement=[
  [.34,.28,.23],[.52,.215,.104],[.22,.31,.39],[.35,.23,.42],
  [.107,.087,.091],[.27,.31,.22],[.47,.445,.37],[.24,.26,.32]
]
export function profile(id:number,region:string){
  if(id===5||!id&&region==='Woodland')return beds.forestBrownEarth
  if(!id&&(region==='Riverlands'||region==='Beacon Reservoir'))return beds.riverTerrace
  if(id===6||id===3||!id&&region==='Sunrise Coast')return beds.clayOverChalk
  return beds.loessOverGravel
}
export function thickness(seed:number,x:number,z:number){
  return 1.25+.19*Math.sin(x*.072+z*.055+seed)+.16*Math.cos(z*.13-x*.08)
}
function traverse(x:number,z:number,seed:number){
  const s=x*.67+z*.92+Math.sin(x*.11-z*.16)*3+seed
  return Math.abs((s-64*Math.floor(s/64))-32)
}
export function mineral(id:number,region:string,x:number,y:number,z:number){
  const fold=y+.08*x-.034*z+2.6*Math.sin(x*.039+z*.019)+.34*Math.sin(z*.2+x*.12)
  const band=fold*(id===3?.64:.93)
  const seam=Math.abs(band-Math.round(band))
  const value=.98+.14*Math.sin(fold*2.4)+.09*Math.cos(fold*.51)-.26*Math.max(0,1-seam*13)
  const color=!id&&region==='Sunrise Coast'?[.65,.61,.51]:
    !id&&region==='Riverlands'?[.44,.295,.166]:basement[id]
  return [color[0]*value,color[1]*value,color[2]*value]
}
// A fresh bar is sorted silt and shingle, separate from the original beds.
// Only colour is changed here. All collisions use terrain or cave triangles.
export function exposure(id:number,region:string,seed:number,x:number,y:number,z:number,depth:number,rock:number[]){
  const cover=profile(id,region),scale=thickness(seed,x,z)
  if(depth>2.3*scale)return rock
  const u=traverse(x,z,seed),i=Math.min(31,Math.floor(u)),w=u-i
  let shade=1
  for(const bed of cover){
    const bottom=(bed.depth[i]+(bed.depth[i+1]-bed.depth[i])*w)*.001*scale
    if(bottom<depth)continue
    let color=bed.rgb
    if(depth<0)color=depth<-.32?[.42,.32,.19]:[.265,.186,.11]
    if(id>=1&&id<=4||id===7){
      // No organic cap on ash, alpine till, violet schist or dune sand.
      const light=.3*color[0]+.6*color[1]+.1*color[2]
      color=[light,light,light]
    }
    if(bed.type==='gravel'||bed.type==='weatheredRock'||depth<0)
      shade+=.24*Math.sin(x*2.47+z*3.1+y*13.3)
    const tint=mantle[id]
    return [color[0]*tint[0]*shade,color[1]*tint[1]*shade,color[2]*tint[2]*shade]
  }
  return rock
}
