import {frameBudget,sceneRatio} from './pacing.ts'
import {attachDetails,details} from './forge.ts'

// Adjust the two presets offered in crew.html without changing saved settings.
export function crewPacing(query,saved,renderer,viewport){
  const preset=(query.get('quality')||saved)==='low'?'low':'balanced'
  const large=()=>viewport.innerWidth*viewport.innerHeight>=1800000
  const budget=frameBudget(renderer.info.render.river)
  budget.reset(preset==='balanced'&&large()?1:0)
  function applyResolution(){
    const ratio=sceneRatio(preset,budget.level,viewport.innerWidth*viewport.innerHeight,viewport.devicePixelRatio,!!renderer.engine,query)
    if(ratio!==renderer.getPixelRatio())renderer.setPixelRatio(ratio)
  }
  return {preset,budget,applyResolution}
}

// Fleet rigs arrive in batches. Refresh the range index once per batch.
export function crewDetails(scene){
  let dirty=true
  return {
    vehicleAdded(){dirty=true},
    draw(camera,level){
      if(dirty){attachDetails(scene);dirty=false}
      details(scene,camera,level)
    }
  }
}
