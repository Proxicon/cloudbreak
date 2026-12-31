// Each step marks completed work, not elapsed time or an estimate of network bytes.
const stages=[
  'Loading game assets','Preparing graphics','Building terrain','Loading weather and water',
  'Preparing vehicles','Connecting to the world','Receiving world data',
  'Drawing the world','Presenting the first frame','Ready to fly'
]
// Reserve the longest stretch of the flight path for GPU compilation.
const milestones=[0,5,12,52,62,68,73,78,84,92,100]
export function entryLoader(){
  const get=id=>document.getElementById(id)
  const port=get('port'),screen=get('entry-loader'),bar=get('entry-progress')
  get('entry-back').onclick=()=>location.reload()
  let phase=0
  function step(index,detail,fraction=0){
    if(screen.hidden)return
    phase=index
    // Reconnecting can repeat a step. Keep credit for work already completed.
    const span=fraction?milestones[index+1]-milestones[index]:0
    const value=Math.max(bar.value,Math.round(milestones[index]+span*fraction))
    bar.value=value
    screen.style.setProperty('--flight',value+'%')
    get('entry-count').textContent='Step '+String(index).padStart(2,'0')+' / '+stages.length
    get('entry-percent').textContent=value+'%'
    get('entry-stage').textContent=stages[index-1]
    if(detail)get('entry-detail').textContent=detail
  }
  return {
    get active(){return !screen.hidden&&!port.hidden},
    begin(){
      port.inert=true
      port.classList.add('departing')
      screen.hidden=false
      screen.focus({preventScroll:true})
      step(1,'Pilot verified')
    },
    step,
    compiled(done,total){
      if(phase===2)step(2,done+' / '+total+' graphics passes',done/total)
    },
    // Let the browser present milestones between synchronous setup passes.
    paint:()=>new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0))),
    cancel(){
      screen.hidden=true
      phase=0
      port.classList.remove('departing')
      port.inert=false
      bar.value=0
    },
    finish(){
      step(stages.length)
      port.hidden=true
      get('hud').hidden=false
      screen.classList.add('arrived')
      Promise.allSettled(screen.getAnimations().map(a=>a.finished)).then(()=>{screen.hidden=true})
    }
  }
}
