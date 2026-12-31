import {sound,defaults,type Bus} from './audio'
export function mountMixer(master:HTMLInputElement){
  const labels={music:'Music',vehicles:'Vehicles',environment:'Environment',combat:'Combat effects',interface:'Interface sounds'}
  const rows=document.getElementById('mix-levels')!
  const refresh=()=>{
    for(const k of Object.keys(labels) as Bus[]){
      const input=document.getElementById('mix-'+k) as HTMLInputElement
      input.value=String(Math.round(sound.levels[k]*100))
      document.getElementById('value-'+k)!.textContent=input.value+'%'
    }
    document.getElementById('mix-master')!.textContent=Math.round(master.valueAsNumber*100)+'%'
  }
  for(const k of Object.keys(labels) as Bus[]){
    const id='mix-'+k
    const label=document.createElement('label'),range=document.createElement('input'),out=document.createElement('output')
    label.htmlFor=id;label.textContent=labels[k]
    range.type='range';range.min='0';range.max='100';range.step='1';range.id=id
    out.id='value-'+k;out.setAttribute('for',id)
    range.oninput=()=>{sound.unlock();sound.set(k,range.valueAsNumber/100);refresh()}
    range.onchange=()=>sound.play('menu','interface',.29,1.04)
    rows.append(label,range,out)
  }
  document.getElementById('reset-mix')!.onclick=()=>{
    for(const k of Object.keys(defaults) as Bus[])sound.set(k,defaults[k])
    refresh()
  }
  document.addEventListener('click',e=>{
    if(e.target instanceof Element&&e.target.closest('button,summary')&&
        !e.target.closest('#export-save,#restore-save,#import-save,#apply-reset,#interact-button,#undo-button,#remove-button')){

      sound.unlock();sound.play('menu','interface',.36)
    }
  })
  return refresh
}
