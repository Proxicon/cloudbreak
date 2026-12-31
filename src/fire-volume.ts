import * as T from 'three'
import {createFuelField} from '../vendor/fireyjs/combustion.js'
import {fireSlices} from './fire-slices.js'

export type FlamePort = {
  x:number, y:number, z:number, width:number, height:number, gain:number, seed:number
  dx?:number, dz?:number
}

// A single field services all fires, including simultaneous impacts. The three
// time offsets come from the pinned FireyJS generator. Keep a root on its own
// offset when a neighbouring flame goes out or a group is reordered.
const capacity=96
export function createFireVolume(scene:T.Scene, modern=false){
  const fuel=createFuelField({seed:5824,count:26,capacity})
  const batch={texture:fuel.texture,records:new Float32Array(capacity*14),count:0}
  let slices:ReturnType<typeof fireSlices>|undefined
  scene.userData.fireVolume=batch
  return {
    update(ports:readonly FlamePort[],time:number,wind:{x:number,z:number},low:boolean,quiet:boolean){
      const data=batch.records
      const lean=.042/Math.max(1,Math.hypot(wind.x,wind.z)/10)
      const clock=time*(quiet?.66:.94)
      batch.count=0
      for(const port of ports){
        if(batch.count===capacity)break
        if(port.gain<=.001||port.height<=0||port.width<=0)continue
        const gain=Math.min(1,port.gain)
        const key=Math.imul(port.seed|0,2654435761)>>>0
        const phase=(key%4096)*Math.PI/2048
        const i=14*batch.count++
        data[i]=port.x
        data[i+1]=port.y-.018
        data[i+2]=port.z
        data[i+3]=port.width*1.34
        data[i+4]=port.height*(.38+.76*Math.sqrt(gain))
        data[i+5]=gain*(quiet?.65:1)
        data[i+6]=key%fuel.layers
        data[i+7]=phase
        data[i+8]=wind.x*lean+.068*Math.cos(phase+clock*3.2)
        data[i+9]=wind.z*lean+.065*Math.sin(phase+clock*2.6)
        data[i+10]=(clock*13)%(2*Math.PI)
        data[i+11]=low?1:0
        // Keep the base on the ground plane. Ease only the lean when a
        // steep uphill gust would fold the volume inside out.
        data[i+12]=port.dx??0
        data[i+13]=port.dz??0
        const uphill=data[i+8]*data[i+12]+data[i+9]*data[i+13]
        if(uphill>.8){
          data[i+8]*=.8/uphill
          data[i+9]*=.8/uphill
        }
      }
      if(batch.count)fuel.update(clock)
      if(!scene.userData.nativeOcean&&batch.count&&!slices)slices=fireSlices(scene,batch,modern)
      if(slices)slices.draw(scene.userData.nativeOcean?0:batch.count,low)
    },
    dispose(){
      slices?.dispose()
      if(scene.userData.fireVolume===batch)delete scene.userData.fireVolume
      fuel.dispose()
    }
  }
}
