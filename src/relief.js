// Periodic materials for the landscape. R stores mineral height, GB its
// derivatives and A stores the thin walls between neighbouring foam cells.
// Generate once per device. No map downloads or allocations in the render loop.
export function reliefMap(device){
 const N=512, h=new Float32Array(N*N), rgba=new Uint8Array(N*N*4)
 const mask=N-1, idx=(x,y)=>(x&mask)+N*(y&mask)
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
