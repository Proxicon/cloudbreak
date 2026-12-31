// Each ship owns one engine voice. Discard old transitions on a scene change.
export function lunarAudio(sound){
  const states=new Map(),aligning=new Map()
  return function sample(id,route,at,local,recall=false){
    const previous=states.get(id)
    const leg=route&&!route.paused?route.leg:''
    const cue=(key,volume)=>sound.play(key,'vehicles',volume,1,local?undefined:at,1300)
    // The family sampler receives the authoritative hull as its position.
    // A reservation can be cancelled or expire, so only a parked pad after
    // its own alignment is a touchdown. Joining beside a ship is silent.
    const pad=at.task?.pad?at.task.start:undefined
    if(pad!==undefined){
      if(aligning.get(id)!==pad)cue('padAim',.52)
      aligning.set(id,pad)
    }else if(aligning.delete(id)&&at.pad&&!at.air)cue('padTouch',.58)
    if(leg&&!previous){
      if(local)sound.play(recall?'lunarRecall':'lunarLock','interface',.43)
      cue('lunarIgnite',.48)
    }
    if(leg){
      const power=Math.min(1,route.speed/2035)
      if(leg==='approach'&&previous!=='approach')cue('lunarBrake',.48)
      sound.bed('lunarBurn','vehicles',.08+.38*power,.76+.34*power,local?undefined:at,1250,!local,'moon-'+id)
      states.set(id,leg)
    }else if(previous){
      cue(route?.paused?'lunarBrake':'lunarArrive',.43)
      states.delete(id)
    }
  }
}
