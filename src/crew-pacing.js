import {frameBudget,sceneRatio} from './pacing.ts'
import {attachDetails,details} from './forge.ts'

// These are the two presets offered in crew.html. Keep their ceilings and
// startup levels in step with solo without writing to the pilot's settings.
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

// Solo assembles its fleet before the first draw. Family rigs arrive in
// batches, so refresh the shared range index once after each batch.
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
