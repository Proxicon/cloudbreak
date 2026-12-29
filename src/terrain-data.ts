import {landscape, homeRegion, radii, canonical} from './globe'
import {exposure,mineral} from './strata'
import {lunarColour} from './lunar-surface.js'
import {landform} from './landforms'
import {freshGeology,retainWeight} from './geology.js'
export type Geology={version:number,preserved:number[],sites:number[][],revision:number,wear:Record<string,number>,shower:number,dry:number,spent:number,last:number,vacant:boolean}
import {highlands} from './headwaters'
export const LIMITS = { x: 9216, z: 8448, chunk: 128, step: 4, near: 4, far: 6 };
export type Edits = Record<string, Float32Array>;
export const key = (x: number, z: number) => `${x},${z}`;
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export function hash(x: number, z: number, seed: number) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ seed;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise(x: number, z: number, s: number) {
  const ix = Math.floor(x),
    iz = Math.floor(z),
    u = smooth(0, 1, x - ix),
    v = smooth(0, 1, z - iz);
  return (
    (hash(ix, iz, s) * (1 - u) + hash(ix + 1, iz, s) * u) * (1 - v) +
    (hash(ix, iz + 1, s) * (1 - u) + hash(ix + 1, iz + 1, s) * u) * v
  );
}
export const riverX = (z: number) => 660 + Math.sin(z / 310) * 110;
export const damZ=-2048, damX=Math.round(riverX(damZ))
export const shore=(x:number)=>3710+180*Math.sin(x/480)+80*Math.sin(x/127)
export const oceanAt=(id:number,x:number,z:number)=>id===2||id===6||!id&&(!homeRegion(x,z)||z>shore(x)-26)
export function lakeWidth(z:number){
 return 84+390*smooth(0,680,damZ-z)*smooth(-4350,-3460,z)
}
export function biome(x: number, z: number) {
  if(z>shore(x)-65)return 'Sunrise Coast'
  if(z<damZ&&z>-4400&&Math.abs(x-riverX(z))<lakeWidth(z)+65)return 'Beacon Reservoir'
  return Math.hypot(x, z) < 470
    ? 'Desert valley'
    : Math.abs(x - riverX(z)) < 65
      ? 'Riverlands'
      : noise(x / 550, z / 550, 718) > 0.48
        ? 'Woodland'
        : 'Grasslands';
}
export const X = [-8704, -160, 8704],
  Z = [-7936, 148, 7936];
export const planet = (seed: number) => (seed < 0 ? -seed % 10 : 0);
export const palette = [
  [0, 0, 0],
  [0.92, 0.24, 0.08],
  [0.43, 0.79, 1],
  [0.43, 0.13, 0.69],
  [0.13, 0.095, 0.14],
  [0.09, 0.48, 0.18],[0.95,0.79,0.43],[.42,.43,.46],
];
export function track(x: number, z: number) {
  if(Math.abs(x)>8720||Math.abs(z)>7952)return {d:Infinity,y:3}
  const dx = Math.min(...X.map((a) => Math.abs(a - x))),
    dz = Math.min(...Z.map((a) => Math.abs(a - z)));
  const along = dx < dz ? z : x;
  const dip = dx < dz && x < 0 && x > -500 ? smooth(0, 520, along - 1500) * smooth(0, 520, 3300 - along) : 0;
  return { d: Math.min(dx, dz), y: 3 - 34 * dip + 12*Math.max(smooth(3210,3530,z), (1-smooth(70,310,Math.abs(x-riverX(z))))*(1-smooth(50,100,dz))) };
}
export class TerrainData {
  edits: Edits = {};
  geology:Geology
  private frozen=new Set<number>()
  retained(x:number,z:number){return retainWeight(this.frozen,x,z)<1}
  restoreGeology(state?:Geology){
    this.geology=state??freshGeology()
    this.frozen=new Set(this.geology.preserved)
    this.cache=undefined
  }
  constructor(
    public seed: number,
    public home: Float32Array,
    state?:Geology,
  ){
    this.geology=state??freshGeology()
    if(state)this.frozen=new Set(state.preserved)
  }
  raw(x:number,z:number,classic=false,meridian=false,legacyIce=false){
    const base=this.original(x,z,classic,meridian,legacyIce)
    if(classic||meridian||legacyIce||!this.geology.version||base<=-3)return base
    const id=planet(this.seed),half=Math.PI*radii[id]
    // Fade back to the shared spherical relief across the date line and poles.
    const fade=Math.min(half-Math.abs(x),half/2-Math.abs(z))
    if(fade<=0)return base
    return landform(x,z,base,id,this.seed,id?0:riverX(z),id?0:shore(x),smooth(0,350,fade)*retainWeight(this.frozen,x,z))
  }
  private original(x:number,z:number,classic=false,meridian=false,legacyIce=false):number {
    if(planet(this.seed)===7)return landscape(x,z,this.seed,7)
    if(!classic && !homeRegion(x,z)){
      const id=planet(this.seed), R=radii[id]
      if(Math.abs(x)>R*Math.PI||Math.abs(z)>R*Math.PI/2){
        const at=canonical(x,z,R)
        return this.original(at.x,at.z,false,false,legacyIce)
      }
      const base=landscape(x,z,this.seed,id,legacyIce)
      const distance=Math.max(Math.abs(x)-LIMITS.x,Math.abs(z)-LIMITS.z)
      if(distance>=1100)return base
      const old=this.original(clamp(x,-LIMITS.x,LIMITS.x),clamp(z,-LIMITS.z,LIMITS.z),false,false,legacyIce)
      return old+(base-old)*smooth(0,1100,distance)
    }
    const n = noise(x / 160, z / 160, this.seed),
      large = noise(x / 470, z / 470, this.seed + 41);
    const p = planet(this.seed);
    if (p) {
      const ridge = 1 - Math.abs(large * 2 - 1),
        f = noise(x / 55, z / 55, this.seed + 333);
      if(p===6){
        const d=Math.hypot(x-42,z-62),lane=1-smooth(185,420,Math.abs(x-42))
        const deep=16+smooth(240,1400,d)*155+smooth(1150,1750,z)*145
        const shelf=8-(deep+8)*smooth(70,235,d)
        const sea=-deep+24*(n-.6)+78*(large-.6)+smooth(.58,.79,large)*(deep+45)
        const w=smooth(205,430,d)*(1-lane)
        return shelf*(1-w)+sea*w+smooth(90,200,d)*(f-.5)*5
      }
      if (p === 1) return 6 + n * 24 + smooth(0.38, 0.59, large) * 104 + f * 5;
      if(p===2){
        const island=4+smooth(.36,.78,large)*(52+n*129)+f*2
        if(legacyIce)return island
        const depth=75+54*n+21*f
        const shelf=smooth(220,460,Math.hypot(x,z))*(1-smooth(.58,.79,large))
        return island-(island+depth)*shelf
      }
      if (p === 3) return 9 + large * 45 + ridge ** 5 * 79 + n * 19 + f * 3;
      if (p === 4) return 3 + Math.pow(ridge, 4) * (100 + n * 85) + n * 21 + f * 6;
      return 5 + Math.floor(large * 6) * 9 + smooth(0.45, 0.73, n) * 57 + f * 4;
    }
    let height = 5 + n * 17 + Math.sin(x / 110) * 2 + Math.max(0, large - 0.54) * 280;
    const forest = classic?Math.hypot(x,z)>=470&&Math.abs(x-riverX(z))>=65&&noise(x/550,z/550,718)>.48:biome(x,z)==='Woodland';
    if (forest) height *= 0.8;
    const rd = Math.abs(x - riverX(z));
    height = height * smooth(18, 75, rd) - 3 * (1 - smooth(15, 40, rd));
    // Regular shallow fords keep the whole river traversable by the fortress.
    const ford = Math.abs(Math.sin(z / 260));
    if(rd<45)height+=Math.max(0,-.6-height)*(1-smooth(.15,.30,ford));
    if (x >= -576 && x <= 576 && z >= -672 && z <= 384) {
      const ix = clamp(Math.round((x + 576) / 4), 0, 288),
        iz = clamp(Math.round((z + 672) / 4), 0, 264);
      const blend = 1 - smooth(0, 90, Math.max(Math.abs(x) - 486, z - 294, -z - 582));
      height = height * (1 - blend) + this.home[iz * 289 + ix] * blend;
    }
    const pad = 1 - smooth(0, 25, Math.max(-100 - x, x - 230, -65 - z, z - 125));
    height *= 1 - pad;
    // North and east access roads are broad enough for the 110-unit chassis.
    const north = (1 - smooth(50, 85, Math.abs(x - 155))) * (1 - smooth(0, 80, z - 110));
    const east = (1 - smooth(50, 85, Math.abs(z - 65))) * smooth(80, 150, x);
    const grade = Math.max(north, east);
    height = height * (1 - grade) + Math.max(-0.5, 3 * Math.sin((x + z) / 450)) * grade;
    if(rd<45)height=Math.min(height,-.6+smooth(23,45,rd)*12)
    if(rd<45)height+=(-.6+smooth(28,45,rd)*3-height)*(1-smooth(52,84,Math.abs(z-65)))*(1-smooth(39,45,rd))
    const edge = smooth(0, 70, Math.max(Math.abs(x) - (LIMITS.x - 90), Math.abs(z) - (LIMITS.z - 90)));
    const { d, y } = track(x, z);
    if(classic)return height+edge*90+(d<54?(Math.min(height,Math.min(3,y)-1)-height)*(1-smooth(14,54,d)):0)
    if (d < 54) height = height + (Math.min(height, y - 1) - height) * (1 - smooth(14, 54, d));
    if(z<damZ+135 && z>-4890 && rd<650){
      const width=lakeWidth(z), w=(1-smooth(width+32,width+95,rd))*smooth(-4890,-4470,z)*(1-smooth(damZ+32,damZ+130,z))
      const bottom=-7-50*smooth(100,365,width)+2*n
      const bank=bottom+(43-bottom)*smooth(width*.70,width+18,rd)
      height+=(bank-height)*w
    }
    if(!meridian&&x>580&&z< -2300)height=highlands(x,z,height,riverX(z)+lakeWidth(z),n)
    const south=z-shore(x)
    if(south>-125){
      const w=smooth(-125,-16,south)
      const shelf=3-12*smooth(-18,98,south)-smooth(92,1300,south)*(80+large*140)+smooth(370,790,south)*smooth(.684,.83,large)*280
      height+=(shelf-height)*w
      if(rd<65)height=Math.min(height,-3+smooth(25,65,rd)*14)
    }
    height+=edge*90*(1-smooth(3900,4250,z))
    // Reserve rail clearance after highland, shore and dam generation too.
    if(d<24)height+=(Math.min(height,y-1)-height)*(1-smooth(11,24,d))
    return height;
  }
  // Cache the immutable remote terrain only. Edit arrays are checked first.
  // A fixed-size direct map bounds memory during a complete circumnavigation.
  private cache?:{tag:Float64Array;value:Float64Array}
  vertex(gx: number, gz: number) {
    const cx = Math.floor(gx / 32),
      cz = Math.floor(gz / 32),
      values = this.edits[key(cx, cz)];
    const v = values?.[(gz - cz * 32) * 32 + gx - cx * 32];
    if(v===undefined||!Number.isFinite(v)){
      if(homeRegion(gx*4,gz*4)&&planet(this.seed)!==7)return this.raw(gx*4,gz*4)
      const cache=this.cache??={tag:new Float64Array(65536),value:new Float64Array(65536)}
      const id=(gx+131072)*262144+gz+131072
      const slot=(Math.imul(gx,73856093)^Math.imul(gz,19349663))&65535
      if(cache.tag[slot]!==id){
        cache.value[slot]=this.raw(gx*4,gz*4)
        cache.tag[slot]=id
      }
      return cache.value[slot]
    }
    if(!planet(this.seed)){
      const line=track(gx*4,gz*4)
      if(line.d<10)return Math.min(v,line.y-1)
    }
    return v
  }
  height(x: number, z: number) {
    const gx = x / 4,
      gz = z / 4,
      ix = Math.floor(gx),
      iz = Math.floor(gz),
      u = gx - ix,
      v = gz - iz;
    const a = this.vertex(ix, iz),
      b = this.vertex(ix + 1, iz),
      c = this.vertex(ix, iz + 1),
      d = this.vertex(ix + 1, iz + 1);
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
  // Keep the old substrate locally beneath occupied Frontier sites. Player edits win.
  retainFoundation(x:number,z:number,radius:number){
    for(let j=Math.floor((z-radius)/4);j<=Math.ceil((z+radius)/4);j++)
      for(let i=Math.floor((x-radius)/4);i<=Math.ceil((x+radius)/4);i++){
        if(Math.hypot(i*4-x,j*4-z)>radius)continue
        const cx=Math.floor(i/32),cz=Math.floor(j/32),k=key(cx,cz),index=(j-cz*32)*32+i-cx*32
        if(Number.isFinite(this.edits[k]?.[index]))continue
        const h=this.raw(i*4,j*4,false,false,true)
        if(h!==this.raw(i*4,j*4))(this.edits[k]??=new Float32Array(1024).fill(NaN))[index]=h
      }
  }
  protected(x: number, z: number) {
    return !planet(this.seed) && (track(x, z).d < 15 || (x > -102 && x < 75 && z > -50 && z < 95));
  }
  deform(x: number, z: number, radius: number, depth: number, drift?:number[],changed?:(x:number,z:number)=>void) {
    const touched = new Set<string>();
    // Storms transport a measured volume between two lattice samples.
    // Absolute heights allow exact, idempotent replay in the water worker.
    if(drift){
      const set=(x:number,z:number,y:number)=>{
        const i=Math.floor(x/128),k=Math.floor(z/128),id=key(i,k)
        const values=this.edits[id]??(this.edits[id]=new Float32Array(1024).fill(NaN))
        values[(z/4-k*32)*32+x/4-i*32]=y
        touched.add(id)
      }
      set(x,z,drift[2]);set(drift[0],drift[1],drift[3])
      return touched
    }
    // The renderer streams Cartesian tiles on either side of the seam.
    // Stamp the same footprint in each adjacent chart, including the
    // reversed latitude and half-turn in longitude across a pole.
    const half=Math.round(Math.PI*radii[planet(this.seed)])
    const stamp=(u:number,v:number)=>{
      this.stamp(u,v,radius,depth,touched,u===x&&v===z?changed:undefined)
      if(Math.abs(u)+radius+4>=half)this.stamp(u-Math.sign(u)*2*half,v,radius,depth,touched)
    }
    stamp(x,z)
    if(Math.abs(z)+radius+4>=half/2)stamp(x+(x<0?half:-half),Math.sign(z)*half-z)
    return touched
  }
  private stamp(x:number,z:number,radius:number,depth:number,touched:Set<string>,changed?:(x:number,z:number)=>void){
    for (let gz = Math.floor((z - radius) / 4); gz <= Math.ceil((z + radius) / 4); gz++)
      for (let gx = Math.floor((x - radius) / 4); gx <= Math.ceil((x + radius) / 4); gx++) {
        const wx = gx * 4,
          wz = gz * 4,
          r = Math.hypot(wx - x, wz - z) / radius;
        if (r >= 1 || this.protected(wx, wz)) continue;
        const cx = Math.floor(gx / 32),
          cz = Math.floor(gz / 32),
          k = key(cx, cz);
        // Fractured shoulder and low ejecta lip within the original footprint.
        const old = this.vertex(gx, gz);
        const fracture = noise(wx / 10, wz / 10, this.seed + 137) - 0.5;
        const u = r + fracture * 0.26 * r * (1 - r);
        const cut = depth * (1 - smooth(0.09, 0.86, u)) * (1 + fracture * 0.22 * r * smooth(.03,.09,r));
        const lip = Math.min(1.4, depth * 0.058) * smooth(0.71, 0.87, u) * (1 - smooth(0.87, 1, u));
        const deposit = lip > 0 ? Math.min(lip, Math.max(0, this.raw(wx, wz) + 1.4 - old)) : 0;
        const floor = this.raw(wx,wz)-2112
        const next = Math.fround(Math.max(floor,old-cut+deposit));
        if (next === Math.fround(old)) continue;
        const values = this.edits[k] ?? (this.edits[k] = new Float32Array(1024).fill(NaN));
        values[(gz - cz * 32) * 32 + gx - cx * 32] = next;
        changed?.(wx,wz)
        touched.add(k);
      }
  }
}
// A visual layer only. Never feed a new habitat back into raw(), since
// legacy woodland contributes to the height of old saves.
export function habitatAt(x:number,z:number,seed:number,y:number,region=biome(x,z)){
  const id=planet(seed),R=radii[id],lon=x/R,lat=z/R
  // Three sphere coordinates keep the climate continuous through both poles
  // and the date line. Fine variation follows the same coordinates as the soil.
  const ring=R*Math.cos(lat),u=ring*Math.sin(lon),v=R*Math.sin(lat),w=ring*Math.cos(lon)-R
  const belt=noise((u+w*.61)/5560,(v-w*.34)/5560,seed+72)
  const stand=noise((u-.57*w)/670,(v+w*.5)/670,seed+137)
  const patch=noise((u+w*.37)/72,(v-w*.59)/72,seed+501)
  const temperate=!id&&homeRegion(x,z)
  const river=temperate?1-smooth(25,145,Math.abs(x-riverX(z))):0,woods=temperate?smooth(.38,.62,noise(x/550,z/550,718))*(1-river*.62):0
  const wet=clamp(.03+.63*belt+.27*stand+.33*(patch-.5)-.001*y+(.36*river+(woods*.09+(id===5?.29:0))),0,1)
  const dry=1-smooth(.19,.49,wet)
  const shade=id===5?.74:Math.max(woods*.85,smooth(.52,.86,stand))
  const style:'lawn'|'meadow'|'painterly'=wet<.23||patch>.6?'painterly':(stand<.105&&patch<.42||temperate&&Math.hypot(x,z)<550)?'lawn':'meadow'
  return {patch,stand,belt,wet,dry,shade,style}
}
export function groundTint(x:number,z:number,seed:number,y:number,region:string,base:number[]){
  const id=planet(seed)
  if(!id&&homeRegion(x,z)&&(region==='Desert valley'||region==='Sunrise Coast'&&y<4||region==='Beacon Reservoir'&&y<22))return base
  if(id===4&&y<16||id===6&&y<10||id===2&&y<2)return base
  const {patch,belt,dry,shade}=habitatAt(x,z,seed,y,region)
  const grain=.8+.28*patch+.16*belt
  if(id===1||id===2||id===4||id===7)return [base[0]*grain,base[1]*(grain+.21*(belt-.5)),base[2]*(grain+.29*(patch-.5))]
  const pale=.5*patch+.5*belt
  // Retain the colour of broad stands when the individual crowns recede.
  // These are the same continuous humidity and patch fields on both sides
  // of a terrain tile. No height, terrain classification or save data changes.
  const stand=shade*smooth(.22,.72,patch)
  if(id===3)return [.18+.19*pale-.055*stand,.08+.24*patch+.04*stand,.36+.24*belt-.052*stand]
  const rut=!id&&region==='Grasslands'&&dry<.8&&y<43&&homeRegion(x,z)?Math.abs((z+33*Math.sin(x*.009)+144)%288)-144:99
  const light=grain*(1-shade*.43-.10*stand)
  if(Math.abs(rut)<3)return [.28*light,.18*light,.085*light]
  return [(.064+.076*patch+.2*dry)*light,(.173+.127*pale+.025*dry)*light,(.037+.046*belt+.035*dry)*light]
}

export function surfaceColor(p: number, y: number) {
  const t = clamp(y / 120, 0, 1);
  if(p===7)return lunarColour(y)
  if(p===6)return y< -100?[.06,.13,.25]:y< -28?[.11,.34,.38]:y< -4?[.38,.65,.52]:y<10?[.94,.74,.42]:[.13,.53,.29]
  // Match the pack in WebGL and on the orbital mesh. Keep the seabed
  // blue, but leave room for sun and sky light above the snow line.
  if(p===2){
    const shore=smooth(-12,4,y)
    return [.25+.23*shore+.20*t,.46+.12*shore+.15*t,.58+.08*shore+.12*t]
  }
  return palette[p].map((v, i) =>
    p === 4 && y < 16 ? [1.8, 0.16, 0.004][i] : v * (0.58 + 1.2 * t) + (p === 5 ? t * 0.21 : 0),
  );
}
export function terrainMesh(data: TerrainData, cx: number, cz: number, step: number) {
  const cells = 128 / step,
    n = cells + 1,
    positions: number[] = [],
    colors: number[] = [],
    normals: number[] = [],
    indices: number[] = [];
  // All mesh coordinates lie on the collision lattice. Reuse adjacent heights for normals.
  const stride = n + 2,
    heights = new Float64Array(stride * stride);
  for (let j = -1; j <= n; j++)
    for (let i = -1; i <= n; i++)
      heights[(j + 1) * stride + i + 1] = data.vertex(cx * 32 + (i * step) / 4, cz * 32 + (j * step) / 4);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = cx * 128 + i * step,
        z = cz * 128 + j * step,
        k = (j + 1) * stride + i + 1,
        y = heights[k];
      positions.push(x, y, z);
      const nx =
        step === 4
          ? heights[k - 1] - heights[k + 1]
          : data.vertex(x / 4 - 1, z / 4) - data.vertex(x / 4 + 1, z / 4);
      const nz =
        step === 4
          ? heights[k - stride] - heights[k + stride]
          : data.vertex(x / 4, z / 4 - 1) - data.vertex(x / 4, z / 4 + 1);
      const length = Math.hypot(nx, 8, nz);
      normals.push(nx / length, 8 / length, nz / length);
      const region = biome(x, z),
        green = region === 'Woodland' || region === 'Grasslands';
      const t = clamp(y / 120, 0, 1),
        f = 0.82 + hash(Math.round(x), Math.round(z), data.seed) * 0.16;
      const p = planet(data.seed);
      const substrate = p
        ? surfaceColor(p,p===4&&y<16&&data.raw(x,z)>=16?16:y)
        : region==='Sunrise Coast' || region==='Beacon Reservoir'?surfaceColor(6,y): green
          ? [0.24 + t * 0.3, 0.34 + t * 0.17, 0.16 + t * 0.18]
          : region === 'Riverlands'
            ? [0.25, 0.3, 0.22]
            : [0.63 + t * 0.14, 0.4 + t * 0.19, 0.24 + t * 0.16];
      // Expose the same minerals and soil contacts on steep slopes and cut faces.
      const rock = smooth(0.12, 0.64, 1 - 8 / length);
      const delta = data.edits[key(Math.floor(x / 128), Math.floor(z / 128))] ? data.raw(x, z) - y : 0;
      const cut=smooth(.012,.24,Math.abs(delta))
      const stone=Math.max(rock,cut)
      const c=stone===1?substrate:groundTint(x,z,data.seed,y,region,substrate)
      const shade=f*(1-.11*rock-.07*cut)
      if(stone===0)colors.push(c[0]*shade,c[1]*shade,c[2]*shade)
      else{
        let face=mineral(p,region,x,y,z)
        if(cut)face=exposure(p,region,data.seed,x,y,z,delta,face)
        for(let j=0;j<3;j++)colors.push((c[j]+(face[j]-c[j])*stone)*shade)
      }
    }
  for (let j = 0; j < cells; j++)
    for (let i = 0; i < cells; i++) {
      const a = j * n + i;
      indices.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
  // Skirts hide transitions to lower-detail neighbors without changing collision.
  const edge: number[] = [];
  for (let i = 0; i < n; i++) edge.push(i);
  for (let j = 1; j < n; j++) edge.push(j * n + cells);
  for (let i = cells - 1; i >= 0; i--) edge.push(cells * n + i);
  for (let j = cells - 1; j > 0; j--) edge.push(j * n);
  for (let e = 0; e < edge.length; e++) {
    const a = edge[e],
      b = edge[(e + 1) % edge.length],
      v = positions.length / 3;
    positions.push(
      positions[a * 3],
      positions[a * 3 + 1] - 90,
      positions[a * 3 + 2],
      positions[b * 3],
      positions[b * 3 + 1] - 90,
      positions[b * 3 + 2],
    );
    colors.push(...colors.slice(a * 3, a * 3 + 3), ...colors.slice(b * 3, b * 3 + 3));
    indices.push(a, v, b, b, v, v + 1);
    normals.push(...normals.slice(a * 3, a * 3 + 3), ...normals.slice(b * 3, b * 3 + 3));
  }
  return {
    positions: new Float32Array(positions),
    colors: new Float32Array(colors),
    normals: new Float32Array(normals),
    indices: new Uint32Array(indices),
  };
}
