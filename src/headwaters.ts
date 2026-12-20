// Three separate spring basins above Beacon's eastern shore. All heights are metres.
// The channel is only a terrain recipe. No prescribed path is used by the solver.
export const springs=[{x:1704,z:-2660},{x:1824,z:-3296},{x:1712,z:-3920}]
const clamp01=(v:number)=>Math.min(1,Math.max(0,v))
const ramp=(a:number,b:number,t:number)=>{const s=clamp01((t-a)/(b-a));return s*s*(3-2*s)}
export function streamZ(x:number,s:typeof springs[number]){
  const u=x-s.x
  return s.z+22*Math.sin(u/83)+8*Math.sin(u/33)
}
export function highlands(x:number,z:number,y:number,bank:number,grain:number){
  if(z< -4220||z> -2360||x<bank-85||x>2150)return y
  const spring=springs[z> -2978?0:z> -3608?1:2]
  const u=x-spring.x,d=Math.abs(z-streamZ(x,spring)),b=x-bank
  const influence=(1-ramp(154,257,d))*(1-ramp(110,297,u))*ramp(-85,-26,b)
  if(influence<=0)return y
  const terraces=27*ramp(-416,-412,u)+17*ramp(-312,-308,u)+31*ramp(-208,-204,u)+17*ramp(-124,-120,u)
  const bed=18+(x-970)*.047+terraces+Math.max(0,u-12)*.81
  const wall=ramp(8,29,d)*9+ramp(25,102,d)*(19+grain*51)+Math.min(4,d*d*.017)
  const channel=bed+wall+grain*ramp(14,52,d)*7
  const lip=ramp(-65,4,b)
  const target=Math.min(channel,4+lip*Math.max(0,channel-4))
  return y+(target-y)*influence
}

export type Streams={version:1, cells:number[], momentum:number[], delivered:number, escaped:number, supplied:number}
const x0=576,z0=-4376,nx=432,nz=552,n=nx*nz
const key=(x:number,z:number)=>Math.round((x-x0)/4)+nx*Math.round((z-z0)/4)
const wx=(i:number)=>x0+4*(i%nx),wz=(i:number)=>z0+4*Math.floor(i/nx)
const feed=1.25
export const unitsPerDepth=8500/(springs.length*feed)
export function validStreams(s:Streams){
  return s?.version===1&&Array.isArray(s.cells)&&Array.isArray(s.momentum)&&s.momentum.length===s.cells.length*2&&s.momentum.every(v=>Number.isFinite(v)&&v>=0&&v<=2048)&&s.cells.length<=n*2&&s.cells.length%2===0&&
    [s.delivered,s.supplied,s.escaped].every(a=>Number.isFinite(a)&&a>=0)&&
    new Set(s.cells.filter((_,i)=>!(i%2))).size===s.cells.length/2&&
    s.cells.every((v,i)=>i%2?Number.isFinite(v)&&v>=0&&v<=2048:Number.isInteger(v)&&v>=0&&v<n)
}
export function mountainFlow(bed:(x:number,z:number)=>number,bank:(z:number)=>number,saved?:Streams,edited?:(x:number,z:number)=>boolean){
  const floor=new Float32Array(n).fill(NaN),depth=new Float64Array(n),delta=new Float64Array(n)
  const flux=new Float32Array(n*4)
  const active:number[]=[],status=new Uint8Array(n),outlet=new Uint8Array(n)
  const edges:number[]=[]
  const globalCell=(k:number)=>wx(k)/4+4096+(wz(k)/4+4096)*8192
  const incoming=[-1,1,-nx,nx],heads=springs.map(s=>key(s.x,s.z))
  let delivered=saved?.delivered??0,escaped=saved?.escaped??0,supplied=saved?.supplied??0,last=0
  function read(i:number){
    if(!Number.isNaN(floor[i]))return floor[i]
    const x=wx(i),z=wz(i)
    if(x<=bank(z)-47)outlet[i]=1
    else if(i<nx||i>=n-nx||i%nx===0||i%nx===nx-1)outlet[i]=2
    floor[i]=bed(x,z);return floor[i]
  }
  function activate(i:number){
    if(!status[i]){status[i]=1;active.push(i);read(i)}
  }
  function step(){
    last=0;edges.length=0
    for(const k of heads){activate(k);depth[k]+=feed;supplied+=feed}
    // Simultaneous conservative surface exchanges. A low cut can capture the
    // stream until it fills, or drain it permanently through a lower outlet.
    const end=active.length
    for(let a=0;a<end;a++){
      const k=active[a],h=depth[k]
      if(h<.00002){flux.fill(0,k*4,k*4+4);continue}
      if(outlet[k]){if(outlet[k]===1)last+=h;else escaped+=h;delta[k]-=h;continue}
      const head=floor[k]+h
      let total=0
      for(let j=0;j<4;j++){
        const to=k+incoming[j],gap=head-read(to)-depth[to]
        const out=Math.max(0,flux[k*4+j]*.921+.087*gap)
        flux[k*4+j]=out;total+=out
      }
      const scale=total>h*.78?h*.78/total:1
      for(let j=0;j<4;j++){
        const to=k+incoming[j],amount=flux[k*4+j]*=scale
        if(amount<.000001)continue
        if(amount>.004&&floor[k]-floor[to]>1.1)edges.push(globalCell(k),globalCell(to),floor[k]-floor[to],amount)
        delta[k]-=amount
        if(outlet[to]===1)last+=amount
        else if(outlet[to]===2)escaped+=amount
        else{activate(to);delta[to]+=amount}
      }
    }
    for(let a=0;a<active.length;a++){const k=active[a];depth[k]+=delta[k];delta[k]=0}
    delivered+=last
    return last*unitsPerDepth
  }
  if(saved){
    for(let j=0;j<saved.cells.length;j+=2){const i=saved.cells[j];activate(i);depth[i]=saved.cells[j+1];for(let a=0;a<4;a++)flux[i*4+a]=saved.momentum[j*2+a]}
  }else{
    // Start the intact river already running. Do not pre-fill saved blast craters.
    for(const s of springs)for(let x=s.x;x>=820;x-=4){
      const z=streamZ(x,s)
      if(x<=bank(z)-46)break
      if(edited&&[-8,-4,0,4,8].some(offset=>edited(x,Math.round(z/4)*4+offset)))break
      for(let j=-2;j<=2;j++){
        const i=key(x,z)+nx*j;activate(i);depth[i]=2.9-.35*Math.abs(j)
        supplied+=depth[i]
      }
    }
  }
  function edit(x:number,z:number,r:number){
    if(x+r<x0||x-r>x0+nx*4||z+r<z0||z-r>z0+nz*4)return
    for(let j=Math.max(0,Math.floor((z-z0-r)/4)-1);j<=Math.min(nz-1,Math.ceil((z-z0+r)/4)+1);j++){
      for(let i=Math.max(0,Math.floor((x-x0-r)/4)-1);i<=Math.min(nx-1,Math.ceil((x-x0+r)/4)+1);i++){
        const k=j*nx+i
        if(!Number.isNaN(floor[k]))floor[k]=bed(wx(k),wz(k))
      }
    }
  }
  function sample(x:number,z:number){
    if(x<x0||x>x0+(nx-1)*4||z<z0||z>z0+(nz-1)*4)return -1000
    const gx=Math.floor((x-x0)/4),gz=Math.floor((z-z0)/4),k=gx+gz*nx
    const u=(x-x0)/4-gx,v=(z-z0)/4-gz
    const at=(i:number)=>read(i)+(depth[i]>.033?depth[i]:-.36)
    if(u===0&&v===0)return depth[k]>.033?at(k):-1000
    if(gx>=nx-1||gz>=nz-1)return -1000
    const j=u+v<=1?k:k+nx+1
    if(Math.max(depth[j],depth[k+1],depth[k+nx])<=.033)return -1000
    const a=at(j),b=at(k+1),c=at(k+nx)
    const surface=j===k?a+(b-a)*u+(c-a)*v:a+(c-a)*(1-u)+(b-a)*(1-v)
    return surface>bed(x,z)?surface:-1000
  }
  function save():Streams{
    const cells:number[]=[],momentum:number[]=[]
    for(const k of active){cells.push(k,depth[k]);for(let j=0;j<4;j++)momentum.push(flux[k*4+j])}
    return {version:1,cells,momentum,delivered,escaped,supplied}
  }
  return {step,edit,sample,save,edges,active,read,depth,wx,wz,nx,stats:()=>({last,delivered,escaped,supplied,wet:active.length})}
}
