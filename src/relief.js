// Periodic materials for the landscape. R stores mineral height, GB its
// derivatives and A stores the thin walls between neighbouring foam cells.
// Generate once per device. No map downloads or allocations in the render loop.
export function minerals(){
 function rand(x,y,s){
   let z=Math.imul(x,12582917)^Math.imul(y,8388617)^Math.imul(s,13527863)
   z=Math.imul(z^(z>>>16),0x45d9f3b)
   return ((Math.imul(z^(z>>>16),0x45d9f3b)>>>0)/4294967296)
 }
 const smooth=x=>x*x*(3-2*x),mix=(a,b,t)=>a+(b-a)*t
 function field(x,y,n,s){
   x*=n;y*=n
   const a=Math.floor(x),b=Math.floor(y),u=smooth(x-a),v=smooth(y-b)
   const m=n-1
   return mix(mix(rand(a&m,b&m,s),rand((a+1)&m,b&m,s),u),
              mix(rand(a&m,(b+1)&m,s),rand((a+1)&m,(b+1)&m,s),u),v)
 }
 function seam(x,y,n){
   const a=Math.floor(x*n),b=Math.floor(y*n)
   let d=9,next=9
   for(let i=a-1;i<=a+1;i++)for(let j=b-1;j<=b+1;j++){
     const u=i-x*n+.08+.84*rand(i&(n-1),j&(n-1),11)
     const v=j-y*n+.08+.84*rand(i&(n-1),j&(n-1),37)
     const r=u*u+v*v
     if(r<d){next=d;d=r}else if(r<next)next=r
   }
   return Math.sqrt(next)-Math.sqrt(d)
 }
 return {rand,field,seam}
}

// A feathered puff with broken edges. Both renderers sample the same mask.
export function dustMask(n){
 const {field}=minerals(),data=new Uint8Array(n*n*4)
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const a=(x+.5)/n,b=(y+.5)/n,i=(x+y*n)*4
  const d=4*((a-.5)**2+(b-.5)**2)
  const billow=.54*field(a,b,4,93)+.29*field(a,b,8,71)+.17*field(a,b,32,13)
  const t=Math.max(0,1-d)
  data[i]=data[i+1]=data[i+2]=255
  data[i+3]=255*Math.min(1,t*t*Math.max(0,billow*2.2-.42))
 }
 return data
}

// The same warped fracture field, with luminous cracks and nearly cold
// crust. Generate lazily only for an Inferno visit.
export function crust(N){
 const {field,seam}=minerals(),data=new Uint8Array(N*N*4)
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){
  const u=x/N,v=y/N
  const a=u+.058*field(u,v,8,2)+.011*field(u,v,32,4)
  const b=v+.047*field(u,v,8,3)+.016*field(u,v,32,5)
  const fine=field(a,b,64,6),inner=field(a,b,8,7)
  const h=Math.max(0,seam(a,b,8)-.032*fine)
  const heat=Math.min(1,.018+.031*fine+Math.exp(-h*(3+16*inner)))
  const i=(x+y*N)*4
  data[i]=255*heat
  data[i+1]=255*heat*heat
  data[i+2]=255*heat**3
  data[i+3]=255
 }
 return data
}

export function reliefMap(device){
 const {rand,field,seam}=minerals()
 const N=512, h=new Float32Array(N*N), rgba=new Uint8Array(N*N*4)
 const mask=N-1, idx=(x,y)=>(x&mask)+N*(y&mask)
 const byte=n=>Math.max(0,Math.min(255,Math.round(n*255)))
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){
   const u=x/N,v=y/N,i=idx(x,y)
   const a=u+.044*field(u,v,8,2)+.007*field(u,v,64,4)
   const b=v+.039*field(u,v,8,3)+.007*field(u,v,64,5)
   const gap=seam(a,b,8)
   let height=.11+.125*Math.min(1,gap*7)-.225*Math.exp(-gap*34)
   for(let o=0;o<6;o++){
     const r=field(a,b,8<<o,11+o)
     height+=(.238-.026*o)*(r-.2)
   }
   rgba[i*4]=byte(height+.09*(rand(x,y,114)-.5))
   // Independent ripple gradients keep the mineral fissures out of the surf.
   h[i]=field(a,b,32,33)*.27+field(u,v,128,55)*.34+field(u,v,256,15)*.11
   rgba[i*4+3]=byte(Math.exp(-seam(a,b,32)*12))
 }
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){
   const i=idx(x,y)*4

   rgba[i+1]=byte(.5+1.65*(h[idx(x-1,y)]-h[idx(x+1,y)]))
   rgba[i+2]=byte(.5+1.65*(h[idx(x,y-1)]-h[idx(x,y+1)]))
 }
 return mipTexture(device,N,rgba,'Cloudbreak · granular relief')
}
export function mipTexture(device,N,rgba,label){
 const tex=device.createTexture({label,size:[N,N],mipLevelCount:1+Math.log2(N),
   format:'rgba8unorm',usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING})
 let data=rgba
 for(let mipLevel=0,n=N;n>=1;n>>=1,mipLevel++){
   device.queue.writeTexture({texture:tex,mipLevel},data,{bytesPerRow:n*4},[n,n])
   if(n===1)break
   const next=new Uint8Array(n*n)
   for(let y=0;y<n;y+=2)for(let x=0;x<n;x+=2)for(let k=0;k<4;k++){
      const i=4*(y*n+x)+k
      next[y*n+x*2+k]=(data[i]+data[i+4]+data[i+4*n]+data[i+4*n+4]+2)>>2
   }
   data=next
 }
 return tex.createView()
}
