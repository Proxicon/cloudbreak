import './replay.mjs';
import * as T from 'three';
import assert from 'node:assert/strict';
const { createFortress } = await import('./qa-fortress.mjs');
const { createNavigation } = await import('./qa-navigation.mjs');
let ground = () => 0;
const heightAt = (x, z) => ground(z - 65);
let grip=1
const dry=()=>-1000
const f = createFortress(new T.Scene(), {
  heightAt, ready: () => true, water: dry, displace() {}, grip:()=>grip, cutSpeed:Infinity,
  prospect:{blocksHull:()=>false},
  caves:{floor:heightAt,level:dry,roof:()=>Infinity}
});
const nav = createNavigation(heightAt, f.floorAt, [], [], f.blocked);
const frames = (n) => {
  while (n--) f.step(0.016, 0, 0, true, 0);
};
for (const [name, shape] of [
  ['downhill', (d) => -Math.max(0, d) * 0.46],
  ['uphill', (d) => Math.max(0, d) * 0.46],
  ['ridge', (d) => Math.max(0, 7 - Math.abs(10 - d) * 0.55)],
  ['drop', (d) => -Math.min(16, Math.max(0, d) * 1.4)],
]) {
  ground = shape;
  nav.moveTo(f.toWorld(-25, 3, 50));
  assert(f.toggleRamp());
  frames(92);
  const tip = f.rampTip();
  console.log(name, tip.toArray(), heightAt(tip.x, tip.z));
  assert(Math.abs(tip.y - heightAt(tip.x, tip.z)) < 0.001);
  for (let i = 0; i < 390; i++) {
    nav.walk(0.016, Math.PI, 1, 0, false);
    if (i === 67) assert(!f.toggleRamp([nav.player]));
  }
  assert(nav.player.z > tip.z + 2);
  assert(f.toggleRamp([nav.player]));
  frames(90);
}
ground = (d) => (d >= 8 ? 20 : 0);
assert(f.toggleRamp());
frames(90);
assert(f.rampTip().z < 73);
assert(f.toggleRamp());
frames(90);
ground = (d) => 0;
nav.moveTo(f.toWorld(48, 16, 35));
for (let i = 0; i < 35; i++) nav.walk(0.016, 0, 0, 1, true);
assert(nav.player.x < 208);
nav.jump(true);
for (let i = 0; i < 145; i++) nav.walk(0.016, 0, 0, 1, true);
assert(nav.player.x > 210 && nav.player.y === 0);
console.log('Ramp walking, occupied guard, wall stop and side jump PASS');
const obstruction = f.toWorld(-25, 0, 66);
const users = [nav.player, obstruction];
assert(f.toggleRamp(users));
for (let i = 0; i < 90; i++) f.step(0.016, 0, 0, true, 0, users);
assert(f.rampLimited() && f.rampTip().z < obstruction.z - 2);
obstruction.x += 15;
f.step(0.016, 0, 0, true, 0, users);
assert(!f.rampLimited() && f.rampTip().z === 83);
console.log('ATV obstruction and automatic extension PASS');
function braking(traction){
 f.recover()
 grip=1
 for(let i=0;i<90;i++)f.step(.05,1,0,false,0)
 const start=f.root.position.z
 grip=traction
 for(let i=0;i<60;i++)f.step(.05,0,0,true,0)
 return start-f.root.position.z
}
const dryStop=braking(1),snowStop=braking(.53)
assert.ok(dryStop>0&&snowStop>dryStop)
console.log('Fortress stopping distance in metres',{dryStop,snowStop})
