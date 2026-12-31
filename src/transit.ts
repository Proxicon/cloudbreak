// Coordinates are relative to the carrier keel. All three bays open into
// the transverse gallery at z=320, even when the ship changes planet.
export const stops=[
  {name:'Fortress',x:-300,z:382},
  {name:'West bay',x:-285,z:190},
  {name:'Kestrels',x:0,z:194},
  {name:'Bridge lift',x:116,z:241},
  {name:'East bay',x:300,z:252},
  {name:'East apron',x:300,z:390}
]
export function bayFloor(x:number,z:number){
  if(Math.abs(x)>3||z< -4.7||z>10.4)return -Infinity
  return z<=5?.78:Math.max(0,.80-(z-5)*.135)
}
