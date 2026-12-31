// Interactive requests use the same parts and finish synchronously. A
// landing can instead advance a single hidden model over multiple frames.
export function completeAssembly<T>(parts:Generator<void,T>){
  let next=parts.next()
  while(!next.done)next=parts.next()
  return next.value
}

export function vehicleAssembly<V extends {id:string},T>(build:(v:V)=>Generator<void,T>){
  let active:{id:string,parts:Generator<void,T>}|undefined
  return {
    request(v:V){
      if(active?.id!==v.id)return completeAssembly(build(v))
      const {parts}=active
      active=undefined
      return completeAssembly(parts)
    },
    advance(v:V,deadline:number){
      if(active?.id!==v.id)active={id:v.id,parts:build(v)}
      do{
        const next=active.parts.next()
        if(next.done){
          active=undefined
          return next.value
        }
      }while(performance.now()<deadline)
    },
    cancel(){active=undefined}
  }
}
