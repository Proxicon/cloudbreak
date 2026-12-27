// A source import or a runtime without WebAssembly uses the shared JS solver.
const compiled=typeof __SWASH_WASM__==='string'&&typeof WebAssembly!=='undefined'
  ?new WebAssembly.Module(Buffer.from(__SWASH_WASM__,'base64')):undefined

// Match the view order in swash.ts. The module shares only code. Every
// active planet has its own growable memory, allocated on first use.
export function swashKernel(){
  if(!compiled)return
  let core,offsets,totals
  return {
    resize(s){
      core??=new WebAssembly.Instance(compiled).exports
      const {memory}=core,n=s.capacity
      const cells=['h','bed','delta','scale','foam','wet','transport','div','u','v']
      const fields=[
        ...cells.map(key=>[key,Float64Array,n]),
        ['sea',Uint8Array,n],['a',Int32Array,2*n],['b',Int32Array,2*n],
        ['axis',Int8Array,2*n],['speed',Float64Array,2*n],['q',Float64Array,2*n]
      ]
      let end=core.base()
      offsets=fields.map(([,Type,count])=>{
        const start=Math.ceil(end/8)*8
        end=start+count*Type.BYTES_PER_ELEMENT
        return start
      })
      const pages=Math.ceil((end+16-memory.buffer.byteLength)/65536)
      if(pages>0)memory.grow(pages)
      // Growth invalidates old views. Swash re-gathers all current data
      // after any resize including both directions of every face.
      fields.forEach(([key,Type,count],i)=>{s[key]=new Type(memory.buffer,offsets[i],count)})
      totals=new Float64Array(memory.buffer,end,2)
    },
    step(n,m,dt,friction,passes,budget){
      totals[0]=budget?.input??0
      totals[1]=budget?.output??0
      // Use the same exp implementation as ageFoam, once per tick.
      core.advance(n,m,passes,dt,friction,Math.exp(-dt/6),...offsets,totals.byteOffset)
      if(budget){budget.input=totals[0];budget.output=totals[1]}
    }
  }
}
