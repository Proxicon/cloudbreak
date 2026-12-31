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

export type Streams={version:1, cells:number[], momentum:number[], delivered:number, escaped:number, supplied:number, drains?:number[]}
export type TributaryPatch={cells:number[],edges:number[],reset?:boolean}
const x0=576,z0=-4376,nx=432,nz=552,n=nx*nz
const key=(x:number,z:number)=>Math.round((x-x0)/4)+nx*Math.round((z-z0)/4)
const wx=(i:number)=>x0+4*(i%nx),wz=(i:number)=>z0+4*Math.floor(i/nx)
export const streamRegion=(x:number,z:number)=>x>=x0&&x<x0+(nx-1)*4&&z>=z0&&z<z0+(nz-1)*4
export const nearStreams=(x:number,z:number,r:number)=>x+r>=x0&&x-r<x0+nx*4&&z+r>=z0&&z-r<z0+nz*4
const feed=1.25
export const unitsPerDepth=8500/(springs.length*feed)
export function validStreams(s:Streams){
  return s?.version===1&&Array.isArray(s.cells)&&Array.isArray(s.momentum)&&s.momentum.length===s.cells.length*2&&s.momentum.every(v=>Number.isFinite(v)&&v>=0&&v<=2048)&&s.cells.length<=n*2&&s.cells.length%2===0&&
    [s.delivered,s.supplied,s.escaped].every(a=>Number.isFinite(a)&&a>=0)&&
    (s.drains===undefined||Array.isArray(s.drains)&&s.drains.length<=2*n&&s.drains.length%2===0&&s.drains.every((v,i)=>Number.isInteger(v)&&(i%2?v>0&&v<=2:v>=0&&v<n)))&&
    new Set(s.cells.filter((_,i)=>!(i%2))).size===s.cells.length/2&&
    s.cells.every((v,i)=>i%2?Number.isFinite(v)&&v>=0&&v<=2048:Number.isInteger(v)&&v>=0&&v<n)
}
export function mountainFlow(bed:(x:number,z:number)=>number,bank:(z:number)=>number,saved?:Streams,edited?:(x:number,z:number)=>boolean,viewer=false){
  const floor=new Float32Array(n).fill(NaN),depth=new Float64Array(n),delta=new Float64Array(n)
  const flux=new Float32Array(n*4)
  const active:number[]=[],status=new Uint8Array(n),outlet=new Uint8Array(n)
  const drains=new Uint8Array(n)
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
    if(!status[i]){status[i]=2;active.push(i);read(i)}
  }
  // The pressure graph samples the centre of a 4 m square. Assign it
  // exactly one finite 16 m² stream slot, using the basin's rounding,
  // including negative half-cells. Two lanes can never drain one slot.
  function upland(x:number,z:number){return streamRegion(x,z)&&x>=bank(z)+32}
  function column(x:number,z:number){
    if(!streamRegion(x,z))return
    const k=key(x,z)
    if(status[k]&&x>=bank(z)+32)return k
  }
  function pressure(x:number,z:number){
    const k=column(x,z)
    return k===undefined||depth[k]<=.00002?-10000:bed(x,z)+depth[k]
  }
  function exchange(x:number,z:number,request:number,head?:number){
    const k=column(x,z)
    if(k===undefined)return
    if(head!==undefined){
      const available=16*(bed(x,z)+depth[k]-head)
      request=request<0?Math.max(request,Math.min(0,available)):Math.min(request,Math.max(0,available))
    }
    const amount=Math.min(request,16*depth[k])
    if(amount){
      depth[k]-=amount/16;status[k]=2
      // A falling column must land in the cavity before travelling
      // downstream. Pressure samples run once per two surface steps.
      drains[k]=amount>0?2:0
    }
    return amount
  }
  function step(){
    last=0;edges.length=0
    for(const k of heads){activate(k);depth[k]+=feed;supplied+=feed}
    // Simultaneous conservative surface exchanges. A low cut can capture the
    // stream until it fills, or drain it permanently through a lower outlet.
    const end=active.length
    for(let a=0;a<end;a++){
      const k=active[a],h=depth[k]
      if(drains[k]){drains[k]--;status[k]=2;flux.fill(0,k*4,k*4+4);continue}
      if(h<.00002){
        if(flux[k*4]||flux[k*4+1]||flux[k*4+2]||flux[k*4+3]){flux.fill(0,k*4,k*4+4);status[k]=2}
        continue
      }
      status[k]=2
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
        else{activate(to);status[to]=2;delta[to]+=amount}
      }
    }
    for(let a=0;a<active.length;a++){const k=active[a];depth[k]+=delta[k];delta[k]=0}
    delivered+=last
    return last*unitsPerDepth
  }
  if(saved){
    for(let j=0;j<saved.cells.length;j+=2){const i=saved.cells[j];activate(i);depth[i]=saved.cells[j+1];for(let a=0;a<4;a++)flux[i*4+a]=saved.momentum[j*2+a]}
    if(saved.drains)for(let j=0;j<saved.drains.length;j+=2)drains[saved.drains[j]]=saved.drains[j+1]
  }else if(!viewer){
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
    if(!nearStreams(x,z,r))return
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
    const cells:number[]=[],momentum:number[]=[],open:number[]=[]
    for(const k of active){
      cells.push(k,depth[k]);for(let j=0;j<4;j++)momentum.push(flux[k*4+j])
      if(drains[k])open.push(k,drains[k])
    }
    return {version:1,cells,momentum,delivered,escaped,supplied,...(open.length?{drains:open}:{})}
  }
  // The coordinator is the only writer. Send changed volume and momentum
  // together in activation order so a checkpoint resumes the same solve.
  function packet(){
    let count=0
    for(const k of active)if(status[k]===2)count++
    const rows=new Float64Array(count*7)
    let a=0
    for(const k of active)if(status[k]===2){
      status[k]=1;rows[a++]=k;rows[a++]=depth[k];rows[a++]=drains[k]
      for(let j=0;j<4;j++)rows[a++]=flux[k*4+j]
    }
    return {rows,edges,last,delivered,escaped,supplied}
  }
  function receive(p:ReturnType<typeof packet>){
    for(let a=0;a<p.rows.length;){
      const k=p.rows[a++];activate(k);depth[k]=p.rows[a++];drains[k]=p.rows[a++]
      for(let j=0;j<4;j++)flux[k*4+j]=p.rows[a++]
    }
    last=p.last;delivered=p.delivered;escaped=p.escaped;supplied=p.supplied
    edges.length=0;for(const v of p.edges)edges.push(v)
  }
  function view(p:TributaryPatch){
    if(p.reset){
      for(const k of active){status[k]=0;depth[k]=0}
      active.length=0
    }
    for(let j=0;j<p.cells.length;j+=2){
      const k=p.cells[j];activate(k);depth[k]=p.cells[j+1]/1000
    }
    edges.length=0;for(const v of p.edges)edges.push(v)
  }
  return {step,edit,sample,upland,pressure,exchange,packet,receive,view,save,edges,active,read,depth,wx,wz,nx,
    get wetCount(){return active.length},
    wetKey:(i:number)=>globalCell(active[i]),
    depthAt:(id:number)=>{
      const x=(id%8192-4096)*4,z=((id>>13)-4096)*4
      const k=key(x,z)
      if(streamRegion(x,z)&&status[k])return depth[k]
    },
    receivePressure(cells:Float64Array){
      for(let i=0;i<cells.length;i+=2){
        const id=cells[i],k=key((id%8192-4096)*4,((id>>13)-4096)*4)
        activate(k);depth[k]=cells[i+1]
      }
    },
    stats:()=>({last,delivered,escaped,supplied,wet:active.length})}
}
