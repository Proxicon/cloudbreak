import * as T from 'three'
import {fitMiner,mounts} from './miner-model.js'
import {orbitalArt} from './asteroid-art.js'
import {scanFields,pieces,aimOre,beamRange,emitter,surveyRange} from './space-mining.js'
import {distance,nearby,asteroidHit,present} from './asteroids.js'
import {miningModifiers} from './shipyard.ts'
import {items,MAX_STACK} from './industry.ts'
import {sound} from './audio.ts'
import {radii,canonical} from './globe.ts'

const V=T.Vector3
const oreColor=item=>item==='ironOre'?0xfb8157:items[item].color
const label=m=>m>=1000?(m/1000).toFixed(1)+' km':Math.round(m)+' m'
const marker=(c,f,at,px,py,r,k,i,placed)=>{
  const x=f.x-at.x,z=f.z-at.z,s=Math.min(k,r/(Math.hypot(x,z)||1))
  const a=px+x*s,b=py+z*s
  let left=a,top=b
  const gap=px===180?33:16
  for(let j=0;j<12&&placed.some(q=>Math.hypot(q.left-left,q.top-top)<gap);j++){
    const angle=Math.atan2(z,x)+j*Math.PI/4
    left=Math.min(px*2-gap,Math.max(gap,a+gap*1.55*Math.cos(angle)))
    top=Math.min(py*2-gap,Math.max(gap,b+gap*1.55*Math.sin(angle)))
  }
  placed.push({left,top})
  c.fillStyle=i?'#ffc285':'#8cffff';c.strokeStyle='#051729';c.lineWidth=3
  const text=String.fromCharCode(65+i)
  if(a!==left||b!==top){
    c.save();c.beginPath();c.moveTo(a,b);c.lineTo(left,top)
    c.lineWidth=1;c.strokeStyle=c.fillStyle;c.stroke();c.restore()
  }
  c.strokeText(text,left,top);c.fillText(text,left,top)
}
function navigation(camera){
  const node=document.createElement('div'),summary=document.createElement('div'),status=document.createElement('div')
  const pilots=document.getElementById('hud'),family=!!document.getElementById('crew')
  node.id='orbital-survey'
  node.style.cssText='position:absolute;top:42%;right:24px;max-width:228px;padding:9px 12px;border-left:2px solid #72d6ce;background:linear-gradient(90deg,#061823eb,#0818299c);font:600 12px/1.55 system-ui;font-variant-numeric:tabular-nums;color:#e6f4f7;pointer-events:none;white-space:pre-line;text-shadow:0 1px 3px #000;z-index:3'
  summary.style.color='#89ebe3';node.hidden=true;node.append(summary,status)
  ;(pilots||document.body).append(node)
  const fins=Array.from({length:3},()=>{
    const el=document.createElement('div')
    el.hidden=true
    el.style.cssText='position:absolute;z-index:2;pointer-events:none;font:600 12px system-ui;color:#ffdfad;text-shadow:0 1px 3px #00101b,0 0 5px #00101b;transform:translate(-50%,-50%);white-space:nowrap'
    ;(pilots||document.body).append(el);return el
  })
  let previous,cache='',active=false
  node.style.top=family?'max(43%, 290px)':'max(44%, 320px)'
  function reset(){
    node.hidden=true;active=false;previous=undefined
    for(const el of fins)el.hidden=true
  }
  return {reset,scan(){
    active=true
    sound.play('starsonar','interface',.68)
  },draw({planet,belt,at,ship,ships,hand,gear,hold,auto,cutting,pulls,local}){
    if(planet===7||planet===0&&at.y>44000||!ship&&(!hand||at.y<22000)){reset();return}
    const mods=miningModifiers(gear),reach=mods.scan
    const contacts=active?scanFields(planet,at).filter(f=>f.range<=48000*reach).slice(0,3):[]
    node.hidden=!active&&at.y<15000
    if(node.hidden)return
    const map=document.getElementById(family?'radar':'minimap')
    const route=contacts.map((f,i)=>String.fromCharCode(65+i)+'   '+label(f.range)+'  '+(f.y>at.y?'↑':'↓')+' '+label(Math.abs(f.y-at.y))).join('\n')
    if(summary.textContent!==route)summary.textContent=route
    if(map&&contacts.length&&at.y>=1500&&(!family||previous!==belt)){
      const c=map.getContext('2d')
      c.save();c.font='bold '+(family?25:13)+'px system-ui';c.textAlign='center'
      c.textBaseline='middle'
      if(family){
        const placed=[{left:180,top:180}]
        contacts.forEach((f,i)=>marker(c,f,at,180,180,145,7/52,i,placed))
      }
      else{
        const r=radii[planet],half=r*Math.PI
        const placed=[{left:80+80*at.x/half,top:74+100*at.z/half}]
        contacts.forEach((f,i)=>{
          const xy=canonical(f.x,f.z,r)
          marker(c,{x:xy.x,z:xy.z*1.25},{x:0,z:0},80,74,89,80/half,i,placed)
        })
      }
      c.restore()
    }
    previous=belt
    const v=new V(),forward=camera.getWorldDirection(new V())
    for(const [i,el] of fins.entries()){
      const f=contacts[i]
      el.hidden=!f||f.range<380
      if(el.hidden)continue
      v.copy(f).project(camera)
      const behind=new V().subVectors(f,camera.position).dot(forward)<0
      if(behind){v.x*=-1;v.y*=-1}
      const scale=Math.max(Math.abs(v.x)/.78,Math.abs(v.y)/.74,behind?.00001:1)
      el.style.left=50+50*v.x/scale+'%';el.style.top=50-50*v.y/scale+'%'
      el.textContent='◇ '+String.fromCharCode(65+i)+'  '+label(f.range)
      el.style.color=i?'#ffd497':'#91fff6'
    }
    let line=active?'U   Rescan fields':'U   Scan asteroid fields'
    if(at.y>22000&&belt){
      const to=camera.position.clone().addScaledVector(forward,3000)
      const hit=asteroidHit(planet,camera.position,to,0,belt)
      const q=aimOre(planet,belt,camera.position,to,surveyRange,hand)
      const b=hit?.rock,ore=q?.item||b?.item
      if(ore){
        const what=q?{fragment:'Fragment',vein:'Vein',rare:'Cavern'}[q.kind]:b.size==='giant'?'Giant asteroid':'Rock'
        const d=q?distance(q,emitter(at,hand)):Math.max(0,distance(b,at)-b.r)
        const range=beamRange(hand,ships.some(s=>s.local&&s.miner),mods)
        line=what+'   '+label(d)+'\n'+items[ore].name
        if(q&&ship&&(hold?.[ore]||0)+q.amount>MAX_STACK)line+=' · Hold full'
        else if(q&&d>range+q.r)line+=' · Move within '+label(range)
        else if(ship)line+=q?' · 4  Extract':' · 1  Fracture'
        else if(q)line+=' · 4  Cut'
        else if(hand)line+=cutting?' · Hold to drill':' · 4  Drill'
      }else if(cutting)line=hand?'Aim at rock or cavern crystals':auto?'Click to stop':'Click exposed ore to extract'
      const activePulls=pulls.filter(p=>p.owner===local)
      if(auto)line+='\nAuto collection · '+activePulls.length+'/4 beams'
      else if(activePulls.length){
        const p=activePulls[0]
        const progress=Math.min(100,Math.floor((belt.time-p.start)*100/p.seconds))
        line+='\n'+(p.target.kind==='bore'?'Drilling':'Extracting')+'   '+progress+'%'
      }
      if(ship){
        const total=Object.values(hold||{}).reduce((a,b)=>a+b,0)
        line+='\nHold   '+total+(total===1?' unit':' units')
      }
    }
    if(cache!==line){cache=line;status.textContent=line}
  }}
}
export function orbitView(scene,camera){
  const art=orbitalArt(scene),nav=navigation(camera)
  let last=new Map(),engines=new Map(),warmed=false
  const splits=new Map()
  function reset(){
    nav.reset();art.reset();last.clear();engines.clear();splits.clear()
  }
  function strike(at,heavy){
    art.hit(at,performance.now(),heavy)
    sound.play('starcrack','combat',.9,heavy?.83:1,at,1100)
  }
  function draw(info){
    const {planet,belt,at,ships,pulls,reduced,resolve}=info
    const now=performance.now(),next=new Map()
    if(!warmed&&(info.ship||at.y>22000)){
      warmed=true
      sound.warm('starburn starignite starbrake starcannon startractor starengine starlock starrelease starcrack starsplit starboots starsonar'.split(' '))
    }
    for(const v of ships){
      const d=distance(v.pos,at)
      if(v.hull)fitMiner(v.hull,v.miner,d)
      if(!v.local&&d>1800)continue
      const p=v.local?undefined:v.pos
      const boost=v.orbit||0,was=engines.get(v.id)||0
      if(boost>.09&&was<=.09)sound.play('starignite','vehicles',.82,1,p,1800)
      if(boost<.64&&was>=.64)sound.play('starbrake','vehicles',.58,1,p,1450)
      if(boost>.001)sound.bed('starburn','vehicles',.89*boost,.8+.27*boost,p,1900,true,'burn'+v.id)
      if(v.miner&&v.running)sound.bed('starengine','vehicles',.53,.91+.2*boost,p,900,true,'miner'+v.id)
      next.set(v.id,boost)
    }
    engines=next
    nav.draw(info)
    if(!belt||at.y<15500){if(last.size)last.clear();art.reset();return}
    art.begin()
    for(const [id,start] of splits)if(belt.time-start>4)splits.delete(id)
    for(const b of nearby(planet,at,11000,belt,true)){
      const m=belt.sites[b.id]
      if(!present(b,belt)){
        const age=belt.time-m.split
        if(age>=0&&age<3.3&&distance(at,b)<2400){
          art.split(b,age,reduced)
          if(age<.55&&splits.get(b.id)!==m.split){
            sound.play('starsplit','combat',.93,b.size==='giant'?.86:1.16,b,1700)
            splits.set(b.id,m.split)
          }
        }
        continue
      }
      art.body(b,distance(at,b),m,oreColor(b.item))
    }
    const pending=new Map()
    for(const pull of pulls){
      const from=resolve(pull.source)
      if(!from||distance(at,from)>1500)continue
      const ship=ships.find(s=>s.id===pull.source)
      const a=pull.origin?new V().copy(pull.origin):ship?.hull?ship.hull.localToWorld(new V(...(ship.miner?mounts[pull.slot]:[0,4,-16.5]))):
        new V().copy(from).add(new V(0,1.25,0))
      const p=pull.target
      const t=Math.max(0,Math.min(1,(belt.time-pull.start)/pull.seconds))
      const b=new V().copy(p.kind==='vein'?art.anchor(p.host)??p:p)
      if(p.kind==='fragment')b.lerp(a,t*t)
      art.beam(a,b,ship?.16:.035,now*.00165)
      const k=pull.owner+'/'+pull.seq
      if(!last.has(k))sound.play('starlock','combat',.42,1,a,320)
      sound.bed('startractor','combat',ship?.35:.48,1+pull.slot*.065,a,370,true,'ore'+k)
      pending.set(k,{at:a,id:p.id,point:b})
    }
    for(const [k,prev] of last)if(!pending.has(k))sound.play('starrelease','combat',.47,1,prev.at,300)
    last=pending
    for(const p of pieces(planet,at,1300,belt)){
      if(p.kind==='vein')continue
      const moving=[...pending.values()].find(o=>o.id===p.id)
      const c=oreColor(p.item)
      if(p.kind==='fragment')art.fragment(moving?.point??p,p.r,belt.time,c,p.n)
      else art.gem(p,p.r,c)
    }
    art.end(now,reduced)
  }
  return {scan:nav.scan,draw,strike,reset}
}
