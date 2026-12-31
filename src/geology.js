// Sparse, versioned geology. Positions in this file are metres, independent of mesh LOD.
// No renderer imports: the checkpoint reader also validates this data before startup.
export const generation = 1
export const freshGeology = () => ({
  version:generation, preserved:[], sites:[], revision:0, wear:{}, shower:0, dry:0, spent:0, last:-1, vacant:false
})
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max
const grid=(v)=>integer(v,-300000,300000)&&v%4===0
export function validGeology(g){
  if(!g||g.version!==generation||!integer(g.revision,0,8192)||!integer(g.spent,0,2048)||
     !integer(g.shower,0,2048)||!integer(g.dry,0,3)||
     !integer(g.last,-1,Number.MAX_SAFE_INTEGER)||typeof g.vacant!=='boolean'||
     !Array.isArray(g.sites)||g.sites.length>24||!g.sites.every(p=>Array.isArray(p)&&p.length===2&&p.every(grid))||
     !Array.isArray(g.preserved)||g.preserved.length>150000||!g.preserved.every(k=>integer(k,-20000000,20000000))||
     !g.wear||typeof g.wear!=='object'||Array.isArray(g.wear))return false
  const entries=Object.entries(g.wear)
  return entries.length<=2*g.revision&&entries.reduce((sum,[,v])=>sum+v,0)===0&&entries.every(([k,v])=>/^-?\d{1,6},-?\d{1,6}$/.test(k)&&
    k.split(',').every(n=>grid(Number(n)))&&integer(v,-1536,1536))
}
export const regionKey=(a,b)=>a*8192+b
// Preserve the original substrate below previously occupied sites. A tile key
// is cheaper than serialising 1024 unedited heights as new player excavations.
export function upgradeGround(record,actors=[]){
  if(record.geology)return record.geology
  const g=freshGeology(),fixed=new Set()
  function keep(x,z,r=22){
    if(!Number.isFinite(x)||!Number.isFinite(z)||!(r>=0&&r<4096))return
    for(let a=Math.floor((x-r)/128);a<=Math.floor((x+r)/128);a++)
      for(let b=Math.floor((z-r)/128);b<=Math.floor((z+r)/128);b++)fixed.add(regionKey(a,b))
  }
  for(const key of Object.keys(record.edits??{})){
    const [a,b]=key.split(',').map(Number)
    keep(a*128+64,b*128+64,76)
  }
  for(const e of record.changes??[])keep(e.x,e.z,e.radius+16)
  for(const [i,,k] of record.caves??[])keep(i*4,k*4,12)
  for(const [i,,k] of record.ramps??[])keep(i*4,k*4,16)
  for(const [x,z] of record.fluids?.water??[])keep(x,z,8)
  for(const [x,z] of record.fluids?.lava??[])keep(x,z,10)
  for(const k of record.cleared??[]){
    const [x,z]=k.split(',').map(Number)
    keep(x*4,z*4,8)
  }
  for(const p of [...record.buildings??[],...record.modules??[],...actors]){
    const q=p?.position??p
    keep(q?.x??q?.[0],q?.z??q?.[2],p?.kind||p?.position?80:36)
  }
  const wet=record.flood?.cells??[]
  for(let i=0;i<wet.length;i+=2)keep((wet[i]%8192-4096)*4,((wet[i]>>13)-4096)*4,8)
  for(const mark of record.prospect?.ore??[])keep(mark.i*64+32,mark.k*64+32,60)
  for(const tree of record.prospect?.trees??[])keep(tree.x,tree.z,8)
  g.preserved=Array.from(fixed).sort((a,b)=>a-b)
  return record.geology=g
}
export function retainWeight(fixed,x,z){
  if(!fixed.size)return 1
  const a=Math.floor(x/128),b=Math.floor(z/128)
  if(fixed.has(regionKey(a,b)))return 0
  let dist=32
  const u=x-a*128,v=z-b*128
  for(let i=u<32?-1:0;i<=(u>96?1:0);i++)for(let j=v<32?-1:0;j<=(v>96?1:0);j++){
    if(!(i||j)||!fixed.has(regionKey(a+i,b+j)))continue
    dist=Math.min(dist,Math.max(i<0?u:i?128-u:0,j<0?v:j?128-v:0))
  }
  const t=dist/32
  return t*t*(3-2*t)
}
export function validDrift(e){
  return grid(e.x)&&grid(e.z)&&integer(e.volume*64,1,256)&&e.radius===12&&e.depth===0&&Array.isArray(e.drift)&&e.drift.length===4&&
   grid(e.drift[0])&&grid(e.drift[1])&&Math.hypot(e.drift[0]-e.x,e.drift[1]-e.z)<6&&(e.x!==e.drift[0]||e.z!==e.drift[1])&&
   e.drift.slice(2).every(n=>Number.isFinite(n)&&Math.abs(n)<4096)
}
