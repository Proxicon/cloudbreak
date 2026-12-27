import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three'
import {localDrive} from '../src/crew-drive.js'
import {motionClock,recordPose,samplePose,viewAngles} from '../src/crew-motion.js'
import {fleetCamera,tractorPose} from '../src/crew-camera.js'

const drive={move:1,strafe:0,lift:0,yaw:0,pitch:0,boost:false}
test('local controls keep the interpolated body, seat and camera moving every display frame',()=>{
  for(const [kind,speed] of [['Pilot',5],['Bubble',13],['Anchor',21],['Kestrel',64],['Kestrel',185],['Kudu',25],['Sol',10]]){
    const clock=motionClock(),driver=localDrive(),moving=new Map()
    let f,p,v,last
    for(let i=0;i<180;i++){
      const now=i*1000/60
      if(i%3===0){
        const tick=i/3
        // Follow regular 20 Hz delivery with pairs and two missed samples.
        if(i<90||i%12<=3){
          f={tick,planet:0,applied:{tick,seq:tick-1},cutters:[]}
          const body={x:0,y:20,z:-speed*tick*.05,yaw:0,pitch:0}
          v=kind==='Pilot'?null:{...body,id:2,kind,driver:1,epoch:1,air:true,cruise:speed===185,velocity:speed,side:0}
          p={...body,id:1,planet:0,seat:v?.id}
          driver.observe(f,p,v)
          moving.set(1,recordPose(moving.get(1),p,v,tick))
          if(v)moving.set(2,recordPose(moving.get(2),v,null,tick))
          clock.observe(tick,now)
        }
        driver.input(tick,v?.cruise?{...drive,move:0}:drive,now)
      }
      const time=clock.time(now)
      for(const m of moving.values())samplePose(m,time,1/60)
      driver.draw(now,1/60,f,p,v,moving,()=>true,()=>({}))
      const current=moving.get(1).pos.z
      if(v)assert.equal(moving.get(2).pos.z,current)
      if(i>24)assert.ok(Math.abs((last-current)*60/speed-1)<.01,kind+' uneven at frame '+i)
      last=current
    }
  }
})

test('keyboard turns interpolate between controls, pointer and seat changes snap immediately',()=>{
  const angles=viewAngles()
  angles.set(0,0,0,false)
  angles.set(.09,-.06,100,true)
  angles.set(.09,-.06,108,true)
  assert.deepEqual(angles.sample(125),{yaw:.045,pitch:-.03})
  assert.deepEqual(angles.sample(150),{yaw:.09,pitch:-.06})
  angles.set(.18,0,150,true)
  angles.set(2,1,151,false)
  assert.deepEqual(angles.sample(151),{yaw:2,pitch:1})
})

test('beam endpoints, full-size cargo and outside view agree on all three manoeuvres',()=>{
  for(const kind of ['deploy','retrieve','load'])for(const aspect of [9/16,16/9]){
    const camera=new PerspectiveCamera(56,aspect,.16,400000),cinema=fleetCamera()
    const task={kind,cargo:2,start:500,duration:80,from:{x:60,y:40,z:0},to:{x:0,y:36,z:0,yaw:0},
      site:{x:kind==='deploy'?45:0,y:kind==='retrieve'?-60:0,z:0}}
    const ship={id:1,task},cargo={id:2,lock:1},fleet=[ship,cargo]
    const crew=kind==='retrieve'?cargo:ship
    const me={planet:0,seat:crew.id,x:1,y:2,z:3}
    const oldEye=new Vector3(1,4,3),newEye=new Vector3(4,5,6)
    function draw(ms){
      camera.position.copy(ms>=4000?newEye:oldEye)
      camera.lookAt(0,0,-200)
      const shot=cinema.draw(camera,fleet,me,me.seat===1?ship:cargo,new Map(),500+ms/50,ms,()=>{})
      camera.updateMatrixWorld()
      return shot
    }
    assert.equal(draw(0).kind,kind)
    assert.deepEqual(camera.position,oldEye)
    assert.equal(draw(1000).weight,1)
    const eye=camera.position.clone(),top=new Vector3().copy(task.to),site=new Vector3().copy(task.site)
    const gate=kind==='retrieve'?.62:.27
    for(const t of [0,.5,1]){
      const sample=tractorPose(task,top,500+80*(gate+t*(1-gate)))
      if(t===.5){
        assert.equal(sample.scale,1)
        assert.equal(sample.strength,1)
        assert.ok(sample.pos.distanceTo(site.clone().lerp(top,.5))<1e-6)
      }else assert.ok(sample.pos.distanceTo((kind==='deploy')===(t===1)?site:top)<1e-6)
      const projected=sample.pos.project(camera)
      assert.ok(Math.abs(projected.x)<1&&Math.abs(projected.y)<1&&projected.z<1,kind+' out of frame')
    }
    delete ship.task;delete cargo.lock
    me.seat=kind==='deploy'?2:1
    assert.equal(draw(4000).phase,'return')
    assert.deepEqual(camera.position,eye)
    for(let i=1;i<5;i++)draw(4000+72*i)
    assert.equal(draw(4360).weight,.5)
    assert.ok(draw(5200).weight>0,'a slow first frame swallowed the whole return')
    for(let i=1;i<4;i++)draw(5200+72*i)
    assert.equal(draw(5500),undefined)
    assert.deepEqual(camera.position,newEye)
  }
})

test('remote recalls never capture the view and walking away releases it once',()=>{
  const cinema=fleetCamera(),camera=new PerspectiveCamera(),me={id:3,x:0,y:0,z:0,planet:1}
  const ship={id:1,kind:'Kestrel',owner:4,task:{kind:'recall',start:0,crossAt:14,jump:true,to:{x:5,y:0,z:10,yaw:0}}}
  const moving=new Map([[1,{pos:new Vector3(5,700,10)}]])
  const draw=ms=>cinema.draw(camera,[ship],me,null,moving,ms/50,ms,()=>{})
  assert.equal(draw(1000),undefined)
  ship.owner=me.id
  assert.equal(draw(600),undefined)
  assert.equal(draw(750).kind,'recall')
  assert.equal(draw(1500).weight,1)
  me.x=6
  assert.equal(draw(1700).phase,'return')
  me.x=0
  for(let i=1;i<8;i++)draw(1700+100*i)
  assert.equal(draw(2500),undefined)
  assert.equal(draw(2800),undefined)
})
