import * as T from 'three'

// Linear colours shared by the hardware shader and the small reflection
// probe used by the Three renderers. The sky has a world-fixed up vector.
const {smoothstep}=T.MathUtils
export function skyLight(){
  const sky=new T.Color(),ground=new T.Color(),horizon=new T.Color(),key=new T.Color()
  const tint=new T.Color(),zenith=new T.Color(),bounce=new T.Color(),axis=new T.Vector3()
  const data=new Float32Array(16)
  function update(sun:T.DirectionalLight,top:T.Color,rim:T.Color,floor:T.Color,day:number,
    cover:number,cloudTint:number,vacuum:number,open:number,dt:number,reset:boolean){
    const blend=reset?1:1-Math.exp(-6*dt)
    tint.setHex(cloudTint)
    axis.copy(sun.position).normalize()
    const light=.07+day*.93
    // The haze band is broad in bad weather. Preserve the solar colour
    // in direct light, while scattered light tends towards the cloud tint.
    zenith.copy(top).lerp(rim,.22).lerp(tint.multiplyScalar(.6*light),.68*cover)
    zenith.multiplyScalar((1-vacuum)*open)
    sky.lerp(zenith,blend)
    horizon.lerp(zenith.copy(rim).multiplyScalar((1-vacuum)*open),blend)
    key.copy(sun.color)
    const solar=light*(.37+.63*axis.y)*(1-.47*cover)
    bounce.copy(floor).multiply(key).multiplyScalar(solar*open)
    bounce.addScalar(.012+.02*(1-open))
    ground.lerp(bounce,blend)
    sky.toArray(data,0);data[3]=cover
    ground.toArray(data,4);data[7]=open
    horizon.toArray(data,8);data[11]=vacuum
    key.toArray(data,12);data[15]=day
    return data
  }
  return {update,sky,ground,horizon,key,axis,data}
}
