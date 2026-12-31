// Geometry shared by the rendered fortress, solo collision and the headless host.
export type Floor = { minX:number; maxX:number; minZ:number; maxZ:number; y:number; yEnd?:number; axis?:'x'|'z' }
export const upperDeck:Floor={minX:-48,maxX:8.1,minZ:-16.5,maxZ:13,y:7.5}
export const stairs:Floor={minX:-1.25,maxX:4.21,minZ:12.8,maxZ:27,y:7.5,yEnd:0,axis:'z'}
export const bridge:Floor={minX:8,maxX:24,minZ:-11,maxZ:-5,y:7.5,yEnd:10,axis:'x'}
export const tower:Floor={minX:24,maxX:44.1,minZ:-13,maxZ:0,y:10}
const floors=[upperDeck,stairs,bridge,tower]

export function deckFloor(x:number,z:number,feet:number) {
  if(x<=-60||x>=52||z<=-36||z>=56)return -Infinity
  let level=z>20&&x>=-31&&x<=-19?Math.max(3,16-(z-20)*.5):16
  // Walk under the gallery until the stairs bring our feet up to its level.
  for(const f of floors){
    if(x<f.minX||x>f.maxX||z<f.minZ||z>f.maxZ)continue
    const t=f.axis==='x'?(x-f.minX)/(f.maxX-f.minX):(z-f.minZ)/(f.maxZ-f.minZ)
    const h=16+f.y+((f.yEnd??f.y)-f.y)*t
    if(h<=feet+.65)level=Math.max(level,h)
  }
  return level
}

export function rampFit(x:number,y:number,z:number,yaw:number,height:(x:number,z:number)=>number){
  const c=Math.cos(yaw),s=Math.sin(yaw)
  let best=-Infinity,at=0
  for(let d=.5;d<=34;d+=.5){
    let top=-Infinity
    for(let side=-4.8;side<=4.81;side+=1.6)
      top=Math.max(top,height(x+s*d+c*side,z+c*d-s*side))
    const rise=(top-y)/d
    if(rise>.72)return {reach:Math.max(.5,d-.5),incline:Math.min(.72,Math.max(best,-.68))}
    if(rise>best){best=rise;at=d}
    if(d>=18&&best>=-.6)break
  }
  return {reach:best<-.72?34:at,incline:Math.max(-.72,best)}
}
