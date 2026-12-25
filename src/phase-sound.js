// The same listener runs in the family client and the solo mixer. It
// follows changes in nearby material rather than counting drawn particles.
export function phaseSound(mix){
 let last,elapsed=0,stride=0,previous,liquid,runoff,wash,wasHot
 return (store,p,dt,walking,sea)=>{
  if(store!==last){
   previous=liquid=runoff=wash=wasHot=undefined;stride=elapsed=0;last=store
   if(store.id===2)mix.warm(['powder','runnel'])
   if(store.id===4)mix.warm(['basaltset','magmaflow'])
  }
  if(previous&&walking&&store.grip(p.x,p.y,p.z)<1){
   stride+=Math.min(.7,Math.hypot(p.x-previous.x,p.z-previous.z))
   if(stride>1.55){stride=0;mix.play('powder','environment',.52,1,p,24)}
  }else stride=0
  previous={x:p.x,z:p.z}
  elapsed-=dt
  if(elapsed<=0){
   elapsed=.2;liquid=runoff=wash=undefined
   let hot=10000,running=6400,breaking=14400
   for(const s of store.rock.layers){
    if(s.source||s.depth<.005)continue
    const d=(s.x-p.x)**2+(s.z-p.z)**2
    if(d<hot){hot=d;liquid={x:s.x,y:s.low+s.rock+s.depth,z:s.z,heat:s.heat}}
   }
   if(wasHot&&store.rock.floor(wasHot.x,wasHot.z,wasHot.y)>wasHot.y-.01)
    mix.play('basaltset','environment',.7,.94,wasHot,85,.45)
   wasHot=liquid
   for(const c of store.water.values()){
    if(!c.h)continue
    const d=(c.x-p.x)**2+(c.z-p.z)**2
    if(c.foam>.06&&d<breaking){
     breaking=d;wash={x:c.x,y:c.bed+c.h,z:c.z,foam:c.foam}
    }
    if(store.id===2&&d<running&&c.h<.4&&Math.abs(c.u)+Math.abs(c.v)>.01){
     running=d;runoff={x:c.x,y:c.bed+c.h,z:c.z}
    }
   }
  }
  if(liquid)mix.bed('magmaflow','environment',.47,.67+.37*liquid.heat,liquid,96)
  if(runoff)mix.bed('runnel','environment',.5,1,runoff,55)
  if(wash)mix.bed('washback','environment',.16+.32*Math.min(1,wash.foam),1,wash,110)
  else if(sea)mix.bed('washback','environment',.17,.93,undefined,0,true)
 }
}
