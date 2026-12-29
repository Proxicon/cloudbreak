// Presentation only. Frame pacing must never change the saved quality or the water grid.
export const renderScales = [1, 1, .75, .6, .5] as const
export type Preset = 'low' | 'balanced' | 'high' | 'ultra'

// Keep scene detail independent of the framebuffer scale. The first cut
// eases grass density. A further downgrade sheds that work on this draw.
export function sceneDetail(preset:Preset,level:number,previous=level){
  const low=preset==='low'
  return {
    light:low||level>=1,
    urgent:level>previous&&level>=2,
    road:low?.55:1-level*.12,
    wash:low?.3:1-level*.16
  }
}

// Balanced normally uses one render pixel per CSS pixel. A full-resolution
// session can still shed distant detail without resizing either canvas.
export function sceneRatio(preset:Preset, level:number, area:number, dpr:number, webGpu:boolean, query:URLSearchParams){
  if(query.has('qa')&&query.has('nativePixels')||preset==='balanced'&&query.get('resolution')==='full')return 1
  const ceiling=preset==='low'?(area>=1800000?.62:.78)
    :preset==='high'?1.55:preset==='ultra'&&webGpu?Math.min(1.65,Math.max(1,Math.sqrt(3100000/area))):1
  const scale=preset==='ultra'&&webGpu?[1,1,.92,.78,.52][level]:renderScales[level]
  return Math.min(dpr||1,ceiling)*scale
}

export function frameBudget(river?:{readonly vertices:number}) {
  let level = 0, frames = 0, elapsed = 0, weighted = 0, severe = 0, spare = 0, fps = 0
  let sinceHitch = Infinity, sinceSpike = Infinity, deferred = 0
  let waiting=0, startVertices=river?.vertices
  function resetWindow() {
    elapsed = weighted = frames = deferred = waiting = 0
    startVertices=river?.vertices
  }
  function reset(initial = level) {
    level = initial
    sinceHitch = sinceSpike = Infinity
    spare = severe = 0
    resetWindow()
  }
  function sample(ms: number, preset: Preset, submitted = true) {
    if (!Number.isFinite(ms) || ms <= 0) return false
    // Only presentation uses the interval between accepted frames. Physics,
    // audio and water continue on every callback while the queue drains.
    if (!submitted) { deferred += ms; waiting += ms; return false }
    ms += deferred
    deferred = 0
    // Remember the actual frame rate, but avoid downscaling for a single save or compilation.
    elapsed += ms
    weighted += Math.min(ms, 90)
    frames++
    // Keep a pair of severe frames together even across a sampling boundary.
    const emergency = severe > 0 && ms >= 110
    const pair = severe + ms
    severe = !emergency && ms >= 110 ? ms : 0
    // A cluster of long hitches can otherwise hide behind many fast frames.
    sinceHitch += ms
    const cluster = ms >= 180 && sinceHitch <= 2400
    if (ms >= 180) sinceHitch = 0
    sinceSpike+=ms
    const burst=level===0&&ms>=48&&sinceSpike<=1350
    if(ms>=48)sinceSpike=0
    if (!emergency && !cluster && !burst && (elapsed < 1200 || weighted < 400)) return false
    fps = Math.round(emergency ? 20000 / pair : 10000 * frames / elapsed) / 10
    const mean = weighted / frames
    const target = preset === 'ultra' ? 24 : preset === 'high' ? 41 : 35
    // Balanced already shortens distant detail at level 1. If moving water
    // is still missing 40 FPS with the queue full for a quarter of a window,
    // use the existing 75% scale. A long CPU edit alone cannot trigger this.
    const flowing=preset==='balanced'&&river?.vertices!==startVertices
    const waterPressure=flowing&&level===1&&waiting>=elapsed*.25&&mean>25
    let next = level
    if (emergency || cluster || burst || mean > target || waterPressure) {
      sinceHitch = Infinity
      next = Math.min(renderScales.length - 1, level + (emergency || mean >= 65 ? 2 : 1))
      spare = 0
    } else {
      // Allow headroom for the jump from 75% to full size on a wet scene.
      const recover=preset==='ultra'?17.5:flowing&&level===2?19:23
      spare = elapsed / frames < recover ? spare + elapsed : 0
      if (spare >= 6000 && level > 0) {
        next--
        spare = 0
      }
    }
    resetWindow()
    if (next === level) return false
    level = next
    return true
  }
  return { reset, sample, get level() { return level }, get fps() { return fps } }
}
