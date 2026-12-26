// Both links use the same ordered WebSocket. An ack releases transport
// credit for a prefix, but only a complete message can advance the base.
export function receipts(){
  let serial=0,applied=0,bytes=0,base=0
  const sent=[]
  return {
    clear(){sent.length=0;bytes=base=applied=0},
    available(window){return window?sent.length<5&&bytes<64*1024:!sent.length},
    send(size,complete=true){
      const id=++serial
      sent.push({id,size,complete})
      bytes+=size
      if(complete)base=id
      return id
    },
    ack(id,accepted,window){
      const end=sent.findIndex(row=>row.id===id)
      if(end<0)return false
      let last=applied
      for(let i=0;i<=end;i++)if(sent[i].complete)last=sent[i].id
      if(window&&accepted!==last)return false
      for(const row of sent.splice(0,end+1))bytes-=row.size
      applied=last
      return true
    },
    get base(){return base},
    get bytes(){return bytes}
  }
}

// Compression and socket writes can take longer than a tick. Keep one write
// in flight per pilot. Build the next delta only when the previous one left
// the queue, so skipped poses never consume terrain offsets or fluid credit.
export function snapshotWriter(ws,encode,now=()=>performance.now(),beforeSend){
  let writing=false,again=false,reset=false
  let started=0,compressed=true,nextPlain=0
  function sent(error){
    writing=false
    if(error){ws.terminate();return}
    if(again)publish()
  }
  function publish(full=false,frames){
    if(ws.readyState!==1)return
    reset||=full
    if(writing){again=true;return}
    if(ws.bufferedAmount>512000)return
    const data=encode(reset,frames)
    // If a compressed write took over a tick, let one small waiting
    // correction through without deflate. Space these by wire size so a
    // slow link never switches the whole stream to uncompressed traffic.
    const at=now()
    const size=again&&compressed&&!reset&&!ws.bufferedAmount&&at>=nextPlain&&at-started>50&&data.length<=16384
      ?Buffer.byteLength(data):0
    compressed=!size||size>16384
    if(!compressed)nextPlain=at+1000*size/65536
    again=reset=false
    writing=true
    const send=()=>{
      if(ws.readyState!==1)return
      started=now()
      ws.send(data,{compress:compressed},sent)
    }
    // Freeze this exact encoded frame. Newer requests can coalesce, but
    // must not consume new deltas or show stock before SQLite confirms it.
    const pending=beforeSend?.()
    if(pending)pending.then(send,sent)
    else send()
  }
  return publish
}
