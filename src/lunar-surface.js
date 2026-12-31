// Unit-sphere relief is shared by the flight map, orbit patches and the
// excavatable four-metre lattice. Chord distance keeps impact rings round at
// both poles. Only the few impacts intersecting this 3D cell are evaluated.
const cells=new Map()
const key=(i,j,k)=>(i*64+j)*64+k
const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t)
function impact(a,b,c,r,depth){
  const e=1.6*r
  const body={a,b,c,r,depth}
  for(let i=Math.floor((a-e)*10);i<=Math.floor((a+e)*10);i++)
    for(let j=Math.floor((b-e)*10);j<=Math.floor((b+e)*10);j++)
      for(let k=Math.floor((c-e)*10);k<=Math.floor((c+e)*10);k++){
        const id=key(i,j,k)
        if(!cells.has(id))cells.set(id,[])
        cells.get(id).push(body)
      }
}
function basin(x,z,r,depth){
  impact(Math.sin(x)*Math.cos(z),Math.sin(z),Math.cos(x)*Math.cos(z),r,depth)
}
// A breached pair of adjoining basins on the near face. The approach
// ends above the level apron, south of the first crater's raised centre.
basin(-.031,-.065,.116,210)
basin(.102,-.137,.072,139)
basin(-.069,-.021,.029,102)
basin(.052,-.063,.022,78)
basin(.029,-.027,.015,61)
basin(-.48,.21,.225,92)
basin(.51,-.44,.158,116)
basin(.68,.43,.21,109)
basin(-.36,-.66,.137,95)
let state=7707
function random(){
  state=(Math.imul(state,1664525)+1013904223)>>>0
  return state/4294967296
}
for(let i=0;i<1250;i++){
  const x=(random()-.5)*Math.PI*2,z=Math.asin(2*random()-1)
  const radius=.008+.106*random()**4
  if(Math.hypot(x,z)<.19+radius)continue
  basin(x,z,radius,Math.min(92,930*radius))
}

export function lunarHeight(a,b,c,field){
  const sites=cells.get(key(Math.floor(a*10),Math.floor(b*10),Math.floor(c*10)))
  const base=field(5.5),ridge=field(16),hills=field(48),grain=field(210)
  let y=155+67*base+38*ridge+18*hills+4*grain
  // Cut a sinuous rille through the near-side ejecta and a chain of spurs
  // farther out. Broad aprons give way to steeper walls at the inner rim.
  const fault=Math.abs(.85*a+.52*b+.069+.022*ridge+.009*hills)
  y-=smooth((.024-fault)/.019)*smooth((c-.65)/.22)*58
  if(sites)for(const site of sites){
    const da=a-site.a,db=b-site.b,dc=c-site.c
    const d2=(da*da+db*db+dc*dc)/(site.r*site.r)
    if(d2>=2.5)continue
    const u=Math.sqrt(d2)*(1+.037*hills+.013*grain)
    const rim=smooth((u-.76)/.22)*smooth((1.39-u)/.41)
    const floor=1-smooth((u-.60)/.36)
    const peak=1-smooth(u/.27)
    y+=site.depth*((.77+.23*hills+.14*grain)*rim-.86*floor+1.09*peak)
  }
  // Interlocking ledges run down the wall around the first landing.
  if(c>.97){
    const ridgeLine=Math.abs(a+.009+.39*b+.0032*grain)
    const shoulder=smooth((.013-ridgeLine)/.007)*smooth((-b-.015)/.015)
    y+=shoulder*(92+44*hills+38*grain)*smooth((c-.97)/.015)
  }
  // Lower, flat landing shelf near the centre of the approach. A smooth
  // minimum avoids steep steps in overlapping basins elsewhere.
  const apron=c>0?1-smooth((a*a+b*b-.00014)/.00043):0
  y=12+.5*(y-12+Math.sqrt((y-12)**2+240))
  return y+(64+grain*.55-y)*apron
}

export function lunarColour(y){
  const mare=smooth((y-54)/130),halo=smooth((y-150)/155)
  return [.066+mare*.207+halo*.268,.076+mare*.198+halo*.251,.112+mare*.186+halo*.214]
}
