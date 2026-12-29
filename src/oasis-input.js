// A continuous action belongs to exactly one press. Holding a button while a
// different tool opens or a tank empties must never start the next operation.
export function oasisInput({send,read,aim,active,notify}){
  let held,repeat,use
  function end(button,quiet=false){
    if(!held||button!==undefined&&held.button!==button)return
    clearTimeout(repeat)
    if(!quiet){
      if(held.action==='pump')send('pump',{mode:'stop'})
      else send('release',{mode:held.action})
    }
    held=undefined
  }
  function pulse(){
    if(!held||!active())return end()
    const {action,fields}=held
    const o=read()
    if(action==='refill'&&(!o?.refill||o.pack>=250||fields.target!==o.refill.target))return end()
    if(action==='spray'&&!o?.pack)return end()
    send(action,action==='refill'?fields:aim(action))
    repeat=setTimeout(pulse,200)
  }
  function start(action,button,fields={}){
    if(held||!active())return
    if(action==='spray'&&!read()?.pack)return notify('Hold E by water or a parked tap to fill your pack.')
    held={action,button,fields}
    if(action==='pump')send(action,fields)
    else pulse()
  }
  function downE(tap){
    const source=read()?.refill
    if(!source)return tap?.act()
    if(use)return
    // Capture the *original* target. A disappearing tanker or boarding prompt
    // cannot redirect this press to a different object at the same spot.
    use={tap,start:performance.now()}
    use.timer=setTimeout(()=>{
      if(!use)return
      use.tap=null
      start('refill','KeyE',{target:source.target})
    },350)
  }
  function upE(){
    if(!use)return
    const {timer,tap,start}=use
    clearTimeout(timer)
    use=null
    end('KeyE')
    if(performance.now()-start<350&&active())tap?.act()
  }
  function clear(quiet=false){
    clearTimeout(use?.timer)
    use=null
    end(undefined,quiet)
  }
  return {start,end,downE,upE,clear,get action(){return held?.action}}
}

export function toolModes(parent,{open,close,choose}){
  const panel=document.createElement('div')
  panel.id='toolModes'
  panel.hidden=true
  panel.setAttribute('role','group')
  panel.setAttribute('aria-label','Excavator mode')
  parent.append(panel)
  let timer,pressed,index=0,water=false
  function cancel(){
    clearTimeout(timer)
    pressed=undefined
    panel.hidden=true
  }
  function highlight(i){
    index=water?i:0
    for(const el of panel.querySelectorAll('button'))el.setAttribute('aria-pressed',String(+el.dataset.mode===index))
  }
  function select(i){
    if(panel.hidden)return
    cancel()
    close()
    if(i!==undefined)choose(i===1)
  }
  function press(code,enabled,selected,tap){
    cancel()
    pressed={code,tap}
    timer=setTimeout(()=>{
      if(!pressed)return
      pressed=undefined
      water=enabled
      panel.innerHTML='<strong>Excavator</strong><div><button data-mode="0">1 · Ground<small>Dig and rebuild</small></button>'+
        (water?'<button data-mode="1">2 · Water<small>'+(!enabled.ship?'Spray from pack':'Deploy pipe')+'</small></button>':'')+
        '</div><small>Arrows to choose · Enter to equip · Esc to cancel</small>'
      highlight(selected?1:0)
      panel.hidden=false
      open()
    },420)
  }
  function up(code){
    if(pressed?.code!==code)return
    const tap=pressed.tap
    cancel()
    tap()
  }
  panel.onclick=e=>{
    const button=e.target.closest('[data-mode]')
    if(button)select(+button.dataset.mode)
  }
  function key(code){
    if(code==='Digit1')select(0)
    else if(code==='Digit2'&&water)select(1)
    else if(code==='Enter'||code==='Space')select(index)
    else if(code==='Escape')select()
    else if(code==='ArrowLeft'||code==='ArrowRight'||code==='Tab')highlight(1-index)
  }
  return {press,up,cancel,key,get visible(){return !panel.hidden}}
}
