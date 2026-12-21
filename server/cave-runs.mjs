// A bore visits successive heights within each column. Preserve insertion
// order exactly because live water updates address cells by absolute index.
// Format is [x, firstY, z, waterHead, count, ...]. No head quantization.
export function packCaves(rows,start=0,transfer=false){
  // Write straight into transferable storage for the checkpoint worker.
  // Only the used prefix is read. WebSocket and SQLite use plain arrays.
  const runs=transfer?new Float64Array((rows.length-start)*5):[]
  let n=0
  for(let i=start;i<rows.length;){
    const c=rows[i]
    let j=i+1
    for(;j<rows.length;j++){
      const b=rows[j]
      if(b[0]!==c[0]||b[1]!==c[1]+(j-i)||b[2]!==c[2]||b[3]!==c[3])break
    }
    runs[n++]=c[0];runs[n++]=c[1];runs[n++]=c[2];runs[n++]=c[3];runs[n++]=j-i
    i=j
  }
  return transfer?runs.subarray(0,n):runs
}

export function unpackCaves(runs){
  if(!Array.isArray(runs)||runs.length%5)throw Error('Incomplete cave run')
  const rows=[]
  for(let i=0;i<runs.length;i+=5){
    const count=runs[i+4]
    if(!Number.isSafeInteger(count)||count<1||count>160001)throw Error('Invalid cave run')
    for(let n=0;n<count;n++)rows.push([runs[i],runs[i+1]+n,runs[i+2],runs[i+3]])
  }
  return rows
}
