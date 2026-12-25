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
