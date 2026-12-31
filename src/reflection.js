import * as T from 'three'
const {smoothstep}=T.MathUtils

// Approximate the broad reflection lobes directly, so an animated sky
// doesn't require six scene renders or regenerating a full-size PMREM.
// Each smaller cube level integrates across a wider strip of horizon.
function reflectionCube(){
  const faces=[]
  function level(size,blur){
    return Array.from({length:6},(_,face)=>{
      const canvas=document.createElement('canvas')
      canvas.width=canvas.height=size
      const ctx=canvas.getContext('2d',{willReadFrequently:true})
      const pixels=ctx.createImageData(size,size)
      const directions=new Float32Array(size*size*3)
      const d=new T.Vector3()
      for(let y=0,i=0;y<size;y++)for(let x=0;x<size;x++,i+=3){
        const u=(2*x+1)/size-1,v=(2*y+1)/size-1
        const rays=[[1,-v,-u],[-1,-v,u],[u,1,v],[u,-1,-v],[u,-v,1],[-u,-v,-1]]
        d.fromArray(rays[face]).normalize().toArray(directions,i)
      }
      faces.push({ctx,pixels,directions,blur})
      return canvas
    })
  }
  const cube=new T.CubeTexture()
  cube.name='Local sky and surface'
  cube.generateMipmaps=false
  // Three's uncompressed CubeTexture stores the base level separately.
  // The last 1x1 level completes the texture beyond the diffuse lobe.
  if(typeof document!=='undefined'&&typeof HTMLCanvasElement!=='undefined'){
    cube.images=level(16,0)
    const levels=[8,4,2,1].map((size,i)=>{
      const images=level(size,[.08,.29,1,1][i])
      return {width:16>>i,height:16>>i,images,image:images}
    })
    Object.assign(cube,{isPMREMTexture:true,mipmaps:levels})
  }
  const prior=new Float32Array(19).fill(-1)
  const shade=new T.Color()
  /** @param {ReturnType<import('./sky-light').skyLight>} field */
  function paint({sky,ground,horizon,key,axis,data}){
    let change=0
    for(let i=0;i<16;i++)change+=Math.abs(prior[i]-data[i])
    if(change<.04&&Math.abs(axis.x-prior[16])+Math.abs(axis.y-prior[17])+Math.abs(axis.z-prior[18])<.025)return
    prior.set(data);axis.toArray(prior,16)
    const energy=data[15]*data[7]*(1-.82*data[3])*.38
    for(const {ctx,pixels,directions:d,blur} of faces){
      const spread=blur*blur,band=.075+spread*.86
      for(let i=0,k=0;i<d.length;i+=3,k+=4){
        const y=d[i+1],dot=Math.max(0,d[i]*axis.x+y*axis.y+d[i+2]*axis.z)
        shade.copy(horizon).lerp(sky,spread+(1-spread)*smoothstep(y,0,.74))
        shade.lerp(ground,1-smoothstep(y,-band,band))
        const halo=energy*(1-.94*blur)*Math.pow(dot,28-24*blur)
        shade.r+=key.r*halo;shade.g+=key.g*halo;shade.b+=key.b*halo
        pixels.data[k]=255*shade.r;pixels.data[k+1]=255*shade.g;pixels.data[k+2]=255*shade.b;pixels.data[k+3]=255
      }
      ctx.putImageData(pixels,0,0)
    }
    cube.needsUpdate=true
  }
  return {cube,paint}
}
export const fleetReflection=reflectionCube()
