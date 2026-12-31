import * as T from 'three';
import {starship} from './starship'
import {fitRoadLights} from './road-lights'
import {railGaugeHalf,railTop} from './rail'
import {alloy,metal,Ti,Au,carbon,nickel,windowBlue,loft,ring,line,panel,batch,oval,layer,range} from './forge'
const cube = new T.BoxGeometry(),
  round = new T.CylinderGeometry(1, 1, 1, 32),
  gem = new T.OctahedronGeometry(),
  cone = new T.ConeGeometry(1, 1, 8);
const mats = new Map<string, T.Material>();
const ink = 0x182935,
  white = 0xe4ece6,
  steel = 0x577081,
  gold = 0xff9836,
  blue = 0x168cff,
  cyan = 0x75faff;
export function group(parent: T.Object3D) {
  const g = new T.Group();
  parent.add(g);
  return g;
}
export function piece(
  g: T.Object3D,
  c: number,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  geo: T.BufferGeometry = cube,
  lit = false,
) {
  const k = c + '-' + lit;
  if (!mats.has(k))
    mats.set(
      k,
      lit
        ? new T.MeshBasicMaterial({ color: c })
        : alloy.has(c)?metal(c):new T.MeshStandardMaterial({ color: c, metalness: 0.34, roughness: 0.43, envMap:metal(Ti).envMap, envMapIntensity:.62 }),
    );
  const m = new T.Mesh(geo, mats.get(k));
  m.position.set(x, y, z);
  m.scale.set(w, h, d);
  g.add(m);
  m.castShadow = !lit;
  m.receiveShadow = true;
  return m;
}
export function trainModel(){
  const train=new T.Group(),turret=group(train),wheels:T.Mesh[]=[]
  const coachBody=layer(train,'Rail coach'),coach=layer(coachBody),detail=layer(coachBody);
  const axles=Array.from({length:10},(_,i)=>{
    const axle=layer(train,'Rail axle');
    axle.position.set(0,1+railTop,2*i-9);
    return axle;
  });
  range(detail,140)
  loft(coach,Ti,[[-10.6,3,.98,1.05],[-10.42,3,2.81,1.3],[-9,3.4,3.44,1.61],[8,3.4,3.44,1.61],[10.5,3.1,3.22,1.42]],.36);
  loft(coach,carbon,[[-9.71,4.15,2.9,.17],[-8.48,5.02,3,1.38],[-6.5,5.14,3.1,1.61],[-1,5.1,3.1,1.44],[-.46,4.83,2.8,.87]],.39)
  loft(coach,windowBlue,[[-9.54,4.8,2.78,.24],[-8.36,5.62,3.09,.74],[-5.03,5.72,3.16,.64]],.34)
  for(const s of [-1,1]){
    for (const axle of axles) {
      const wheel = group(axle);
      wheel.position.x=s*railGaugeHalf;
      piece(wheel, ink, 0, 0, 0, 1, 1.45, 1, round).rotation.z = Math.PI / 2;
      piece(wheel, steel, s * .8, 0, 0, .78, .23, .78, round).rotation.z = Math.PI / 2;
      wheels.push(piece(wheel, gold, s * .94, 0, 0, 0.1, 1.22, 0.18));
      const rim=ring(wheel,Au,.94*s,0,0,.64,.8);
      rim.rotation.y=Math.PI/2;
      range(rim,140);
    }
    line(coach,Au,[[s*2.2,3.2,-10.4],[s*3.46,3.25,-8],[s*3.49,3.22,5],[s*3.22,3.28,10.42]],.125)
    panel(coach,nickel,s*3.31,2.4,0,.4,.38,19.9)
    for(let i=0;i<20;i++)panel(detail,carbon,s*3.418,3.95,.1+i*.43,.17,.92,.23,0).rotation.x=-.22;
    panel(coach,carbon,s*2.18,3.04,10.49,1.3,.86,.17)
    line(detail,Au,[[s*2.79,4.85,-9.58],[s*2.99,6.19,-8.45],[s*2.77,6.6,-5.37]],.061)
  }
  panel(coach,carbon,0,1.76,0,6.2,1.31,21)
  batch(coach);batch(detail,false)
  fitRoadLights(coachBody,'Rail')
  turret.position.set(0, 6, 2);
  piece(turret, steel, 0, 0, 0, 3, 2.2, 3, round);
  piece(turret, white, 0, 0.9, -4, 1.42, 1.42, 10);
  piece(turret, gold, 0, 0.9, -8, 0.96, 2, 0.96, round).rotation.x = Math.PI / 2;
  return {train,coachBody,axles,turret,wheels}
}

export function models(root: T.Group) {
  const ship=group(root)
  const {hull,lift,ramp,legs,jets}=starship(ship)
  const {train,coachBody,axles,turret,wheels}=trainModel()
  root.add(train)
  const tool=group(root)
  piece(tool, steel, 0, 0, 0, 0.16, 0.17, 0.48);
  piece(tool, white, 0, 0.06, 0, 0.18, 0.09, 0.39);
  piece(tool, ink, 0, -0.12, 0.14, 0.13, 0.28, 0.12).rotation.x = -0.3;
  piece(tool, cyan, 0, 0.02, -0.25, 0.052, 0.28, 0.052, round, true).rotation.x = Math.PI / 2;
  piece(tool, blue, 0, 0.13, 0.03, 0.05, 0.05, 0.23, cube, true);
  for (let j=0;j<4;j++)ring(tool,j===2?Au:carbon,0,.01,-.244-j*.033,.072,.095)
  for(const s of [-1,1])panel(tool,Ti,s*.085,-.004,.033,.031,.099,.33)
  oval(tool,carbon,0,-.131,.131,.103,.084,.122)
  for(let j=0;j<4;j++)oval(tool,nickel,-.06,-.09-j*.034,.095,.049,.026,.076)
  batch(tool,false)
  const pads = [0, 1].map(() => {
    const g = group(root);
    piece(g, ink, 0, 0.07, 0, 2, 0.16, 2, round);
    piece(g, cyan, 0, 0.17, 0, 1.66, 0.05, 1.66, round, true);
    piece(g, steel, 0, 0.21, 0, 1.5, 0.06, 1.5, round);
    for (const s of [-1, 1]) {
      piece(g, white, s * 1.82, 1.34, 0, 0.38, 2.8, 0.6).rotation.z = -s * 0.13;
      piece(g, blue, s * 1.63, 2.99, 0, 0.4, 1.4, 0.7).rotation.z = s * 0.76;
      piece(g, cyan, s * 1.55, 1.35, 0, 0.08, 2.48, 0.22, cube, true);
    }
    for(const r of [1.23,1.77])ring(g,Au,0,.235,0,r,.65).rotation.x=Math.PI/2
    for(let i=0;i<12;i++){
      const t=i*Math.PI/6
      panel(g,nickel,Math.sin(t)*1.36,.244,Math.cos(t)*1.36,.088,.03,.49,0).rotation.y=t
    }
    batch(g)
    piece(g, cyan, 0, 3.47, 0, 2.6, 0.18, 0.45, cube, true);
    return g;
  });
  return { hull,lift,ship, ramp, train, coachBody, axles, turret, tool, jets, legs, wheels, pads };
}
export const relicNames = [
  'Rover',
  'Sun crystal',
  'Meteorite',
  'Frozen egg',
  'Ice crown',
  'Fossil',
  'Moon orb',
  'Star seed',
  'Alien prism',
  'Lava heart',
  'Black idol',
  'Fire crystal',
  'Golden mask',
  'Compass',
  'Ancient tooth',
  'Pearl Compass','Crown of Kelp','Trench Sun',
];
export function relic(parent: T.Group, i: number) {
  const g = group(parent),
    color = [gold, cyan, 0xeb68ff, 0xff5031, 0x95ff57,0xffd466][Math.floor(i / 3)];
  piece(g, ink, 0, 0.22, 0, 1, 0.45, 1, round);
  piece(g, color, 0, 0.5, 0, 0.92, 0.11, 0.92, round, true);
  piece(g, color, 0, 1.4, 0, 0.5, 0.68, 0.5, [gem, cone, round][i % 3], true);
  for (let a = 0; a < 3 + (i % 5); a++) {
    const t = (a * 2 * Math.PI) / (3 + (i % 5));
    piece(
      g,
      white,
      0.6 * Math.cos(t),
      1.25,
      0.6 * Math.sin(t),
      0.12,
      0.55 + i * 0.025,
      0.12,
      cone,
    ).rotation.z = Math.cos(t) * 0.31;
  }
  const hoop=ring(g,Au,0,1.41,0,.88,.84)
  hoop.rotation.set(i%2?.51:-.51,i*.87,i*.315)
  if(i%3===0)oval(g,Ti,0,1.37,0,.48,.46,.47)
  else ring(g,Ti,0,1.4,0,.72,.74).rotation.x=Math.PI/2
  batch(g,false)
  return g;
}
