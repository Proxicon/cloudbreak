// Disposable excavated bay. Place both machines and the beacon through the
// same command path as the field kit, with a stock allowance for rehearsals.
export function moonLab(g,empty=false){
  const w=g.world(7),p=g.create('Sparrow','#12ff82',0)
  g.connect(p.id)
  const act=(op,data={})=>{
    const seq=g.active.get(p.id).seq+1
    return g.action(p.id,{op,planet:p.planet,seq,seat:p.seat,epoch:g.s.fleet[p.seat]?.epoch,
      cmd:'aegis-test-'+seq,rev:g.s.industry.rev,...data})
  }
  act('resume')
  const at=(x,z,y=w.terrain.height(x,z))=>Object.assign(p,{planet:7,x,z,y,yaw:0})
  const build=(action,target)=>act('aegis',{action,target})
  at(60,52)
  p.stock={iron:180,copper:150,titanium:135}
  act('placeModule',{k:13,x:60,y:Math.round(w.terrain.height(60,48)*20)/20,z:48,r:0})
  const cells=[]
  for(let i=11;i<29;i++)for(let k=2;k<22;k++)for(let j=5;j<11;j++)cells.push([i,j,k,-10000])
  w.append(cells)
  at(80,76,20)
  if(empty)return {p,w,at,act,build}
  build('local')
  const q=w.p.aegis.pairs[0]
  at(80,58)
  build('tower',q.id)
  build('toggle',q.id)
  return {p,w,at,act,build,q}
}
