// The terrain below the first cut in a column is bedrock. Above that,
// represent whole runs of rock as nodes instead of flooding cubic metres.
// A shared edge needs a non-zero face of rock, not just a corner contact.
const key=(x,z)=>x*160001+z
const sides=[[1,0],[-1,0],[0,1],[0,-1]]
export class Support {
  columns=new Map()
  constructor(land){this.land=land}
  cuts(x,z){return this.columns.get(key(x,z))?.cuts}
  record([x,y,z]){
    const id=key(x,z)
    let col=this.columns.get(id)
    if(!col)this.columns.set(id,col={x,z,cuts:[],order:this.columns.size})
    col.cuts.push(y)
    col.spans=null
  }
  spans(col){
    if(col.spans)return col.spans
    const {x,z,cuts}=col,h=(a,b)=>this.land.height(4*(x+a),4*(z+b))
    const a=h(0,0),b=h(1,0),c=h(0,1),d=h(1,1)
    col.edges=[Math.max(b,d),Math.max(a,c),Math.max(c,d),Math.max(a,b)]
    const top=Math.max(a,b,c,d)
    const spans=col.spans=[]
    cuts.sort((a,b)=>a-b)
    let floor=-Infinity
    for(const y of cuts){
      if(floor>=top)break
      if(y*4>floor)spans.push({col,floor,top:Math.min(top,y*4)})
      floor=(y+1)*4
    }
    if(floor<top)spans.push({col,floor,top})
    return spans
  }
  loose(changes,impact){
    const affected=new Set()
    const include=(x,z)=>{
      const col=this.columns.get(key(x,z))
      if(col)affected.add(col)
    }
    const around=(x,z)=>{
      include(x,z)
      for(const [i,j] of sides)include(x+i,z+j)
    }
    if(impact){
      const {x,z,radius}=impact
      const reach=radius+9
      const left=Math.floor((x-reach-2)/4),right=Math.ceil((x+reach-2)/4)
      const back=Math.floor((z-reach-2)/4),front=Math.ceil((z+reach-2)/4)
      let candidates=this.columns.values()
      if((right-left+1)*(front-back+1)<this.columns.size){
        // A small bank cut need only look up the columns in its footprint.
        // Retain map order for deterministic falls and appended cave indices.
        const nearby=[]
        for(let i=left;i<=right;i++)for(let k=back;k<=front;k++){
          const col=this.columns.get(key(i,k))
          if(col)nearby.push(col)
        }
        candidates=nearby.sort((a,b)=>a.order-b.order)
      }
      for(const col of candidates){
        if(Math.hypot(col.x*4+2-x,col.z*4+2-z)>reach)continue
        col.spans=null
        around(col.x,col.z)
      }
    }else if(changes){
      for(const [x,,z] of changes)around(x,z)
    }else for(const col of this.columns.values())affected.add(col)
    const supported=new Set(),detached=new Set()
    for(const col of affected)for(const start of this.spans(col)){
      if(start.floor===-Infinity||supported.has(start)||detached.has(start))continue
      const group=new Set([start])
      let stable=false
      search:for(const span of group){
        const {x,z,edges}=span.col
        for(let i=0;i<4;i++){
          const high=Math.min(span.top,edges[i])
          if(high<=span.floor)continue
          const [dx,dz]=sides[i],next=this.columns.get(key(x+dx,z+dz))
          if(!next){stable=true;break search}
          for(const other of this.spans(next)){
            if(other.floor>=high||other.top<=span.floor)continue
            if(other.floor===-Infinity||supported.has(other)){stable=true;break search}
            group.add(other)
          }
        }
      }
      // A breadth-first search can stop as soon as one path reaches bedrock.
      for(const node of group)(stable?supported:detached).add(node)
    }
    const cells=[],falls=[]
    for(const {col:{x,z},floor,top} of detached){
      for(let j=floor/4;j*4<top;j++)cells.push([x,j,z,-10000])
      falls.push({x:x*4+2,z:z*4+2,y:floor,height:top-floor})
    }
    return {cells,falls}
  }
}
