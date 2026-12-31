// Each front has the same key and centre for every observer (modulo longitude).
// Only the view's distance budget may depend on the pilot, never the track.
const tau=Math.PI*2
export function rise(x){
 const t=Math.max(0,Math.min(1,x))
 return t*t*(3-2*t)
}

export function dustDevils(near,time,wind=1){
 const list=[]
 if(wind<=0)return list
 for(const cell of near){
  if(cell.rate<=.44||cell.d>cell.r+1800)continue
  let seed=0
  for(let i=0;i<cell.key.length;i++)seed=(Math.imul(seed,31)+cell.key.charCodeAt(i))|0
  const phase=(seed*.61803398875%1)*tau
  // Place the core on the dusty flank. Its slow meander is independent of
  // the much faster rotation of individual grains.
  const offset=cell.r*(.59+.024*Math.sin(time*.052+phase))
  const bearing=phase+.019*Math.sin(time*.074-phase)
  const strength=rise((cell.rate-.44)/.47)*rise(wind/.65)
  const radius=(6+1.6*Math.cos(phase*3))*(.74+.26*strength)
  list.push({key:cell.key,x:cell.x+Math.cos(bearing)*offset/cell.scale,
   z:cell.z+Math.sin(bearing)*offset,radius,height:radius*(9+2*Math.sin(phase))*(.6+.4*strength),
   phase,strength})
 }
 return list
}

// A height slice bends away from the foot as it rises. All the visible
// layers use this same centre, including the short flights of coarse grit.
export function dustAxis(d,time,u,out){
 const bend=d.radius*u,angle=d.phase+time*.42-4*u
 out.x=d.x+bend*(1.35*Math.cos(d.phase)+.86*Math.cos(angle))
 out.z=d.z+bend*(1.35*Math.sin(d.phase)+.86*Math.sin(angle))
 return out
}
