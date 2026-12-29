import * as T from 'three'
import type {Module} from './modules'
import {panel,ring,part,line,layer,batch,Ti,nickel,carbon,joint,Au,ice,windowBlue} from './forge'

const box=new T.BoxGeometry(),amber=0xffaa58
const light=(g:T.Group,c:number,x:number,y:number,z:number,w:number,h:number,d:number)=>
  part(g,c,box,x,y,z,w,h,d,true)
function collar(g:T.Group,c:number,y:number,top:number,bottom:number,h:number,n=24){
  return part(g,c,new T.CylinderGeometry(top,bottom,h,n),0,y,0)
}
function tower(g:T.Group){
  collar(g,joint,-.52,1.5,1.6,1.22,8)
  collar(g,nickel,.35,1.16,1.55,.62,8)
  collar(g,Ti,1.08,.73,1.17,1.1,8)
  collar(g,Au,1.64,.79,.86,.16)
  collar(g,carbon,3.48,.35,.71,3.64)
  for(const sign of [-1,1]){
    for(const a of [-1,1]){
      line(g,Ti,[[sign*1.12,.09,a*.84],[sign*.83,.72,a*.66],[sign*.53,1.96,a*.44],[sign*.25,5.21,a*.21]],.11)
      panel(g,carbon,sign*.99,.16,a*.78,.61,.32,.65)
    }
    panel(g,windowBlue,0,1.12,sign*.92,.79,.51,.16).rotation.x=-sign*.32
    light(g,ice,0,1.13,sign*1.02,.54,.061,.04)
    light(g,ice,sign*.51,3.47,0,.073,3.05,.095).rotation.z=.099*sign
  }
  collar(g,nickel,5.28,.89,.42,.43)
  collar(g,Ti,5.54,.88,.91,.15)
  collar(g,windowBlue,6.15,.59,.59,1.11)
  const sweep=layer(g,'Beacon antenna')
  for(const sign of [-1,1]){
    panel(sweep,Au,sign*.94,6.13,0,.19,1.06,.34)
    light(sweep,ice,sign*1.05,6.13,0,.04,.88,.27)
    light(sweep,ice,0,6.14,sign*.59,.23,.86,.08)
  }
  batch(sweep);g.userData.antenna=sweep
  collar(g,Ti,6.77,.45,1,.29)
  collar(g,Au,7.4,.065,.17,1.12)
  for(const y of [5.68,6.59])ring(g,ice,0,y,0,.84,1,true).rotation.x=Math.PI/2
  light(g,amber,0,7.94,0,.14,.12,.14)
}

// 44 m from edge to edge. All four approach lanes point to the same deck
// centre used by the landing controller, regardless of build rotation.
function deck(g:T.Group){
  panel(g,joint,0,-.15,0,44,.34,44)
  for(let i=0;i<6;i++)for(let j=0;j<6;j++){
    const x=(i-2.5)*7.25,z=(j-2.5)*7.25
    panel(g,i===0||j===0||i===5||j===5?nickel:carbon,x,.09,z,7.21,.18,7.21,.065)
    if(i%2===j%2){
      panel(g,carbon,x,-1.12,z,2.9,1.72,2.9)
      panel(g,nickel,x,-1.94,z,3.6,.28,3.6)
    }
  }
  for(let i=0;i<4;i++){
    const q=Math.PI*i/2,u=Math.sin(q),v=Math.cos(q)
    function strip(c:number,x:number,z:number,w:number,d:number,bright=false,a=0){
      const dx=v*x+u*z,dz=v*z-u*x
      const o=bright?light(g,c,dx,.205,dz,w,.049,d):panel(g,c,dx,.191,dz,w,.023,d,0)
      o.rotation.y=q+a
    }
    strip(Ti,0,20.82,39,.35)
    strip(Au,0,14,11.55,.48)
    strip(Au,9.9,9.9,11.55,.48,false,Math.PI/4)
    for(const sign of [-1,1]){
      strip(ice,sign*17,21.32,3.6,.27,true)
      strip(ice,sign*5.8,21.32,5,.27,true)
      strip(amber,sign*12.3,17,.35,2.5,true)
      for(let j=0;j<3;j++)strip(Ti,sign*1.15,16+j*1.44,2.73,.48,false,-sign*.53)
      panel(g,Ti,v*sign*14+u*21.62,-.28,v*21.62-u*sign*14,7.7,.72,.69).rotation.y=q
    }
    for(let j=-3;j<=3;j++)strip(j%2?joint:Au,10+j*1.08,19.55,.71,1.4,false,.47)
  }
  for(const s of [-1,1])panel(g,Ti,s*3,.197,0,1.5,.033,10,0)
  panel(g,Ti,0,.197,0,4.5,.033,1.52,0)
}
function workshop(g:T.Group,mill:boolean){
  panel(g,carbon,0,.19,0,3.19,.34,1.73)
  panel(g,mill?0x686575:nickel,0,.81,0,3.0,1.05,1.47)
  panel(g,joint,0,1.29,0,3.13,.17,1.63)
  panel(g,Ti,0,1.405,0,3.15,.09,1.68)
  for(const s of [-1,1]){
    for(const v of [-1,1]){
      panel(g,carbon,s*1.31,-.37,v*.61,.44,.86,.4)
      panel(g,Ti,s*1.34,.79,v*.71,.28,1.23,.25)
      panel(g,Au,s*1.34,.85,v*.84,.14,.62,.033,.01)
    }
    if(mill){
      panel(g,joint,-.46,.8,s*.76,1.42,.82,.15)
      for(let i=0;i<5;i++)light(g,amber,-.46,.54+.13*i,s*.84,1.11,.054,.025)
      for(let i=0;i<4;i++)panel(g,carbon,.78,.55+i*.18,s*.76,.71,.082,.1,.02)
    }else{
      for(const x of [-.8,0,.8])panel(g,carbon,x,.8,s*.74,.71,.79,.17)
      panel(g,Ti,0,1.13,s*.8,.6,.46,.13)
      light(g,ice,0,1.08,s*.869,.32,.054,.023)
      line(g,Au,[[1.49*s,.94,-.39],[1.56*s,.95,-.32],[1.56*s,.95,.32],[1.49*s,.94,.39]],.037)
    }
  }
  if(!mill)return
  ring(g,Au,-.52,1.47,0,.57,1.7).rotation.x=Math.PI/2
  part(g,amber,new T.CylinderGeometry(.52,.52,.03,32),-.52,1.46,0,1,1,1,true)
  for(const s of [-1,1])panel(g,nickel,.84,1.9,s*.45,.21,1.03,.22)
  panel(g,carbon,.84,2.4,0,.69,.19,1.16)
  const press=layer(g,'Ore press')
  panel(press,Ti,0,-.2,0,.25,.5,.25)
  panel(press,Au,0,-.48,0,.62,.16,.58)
  batch(press);press.position.set(.84,2.37,0);g.userData.press=press
}

export function outpostModel(g:T.Group,m:Module){
  if(m.k===13)tower(g)
  else if(m.k===14)deck(g)
  else workshop(g,m.k===11)
}
