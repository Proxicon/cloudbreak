// This factory also runs inside an isolated QA browser. Keep it independent
// of wall-clock and renderer APIs. A GPU result is identified by submission.
export function routeTiming(){
  const limit=65536,interval=new Float32Array(limit),gpu=new Float32Array(limit)
  const time=new Float32Array(limit),complete=new Set()
  let frames=0,queries=0,late=0,overflow=false
  function stats(values,n){
    if(!n)return null
    const sorted=values.slice(0,n).sort()
    const total=sorted.reduce((a,b)=>a+b,0)
    const at=p=>sorted[Math.min(n-1,Math.floor(n*p))]
    return {count:n,total,mean:total/n,median:at(.5),p95:at(.95),p99:at(.99),max:at(1)}
  }
  return {
    frame(ms,t){
      if(frames>=limit){overflow=true;return}
      if(ms>16.7)late++
      time[frames]=t
      interval[frames++]=ms
    },
    result(id,ms){
      if(complete.has(id)||!Number.isFinite(ms)||ms<0)return
      if(queries>=limit){overflow=true;return}
      complete.add(id)
      gpu[queries++]=ms
    },
    report(){
      const wall=stats(interval,frames)
      return {wall,fps:wall?frames*1000/wall.total:null,gpu:stats(gpu,queries),late,overflow,
        worstAt:wall?time[interval.indexOf(wall.max)]:null,
        intervals:Array.from(interval.slice(0,frames)),seconds:Array.from(time.slice(0,frames))}
    }
  }
}
