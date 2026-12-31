// Hull coordinates in metres, independent of the armour mesh's X scale.
// The bridge, pivot and pair of emitter lenses all share this frame.
export const stations=[
  {name:'Bow',x:-3.36,z:-40.5,yaw:0},
  {name:'Starboard',x:48.25,z:10,yaw:-Math.PI/2},
  {name:'Stern',x:-3.36,z:60.5,yaw:Math.PI},
  {name:'Port',x:-54.9,z:10,yaw:Math.PI/2}
]
export const isFortress=kind=>kind==='Alpha'||kind==='Bravo'||kind==='Delta'
export const stationEye=13.2
export const lens={spread:2.44,drop:.82,nose:3.54}
export const gallery={halfWidth:62,above:50,below:2,depth:136,reach:80}
export const nextStation=i=>(i+1)%stations.length
export const panLimit=1.11
export const limitPan=a=>Math.max(-panLimit,Math.min(panLimit,a))

// A small detent keeps long bores level. Clamp at the physical travel of
// the cradle so the pilot cannot cut back through the occupied hull.
const level=a=>Math.abs(a)<.04?0:a
export function stationPose(p,heading,station,turn,elevation){
  const mount=stations[station],c=Math.cos(heading),s=Math.sin(heading)
  const pan=level(limitPan(turn)),pitch=level(Math.max(-1.5,Math.min(1.5,elevation)))
  const yaw=heading+mount.yaw+pan
  return {station,pan,pitch,x:p.x+mount.x*c+mount.z*s,y:p.y,z:p.z+mount.z*c-mount.x*s,
    dx:-Math.sin(yaw),dz:-Math.cos(yaw),flat:Math.cos(pitch),dy:Math.sin(pitch),eye:stationEye}
}

// Farthest corner of a sloped cut, including the four metre cell fringe.
export const recheckRadius=pose=>pose.station===undefined?pose.width*1.6+10:
  Math.hypot(gallery.depth,gallery.halfWidth,gallery.above)+10

// Contact strips for the deck edges, bearings, mast and tower. Only use
// them inside excavations. The tracked suspension owns surface slopes.
const clearance=stations.map(({x,z,yaw})=>[x-3.6*Math.sin(yaw),z-3.6*Math.cos(yaw),stationEye-3,stationEye+3])
for(let i=0;i<=12;i++){
  const side=-50.4+i*7.84,aft=-36+i*92/12
  for(const z of [-36,56])clearance.push([side,z,1,18])
  if(i>0&&i<12)for(const x of [-50.4,43.68])clearance.push([x,aft,1,18])
}
clearance.push([-36,-14,18,37],[28,-12,18,38],[-3,10,1,28])
export function fitsGallery(from,before,to,after,solid){
  const c=Math.cos(before),s=Math.sin(before),u=Math.cos(after),v=Math.sin(after)
  for(const [x,z,low,high] of clearance){
    const a=to.x+u*x+v*z,b=to.z+u*z-v*x
    for(const y of [low,high]){
      // Existing saves could have a corner already inside a wall. Let
      // it withdraw, without admitting an untouched point into the rock.
      if(solid(a,to.y+y,b)&&!solid(from.x+c*x+s*z,from.y+y,from.z+c*z-s*x))return false
    }
  }
  return true
}
