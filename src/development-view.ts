import {suggestions} from './development'

type Options={
  after:HTMLElement,enter:()=>boolean,leave:()=>void,
  run:(line:string)=>Promise<string>|string
}
export function developmentConsole(o:Options){
  const trigger=document.createElement('button'),dialog=document.createElement('dialog')
  trigger.id='development-button'
  trigger.textContent='Console · /'
  trigger.setAttribute('aria-keyshortcuts','/')
  o.after.after(trigger)
  dialog.id='development-console'
  dialog.setAttribute('aria-label','Development console')
  dialog.innerHTML=`
    <style>
      #development-console{margin:auto;width:min(92vw,590px);max-height:90vh;color:#e8f5f7;border:1px solid #8ac7d450;border-radius:18px;background:#082131fa;padding:20px;box-shadow:0 18px 52px #0006}
      #development-console::backdrop{background:#03152298}
      #development-console .console-title,#development-console form{display:flex;align-items:center;justify-content:space-between;gap:10px}
      #development-console .console-title{margin-bottom:10px}
      #development-console input{font:16px Consolas,monospace;background:#041927;color:#dff9f6;min-width:0;flex:1;border:1px solid #71c5c5;border-radius:8px;padding:12px}
      #development-console small,#development-console p{color:#a6c6d4;font-size:13px}
      #development-console button{font-size:14px;border-radius:8px;padding:9px 12px;border:1px solid #408489;background:#143a49;color:#baf7ef}
      #development-console section{height:min(33vh,265px);display:block;overflow:auto;margin:.6rem 0}
      #development-console section button{display:flex;align-items:center;gap:.3rem;justify-content:space-between;text-align:left;border:0;width:100%;background:none;font:14px Consolas,monospace;color:#f2fafb}
      #development-console section button:hover,#development-console section button[aria-selected=true]{background:#135455}
      #development-console output{display:block;border-top:1px solid #40848967;padding-top:10px;font-size:14px;color:#9cf8df}
    </style>
    <div class="console-title"><strong>Development console</strong><button type="button" aria-label="Close console">Esc ×</button></div>
    <p>Search names or variants. ↑ ↓ select · → complete · Enter run</p>
    <form><input aria-label="Development command" maxlength="96" placeholder="give ironOre 50" autocomplete="off" spellcheck="false"><button type="submit">Run</button></form>
    <section aria-label="Matching commands"></section>
    <output aria-live="polite">Changes are saved in this playground.</output>`
  document.body.append(dialog)
  const input=dialog.querySelector('input')!,list=dialog.querySelector('section')!,status=dialog.querySelector('output')!
  const run=dialog.querySelector('form button') as HTMLButtonElement
  const rows=suggestions()
  let matches=rows,index=0,busy=false
  function select(n:number){
    if(!matches.length)return
    list.children[index]?.setAttribute('aria-selected','false')
    index=(n+matches.length)%matches.length
    list.children[index].setAttribute('aria-selected','true')
    list.children[index].scrollIntoView({block:'nearest'})
  }
  function complete(){
    if(!matches.length)return
    input.value=matches[index].text
    input.focus()
    filter()
  }
  function filter(){
    const words=input.value.toLowerCase().trim().split(/\s+/)
    matches=rows.filter(r=>words.every(w=>(r.text+' '+r.info).toLowerCase().includes(w)))
    list.replaceChildren()
    for(const [i,r] of matches.entries()){
      const row=document.createElement('button'),hint=document.createElement('small')
      row.tabIndex=-1
      row.textContent=r.text
      hint.textContent=r.info;row.append(hint)
      row.onclick=()=>{index=i;complete()}
      list.append(row)
    }
    if(!matches.length)list.textContent=words[0]==='give'?'Enter to confirm quantity.':'No matching command.'
    select(0)
  }
  function open(){
    if(dialog.open||trigger.hidden||document.querySelector('dialog[open]')||!o.enter())return
    dialog.showModal();input.value='';filter();input.focus()
  }
  trigger.onclick=open
  dialog.querySelector('button')!.onclick=()=>dialog.close()
  dialog.onclose=o.leave
  input.oninput=filter
  dialog.querySelector('form')!.onsubmit=async e=>{
    e.preventDefault()
    if(busy)return
    busy=run.disabled=true
    status.textContent='Waiting for confirmation…'
    try{status.textContent=await o.run(input.value)}
    catch(error){status.textContent=error instanceof Error?error.message:'Command failed'}
    finally{busy=run.disabled=false;input.select()}
  }
  window.addEventListener('keydown',e=>{
    if(!dialog.open){
      if(e.code!=='Slash'||e.repeat||e.ctrlKey||e.metaKey||e.altKey||e.target instanceof HTMLInputElement)return
      e.preventDefault();e.stopImmediatePropagation();open();return
    }
    e.stopImmediatePropagation()
    if(e.code==='Escape'){e.preventDefault();dialog.close();return}
    if(e.code==='Enter'&&e.repeat)e.preventDefault()
    if(e.target!==input)return
    if(e.code==='ArrowDown'||e.code==='ArrowUp'){e.preventDefault();select(index+(e.code==='ArrowDown'?1:-1))}
    if(e.code==='ArrowRight'&&input.selectionStart===input.value.length){e.preventDefault();complete()}
  },true)
  window.addEventListener('keyup',e=>{if(dialog.open)e.stopImmediatePropagation()},true)
  window.addEventListener('wheel',e=>{if(dialog.open)e.stopImmediatePropagation()},{capture:true,passive:true})
  return {get open(){return dialog.open},enable(on:boolean){trigger.hidden=!on;if(!on&&dialog.open)dialog.close()}}
}
