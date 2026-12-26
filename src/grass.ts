// Each source swath has a fixed target, shared by every instance and world.
export const grassSlots={meadow:0,painterly:1,lawn:2,stubble:3}
export const grassSlotSize=133*5*2 // Even if every ribbon bears a seed head.

// Ease the two cutoffs together. Camera travel itself has no time filter:
// backing up at the same detail level retraces the same shapes.
export function grassDetail(){
 let lightness=0,initial=true
 return {
  near:32,mid:82,
  reset(){initial=true},
  step(dt:number,low:boolean,light:boolean,urgent:boolean){
   const target=light?1:0
   if(initial||low||urgent&&light)lightness=target
   else if(dt>0){
    const elapsed=Math.min(dt,.1)
    lightness=light?Math.min(1,lightness+elapsed/.55):Math.max(0,lightness-elapsed/.85)
   }
   initial=low
   this.near=low?16:32-9*lightness
   this.mid=low?53:82-17*lightness
  }
 }
}
