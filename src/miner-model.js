import {Au,Ti,carbon,ice,joint,nickel,loft,line,ring,panel,oval,batch,layer,sides} from './forge.ts'

// Industrial conversion of the pressure hull. Keep the cargo tunnel, seats,
// lift fans, skid contacts and folding ramp. The four projector pivots stay
// in hull space through banking and barrel rolls.
export const mounts=[[-8.4,5.85,-12.7],[8.4,5.85,-12.7],[-11,3.2,-10.6],[11,3.2,-10.6]]
function build(hull){
  const rack=layer(hull,'Miner • twin ore gondolas')
  const fine=layer(rack,'Radiators and seals')
  for(const s of sides){
    const x=s*8.4
    // Tapered cheek armour and the ventral ore hoppers.
    loft(rack,carbon,[[-12,5.6,.85,.94,x],[-9.7,4.6,2.1,2.25,x],[-6,4.15,2.46,2.8,x],
      [1.2,4.1,2.8,3,x],[5.7,4.2,2.41,2.42,x],[8,4.8,1.64,1.21,x]],.56)
    loft(rack,Ti,[[-11.42,6,.9,.75,x],[-8.5,6.17,2.24,1.32,x],[-4,6.41,2.61,1.7,x],
      [1.7,6.5,2.7,1.88,x],[5,6.3,2.3,1.63,x],[7.5,5.48,1.65,.85,x]],.61)
    loft(rack,nickel,[[-9,3,.92,.9,s*10.8],[-6.8,3.1,1.5,1.7,s*10.8],[-2,3,1.84,1.97,s*10.8],[4,3.2,1.24,1.32,s*10.8]],.6)
    panel(rack,carbon,x,7.96,-.4,3.07,.78,7,.32)
    // Sealed rear ore doors, mirrored release dogs and a recessed status
    // strip stay legible from the flight camera when the doors are closed.
    panel(rack,nickel,x,4.82,8.04,2.74,1.92,.22,.1)
    panel(rack,joint,x,4.8,8.18,2.42,1.41,.16,.08)
    for(const side of sides){
      panel(rack,Au,x+side*1.2,4.8,8.29,.18,1.78,.16,.05)
      panel(fine,Ti,x+side*1.02,4.79,8.29,.24,.38,.19,.04)
    }
    for(let i=0;i<3;i++){
      panel(rack,Ti,x,4.32+i*.45,8.32,1.71,.23,.12,.04)
      line(rack,i===2?0xffc971:ice,[[x-.69,4.32+i*.45,8.41],[x+.69,4.32+i*.45,8.41]],.058,true,false)
    }
    for(let i=0;i<9;i++){
      panel(fine,i===0||i===8?Au:nickel,x,8.33,-3.2+i*.71,2.74,.23,.46,.08).rotation.x=.29
      panel(fine,ice,x+s*2.78,4,-3+i*.69,.13,.17,.39,0)
    }
    for(const dz of [-5.5,2.6]){
      line(rack,Au,[[s*5.8,3.8,dz],[s*6,7,dz],[x,8.23,dz],[s*10.8,7,dz],[s*11.1,4,dz]],.21)
      line(fine,nickel,[[s*7,2.4,dz],[s*7.4,1.19,dz],[s*10,.99,dz],[s*11.6,1.77,dz]],.18)
    }
    line(rack,nickel,[[s*3.7,5.6,-5],[s*5,6.2,-4],[x,6,-3]],.72)
    line(fine,Au,[[s*3.4,6.5,-5],[s*5.2,6.97,-3],[x,6.58,-3]],.14)
    // Fracture cannons share the Kestrel's simulated muzzle coordinates.
    loft(rack,carbon,[[-3.17,2.18,.72,.72,s*15.06],[-2,2.18,1,1,s*15.06],
      [.8,2.4,1.18,1.15,s*15.06],[3.7,3,.94,.9,s*15.06]],.83)
    for(let n=0;n<4;n++)ring(rack,n?Au:0xffbd62,s*15.06,2.18,-3.18+n*.6,.69+n*.095,1,!n)
    oval(rack,0xffc775,s*15.06,2.18,-3.18,.42,.42,.11,true)
  }
  for(const [x,y,z] of mounts){
    loft(rack,joint,[[z,y,.76,.76,x],[z+1,y,1,1,x],[z+3,y,1.11,1.2,x]],.93)
    for(let i=0;i<3;i++)ring(rack,i?Ti:ice,x,y,z+i*.46,.74+.073*i,1,!i)
    oval(rack,ice,x,y,z,.54,.54,.21,true)
  }
  batch(fine);batch(rack)
  return {rack,fine}
}
const kits=new WeakMap()
export function fitMiner(hull,active,d){
  let kit=kits.get(hull)
  if(!kit&&active){kit=build(hull);kits.set(hull,kit)}
  if(!kit)return
  kit.rack.visible=!!active&&d<(kit.rack.visible?780:710)
  kit.fine.visible=d<(kit.fine.visible?155:128)
}
