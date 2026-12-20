// Share two-hit creatures and ship protection. Only damage needs persistence.
const distance=(a,b)=>a.planet===b.planet?Math.hypot(a.x-b.x,a.z-b.z):Infinity
const hostile=id=>id>=1&&id<=5
const key=(item,i)=>item.id+':'+i
export function guarded(g,item){
  return hostile(item.planet)&&[0,1,2].some(i=>(g.s.damage?.[key(item,i)]||0)<2)
}
export function patrol(g){
  const pilots=[...g.active.keys()].map(id=>g.s.players[id])
  const fields=Object.values(g.s.fleet).filter(v=>v.shield&&!v.task)
  const old=new Map(g.guards.map(q=>[q.id,q]))
  g.guards=[]
  for(const id of new Set(pilots.map(p=>p.planet))){
    if(!hostile(id))continue
    const w=g.world(id)
    for(const item of g.items(id)){
      const near=pilots.filter(p=>distance(item,p)<230&&Math.abs(p.y-item.y)<190)
      if(!near.length)continue
      const prey=near.filter(p=>!p.seat&&distance(item,p)<84&&!fields.some(v=>distance(v,p)<29&&Math.abs(v.y-p.y)<29))
      for(let i=0;i<3;i++){
        const uid=key(item,i),hits=g.s.damage?.[uid]||0
        if(hits>=2)continue
        const a=i*2.094+g.s.tick*.0115,x=item.x+Math.sin(a)*17,z=item.z+Math.cos(a)*17
        const q=old.get(uid)||{id:uid,planet:id,index:i,x,z,wake:g.s.tick+24}
        const target=prey.sort((a,b)=>distance(a,q)-distance(b,q))[0]
        q.hits=hits;q.alert=!!target
        const goal=target&&g.s.tick>=q.wake?target:{x,z}
        const angle=Math.atan2(goal.x-q.x,goal.z-q.z)
        const ds=Math.min(Math.hypot(goal.x-q.x,goal.z-q.z),target?.46:.24)
        q.yaw=angle;q.x+=Math.sin(angle)*ds;q.z+=Math.cos(angle)*ds
        for(const v of fields){
          const r=distance(q,v)
          if(r<30&&r>.01&&Math.abs(v.y-item.y)<35){
            q.x=v.x+(q.x-v.x)*30/r;q.z=v.z+(q.z-v.z)*30/r
          }
        }
        q.y=Math.max(w.floor(q.x,q.z),w.water(q.x,q.z))+(id===3?1.6:0)
        if(target&&distance(q,target)<2.8&&Math.abs(q.y-target.y)<4&&!(target.stun>g.s.tick)){
          target.stun=g.s.tick+18;q.wake=g.s.tick+65
          g.events.push({...q,id:g.s.nextId++,type:'stun',power:2,tick:g.s.tick})
        }
        g.guards.push(q)
      }
    }
  }
}
export function hitGuard(g,b,radius){
  const targets=g.guards.filter(q=>distance(q,b)**2+(q.y+1.5-b.y)**2<=radius**2&&q.hits<2)
  for(const q of targets){
    g.s.damage??={}
    q.hits=Math.min(2,q.hits+(b.mode==='plasma'?1:2))
    g.s.damage[q.id]=q.hits
    g.events.push({...q,id:g.s.nextId++,type:q.hits===2?'defeat':'hit',power:4,tick:g.s.tick})
    if(b.mode==='plasma')break
  }
  return targets.length>0
}
