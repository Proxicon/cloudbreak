import {newBelt,validBelt} from './asteroids.js'
// The carrier origin is its lower keel. World units are metres.
export const ORBIT=1500,CEILING=240000,KEEL=17980,FLOOR=18000
export const worlds=['Home','Ember','Frostfall','Lumina','Inferno','Verdara','Ocean World','Moon']
export const heights=[FLOOR,FLOOR+68,FLOOR+96]
export let CX=42,CZ=-1780
export const pad:[number,number,number]=[CX-300,FLOOR,CZ+308]
export const berth:[number,number,number]=[CX,FLOOR,CZ+174]
export let liftX=CX+116,liftZ=CZ+233
// A single local frame drives hull, walkways, pilots, cargo and docking lanes.
export function setStation(x=42,z=-1780){
 CX=x;CZ=z;liftX=x+116;liftZ=z+233
 pad[0]=x-300;pad[2]=z+308;berth[0]=x;berth[2]=z+174
}
export const bay=(x:number,z:number)=>Math.abs(x-CX)<444&&z-CZ>=72&&z-CZ<=452
export const inBay=(x:number,y:number,z:number)=>bay(x,z)&&y>=FLOOR-1&&y<FLOOR+129
export const orbitMix=(alt:number)=>Math.min(1,Math.max(0,(alt-1200)/7800))
export type Triplet=[number,number,number]
type CallOrigin={position:Triplet,planet:number,yaw:number,flight:string,velocity:number,bay:boolean,wet:boolean}
export function newSky(shipPlace=0){
 return {
  // Cargo on a carrier inherits its location. Never spawn copies at the destination.
  asteroids:undefined as ReturnType<typeof newBelt>|undefined,
  anchor:[42,-1780] as [number,number],reserveETA:0,meridian:shipPlace,fortPlace:0,shipPlace,fortBay:false,shipBay:false,
  flying:false,piloting:false,floating:false,level:0,afterburner:0,
  follow:0,queued:false,portal:0,ignition:0,
  route:'' as ''|'ship'|'fort'|'return'|'launch'|'depart'|'landing',
  leg:0,goal:null as Triplet|null,dispatch:null as CallOrigin|null,
  savedFort:null as Triplet|null, savedYaw:0,source:0,sourceWet:false,sourceRamp:false,
 }
}
export type Sky=ReturnType<typeof newSky>
export function validateSky(a:Sky,place:number,dock:number,ride:string,point:(a:unknown)=>boolean){
 if(!validBelt(a?.asteroids))return false
 const planet=(n:number)=>Number.isInteger(n)&&n>=0&&n<=6
 if(!a||a.anchor!==undefined&&(!Array.isArray(a.anchor)||a.anchor.length!==2||!a.anchor.every(n=>Number.isFinite(n)&&Math.abs(n)<255000))||
   a.reserveETA!==undefined&&(!Number.isFinite(a.reserveETA)||a.reserveETA<0||a.reserveETA>10)||a.meridian!==undefined&&!planet(a.meridian)||!(planet(a.shipPlace)||a.shipPlace===7)||!planet(a.fortPlace)||!planet(a.source)||
   a.afterburner!==undefined&&(!Number.isFinite(a.afterburner)||a.afterburner<0||a.afterburner>1)||
   ![a.fortBay,a.shipBay,a.flying,a.piloting,a.floating,a.queued,a.sourceWet,a.sourceRamp].every(n=>typeof n==='boolean')||
   !Number.isInteger(a.level)||a.level<0||a.level>2||
   ![a.follow,a.portal,a.ignition,a.leg].every(n=>Number.isFinite(n)&&n>=0&&n<=20)||
   !Number.isInteger(a.leg)||a.leg>5||!Number.isFinite(a.savedYaw)||![-1,0,1].includes(dock)||
   !['','ship','fort','return','launch','depart','landing'].includes(a.route)||
   ![a.goal,a.savedFort].every(n=>n===null||point(n)))return false
 const d=a.dispatch
 if(d&&(!planet(d.planet)||!point(d.position)||![d.velocity,d.yaw].every(Number.isFinite)||
    !['park','hover','cruise'].includes(d.flight)||typeof d.bay!=='boolean'||typeof d.wet!=='boolean'||dock<0))return false
 if(a.fortBay&&(a.fortPlace!==(a.meridian??place)||a.flying||a.floating)||a.floating&&a.flying||
    a.shipBay&&(a.shipPlace!==(a.meridian??place)||dock>=0)||dock>=0&&a.shipPlace!==a.fortPlace||
    a.piloting&&(ride||a.fortPlace!==place)||ride==='ship'&&a.shipPlace!==place||
    a.route==='ship'&&ride!=='ship'||(a.route==='landing'||a.route==='launch')&&!a.goal||
    a.route==='return'&&!a.savedFort||a.portal&&!a.savedFort)return false
 return true
}
