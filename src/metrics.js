// Count actual completions over the last minute, including waits for the
// worker. The sample and tick share a server clock, so delay is independent
// of clock skew between the family machine and the player's computer.
export function waterMeter(){
  const history=[]
  let now=0,lastPlanet
  return (ms,tick,planet,sample)=>{
    now+=ms
    const prev=history.at(-1)
    if(!sample||planet!==lastPlanet||prev&&(sample.steps<prev.steps||tick<prev.tick||ms>60000))
      history.length=0
    lastPlanet=planet
    if(!sample)return ''
    history.push({now,tick,steps:sample.steps})
    while(history.length>1&&history[1].now<=now-60000)history.shift()
    const first=history[0],span=now-first.now
    const rate=span>=5000?Math.round((sample.steps-first.steps)*60000/span)+'/min':'sampling'
    const delay=Math.max(0,tick/20-sample.seconds)
    return 'Water '+rate+' \u00b7 '+delay.toFixed(1)+' s behind'
  }
}

// Sample actual render intervals before either client clamps its simulation
// delta. Family tick rate is the change in authoritative ticks per wall second.
export function metrics(menu,family){
  const names=['FPS','Frame time','Renderer',family?'Server ticks':'Solo steps']
  const key='cloudbreak-live-metrics-'+(family?'family':'solo')
  const out=document.createElement('output'),panel=document.createElement('fieldset')
  panel.style.cssText='display:flex;flex-wrap:wrap;gap:.5rem .9rem;border:1px solid #8cb6c648;border-radius:10px;padding:.6rem;margin:.6rem 0 0;min-width:0'
  const title=document.createElement('legend')
  title.textContent='Live performance'
  panel.append(title)
  out.id='live-metrics'
  out.setAttribute('aria-live','off')
  out.style.cssText='position:fixed;top:12%;left:50%;transform:translateX(-50%);pointer-events:none;z-index:6;white-space:pre-wrap;width:max-content;max-width:95vw;background:#041c28df;color:#cff7f0;border:1px solid #8cb6c648;border-radius:9px;padding:.4rem .65rem;font:12px/1.5 Consolas,monospace'
  let mask=0
  try{mask=(Number(localStorage.getItem(key))|0)&15}catch{}
  out.hidden=!mask
  for(const [i,name] of names.entries()){
    const label=document.createElement('label'),input=document.createElement('input')
    label.style.cssText='display:flex;align-items:center;gap:.25rem;font-size:13px;margin:0'
    input.type='checkbox';input.checked=!!(mask&(1<<i))
    input.onchange=()=>{
      mask=input.checked?mask|(1<<i):mask&~(1<<i)
      try{localStorage.setItem(key,String(mask))}catch{}
      out.hidden=!mask
      out.textContent=''
      elapsed=0;count=0;start=undefined;meter=waterMeter()
    }
    label.append(input,name);panel.append(label)
  }
  menu.append(panel)
  document.body.append(out)
  let elapsed=0,count=0,start,meter=waterMeter()
  return (deltaMs,tick,renderer,planet,sample)=>{
    if(!mask||deltaMs<=0)return
    start??=tick
    elapsed+=deltaMs
    count++
    if(elapsed<750)return
    const backend=renderer.engine?'Gelatin WebGPU':renderer.isWebGLRenderer?'WebGL 2':'Compatibility WebGL 2'
    const canvas=renderer.domElement
    const lines=[Math.round(1000*count/elapsed)+' FPS',(elapsed/count).toFixed(1)+' ms/frame',
      backend+' · '+canvas.width+'×'+canvas.height,
      family?'Server '+Math.round(1000*Math.max(0,tick-start)/elapsed)+' Hz / 20 Hz · #'+tick:'Solo step #'+tick]
    const water=family&&meter(elapsed,tick,planet,sample)
    if(water)lines[3]+='\n'+water
    start=tick
    out.textContent=lines.filter((_,i)=>mask&(1<<i)).join('   ')
    elapsed=0;count=0
  }
}
