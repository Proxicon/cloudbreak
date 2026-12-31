import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {complexAssembly} from './complex';
import {completeAssembly} from './vehicle-assembly'
import {fitRoadLights} from './road-lights'
import {fitExcavators} from './fortress-pods'
import {deckFloor,rampFit} from './deck'
import {trackStep} from './driving'
import {LIMITS,riverX} from './terrain-data';
type World=Pick<ReturnType<typeof import('./world').createWorld>,'grip'|'cutSpeed'|'caves'|'displace'|'water'|'heightAt'|'ready'|'prospect'>
import {metal,Ti,carbon,nickel,joint,Au,layer,range,ring,panel,line,batch} from './forge'

export function createFortress(scene:THREE.Scene,world:World){
  return completeAssembly(fortressAssembly(scene,world))
}

export function* fortressAssembly(scene:THREE.Scene,world:World,garage=true){
  const root=new THREE.Group();root.name='Cloudbreak mobile fortress';root.position.set(165,0,10);scene.add(root);

  const scaleX=.84, deck=16, grade=(deck-3)/26;
  const body=new THREE.Group(),upper=new THREE.Group();
  body.scale.x=scaleX;
  upper.position.y=deck;
  root.add(body,upper);
  const complex=yield* complexAssembly(upper,true,garage);
  yield
  // Keep rotating parts and vehicles out of the non-uniformly scaled shell.
  complex.architecture.scale.x=scaleX;
  upper.add(complex.yaw);
  complex.yaw.position.x*=scaleX;
  for(const vehicle of complex.vehicles){
    upper.add(vehicle.root);
    vehicle.start.x*=scaleX;
    vehicle.root.position.copy(vehicle.start);
  }
  const steel=metal(carbon),paint=metal(nickel),rubber=new THREE.MeshStandardMaterial({color:'#20262f',roughness:.94}),gold=metal(Au);
  const lightMat=new THREE.MeshStandardMaterial({color:'#83ffe0',emissive:'#43d9ca',emissiveIntensity:1.4});
  const cube=new THREE.BoxGeometry(1,1,1),marker=new THREE.Object3D();
  const boxes:{mat:THREE.Material;matrix:THREE.Matrix4}[]=[];
  function box(x:number,y:number,z:number,w:number,h:number,d:number,mat:THREE.Material,rx=0){marker.position.set(x,y,z);marker.rotation.set(rx,0,0);marker.scale.set(w,h,d);marker.updateMatrix();boxes.push({mat,matrix:marker.matrix.clone()});}
  // Split rear deck leaves a real opening to the lower chassis passage.
  box(-4,15.45,-8,112,1.1,56,steel);
  for(const [cx,w] of [[-45.5,29],[16.5,71]]){
    box(cx,15.45,38,w,1.1,36,steel);
    box(cx,16.8,56,w,1.6,.5,paint);
    box(cx,11.94,51,w,5.95,9,steel);
    for(let x=cx-w/2+3;x<cx+w/2-2;x+=6){
      box(x,12.25,55.65,5.7,4.45,.45,paint);
      box(x,13.44,55.92,4.2,.23,.2,gold);
    }
  }
  box(-25,2.7,50.5,12,.6,9,paint);
  const slope=Math.atan(grade);
  box(-25,9.23,33,12,.48,Math.hypot(26,13),paint,slope);
  for(const x of [-31.35,-18.65]){
    box(x,9.3,38,.65,13.4,36,steel);
    for(let z=21;z<55;z+=3){
      const y=Math.max(3,deck-(z-20)*grade);
      box(x+(x<-25?.36:-.36),y+.64,z,.14,.16,1.62,lightMat,z<46?slope:0);
    }
  }
  for(const x of [-59,51]){
    box(x,16.8,8,.5,1.6,88,paint);
    for(let z=-31;z<=48;z+=8)box(x,17.8,z,.8,.2,.8,lightMat);
  }
  box(-4,16.8,-36,110,1.6,.5,paint);
  box(-4,11.9,-32,108,6,7,steel);
  // Armour around the driving lamps, clear of the aft ramp and side markers.
  for(const side of [-1,1]){
    box(side*25,11.7,-35.7,9.3,2,.68,rubber)
    box(side*25,12.78,-35.82,9.6,.2,.86,gold)
    box(side*40,11.02,56.1,9,2.5,.58,rubber)
  }
  fitRoadLights(root,'Fortress')
  yield
  const pods=yield* fitExcavators(root)
  yield
  for(let z=-30;z<53;z+=7){
    if(z<20)box(-4,14.2,z,92,1.4,1.2,steel);
    else{box(-45,14.2,z,25,1.4,1.2,steel);box(16,14.2,z,66,1.4,1.2,steel);}
  }
  for(let z=21;z<55;z+=3)box(-25,Math.max(3,deck-(z-20)*grade)+.055,z,.5,.07,1.4,gold,z<46?slope:0);
  // Recessed suspension frames and arms carry the paired rollers.
  for(const x of [-55,48])for(const start of [-27,16]){
    const side=Math.sign(x);
    box(x-side*3.5,6.23,start+16,3.9,6.7,32,steel);
    box(x,8.16,start+16,4.6,1.42,28,paint);
    for(const z of [start+8,start+16,start+24]){
      box(x+side*1.29,5.96,z-.98,1.62,5.4,1.24,paint,-.4);
      box(x+side*2.2,7.45,z-1.61,.27,.56,1.28,gold);
    }
  }
  // Deck plates, paired drains and flush guidance stripes keep every route clear.
  for(const [cx,count] of [[-45.5,3],[16.5,7]]){
    const pitch=count===3?9.3:9.9;
    for(let j=0;j<count;j++)for(let row=0;row<4;row++){
      const x=cx+(j-(count-1)/2)*pitch,z=24.5+row*8.9;
      box(x,16.013,z,pitch-.17,.024,8.71,paint);
      if(row===3||row===0)box(x,16.039,z+3.52,pitch*.69,.026,.3,rubber);
    }
    box(cx,16.07,51.5,pitch*count-2,.042,.29,gold);
  }
  for(const x of [-32.4,-17.6]){
    box(x,16.06,36,.29,.046,34,gold);
    for(let z=21;z<=52;z+=5)box(x+Math.sign(x+25)*.64,16.071,z,.3,.05,1.66,lightMat);
  }
  for(const z of [29,44]){
    box(20,16.07,z,21,.04,.26,gold);
    for(const x of [9.5,30.5])box(x,16.07,z+(z===29?2:-2),.26,.04,4,gold);
  }
  for(let i=0;i<5;i++)box(19.8,16.071,32+i*2.2,9,.048,.49,steel);
  const wheelGeo=new THREE.CylinderGeometry(3.7,3.7,5.4,32);wheelGeo.rotateZ(Math.PI/2);
  const hubBase=new THREE.CylinderGeometry(1.9,1.9,5.7,24);hubBase.rotateZ(Math.PI/2);
  const hubParts:THREE.BufferGeometry[]=[hubBase];
  for(const side of [-1,1])for(let i=0;i<8;i++){const angle=i*Math.PI/4;const rib=new THREE.BoxGeometry(.25,.36,2.1);rib.rotateX(-angle);rib.translate(side*2.92,Math.sin(angle)*2.25,Math.cos(angle)*2.25);hubParts.push(rib);const bolt=new THREE.CylinderGeometry(.18,.18,.25,6);bolt.rotateZ(Math.PI/2);bolt.translate(side*3.1,Math.sin(angle)*1.4,Math.cos(angle)*1.4);hubParts.push(bolt);}
  const hubGeo=mergeGeometries(hubParts);hubParts.forEach(g=>g.dispose());
  // The twenty articulated hubs and tires share two draw calls.
  const wheels=new THREE.InstancedMesh(wheelGeo,rubber,20);
  const hubs=new THREE.InstancedMesh(hubGeo,gold,20);
  wheels.castShadow=true;
  for(const mesh of [wheels,hubs]){
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.boundingSphere=new THREE.Sphere(new THREE.Vector3(-3.5,5,10),76);
    body.add(mesh);
  }

  // Landing marks on the unobstructed aft deck. Leave the passage clear.
  for(const sign of [-1,1]){
    for(const side of [-1,1]){
      box(27+sign*16,deck+.035,34+side*10,1,.06,5,gold)
      box(27+sign*13.5,deck+.035,34+side*12,6,.06,1,gold)
      box(27+sign*16,deck+.09,34+side*12,.65,.12,.65,lightMat)
    }
    box(27+sign*4,deck+.04,34,1,.07,10,paint)
  }
  box(27,deck+.04,34,8,.07,1,paint)
  // Recessed heat exchangers and chamfered rear armor frame the ramp.
  for(const [cx,width,count] of [[-45,29,3],[16,68,7]]){
    box(cx,5.55,52.4,width,6.6,5,steel);
    box(cx,2.36,55,width,.65,1.7,rubber);
    for(let i=0;i<count;i++){
      const pitch=width/count,x=cx-width/2+(i+.5)*pitch;
      box(x,5.6,55.2,pitch-.32,5.7,.74,paint);
      box(x,7.99,55.68,pitch-.34,1.65,.86,steel,.53);
      box(x,5.7,55.65,pitch-1.6,2.8,.24,rubber);
      for(let j=0;j<4;j++)box(x,4.74+j*.62,55.9,pitch-2,.2,.48,steel,.36);
      box(x,3.48,55.64,pitch-1,.39,.22,gold);
      box(x,7.84,56.27,2.8,.21,.12,lightMat);
    }
  }
  for(const x of [-32.6,-17.4]){
    box(x,6.1,56.1,1.5,7.4,1.5,steel);
    for(let j=0;j<5;j++)box(x,3.6+j*1.16,56.91,1.14,.52,.16,gold);
    box(x,9.42,56.94,1.22,.34,.21,lightMat);
  }
  yield
  // Paired bogies and the fan gallery in the side elevation.
  const fanParts:THREE.BufferGeometry[]=[new THREE.CylinderGeometry(.46,.46,.5,10).rotateZ(Math.PI/2)];
  for(let i=0;i<6;i++)fanParts.push(new THREE.BoxGeometry(.26,.66,1.48)
    .rotateX(.46).translate(0,0,1.02).rotateX(i*Math.PI/3));
  const rotors=new THREE.InstancedMesh(mergeGeometries(fanParts),paint,18);
  fanParts.forEach(g=>g.dispose());
  const ducts=new THREE.InstancedMesh(new THREE.CylinderGeometry(2.11,2.11,.42,32).rotateZ(Math.PI/2),rubber,18);
  body.add(rotors,ducts);
  for(let i=0;i<18;i++){
    const side=i<9?-1:1,x=side<0?-59:52,z=-29+9.7*(i%9);
    box(x-side*3,12.47,z,7,5.2,9.48,steel);
    box(x+side*.62,14.78,z,.32,.31,9.1,gold);
    box(x+side*.6,12.3,z-4.45,.38,4.6,.33,paint);
    marker.scale.setScalar(1);marker.rotation.set(0,0,0);
    marker.position.set(x+side*.68,12.31,z);marker.updateMatrix();
    ducts.setMatrixAt(i,marker.matrix);
    marker.position.x+=side*.32;marker.rotation.x=i*.72;marker.updateMatrix();
    rotors.setMatrixAt(i,marker.matrix);
  }
  // Split the long flank so that a walk along it only brings up nearby fasteners.
  for(const side of [-1,1])for(let j=0;j<3;j++){
    const bank=layer(body,'Radiator gallery')
    bank.position.set(side<0?-59:52,12.31,-19.3+j*29.1)
    range(bank,143,54)
    for(const z of [-9.7,0,9.7]){
      for(const r of [2.09,2.29])ring(bank,r<2.2?Au:Ti,side*1.01,0,z,r,1.14).rotation.y=Math.PI/2
      for(const a of [-1,1]){
        panel(bank,nickel,side*.62,.18,z+a*3.33,.72,4.45,1.72)
        for(let i=0;i<5;i++)panel(bank,joint,side,1.4-i*.64,z+a*3.33,.2,.24,1.3,0).rotation.z=side*.41
      }
      panel(bank,Ti,side*.6,3.02,z,.69,.59,9.59)
    }
    batch(bank,false)
    yield
  }
  const shoulder=layer(body,'Coaming')
  for(const x of [-59,51]){
    line(shoulder,Au,[[x,17.61,-35.6],[x,17.61,55.35]],.135)
    for(let j=0;j<11;j++)panel(shoulder,nickel,x,16.86,-34+j*8.68,.61,1.7,.69)
  }
  for(const z of [21.8,46.2])for(const x of [11.5,42.5]){
    ring(shoulder,Ti,x,16.124,z,.89,.72).rotation.x=Math.PI/2
    ring(shoulder,Au,x,16.131,z,.64,.61).rotation.x=Math.PI/2
  }
  batch(shoulder,false)
  yield
  const shoeParts=[new THREE.BoxGeometry(7.2,.65,2.1),new THREE.BoxGeometry(7.3,.32,.36).translate(0,.45,0),new THREE.BoxGeometry(.9,.45,1.7).translate(-3.2,-.35,0),new THREE.BoxGeometry(.9,.45,1.7).translate(3.2,-.35,0)];
  const shoeGeo=mergeGeometries(shoeParts),shoeMat=new THREE.MeshStandardMaterial({color:'#536162',roughness:.82,metalness:.45});shoeParts.forEach(g=>g.dispose());
  const belts=[new THREE.InstancedMesh(shoeGeo,shoeMat,104),new THREE.InstancedMesh(shoeGeo,shoeMat,104)];belts.forEach(b=>{b.castShadow=false;b.frustumCulled=false;body.add(b);});
  const rim=4.65,length=32,perimeter=length*2+Math.PI*rim*2;
  let left=0,right=0,speed=0,rampOpen=false,rampAngle=0,mud=0,load=0;
  // Only the road wheels and their lower belt run deflect. The upper
  // deck remains a level frame for pilots, cargo, ramps and berthed ships.
  const stroke=new Float32Array(20)
  const sampledAt=new THREE.Vector3()
  let sampledYaw=NaN,sampledStow=false,pollIn=0
  function suspension(dt:number,stowed:boolean){
    // This is visual deflection only. The hull and deck continue sampling
    // every physics step. Recheck parked shoes periodically for terrain edits.
    const at=root.position,yaw=root.rotation.y
    pollIn-=dt
    if(dt>0&&pollIn>0&&stowed===sampledStow&&yaw===sampledYaw&&sampledAt.distanceToSquared(at)<.000004)return false
    sampledAt.copy(at);sampledYaw=yaw;sampledStow=stowed
    const s=Math.sin(yaw),c=Math.cos(yaw)
    const k=dt?1-Math.exp(-dt*11):1
    let changed=false
    for(let i=0;i<20;i++){
      const a=(i<10?-55:48)*scaleX,b=(i%10<5?-27:16)+i%5*8
      const x=at.x+a*c+b*s,z=at.z-a*s+b*c
      const h=stowed?0:THREE.MathUtils.clamp(world.caves.floor(x,z,at.y)-at.y,-1.9,2.05)
      if(Math.abs(h-stroke[i])<.003)continue
      stroke[i]+=(h-stroke[i])*k
      changed=true
    }
    pollIn=changed?0:.2
    return changed
  }
  function tracks(){
    belts.forEach((belt,side)=>{
      for(let i=0;i<104;i++){
        const start=i<52?-27:16;
        const d=(((i%52)/52*perimeter-(side?right:left))%perimeter+perimeter)%perimeter;
        let y,z,angle;
        if(d<length){z=start+d;y=9.65;angle=0;}
        else if(d<length+Math.PI*rim){
          angle=(d-length)/rim;z=start+length+Math.sin(angle)*rim;y=5+Math.cos(angle)*rim;
        }else if(d<2*length+Math.PI*rim){
          z=start+2*length+Math.PI*rim-d;y=.35;angle=Math.PI;
        }else{
          angle=Math.PI+(d-2*length-Math.PI*rim)/rim;
          z=start+Math.sin(angle)*rim;y=5+Math.cos(angle)*rim;
        }
        const pos=THREE.MathUtils.clamp((z-start)/8,0,4)
        const j=Math.min(3,Math.floor(pos)),base=side*10+(i<52?0:5)+j
        const shift=THREE.MathUtils.lerp(stroke[base],stroke[base+1],pos-j)
        const weight=1-THREE.MathUtils.smoothstep(y,5,9.65)
        y+=shift*weight
        angle-=weight*Math.atan2(stroke[base+1]-stroke[base],8)
        marker.position.set(side?48:-55,y,z);marker.rotation.set(angle,0,0);
        marker.scale.setScalar(1);marker.updateMatrix();belt.setMatrixAt(i,marker.matrix);
      }
      belt.instanceMatrix.needsUpdate=true;
    });
  }
  for(const mat of new Set(boxes.map(b=>b.mat))){const parts=boxes.filter(b=>b.mat===mat),mesh=new THREE.InstancedMesh(cube,mat,parts.length);parts.forEach((p,i)=>mesh.setMatrixAt(i,p.matrix));mesh.castShadow=true;mesh.receiveShadow=true;body.add(mesh);}
  const ramp=new THREE.Group();ramp.position.set(-25,3,55);body.add(ramp);const rampDeck=new THREE.Mesh(new THREE.BoxGeometry(12,.45,18),paint);rampDeck.position.z=9;ramp.add(rampDeck);rampDeck.castShadow=true;
  for(const x of [-5.8,5.8]){const rail=new THREE.Mesh(new THREE.BoxGeometry(.25,1.1,18),gold);rail.position.set(x,.6,9);ramp.add(rail);}
  // The underside faces approaching players when the ramp is stowed.
  const bands=new THREE.InstancedMesh(cube,gold,12);
  for(let i=0;i<12;i++){
    marker.position.set(i%2?2.4:-2.4,-.26,2+Math.floor(i/2)*2.72);
    marker.rotation.set(0,i%2?.31:-.31,0);
    marker.scale.set(4.92,.11,.56);marker.updateMatrix();bands.setMatrixAt(i,marker.matrix);
  }
  ramp.add(bands);
  const hinge=layer(ramp,'Folding sill')
  for(const x of [-5.49,5.49]){
    line(hinge,Ti,[[x,.25,.16],[x,.25,17.94]],.105)
    for(const z of [.53,17.62])ring(hinge,Au,x,.09,z,.43,1.48).rotation.y=Math.PI/2
  }
  for(let j=0;j<20;j++)panel(hinge,joint,0,.233,.51+j*.877,10.45,.045,.16,0)
  batch(hinge,false)
  yield
  const cleats=new THREE.InstancedMesh(cube,steel,32);
  for(let i=0;i<32;i++){
    marker.position.set(i%2?3:-3,.24,.62+Math.floor(i/2)*1.11);
    marker.rotation.set(0,i%2?.09:-.09,0);
    marker.scale.set(4.6,.095,.19);
    marker.updateMatrix();cleats.setMatrixAt(i,marker.matrix);
  }
  ramp.add(cleats);
  const beacon=new THREE.PointLight('#55e7db',350,38,2);beacon.position.set(31,14,-5);body.add(beacon);
  const arrowCanvas=document.createElement('canvas');arrowCanvas.width=512;arrowCanvas.height=128;const ctx=arrowCanvas.getContext('2d')!;ctx.fillStyle='#152e35';ctx.fillRect(0,0,512,128);ctx.fillStyle='#bdf4d6';ctx.font='bold 42px Arial';ctx.fillText('ATV DEPLOY  \u2193',25,57);ctx.font='24px Arial';ctx.fillText('CENTRAL PASSAGE / REAR RAMP',25,99);const signTex=new THREE.CanvasTexture(arrowCanvas);signTex.colorSpace=THREE.SRGBColorSpace;const sign=new THREE.Mesh(new THREE.PlaneGeometry(10,2.5),new THREE.MeshBasicMaterial({map:signTex,side:THREE.DoubleSide}));sign.position.set(-25,19,17);body.add(sign);
  const point=new THREE.Vector3();
  // Three updates the parent chain inside worldToLocal/localToWorld.
  // Updating the entire fortress subtree here duplicated work for every wheel.
  const local=(x:number,y:number,z:number)=>{return body.worldToLocal(point.set(x,y,z));};
  const toWorld=(x:number,y:number,z:number)=>{return body.localToWorld(new THREE.Vector3(x,y,z));};
  function overHull(x:number,z:number,margin=0){
    const q=local(x,root.position.y,z)
    return q.x>=-60-margin/scaleX&&q.x<=52+margin/scaleX&&q.z>=-36-margin&&q.z<=56+margin
  }
  function aboard(v:THREE.Vector3){
    if(!overHull(v.x,v.z))return false
    const q=local(v.x,v.y,v.z)
    return q.y<=deck+20&&(q.y>=deck-1.2 || (q.x>=-31&&q.x<=-19&&q.z>=20&&q.y>=2.35))
  }
  function pad(slot:number){
    return {point:slot===1?toWorld(3,deck,38):toWorld(27,deck,34),yaw:root.rotation.y+(slot===1?-Math.PI/2:0)}
  }
  // The hinge rotates outwards. A ridge can support the span before its toe
  // reaches the nominal endpoint. Extend over drops and retract at a steep bank.
  let reach=18, incline=-3/18, limited=false
  let inHangar=false
  function fitRamp(){
    if(inHangar){reach=21;incline=-3/21;return}
    const origin=toWorld(-25,3,55)
    const fit=rampFit(origin.x,origin.y,origin.z,root.rotation.y,(x,z)=>world.heightAt(x,z))
    reach=fit.reach;incline=fit.incline
  }
  // Retract the moving panel short of anyone in its sweep. Once deployed,
  // the same people are riders, so their feet must not shorten their floor.
  function checkSweep(occupants:THREE.Vector3[]){
    limited=false
    for(const [i,v] of occupants.entries()){
      const q=local(v.x,v.y,v.z),clearance=i===0?.6:2.2
      const d=q.z-55
      if(Math.abs(q.x+25)>6+clearance/scaleX||d<=0||d-clearance>reach)continue
      if(q.y+2<3+incline*d||q.y>3+Math.hypot(reach,reach*incline))continue
      reach=Math.max(.25,d-clearance-.25)
      limited=true
    }
  }
  function poseRamp(){
    const pitch=THREE.MathUtils.lerp(-Math.PI/2,-Math.atan(incline),rampAngle)
    ramp.rotation.x=pitch
    ramp.scale.z=THREE.MathUtils.lerp(1,reach*Math.hypot(1,incline)/18,rampAngle)
  }
  function rampTip(){return rampOpen?toWorld(-25,3+incline*reach,55+reach):toWorld(-25,0,73)}
  function floorAt(x:number,z:number,y:number){const p=local(x,y,z);let level=deckFloor(p.x,p.z,p.y);
    if(rampOpen&&rampAngle>.99&&p.x>-31&&p.x<-19&&p.z>=55&&p.z<=55+reach)level=3+incline*(p.z-55);
    return level<=p.y+.7?level+root.position.y:-Infinity;
  }
  function blocked(x:number,y:number,z:number,width:number,height:number){const p=local(x,y,z),ly=p.y-deck;const half=width/scaleX;
    if(p.y+height<0||p.y>deck+110)return false;
    if(complex.solids.some(s=>p.x+half>s.minX&&p.x-half<s.maxX&&p.z+width>s.minZ&&p.z-width<s.maxZ&&ly+height>s.minY+.02&&ly+.27<s.maxY))return true;
    if(p.y>=deck-1&&p.y<deck+1.65&&p.z>-36&&p.z<56&&(Math.abs(p.x+59)<half+.4||Math.abs(p.x-51)<half+.4))return true;
    if(p.y>=deck-1&&p.y<deck+1.65&&p.x>-60&&p.x<52&&(Math.abs(p.z+36)<width+.4||(Math.abs(p.z-56)<width+.4&&(p.x<-31||p.x>-19))))return true;
    if(p.z>20&&p.z<55&&p.y<deck+.1&&(Math.abs(p.x+31.35)<half+.33||Math.abs(p.x+18.65)<half+.33))return true;
    if((!rampOpen||rampAngle<=.99)&&p.z>54&&p.z<57&&p.x>-32&&p.x<-18&&p.y<7)return true;
    return false;
  }
  // A bounded strip of stamps follows the terrain across both track widths.
  const limit=320,vertices=27;
  const footprints=new THREE.BufferGeometry();
  const coords=new THREE.BufferAttribute(new Float32Array(limit*vertices*3),3);
  const shades=new THREE.BufferAttribute(new Float32Array(limit*vertices*4),4);
  const indices:number[]=[];
  for(let n=0;n<limit;n++)for(let row=0;row<2;row++)for(let col=0;col<8;col++){
    const a=n*vertices+row*9+col;
    indices.push(a,a+9,a+1,a+1,a+9,a+10);
  }
  footprints.setIndex(indices);footprints.setAttribute('position',coords);footprints.setAttribute('color',shades);
  const prints=new THREE.Mesh(footprints,new THREE.MeshBasicMaterial({
    vertexColors:true,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-3
  }));
  prints.frustumCulled=false;scene.add(prints);
  prints.visible=false;
  const ages=new Float32Array(limit).fill(60);
  const last=[new THREE.Vector3(),new THREE.Vector3()];
  let cursor=0,clock=0;
  function resetPrints(){
    ages.fill(60);shades.array.fill(0);shades.needsUpdate=true;
    cursor=0;prints.visible=false;
    last.forEach(v=>v.set(0,0,0));
  }
  function stamp(p:THREE.Vector3){
    const n=cursor++%limit;
    ages[n]=0;
    const sin=Math.sin(root.rotation.y),cos=Math.cos(root.rotation.y);
    for(let i=0;i<vertices;i++){
      const across=(i%9-4)*.78,along=(Math.floor(i/9)-1)*.88+Math.abs(across)*.17;
      const x=p.x+cos*across+sin*along,z=p.z-sin*across+cos*along;
      coords.setXYZ(n*vertices+i,x,world.heightAt(x,z)+.068,z);
    }
    coords.needsUpdate=true;
  }
  function updatePrints(dt:number){
    clock+=dt;
    if(clock<.09&&prints.visible)return;
    let active=false;
    for(let n=0;n<limit;n++){
      if(ages[n]>=60)continue;
      ages[n]+=clock;
      const alpha=.57*THREE.MathUtils.clamp((60-ages[n])/14,0,1);
      for(let i=0;i<vertices;i++){
        const edge=i%9===0||i%9===8;
        shades.setXYZW(n*vertices+i,.049,.033,.021,alpha*(edge?.08:i<9||i>17?.32:1));
      }
      active=true;
    }
    footprints.setDrawRange(0,Math.min(cursor,limit)*96);
    prints.visible=active;
    if(active)shades.needsUpdate=true;
    clock=0;
  }
  const splatGeo=new THREE.RingGeometry(.7,1,20);splatGeo.rotateX(-Math.PI/2);const splats=Array.from({length:12},()=>{const mesh=new THREE.Mesh(splatGeo,new THREE.MeshBasicMaterial({color:'#635842',transparent:true,opacity:0,depthWrite:false}));mesh.visible=false;scene.add(mesh);return {mesh,age:0,water:false};});let splatIndex=0,splatClock=0;
  const spray=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.45,0),new THREE.MeshStandardMaterial({color:'#b8e8e4',roughness:.9}),32);
  spray.visible=false;spray.frustumCulled=false;scene.add(spray);
  const drops=Array.from({length:32},()=>({position:new THREE.Vector3(),velocity:new THREE.Vector3(),age:2})),dropMatrix=new THREE.Object3D();let dropIndex=0;
  function occupied(occupants:THREE.Vector3[]){
    return occupants.some(position=>{
      const p=local(position.x,position.y,position.z);
      return p.x>-33&&p.x<-17&&p.z>53&&p.z<55+reach+1.6&&p.y<Math.max(10,6+incline*reach);
    });
  }
  function toggleRamp(occupants:THREE.Vector3[]=[]){
    if(Math.abs(speed)>.2||(rampOpen&&occupied(occupants)))return false;
    if(!rampOpen){fitRamp();checkSweep(occupants)}
    rampOpen=!rampOpen;
    return true;
  }
  function rotateWheels(){
    marker.scale.setScalar(1);
    for(let i=0;i<20;i++){
      const j=i%5,large=j===0||j===4;
      const x=i<10?-55:48,z=(i%10<5?-27:16)+j*8;
      const radius=large?4:2.42;
      marker.scale.set(1,radius/3.7,radius/3.7);
      marker.position.set(x,(large?5:3.44)+stroke[i],z);
      marker.rotation.set(-(i<10?left:right)/radius,0,0);
      marker.updateMatrix();
      wheels.setMatrixAt(i,marker.matrix);
      hubs.setMatrixAt(i,marker.matrix);
    }
    wheels.instanceMatrix.needsUpdate=hubs.instanceMatrix.needsUpdate=true;
  }
  const previous=new THREE.Vector3()
  let lastYaw=0,started=false
  // Measure each track against the replicated chassis, without re-running physics.
  function follow(dt:number,open:boolean,air:boolean,hangar:boolean){
    const yaw=root.rotation.y,at=root.position
    const travel=started&&!air&&at.distanceToSquared(previous)<64?
      (previous.x-at.x)*Math.sin(yaw)+(previous.z-at.z)*Math.cos(yaw):0
    const turn=started&&!air?Math.atan2(Math.sin(yaw-lastYaw),Math.cos(yaw-lastYaw)):0
    if(suspension(dt,air||hangar)||travel||turn){
      left+=travel-turn*52*scaleX;right+=travel+turn*52*scaleX
      rotateWheels();tracks()
    }
    speed=travel/Math.max(.001,dt)
    previous.copy(at);lastYaw=yaw;started=true
    inHangar=hangar
    if(open&&(!rampOpen||rampAngle<1))fitRamp()
    rampOpen=open
    rampAngle=THREE.MathUtils.clamp(rampAngle+(open?1:-1)*dt*1.25,0,1)
    poseRamp()
  }
  function step(dt:number,forward:number,steer:number,brake:boolean,night:number,occupants:THREE.Vector3[]=[],air=false,away=false){
    if(air||inHangar){speed=forward=steer=0;brake=true}
    const requesting=!!(forward||steer)&&!brake;
    const waiting=rampOpen&&requesting&&!toggleRamp(occupants);
    const rampBusy=rampOpen||rampAngle>.009;
    const at=root.position,c=Math.cos(root.rotation.y),s=Math.sin(root.rotation.y)
    let grade=0,grip=0
    const rolling=!air&&!inHangar&&(requesting||speed!==0)
    const water=rolling?world.water(at.x,at.z):-Infinity
    const afloat=rolling&&water-world.heightAt(at.x,at.z)>1.35
    if(rolling&&!afloat){
      for(const a of [-55*scaleX,48*scaleX])for(const b of [-27,48]){
        const x=at.x+a*c+b*s,z=at.z-a*s+b*c
        const floor=world.caves.floor(x,z,at.y)
        grade+=(b<0?floor:-floor)/150
        grip+=world.grip(x,floor,z)*.25
      }
    }else grip=1
    const drag=1+Math.max(0,water-at.y)*.21
    if(afloat)speed=THREE.MathUtils.damp(speed,brake?0:forward*(forward<0?12:26)/drag,brake?12:1.4,dt)
    else speed=trackStep(speed,forward,brake||rampBusy,grade,grip,dt,26/drag,12/drag)
    load=air||inHangar||rampBusy||brake?0:Math.min(1,Math.abs(forward)*(.45+Math.max(0,grade*forward)*2.4)+Math.abs(steer)*.3)
    speed=Math.min(world.cutSpeed,Math.max(-world.cutSpeed,speed))
    if(rampBusy)speed=0;
    const turn=brake||rampBusy?0:steer*.32*dt*grip*(Math.abs(speed)>1?Math.sign(speed):1);const yaw=root.rotation.y+turn,travel=speed*dt;
    const x=root.position.x-Math.sin(yaw)*travel,z=root.position.z-Math.cos(yaw)*travel;
    const samples=[[-54,-28],[49,-28],[-54,48],[49,48]].map(([a,b])=>[x+a*scaleX*Math.cos(yaw)+b*Math.sin(yaw),z-a*scaleX*Math.sin(yaw)+b*Math.cos(yaw)]);
    const levels=samples.map(([a,b])=>Math.max(world.caves.floor(a,b,root.position.y),world.caves.level(a,root.position.y,b)-1.35));const low=Math.min(...levels),high=Math.max(...levels);
    // Do not drive the mobile chassis through the original fixed complex.
    const homeBlocked=!away&&Math.abs(x)<125&&z>-105&&z<110;
    const previousX=root.position.x,previousZ=root.position.z,previousYaw=root.rotation.y;
    const y=THREE.MathUtils.damp(root.position.y,(high+low)/2,7,dt)
    // A narrow spire can slip between all four suspension probes.
    if(!air&&!inHangar&&!homeBlocked&&high-low<25&&samples.every(([a,b])=>world.ready(a,b))&&
       (!(turn||travel)||!world.prospect.blocksHull('Fortress',x,y,z,yaw,
         {x:previousX,y:at.y,z:previousZ,yaw:previousYaw}))){
      root.position.set(x,y,z);root.rotation.y=yaw
      left+=travel-turn*52*scaleX;right+=travel+turn*52*scaleX
    }
    else speed=0;
    if(suspension(dt,air||inHangar)||travel||turn){rotateWheels();tracks()}
    if(rampOpen){fitRamp();if(rampAngle<1||limited)checkSweep(occupants)}
    rampAngle=THREE.MathUtils.damp(rampAngle,rampOpen?1:0,5,dt)
    if(rampAngle<.009&&!rampOpen)rampAngle=0
    if(rampAngle>.99&&rampOpen)rampAngle=1
    poseRamp()
    complex.setNight(night);beacon.intensity=night*350;
    const wet=world.water(root.position.x,root.position.z)>root.position.y-.5||Math.abs(root.position.x-riverX(root.position.z))<95;mud=THREE.MathUtils.clamp(mud+(wet?.04:-.004)*dt,0,1);shoeMat.color.set('#536162').lerp(new THREE.Color('#63513c'),mud);
    splatClock+=dt;
    if((root.position.x!==previousX||root.position.z!==previousZ||previousYaw!==root.rotation.y)&&splatClock>.04){
      splatClock=0;
      for(const side of [-55,48]){
        const p=toWorld(side,0,speed<0?-27:48),prev=last[side<0?0:1];
        if(prev.distanceToSquared(p)<3.45)continue;
        prev.copy(p);
        if(world.heightAt(p.x,p.z)>world.water(p.x,p.z)){stamp(p);continue;}
        const mark=splats[splatIndex++%splats.length];
        const level=world.water(p.x,p.z);world.displace(p.x,p.z,root.rotation.y,.24)
        mark.water=true;mark.age=0;mark.mesh.position.set(p.x,level+.16,p.z);
        mark.mesh.rotation.y=root.rotation.y;mark.mesh.scale.set(3,1,4);
        mark.mesh.material.color.set('#c5f7ef');mark.mesh.visible=true;
      for(let j=0;j<2;j++){const drop=drops[dropIndex++%drops.length],outward=Math.sign(side)*(2+j);drop.age=0;drop.position.set(p.x,level+.3,p.z);drop.velocity.set(Math.cos(root.rotation.y)*outward-Math.sin(root.rotation.y)*speed*.12,5+j*2,-Math.sin(root.rotation.y)*outward-Math.cos(root.rotation.y)*speed*.12);}
    }}
    updatePrints(dt);
    for(const mark of splats){if(!mark.mesh.visible)continue;mark.age+=dt;if(mark.age>2.3){mark.mesh.visible=false;continue;}mark.mesh.material.opacity=(1-mark.age/2.3)*.5;if(mark.water)mark.mesh.scale.addScalar(dt*2.8);}
    let airborne=0;drops.forEach((drop,i)=>{drop.age+=dt;if(drop.age<1.1){drop.velocity.y-=12*dt;drop.position.addScaledVector(drop.velocity,dt);dropMatrix.position.copy(drop.position);dropMatrix.scale.setScalar(Math.max(.1,1-drop.age*.65));airborne++;}else{dropMatrix.position.set(0,-10000,0);dropMatrix.scale.setScalar(0);}dropMatrix.updateMatrix();spray.setMatrixAt(i,dropMatrix.matrix);});spray.visible=airborne>0;if(airborne)spray.instanceMatrix.needsUpdate=true;
    return waiting;
  }
  tracks();rotateWheels();step(0,0,0,true,0);
  return {root,follow,...pods,door:ramp,complex,toWorld,floorAt,blocked,overHull,aboard,pad,rampTip,
    effectsStats:()=>({prints:Math.min(cursor,limit),marks:splats.filter(s=>s.mesh.visible).length,drops:drops.filter(d=>d.age<1.1).length,mud}),
    step,orbit(value:boolean){inHangar=value;if(value&&rampOpen){fitRamp();poseRamp()}},park(){speed=load=0;},speed:()=>speed,load:()=>load,
    console:()=>toWorld(26.4,deck+10,-6),entry:()=>toWorld(-25,3,54),
    toggleRamp,
    deck,scaleX,
    rampProgress:()=>rampAngle,rampLimited:()=>limited,
    migratePoint(position:THREE.Vector3){
      const q=root.worldToLocal(position.clone());
      if(q.x<-60||q.x>52||q.z< -36||q.z>74)return;
      if(q.z>20&&q.x>-31&&q.x< -19){
        const old=q.z<=40?10-(q.z-20)*.35:3;
        if(q.z<55&&Math.abs(q.y-old)>2)return;
        q.y+=Math.max(3,deck-(q.z-20)*grade)-old;
      }else if(q.y>=9&&q.z<56)q.y+=deck-10;
      else return;
      q.x*=scaleX;
      position.copy(root.localToWorld(q));
    },
    ramp:()=>rampOpen,
    recover(){inHangar=false;resetPrints();root.position.set(165,0,10);root.rotation.set(0,0,0);speed=0;rampOpen=false;rampAngle=0;limited=false;},
    snapshot:()=>({deck,position:root.position.toArray(),yaw:root.rotation.y,ramp:rampOpen}),
    restore(s:{position:number[];yaw:number;ramp:boolean}){resetPrints();root.position.fromArray(s.position);root.rotation.y=s.yaw;rampOpen=s.ramp;rampAngle=s.ramp?1:0;speed=0;limited=false;if(rampOpen)fitRamp();poseRamp();},
  };
}
