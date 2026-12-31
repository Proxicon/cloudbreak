import * as T from 'three'
import {hailPanel,type HullChoice} from './hail-panel'
import {foundry} from './armour'
import {glove,limb,bones} from './eva'

const smooth=T.MathUtils.smoothstep
const v=(x:number,y:number,z:number)=>new T.Vector3(x,y,z)
const shape=(points:number[][],depth:number)=>new T.ExtrudeGeometry(new T.Shape(points.map(([x,y])=>new T.Vector2(x,y))),
  {depth,bevelEnabled:true,bevelSegments:2,bevelSize:.001,bevelThickness:.001})
function shell(w:number,h:number,r:number,depth:number){
  return shape([[-w+r,-h],[w-r,-h],[w,-h+r],[w,h-r],[w-r,h],[-w+r,h],[-w,h-r],[-w,-h+r]],depth)
}
const inset=new T.MeshStandardMaterial({color:0x263849,metalness:.65,roughness:.31,emissive:0x0a111c})
const trim=new T.MeshStandardMaterial({color:0xc4af81,roughness:.38,metalness:.7,emissive:0x28231a})
const luminous=(color:number)=>new T.MeshBasicMaterial({color,fog:false,toneMapped:false})
const glass=luminous(0x072732),ready=luminous(0x94fdff),sent=luminous(0xffcf6c)
const casing=shell(.084,.061,.013,.022),seal=shell(.079,.056,.011,.004),screen=shell(.073,.05,.009,.004)
const wing=shape([[0,.036],[.014,.01],[.061,-.013],[.056,-.024],[.015,-.013],[.01,-.026],
  [-.01,-.026],[-.015,-.013],[-.056,-.024],[-.061,-.013],[-.014,.01]],.002)
const minerMark=shape([[-.054,-.016],[-.054,.02],[-.042,.029],[-.023,.029],[-.018,.021],[.018,.021],
  [.023,.029],[.042,.029],[.054,.02],[.054,-.016],[.045,-.022],[.026,-.022],[.022,-.013],
  [.013,-.013],[.009,-.03],[-.009,-.03],[-.013,-.013],[-.022,-.013],[-.026,-.022],[-.045,-.022]],.002)
const tick=shell(.012,.0016,.001,.001)
function add(parent:T.Object3D,geo:T.BufferGeometry,material:T.Material,x:number,y:number,z:number){
  const mesh=new T.Mesh(geo,material)
  mesh.position.set(x,y,z)
  parent.add(mesh)
  return mesh
}
export function communicator(parent:T.Object3D){
  const face=new T.Group()
  face.name='Kestrel · wrist communicator'
  parent.add(face)
  add(face,casing,inset,0,0,-.025)
  add(face,seal,trim,0,0,-.003)
  add(face,screen,glass,0,0,.001)
  const button=add(face,wing,ready,0,.003,.008)
  const ports=[-1,1].flatMap(s=>[0,1,2].map(row=>
    add(face,tick,glass,s*.036,.002+row*.007,.012)))
  const bars=[-1,0,1].map(i=>add(face,tick,ready,i*.034,-.036,.007))
  return {face,light(tap:number,called:boolean,miner=false){
    button.geometry=miner?minerMark:wing
    for(const port of ports)port.visible=miner
    button.position.z=.008-.002*tap
    button.material=called!==miner?sent:ready
    for(const bar of bars)bar.material=button.material
  }}
}

// The first-person pair uses the same articulated pressure suit, cuffs
// and paint as the world model, with a camera-relative elbow placement.
function hands(scene:T.Scene){
  const root=new T.Group(),suit=foundry()
  root.name='Kestrel · hail'
  scene.add(root)
  const arms=[1,-1].map(side=>{
    const fore=new T.Group(),hand=new T.Group()
    root.add(fore,hand)
    suit.mount(fore,'Forearm '+side,a=>limb(a,1,side))
    suit.mount(hand,side<0?'Glove · dial':'Glove '+side,a=>glove(a,side,side<0))
    return {fore,hand}
  })
  const watch=communicator(root)
  root.traverse(o=>{o.castShadow=false;o.frustumCulled=false})
  const up=v(0,1,0),dir=v(0,0,0)
  function arm(i:number,elbow:T.Vector3,wrist:T.Vector3){
    const {hand,fore}=arms[i]
    hand.position.copy(wrist)
    fore.position.lerpVectors(elbow,wrist,.5)
    dir.subVectors(elbow,wrist)
    fore.scale.y=dir.length()/bones[1]
    fore.quaternion.setFromUnitVectors(up,dir.normalize())
  }
  return {root,show(camera:T.Camera,colour:string,u:number,tap:number,called:boolean,miner:boolean){
    root.position.copy(camera.position)
    root.quaternion.copy(camera.quaternion)
    suit.enamel.color.set(colour)
    const drop=.45*(1-u)
    arm(0,v(-.415,-.26-drop,-.43),v(.014,-.154-drop,-.54))
    arms[0].hand.rotation.set(.17,-.04,1.36)
    // Seat the display on the camera-facing side of the armoured cuff.
    // Keep both wingtips above the glove and clear of the boarding hint.
    watch.face.position.set(-.112,-.046-drop,-.39)
    watch.face.rotation.set(-.39,.13,.19)
    watch.light(tap,called,miner)
    const wrist=v(.245-.161*tap,-.23+.146*tap-drop,-.287-.056*tap)
    arm(1,v(.47,-.364-drop,-.36),wrist)
    arms[1].hand.rotation.set(.82,0,-1.64)
  }}
}
export function hailView(scene:T.Scene,mixer:Pick<typeof import('./audio').sound,'play'|'warm'>){
  let start=-Infinity,played=false,mining=false,rig:ReturnType<typeof hands>|undefined
  let panel:ReturnType<typeof hailPanel>,fleet:HullChoice[]=[],index=0
  let submit:((id:string)=>void)|undefined
  const active=()=>!!submit
  function cancel(){
    submit=undefined
    panel?.hide()
    start=-Infinity
  }
  function begin(miner=false){
    cancel()
    index=0
    mining=miner
    start=performance.now()
    played=false
    mixer.warm(['wristcall','wristselect'])
  }
  function open(choices:HullChoice[],select:(id:string)=>void){
    if(!choices.length)return
    begin()
    fleet=choices
    submit=select
    panel??=hailPanel()
    panel?.show(fleet[index],index,fleet.length)
  }
  function key(code:string){
    if(!submit)return false
    if(code==='Escape')cancel()
    else if(code==='ArrowLeft'||code==='ArrowRight'){
      index=(index+fleet.length+(code==='ArrowLeft'?-1:1))%fleet.length
      mining=index!==0&&!fleet[index].ground
      panel?.show(fleet[index],index,fleet.length)
      mixer.play('wristselect','interface',.69,index?1.04:.91)
    }else if(code==='KeyE'&&fleet[index].id){
      panel?.hide()
      // Hold at full extension until confirmation. Even a very quick
      // selection must finish raising the forearm before making contact.
      start=Math.max(start,performance.now()-480)
      try{submit(fleet[index].id)}finally{submit=undefined}
    }
    return true
  }
  function draw(camera:T.Camera,now:number,enabled:boolean,first:boolean,colour='#279baf'){
    if(!enabled&&active())cancel()
    const time=Math.min((now-start)/1000,active() ? .48 : Infinity)
    if(rig)rig.root.visible=false
    if(!enabled||time<0||time>1.56)return
    const lift=smooth(time,0,.45)*(1-smooth(time,1.09,1.56))
    const tap=smooth(time,.51,.71)*(1-smooth(time,.89,1.06))
    if(!played&&time>=.68){played=true;mixer.play('wristcall','interface',.78,1)}
    if(first){
      rig??=hands(scene)
      rig.root.visible=true
      rig.show(camera,colour,lift,tap,played,mining)
    }
    return {lift,tap,called:played,miner:mining}
  }
  return {begin,draw,open,key,active,cancel}
}
