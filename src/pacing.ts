// Presentation only. Frame pacing must never change the saved quality or the water grid.
export const renderScales = [1, 1, .75, .6, .5] as const
export type Preset = 'low' | 'balanced' | 'high' | 'ultra'

export function frameBudget() {
  let level = 0, frames = 0, elapsed = 0, weighted = 0, severe = 0, spare = 0, fps = 0
  let sinceHitch = Infinity, sinceSpike = Infinity, deferred = 0
  function resetWindow() {
    elapsed = weighted = frames = deferred = 0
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
    if (!submitted) { deferred += ms; return false }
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
    let next = level
    if (emergency || cluster || burst || mean > target) {
      sinceHitch = Infinity
      next = Math.min(renderScales.length - 1, level + (emergency || mean >= 65 ? 2 : 1))
      spare = 0
    } else {
      spare = elapsed / frames < (preset === 'ultra' ? 17.5 : 23) ? spare + elapsed : 0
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
