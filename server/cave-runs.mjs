// A bore visits successive heights within each column. Preserve insertion
// order exactly because live water updates address cells by absolute index.
// Format is [x, firstY, z, waterHead, count, ...]. No head quantization.
export function packCaves(rows,start=0){
  const runs=[]
  for(let i=start;i<rows.length;){
    const c=rows[i]
    let j=i+1
    for(;j<rows.length;j++){
      const b=rows[j]
      if(b[0]!==c[0]||b[1]!==c[1]+(j-i)||b[2]!==c[2]||b[3]!==c[3])break
    }
    runs.push(c[0],c[1],c[2],c[3],j-i)
    i=j
  }
  return runs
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
