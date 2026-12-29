// A presentation track for a single wetted lattice point. Network packets
// may be interleaved with other patches. Measure this point's cadence, not
// the WebSocket frame rate. No extrapolation beyond the last measured head.
export class WaterHeight {
  target:number
  value:number
  private from:number
  private start=-Infinity
  private span=.17
  constructor(y:number){this.from=this.value=this.target=y}
  get moving(){return this.value!==this.target}
  set(y:number,now:number){
    if(this.target===y)return
    const gap=now-this.start
    // A short tail covers jitter. Do not turn a stall or a previously
    // stationary pool into seconds of catch-up on the next packet.
    if(gap>.035)this.span=gap>.55 ? .17 : Math.min(.32,Math.max(.135,.3*this.span+.7*(gap+.045)))
    this.from=this.value
    this.target=y
    this.start=now
  }
  advance(now:number){
    const u=Math.max(0,(now-this.start)/this.span)
    if(u>=1)return this.value=this.target
    // Constant velocity for the first 70%, then brake only if the next
    // reading hasn't arrived. Easing both ends causes a pulse each tick.
    const f=u<.7?u/.85:1-(1-u)*(1-u)/.51
    return this.value=this.from+(this.target-this.from)*f
  }
}
