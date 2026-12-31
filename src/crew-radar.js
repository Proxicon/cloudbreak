// North-up terrain tile, refreshed only as we leave the inner rectangle.
// Move markers independently at network cadence.
export function radar(world){
  const screen=document.createElement('canvas'),tile=document.createElement('canvas')
  screen.id='radar';screen.width=screen.height=360
  screen.setAttribute('aria-label','Nearby terrain, crew, ships, portals and relics. North is up.')
  document.getElementById('hud').append(screen)
  const c=screen.getContext('2d'),ink=tile.getContext('2d')
  tile.width=tile.height=80
  const pixels=ink.createImageData(80,80)
  let cx,cz,scale,revision,seed,painted=0,job,last
  return (f,p,map)=>{
    const unit=p.y>1500?52:p.seat?12:6
    if(scale!==unit||seed!==map.seed){
      job=undefined;last=undefined;revision=undefined;painted=-20
      cx=p.x;cz=p.z;scale=unit;seed=map.seed
      ink.fillStyle='#102a42';ink.fillRect(0,0,80,80)
    }
    // Render into a back buffer. Markers continue moving while the next
    // survey is sampled, even at full train speed.
    if(unit!==52&&!job&&((revision!==map.revision&&f.tick-painted>=20)||
      Math.max(Math.abs(cx-p.x),Math.abs(cz-p.z))>unit*9)){
      job={x:p.x,z:p.z,row:0,revision:map.revision}
    }
    if(job){
      const until=performance.now()+2
      do{
        const j=job.row++
        for(let i=0;i<80;i++){
          const x=job.x+(i-40)*unit,z=job.z+(j-40)*unit
          const h=world.heightAt(x,z),water=world.water(x,z)
          const rgb=h<water?0x185273:f.planet===2?0x76a9ba:h>48?0x627575:h>20?0x406560:0x234e4b
          const k=4*(80*j+i)
          pixels.data[k]=rgb>>16;pixels.data[k+1]=rgb>>8&255;pixels.data[k+2]=rgb&255;pixels.data[k+3]=255
        }
      }while(job.row<80&&performance.now()<until)
      if(job.row===80){
        ink.putImageData(pixels,0,0)
        cx=job.x;cz=job.z;revision=job.revision;painted=f.tick;job=undefined;last=undefined
      }
    }
    if(last===f)return
    last=f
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
