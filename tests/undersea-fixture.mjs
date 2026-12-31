// A cut beneath Ocean World with a short vertical access shaft.
export function undersea(g){
  const w=g.world(6),p=g.create('Diver','#3399ff',0)
  g.connect(p.id)
  const x=96,z=348
  const y=Math.floor((w.terrain.height(x,z)-36)/4)*4
  const at=(dx,dz,dy=0)=>Object.assign(p,{planet:6,x:x+dx,z:z+dz,y:y+dy,yaw:0})
  const act=(op,args={})=>{
    const seq=g.active.get(p.id).seq+1
    g.action(p.id,{op,seq,cmd:'seabed-'+seq,planet:6,seat:p.seat,rev:g.s.industry.rev,...args})
  }
  const rows=[]
  for(let i=-5;i<5;i++)for(let k=-7;k<11;k++){
    if(k<2&&(i< -2||i>1))continue
    const top=k< -4?Math.ceil(w.terrain.height(x+4*i+2,z+4*k+2)/4):y/4+(k<2?2:4)
    for(let j=y/4;j<top;j++)rows.push([x/4+i,j,z/4+k,0])
  }
  w.append(rows)
  at(0,10,1)
  act('resume')
  p.stock={stone:80,iron:30,copper:20,titanium:10,timber:6}
  for(const [k,r] of [[0,0],[2,0],[1,1],[1,3],[6,0]])act('placeModule',{x,y,z,k,r})
  const lock=w.p.modules.find(m=>m.k===6)
  const start=()=>act('aegis',{action:'pump',target:lock.uid})
  return {w,lock,p,x,y,z,at,act,start}
}
