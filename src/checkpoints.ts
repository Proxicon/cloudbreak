import type {Playground} from './saves'

// Keep a conventional portable playground for exports. IndexedDB stores an
// atomic root plus immutable records reused by the last two generations.
type Part={path:string[],offset:number,key:string}
type Index={format:'regions-1',root:Playground,parts:Part[]}
type Snapshot={index:Index,pages:Map<string,unknown>}
function split(root:Playground){
  const pages=new Map<string,unknown>(),parts:Part[]=[]
  function take(parent:any,name:string,path:string[],size=0){
    const value=parent[name]
    if(value==null)return
    const key=JSON.stringify(path)
    if(size&&Array.isArray(value)){
      for(let i=0;i<value.length;i+=size){
        pages.set(key+i,value.slice(i,i+size));parts.push({path,offset:i,key:key+i})
      }
      parent[name]=[]
    }else{
      pages.set(key,value);parts.push({path,offset:-1,key})
      delete parent[name]
    }
  }
  function ground(g:any,path:string[]){
    if(!g)return
    for(const tile of Object.keys(g.edits??{}))take(g.edits,tile,[...path,'edits',tile])
    for(const field of ['caves','ramps','modules','cleared'])take(g,field,[...path,field],1024)
    take(g,'prospect',[...path,'prospect'])
    if(g.ice)for(const field of ['cuts','floes','waves'])take(g.ice,field,[...path,'ice',field],256)
    if(g.fluids)for(const name of ['water','lava'])take(g.fluids,name,[...path,'fluids',name],1024)
    if(g.flood)take(g.flood,'cells',[...path,'flood','cells'],8192)
  }
  ground(root.world,['world'])
  const e=root.expedition
  if(e){
    ground(e.visit,['expedition','visit'])
    for(const [id,w] of Object.entries(e.sea.worlds))ground(w.ground,['expedition','sea','worlds',id,'ground'])
    take(e,'charges',['expedition','charges'],1)
    take(e,'reserve',['expedition','reserve'])
    take(e.sea,'craft',['expedition','sea','craft'],1)
  }
  take(root,'industry',['industry'])
  take(root,'vehicles',['vehicles'],1)
  return {pages,index:{format:'regions-1',root,parts}} as Snapshot
}
function same(a:any,b:any):boolean{
  if(Object.is(a,b))return true
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||a.constructor!==b.constructor)return false
  if(Array.isArray(a)||a instanceof Float32Array){
    if(a.length!==b.length)return false
    for(let i=0;i<a.length;i++)if(!same(a[i],b[i]))return false
    return true
  }
  const keys=Object.keys(a)
  return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]))
}
const isIndex=(v:any):v is Index=>v?.format==='regions-1'&&Array.isArray(v.parts)
const ids=(v:unknown)=>isIndex(v)?v.parts.map(p=>p.key):[]
export function journal(db:IDBDatabase,valid:(v:unknown)=>boolean){
  let cached:Snapshot|undefined,queue=Promise.resolve()
  let recovery=false
  async function expand(value:unknown,primary:boolean){
    if(!isIndex(value))return value
    try{
      const root=structuredClone(value.root)
      const pages=new Map<string,unknown>()
      const store=db.transaction('checkpoints').objectStore('checkpoints')
      await Promise.all(value.parts.map(part=>new Promise<void>((ok,fail)=>{
        // Even if both roots reference the same unchanged page, the
        // recovery reader can reconstruct it after a primary record loss.
        const r=store.get(primary?part.key:'spare/'+part.key)
        r.onerror=()=>fail(r.error)
        r.onsuccess=()=>{if(r.result===undefined)fail(Error('Missing region'));else{pages.set(part.key,r.result);ok()}}
      })))
      for(const {path,offset,key} of value.parts){
        if(!path.length||path.some(k=>['__proto__','constructor','prototype'].includes(k)))throw Error('Invalid path')
        let at:any=root
        for(const k of path.slice(0,-1))at=at[k]
        const name=path[path.length-1],v=pages.get(key)
        if(offset<0)at[name]=v
        else{
          if(!Array.isArray(v)||at[name].length!==offset)throw Error('Missing range')
          for(const item of v)at[name].push(item)
        }
      }
      if(!valid(root))throw Error('Invalid checkpoint')
      if(primary)cached={index:value,pages:structuredClone(pages)}
      return root
    }catch(err){
      if(primary){cached=undefined;recovery=true}
      console.warn('Incomplete region checkpoint',err)
      return null
    }
  }
  function commit(copy:Playground){
    const next=split(copy),generation=crypto.randomUUID()
    const previous=new Map(cached?.index.parts.map(p=>[JSON.stringify(p.path)+'/'+p.offset,p.key]))
    const changed=new Set<string>()
    const pages=new Map<string,unknown>()
    for(const [i,p] of next.index.parts.entries()){
      const value=next.pages.get(p.key),old=previous.get(JSON.stringify(p.path)+'/'+p.offset)
      if(old&&same(cached?.pages.get(old),value))p.key=old
      else{p.key='region/'+generation+'/'+i;changed.add(p.key)}
      pages.set(p.key,value)
    }
    return new Promise<void>((resolve,reject)=>{
      const tx=db.transaction('checkpoints','readwrite'),store=tx.objectStore('checkpoints')
      const current=store.get('sky-current'),backup=store.get('sky-backup')
      tx.oncomplete=()=>{cached={index:next.index,pages};recovery=false;resolve()}
      tx.onabort=()=>reject(tx.error??Error('Checkpoint transaction interrupted'))
      backup.onsuccess=()=>{
        try{
          const old=current.result,keep=recovery||!isIndex(old)&&!valid(old)?backup.result:old
          const retain=new Set([...pages.keys(),...ids(keep)])
          for(const key of [...ids(old),...ids(backup.result)])if(!retain.has(key)){store.delete(key);store.delete('spare/'+key)}
          for(const key of changed){
            const page=pages.get(key)
            store.add(page,key)
            store.add(page,'spare/'+key)
            const check=store.get(key)
            check.onsuccess=()=>{if(!same(page,check.result))tx.abort()}
          }
          if(keep!==undefined)store.put(keep,'sky-backup')
          store.put(next.index,'sky-current')
        }catch(err){try{tx.abort()}catch{}reject(err)}
      }
    })
  }
  // Resolve the manifest and its pages before a later save can retire them.
  // A read immediately after travel must also wait for all earlier writes.
  function serialize<T>(operation:()=>Promise<T>){
    const result=queue.then(operation)
    queue=result.then(()=>{},()=>{})
    return result
  }
  return {expand,serialize,save(value:Playground){
    const copy=structuredClone(value)
    return serialize(()=>commit(copy))
  }}
}
