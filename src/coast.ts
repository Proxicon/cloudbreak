import {leaves} from './grove'
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'
import * as T from 'three'
import {springs,streamZ} from './headwaters'
import {hash,shore,track} from './terrain-data'
// A bowed trunk and a crown of individually tapered leaflets. The same
// geometry is shared by each instance on a tile.
function palm(fine:boolean){
 const positions:number[]=[],colours:number[]=[]
 type V=[number,number,number]
 function strip(a:V,b:V,c:V,d:V,tone:V){
   positions.push(...a,...b,...c,...c,...b,...d)
   for(let i=0;i<6;i++)colours.push(...tone)
 }
 const rings=fine?13:6, sides=fine?8:5
 const stem=(t:number,a:number):V=>[t*t*1.55+(.35-.18*t)*Math.sin(a),t*11-.32,(.35-.18*t)*Math.cos(a)]
 for(let i=0;i<rings;i++)for(let j=0;j<sides;j++){
   const a=j*6.283/sides,b=(j+1)*6.283/sides,t=i/rings,u=(i+1)/rings
   strip(stem(t,a),stem(t,b),stem(u,a),stem(u,b),i%2?[.21,.127,.067]:[.28,.189,.106])
 }
 const fronds=fine?16:10
 for(let i=0;i<fronds;i++){
   const yaw=i*2.4,rx=Math.cos(yaw),rz=Math.sin(yaw),droop=1.21+i*.428,length=4.8+i%4*.68
   const leaf=(t:number,w:number,h=0):V=>[1.55+rx*t*length-rz*w,10.6+t*4.37-droop*t*t+h,rz*t*length+rx*w]
   const segments=fine?22:6
   const tint:V=[.061+.019*(i%4),.34-.014*i,.026]
   for(let j=0;j<segments;j++){
     const a=j/segments,b=(j+1)/segments,w=Math.sin(a*3.14159)**.61*(.97+.32*hash(i,j,25))
     strip(leaf(a,-.048),leaf(a,.048),leaf(b,-.035),leaf(b,.035),[.23,.33,.05])
     for(const s of [-1,1]){
       const k=hash(i,j,87)
       strip(leaf(a,0),leaf(b,0),leaf(a+.082,w*s,-w*(.37+.66*k)),leaf(b+.074,w*s,-w*(.48+.68*k)),[tint[0]*(.7+.64*k),tint[1]*(.73+.44*k),tint[2]])
     }
   }
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
 g.setAttribute('color',new T.Float32BufferAttribute(colours,3))
 g.computeVertexNormals()
 return g
}
export function islandGroves(){
 const original=new T.IcosahedronGeometry(1,4)
 original.deleteAttribute('normal');original.deleteAttribute('uv')
 const boulder=mergeVertices(original)
 original.dispose()
 const p=boulder.getAttribute('position')
 for(let i=0;i<p.count;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
   const r=1+.142*Math.sin(x*5+y*2)*Math.sin(z*5-y*3)+.027*Math.cos(z*14+x*7+y*12)
   // Cut asymmetrical faces into the shoulders. The buried foot widens downhill.
   const foot=1.09-.21*y+.048*Math.cos(y*15+z*2)
   const face=Math.max(-.79,Math.min(.84,x*r+.12*z))
   const cap=Math.min(.67+.13*x,y*r,.99-.41*z)+.08*x-.078*z+.035*Math.sin(13*x+7*z)
   p.setXYZ(i,face*foot,cap,Math.min(.83+.09*y,z*r)*foot)
 }
 boulder.computeVertexNormals()
 const basalt=new T.MeshStandardMaterial({color:0x686963,roughness:.71})
 basalt.userData.surface=7
 const near=palm(true),far=palm(false),forest=leaves(true,true),ridge=leaves(true,false),fern=leaves(false,true)
 const material=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.9})
 material.userData.surface=11
 const canopy=material.clone();canopy.userData.surface=12
 const dummy=new T.Object3D()
 return (group:T.Group,cx:number,cz:number,fine:boolean,bed:(x:number,z:number)=>number,cleared:Set<string>)=>{
   if(cz<21&&!(cz< -17&&cz> -35&&cx>5&&cx<18))return false
   if(cz>0&&Math.abs(cz*128+64-shore(cx*128+64)+197)>510)return false
   const trees=new T.InstancedMesh(fine?near:far,material,64)
   const positions:{x:number,z:number,visible:boolean}[]=[]
   let count=0
   const spring=springs[cz*128+64> -2978?0:cz*128+64> -3608?1:2]
   if(fine){
     const stones=new T.InstancedMesh(boulder,basalt,466)
     let n=0
     const roots:{x:number,z:number,visible:boolean}[]=[]
     for(let i=0;i<196;i++){
       const x=(cx+hash(i,cz,cx+419))*128,z=(cz+hash(cx,i,cz+68))*128
       const d=z<0?Math.abs(z-streamZ(x,spring)):Math.abs(z-shore(x))
       if(z<0?(d>95||d<14||x>spring.x+154||x<880):(d>180||hash(i,cx,87)<(d<26?.74:.82)))continue
       const y=bed(x,z)
       if(track(x,z).d<15||y<(z<0?23:-3)||cleared.has(Math.floor(x/4)+','+Math.floor(z/4)))continue
       const a=hash(i,cx,14),r=z<0?Math.min((d-12)*.368,1.6+8.8*a*a):.24+(d>37?7.4:2.77)*a*a
       dummy.position.set(x,y-(z<0?.33:.28)*r,z)
       dummy.rotation.set(.36*hash(i,4,cz)-.2,hash(i,cx,5)*6.28,.29*hash(i,6,cx)-.14)
       dummy.scale.set(r*(1.47+.64*a),r*(.62+hash(i,cz,90)*.93),r*1.21);dummy.updateMatrix()
       roots.push({x,z,visible:true});stones.setMatrixAt(n++,dummy.matrix)
     }
     // Pebble clusters break up the join between the flood grid and the bank.
     // Sample height for every stone, including after a bank has been blasted.
     if(cz<0)for(let i=0;i<32;i++){
       const x=cx*128+i*4+2
       if(x<900||x>spring.x+36)continue
       const axis=streamZ(x,spring)
       for(const sign of [-1,1]){
         const spread=hash(i,cz,71+sign)
         const z=axis+sign*(8.7+spread*5.6)
         if(Math.floor(z/128)!==cz||track(x,z).d<16)continue
         const y=bed(x,z)
         if(y<22||Math.abs(bed(x-2,z)-y)>3.6||Math.abs(bed(x+2,z)-y)>3.6)continue
         if(cleared.has(Math.floor(x/4)+','+Math.floor(z/4)))continue
         const r=.45+2.18*hash(i,cx,61+sign)**2
         dummy.position.set(x,y-.18*r,z)
         dummy.rotation.set(.19*sign,i*1.28,.16*spread)
         dummy.scale.set(r*1.32,r*(.68+spread*.44),r)
         dummy.updateMatrix()
         roots.push({x,z,visible:true});stones.setMatrixAt(n++,dummy.matrix)
       }
     }
     // Exposed rock strata follow surviving vertical bed faces. Rebuilding
     // this tile after an edit removes unsupported ledges with their roots.
     if(cz<0)for(const lip of [416,312,208,124]){
       const x=spring.x-lip+2
       if(Math.floor(x/128)!==cx)continue
       for(const sign of [-1,1])for(let j=0;j<10;j++){
         const z=streamZ(x,spring)+sign*(13.25+4.24*j+hash(x,j,23))
         if(Math.floor(z/128)!==cz||cleared.has(Math.floor(x/4)+','+Math.floor(z/4)))continue
         const lo=bed(x-2,z),hi=bed(x+2,z),height=hi-lo
         if(height<8||height>42||lo<9||track(x,z).d<15)continue
         const layers=Math.ceil(height/8.4)
         for(let k=0;k<layers&&n<466;k++){
           const a=hash(x+j,k,cz),u=(k+.42)/layers
           const at=x+(u-.5)*4
           dummy.position.set(at,lo+height*u,z)
           dummy.rotation.set(sign*.13+.22*a,.47*hash(j,k,x),a*.32-.19)
           dummy.scale.set(1.6+a*2.37,height/layers*(.73+.38*a),2.42+1.68*hash(j,k,cz))
           dummy.updateMatrix();roots.push({x:at,z,visible:true});stones.setMatrixAt(n++,dummy.matrix)
         }
       }
     }
     if(n){stones.count=n;stones.userData.fadeDistance=510;stones.name='Gorge basalt';stones.userData.positions=roots;stones.castShadow=true;stones.computeBoundingSphere();group.add(stones)}else stones.dispose()
   }
   for(let i=0;i<64;i++){
     const x=(cx+hash(cx,i,cz+710))*128,z=(cz+hash(i,cz,cx+823))*128
     const y=bed(x,z)
     if(y<2.6||track(x,z).d<13||cleared.has(Math.floor(x/4)+','+Math.floor(z/4)))continue
     if(z>0&&(z<shore(x)-236||z>shore(x)+1))continue
     if(z<0&&(Math.abs(z-streamZ(x,spring))<18||y<25||Math.abs(bed(x+2,z)-y)>1.75))continue
     dummy.position.set(x,y-.57,z)
     dummy.rotation.set(.09*hash(i,3,cx),6.28*hash(i,cx,cz),hash(5,i,cx)*.4-.2)
     dummy.scale.setScalar(i%4===0?.28+hash(cx,cz,i)*.25:.77+hash(cx,cz,i)*1.35);dummy.updateMatrix()
     trees.setColorAt(count,new T.Color(.85+.29*hash(i,cx,42),.73+.44*hash(i,cz,69),.77+hash(i,cz,86)*.44));trees.setMatrixAt(count++,dummy.matrix);positions.push({visible:true,x,z})
   }
   // Independent deterministic layers. Render LOD never changes the source
   // coordinates, the collision bed or the keys used by the crusher.
   for(const tall of [true,false]){
     if(!fine&&!tall)continue
     const limit=tall?78:214
     const batch=new T.InstancedMesh(tall?(fine?forest:ridge):fern,tall?canopy:material,limit+64)
     const roots:typeof positions=[]
     for(let i=0;i<limit;i++){
       const x=(cx+hash(i,cz,cx+(tall?2087:677)))*128
       const z=(cz+hash(cx,i,cz+(tall?767:243)))*128
       const distance=z<0?Math.abs(z-streamZ(x,spring)):shore(x)-z
       if(distance<(tall?(z<0?47:44):z<0?11:4)+6*Math.sin(x*.14+z*.23))continue
       const y=bed(x,z)
       if(y<(z<0?23:2.33)||track(x,z).d<14||cleared.has(Math.floor(x/4)+','+Math.floor(z/4)))continue
       const slope=Math.abs(bed(x+2,z)-y)+Math.abs(bed(x,z-2)-y)
       if(slope>(tall?3.94:2.08)&&!(z<0&&!tall&&slope<6.2&&distance>12))continue
       const vigour=hash(cx*128+i,cz,98)
       const size=tall?.77+vigour*1.18:.24+vigour*1.27
       dummy.position.set(x,y-(tall?.31:.08),z)
       dummy.rotation.set(.18*(vigour-.5),hash(i,cx,741)*6.28,.19*hash(i,cz,124)-.09)
       dummy.scale.set(size*(1.06+.36*hash(i,cx,762)),size,size)
       dummy.updateMatrix()
       batch.setMatrixAt(roots.length,dummy.matrix)
       const a=hash(cx,cz,i+924)
       batch.setColorAt(roots.length,new T.Color(.64+.73*a,.77+.35*a,1.15-.46*a))
       roots.push({visible:true,x,z})
     }
     if(!tall&&cz<0)for(let i=0;i<64;i++){
       const x=cx*128+2*i+hash(i,cz,85)
       const sign=(i%2===0?1:-1)
       const z=streamZ(x,spring)+sign*(10.7+hash(i,cz,214)*7.8)
       if(Math.floor(z/128)!==cz||x<900||x>spring.x+51||track(x,z).d<16)continue
       const y=bed(x,z)
       if(y<23||Math.abs(bed(x+2,z)-y)>4||cleared.has(Math.floor(x/4)+','+Math.floor(z/4)))continue
       dummy.rotation.set(-.21*sign,i*1.38,.08)
       dummy.position.set(x,y-.12,z)
       dummy.scale.setScalar(.39+hash(i,cx,341)*.84);dummy.updateMatrix()
       batch.setMatrixAt(roots.length,dummy.matrix)
       batch.setColorAt(roots.length,new T.Color(.77,1,.94))
       roots.push({x,z,visible:true})
     }
     if(roots.length){
       batch.count=roots.length;batch.userData.positions=roots
       batch.userData.fadeDistance=tall?776:510
       batch.name=tall?'Ridge forest':'Riverbank rosettes'
       if(!tall)batch.userData.rest=batch.instanceMatrix.array.slice()
       batch.castShadow=fine;batch.computeBoundingSphere();group.add(batch)
     }else batch.dispose()
   }
   if(count){trees.count=count;trees.userData.fadeDistance=776;trees.name='Island palms';trees.userData.positions=positions;trees.castShadow=fine;trees.computeBoundingSphere();group.add(trees)}else trees.dispose()
   return cz<0||Math.abs(cz*128+64-shore(cx*128+64))<305
 }
}
