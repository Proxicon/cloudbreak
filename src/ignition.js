// The controls and the authoritative server use the very same palette keys.
import {palettes} from '../vendor/fireyjs/presets.js'

export const flameNames=Object.keys(palettes)
export function exhaustColour(color,override){
  if(Object.hasOwn(palettes,override))return override
  if(!color)return 'methane'
  const rgb=parseInt(color.slice(1),16)
  let best='gas',error=Infinity
  for(const key of flameNames){
    const h=palettes[key].light
    const d=((h>>16)-(rgb>>16))**2+((h>>8&255)-(rgb>>8&255))**2+((h&255)-(rgb&255))**2
    if(d<error){error=d;best=key}
  }
  return best
}
