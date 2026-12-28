// The URL is a temporary comparison override. Only an explicit selection in
// Options writes a new preference to the crew-settings record.
const levels=['low','balanced','high','ultra']
export function graphicsChoice(value,fallback='balanced'){
  return levels.includes(value)?value:fallback
}

export function familyGraphics(preset,area,dpr){
  const detail=levels.indexOf(graphicsChoice(preset))
  // Bound the backing buffer on large displays independently of frame pacing.
  const pixels=[2100000,2100000,3100000,4700000][detail]
  return {
    detail,low:detail===0,world:levels[Math.min(detail,2)],
    shadowSide:[0,1536,2048,2560][detail],
    density:Math.min(dpr||1,[1.25,1.25,1.55,1.65][detail],Math.sqrt(pixels/Math.max(1,area))),
    foliage:[1,1,1.1,1.22][detail]
  }
}
