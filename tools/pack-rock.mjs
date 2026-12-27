// A single unlit colour and metre position per vertex. Rebuild normals after
// decompression. Each index stays local to its species to allow instancing.
export function pack(name,p,c,ix){
 const n=p.length/3,data=Buffer.alloc(2+n*9+ix.length*2)
 if(!n||n>65535||ix.length%3)throw Error(name)
 data.writeUInt16LE(n)
 for(let i=0;i<n*3;i++){
  if(!Number.isFinite(p[i]+c[i]))throw Error('bad geometry '+name)
  data.writeInt16LE(Math.round(p[i]*2048),2+i*2)
  data[2+6*n+i]=Math.round(255*Math.sqrt(Math.max(0,Math.min(c[i],1))))
 }
 ix.forEach((k,i)=>data.writeUInt16LE(k,2+n*9+i*2))
 return data.toString('base64')
}
