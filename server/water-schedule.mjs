// Prioritise the parts of an overloaded Home grid that pilots can interact
// with. Work is chosen from server poses only. The rest of the basin still
// receives a full surface/pressure pass at least every fourth pressure job.
export function waterSchedule(land){
  let limited=false,clear=0,sinceFull=0
  return (pending,cave)=>{
    const game=land.game
    if(!game?.active.size||land.p.id!==0||land.flow.wetCount<131072)return
    if(pending>=3){limited=true;clear=0}
    if(!limited)return
    // A heavy full sweep can take several ticks. Require two seconds
    // without a backlog before attempting all full sweeps again.
    clear=pending>1?0:clear+1
    if(clear>=20){limited=false;sinceFull=0;return}
    if(cave&&++sinceFull>=4){sinceFull=0;return}
    const focus=[]
    for(const [id,active] of game.active){
      const pilot=game.s.players[id]
      if(pilot.planet!==land.p.id||pilot.y>=6000)continue
      const body=game.s.fleet[pilot.seat]??pilot
      focus.push([body.x,body.z])
      if(active.strike&&game.s.tick-active.lastCut<=40)
        focus.push([active.strike[0],active.strike[2]])
    }
    if(focus.length)return focus
  }
}
