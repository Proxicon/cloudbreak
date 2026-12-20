// North-up terrain tile, refreshed only as we leave the inner rectangle.
// Move markers independently at network cadence.
export function radar(world){
  const screen=document.createElement('canvas'),tile=document.createElement('canvas')
  screen.id='radar';screen.width=screen.height=360
  screen.setAttribute('aria-label','Nearby terrain, crew, ships, portals and relics. North is up.')
  document.getElementById('hud').append(screen)
  const c=screen.getContext('2d'),ink=tile.getContext('2d')
  tile.width=tile.height=80
  let cx,cz,scale,revision,seed
  return (f,p,map)=>{
    const unit=p.y>1500?52:p.seat?12:6
    if(scale!==unit||seed!==map.seed||revision!==map.revision||Math.max(Math.abs(cx-p.x),Math.abs(cz-p.z))>unit*14){
      cx=p.x;cz=p.z;scale=unit;seed=map.seed;revision=map.revision
      if(p.y<=1500){
        for(let j=0;j<80;j++)for(let i=0;i<80;i++){
          const x=cx+(i-40)*unit,z=cz+(j-40)*unit
          const h=world.heightAt(x,z),water=world.water(x,z)
          ink.fillStyle=h<water?'#185273':f.planet===2?'#76a9ba':h>48?'#627575':h>20?'#406560':'#234e4b'
          ink.fillRect(i,j,1,1)
        }
      }else{ink.fillStyle='#102a42';ink.fillRect(0,0,80,80)}
    }
    c.fillStyle='#041729';c.fillRect(0,0,360,360)
    const k=7/unit
    c.globalAlpha=.72
    c.drawImage(tile,180-280+(cx-p.x)*k,180-280+(cz-p.z)*k,560,560)
    c.globalAlpha=1;c.lineWidth=1;c.strokeStyle='#9fe8ef39'
    for(const i of [60,120,160]){
      c.beginPath();c.arc(180,180,i,0,Math.PI*2);c.stroke()
    }
    c.fillStyle='#edfaff';c.font='bold 22px system-ui';c.textAlign='center'
    c.fillText('N',180,23)
    c.fillText(Math.round(160/k)+' m',53,343)
    const mark=(q,color,symbol,edge=false)=>{
      const x=(q.x-p.x)*k,z=(q.z-p.z)*k,r=Math.hypot(x,z)
      if(!edge&&r>158)return
      const n=Math.max(1,r/158)
      c.fillStyle=color;c.fillText(symbol,180+x/n,187+z/n)
    }
    for(const q of f.items)mark(q,'#ffd370','◆',true)
    for(const q of f.guards)mark(q,'#ff7d70','×')
    for(const v of f.fleet)if(!v.carrier&&v.id!==p.seat){
      const own=v.owner===p.id,ark=v.kind==='Meridian'
      if(!ark||p.y>1000)mark(v,own?'#8ef9ce':'#a4dfff',ark?'M':v.kind==='Kestrel'?'K':'▫',ark||own)
    }
    for(const [i,q] of (p.points||[]).entries())if(q?.planet===p.planet)mark(q,i?'#ffa375':'#78d9ff','AB'[i],true)
    for(const q of f.pilots)if(q!==p&&(!p.seat||p.seat!==q.seat))mark(q,q.color,'●',true)
    c.save();c.translate(180,180);c.rotate(-p.yaw)
    c.fillStyle='#fff';c.beginPath();c.moveTo(0,-17);c.lineTo(11,12);c.lineTo(0,7);c.lineTo(-11,12);c.closePath();c.fill();c.restore()
  }
}
