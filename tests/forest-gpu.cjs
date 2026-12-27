// The HUD and submitted instance counts can advance even if WebGPU rejects
// every render pass. Surface the first device error to the pageerror checks.
module.exports=function watchForestGpu(){
  if(!globalThis.GPUAdapter)return
  const request=GPUAdapter.prototype.requestDevice
  GPUAdapter.prototype.requestDevice=async function(...args){
    const device=await request.apply(this,args)
    device.addEventListener('uncapturederror',event=>{
      throw new Error('WebGPU: '+event.error.message)
    },{once:true})
    return device
  }
}
