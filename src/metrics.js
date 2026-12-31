// Count accepted frames over unclamped wall time. Family tick rate remains
// independent of any frames the renderer declines under load.
import {preview} from './deployment.js'
export function metrics(menu){
  const names=['FPS','Frame time','Renderer','Server ticks']
  const key=preview?'flood-preview-live-metrics-family':'cloudbreak-live-metrics-family'
  const out=document.createElement('output'),panel=document.createElement('fieldset')
  panel.style.cssText='display:flex;flex-wrap:wrap;gap:.5rem .9rem;border:1px solid #8cb6c648;border-radius:10px;padding:.6rem;margin:.6rem 0 0;min-width:0'
  const title=document.createElement('legend')
  title.textContent='Live performance'
  panel.append(title)
  out.id='live-metrics'
  out.setAttribute('aria-live','off')
  out.style.cssText='position:fixed;top:12%;left:50%;transform:translateX(-50%);pointer-events:none;z-index:6;white-space:pre-wrap;width:max-content;max-width:95vw;background:#041c28df;color:#cff7f0;border:1px solid #8cb6c648;border-radius:9px;padding:.4rem .65rem;font:12px/1.5 Consolas,monospace'
  let mask=0
  try{mask=(Number(localStorage.getItem(key)??(preview?15:0))|0)&15}catch{}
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
      elapsed=0;count=0
    }
    label.append(input,name);panel.append(label)
  }
  menu.append(panel)
  document.body.append(out)
  let elapsed=0,count=0,start=0
  return (deltaMs,tick,renderer,submitted)=>{
    if(!mask||deltaMs<=0)return
    if(!elapsed)start=tick
    elapsed+=deltaMs
    if(submitted)count++
    if(elapsed<750)return
    const backend=renderer.engine?'Gelatin WebGPU':renderer.isWebGLRenderer?'WebGL 2':'Compatibility WebGL 2'
    const canvas=renderer.domElement
    const lines=[Math.round(1000*count/elapsed)+' FPS',count?(elapsed/count).toFixed(1)+' ms/frame':'Waiting for frame',
      backend+' · '+canvas.width+'×'+canvas.height,
      'Server '+Math.round(1000*Math.max(0,tick-start)/elapsed)+' Hz / 20 Hz · #'+tick]
    out.textContent=lines.filter((_,i)=>mask&(1<<i)).join('   ')
    elapsed=0;count=0
  }
}
