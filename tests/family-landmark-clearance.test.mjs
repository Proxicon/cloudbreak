import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {lithicForms} from '../src/outcrop-data.js'
import {routes} from './landmark-routes.mjs'

function terrain(){
  const state=firstWorld()
  for(const {id,seed} of routes)if(id)state.planets[id]={...structuredClone(state.planets[0]),id,seed,hydro:undefined}
  return new Game(state)
}

test('continuous hull clearance at all 18 solid recipes, including thin piers and fast descents',()=>{
  const game=terrain(),seen=new Set()
  // Include the distant Home sea stack without scanning thousands of cells.
  const sites=[
    [0,-4406,8790],
    [1,-38,-282],[1,-222,-230],[1,-326,-30],[1,298,-174],[1,346,42],[1,-338,90],[1,-178,-466],
    [2,486,794],[5,-578,-182],
    [6,446,34],[6,438,326],[6,542,330],[6,454,482],[6,-442,-546],[6,826,582],[6,-450,1238],[6,-1322,858]
  ]
  for(const [id,x,z] of sites){
    const w=game.world(id)
    for(const f of w.prospect.formations(x,z,0)){
      const {name,boxes}=lithicForms[f.form]
      if(seen.has(name))continue
      seen.add(name)
      const [u,v,l]=boxes[0]
      const s=Math.sin(f.yaw),c=Math.cos(f.yaw)
      const point=(side,aft,y)=>({
        x:f.x+c*side+s*aft,y,z:f.z-s*side+c*aft,yaw:f.yaw
      })
      const target=point(u*f.scale,l*f.scale,f.y+v*f.scale)
      const high=target.y+f.height+15
      for(const kind of ['ATV','Kudu','Pangolin','Springbok','Kestrel','Sol','Nova','Anchor','Bubble','Alpha','Bravo','Delta']){
        const blocker=(p,from)=>w.prospect.blocksHull(kind,p.x,p.y,p.z,p.yaw,from)
        const start=point(u*f.scale,85,target.y-1.5),end=point(u*f.scale,-85,target.y-1.5)
        assert.ok(blocker(end,start),kind+' tunnelled at '+name)
        assert.ok(blocker(start,end),kind+' reverse tunnelled at '+name)
        assert.ok(blocker({...target,y:target.y-32},{...target,y:high}),kind+' passed through '+name+' vertically')
        assert.equal(blocker({...target,y:high}),false,kind+' above '+name)
      }
    }
  }
  assert.deepEqual(seen,new Set(lithicForms.filter(f=>f.name!=='boulder').map(f=>f.name)))
})

test('a wingtip cannot pivot through the rock with two clear endpoints',()=>{
  const w=new Game(firstWorld()).world(0)
  const {x,z,yaw}=routes[0].arch
  const f=w.prospect.formations(x,z,0)[0]
  const a=x+19*Math.cos(yaw),b=z-19*Math.sin(yaw)
  const start={x:a,y:f.y,z:b,yaw:yaw-Math.PI/2}
  const end=start.yaw+Math.PI
  const hit=(heading,from)=>w.prospect.blocksHull('Kestrel',a,f.y,b,heading,from)
  assert.equal(hit(start.yaw),false)
  assert.equal(hit(end),false)
  assert.equal(hit(end,start),true)
  assert.equal(hit(start.yaw+2*Math.PI,start),false)
})

test('a tractor lowers cargo beside the span and cannot pull a parked ATV through its roof',()=>{
  const g=new Game(firstWorld()),w=g.world(0)
  const p=g.create('Scout','#7799bb',0)
  g.connect(p.id)
  const ship=g.s.fleet[p.id+'-Kestrel'],atv=g.s.fleet[p.id+'-ATV']
  const {x,z,yaw}=routes[0].arch
  const floor=w.floor(x,z)
  const approach={x,z,yaw,y:floor+39}
  Object.assign(p,approach)
  Object.assign(ship,approach,{air:true})
  const act=(op,args={})=>g.action(p.id,{op,seq:g.active.get(p.id).seq+1,seat:p.seat,planet:0,
    epoch:g.s.fleet[p.seat]?.epoch,...args})
  act('board',{target:ship.id})
  act('deploy',{target:atv.id})
  const site=ship.task.site
  assert.ok(Math.hypot(site.x-x,site.z-z)>10)
  assert.equal(w.prospect.blocksHull('ATV',site.x,site.y,site.z,site.yaw,approach),false)
  for(let i=0;i<100&&ship.task;i++)g.step()
  assert.equal(atv.carrier,null)
  assert.equal(atv.lock,undefined)
  Object.assign(atv,{x,z,y:floor,yaw})
  assert.equal(w.prospect.blocksHull('ATV',x,floor,z,yaw),false)
  assert.throws(()=>act('load',{target:atv.id}),/clear of the rock/)
  assert.equal(atv.carrier,null)
  assert.equal(atv.lock,undefined)
  assert.equal(ship.task,undefined)
  assert.equal(p.seat,ship.id)
})

test('a long crew pickup climbs vertically past the bridge before heading for the ATV',()=>{
  const g=new Game(firstWorld()),w=g.world(0)
  const p=g.create('Scout','#7799bb',0)
  g.connect(p.id)
  const ship=g.s.fleet[p.id+'-Kestrel'],atv=g.s.fleet[p.id+'-ATV']
  const {x,z,yaw}=routes[0].arch
  const pos=d=>{
    const a=x+d*Math.sin(yaw),b=z+d*Math.cos(yaw)
    return {x:a,z:b,y:w.floor(a,b),yaw}
  }
  Object.assign(ship,pos(12.5))
  Object.assign(atv,pos(-460),{carrier:null})
  Object.assign(p,pos(-460))
  const act=(op,args={})=>g.action(p.id,{op,seq:g.active.get(p.id).seq+1,seat:p.seat,planet:0,
    epoch:g.s.fleet[p.seat]?.epoch,...args})
  act('board',{target:atv.id})
  act('retrieve')
  assert.equal(atv.lock,ship.id)
  while(ship.task){
    assert.ok(g.s.tick<=210)
    const from={...ship}
    g.step()
    assert.equal(w.prospect.blocksHull('Kestrel',ship.x,ship.y,ship.z,ship.yaw,from),false)
    if(ship.task)assert.equal(p.seat,atv.id)
  }
  assert.equal(atv.lock,undefined)
  assert.equal(atv.carrier,ship.id)
  assert.equal(p.seat,ship.id)
  assert.equal(ship.driver,p.id)
})
