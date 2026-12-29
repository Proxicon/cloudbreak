import {items} from './industry'
import {isRoot} from './shortcuts'

// Small original illustrations for the workshop, quick slots and material guides.
// All paths use local catalogue colours. No request or image decode during a drag.
const wrap=(body:string)=>'<svg aria-hidden="true" viewBox="0 0 64 64" stroke-linejoin="round" stroke-linecap="round">'+
  '<ellipse cx="32" cy="54" rx="22" ry="4" fill="#020d16" opacity=".45"/>'+body+'</svg>'
const path=(fill:string,d:string)=>'<path fill="'+fill+'" d="'+d+'"/>'
const line=(ink:string,d:string,width=1.5)=>'<path stroke="'+ink+'" stroke-width="'+width+'" fill="none" d="'+d+'"/>'
const disc=(x:number,y:number,r:number,fill:string)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+fill+'"/>'
const glass='#91f6ec',dark='#19303b',edge='#fff6d6'
function tint(value:number,mix:number){
  const rgb=[16,8,0].map(i=>Math.round(((value>>i)&255)*(1-Math.abs(mix))+255*Math.max(0,mix)))
  return 'rgb('+rgb.join(',')+')'
}
const shade=(value:number)=>[.53,.14,-.23,-.51].map(v=>tint(value,v))
function root(id:string){
  const needle=/[Pp]ine|spruce|fir|larch|cedar|cypress/.test(id)
  const palm=/Palm|coconut|fanTree|dragon/.test(id)
  const leaf=/jacaranda|dragon/.test(id)?0xa78af5:/poinciana|pohutukawa/.test(id)?0xf37957:
    /birch|marula|larch|camelThorn/.test(id)?0xc7cf55:/Gum|willow|fan/.test(id)?0x49cdb6:needle?0x32ac88:0x7bc953
  const [hi,lit,low]=shade(leaf)
  const seed=Array.from(id).reduce((n,c)=>n+c.charCodeAt(0),0)
  const sprout=needle?
    path(low,'M32 4 15 32 26 30 13 39 51 39 38 29 48 33Z')+
    path(lit,'M32 3 19 25 26 23 15 34 33 31Z')+line(hi,'M31 9 23 22M27 26 22 30',2):
    palm?path(low,'M31 23Q13 15 9 37Q17 26 31 27Q43 19 54 37Q55 16 31 23')+
    path(lit,'M32 23Q18 7 4 23Q23 19 33 27Q49 16 60 23Q49 9 34 20Q40 9 49 6Q37 5 32 16Q28 4 15 6Z')+
    line(hi,'M12 18Q19 14 27 21M37 20 44 16',2):
    path(low,'M30 34Q9 35 7 14Q28 15 32 31M32 27Q34 5 57 5Q54 29 32 27')+
    path(lit,'M31 31Q27 13 7 14L23 25ZM32 26Q31 6 57 5L45 12Z')+
    line(hi,'M11 16 31 32 51 9M18 22 19 18M42 20 50 18')
  return line('#c8864b','M31 17Q37 30 30 43M19 55 24 47 32 43 40 48 43 56M33 45 29 53 31 59',3)+
    line('#fdcf87','M14 51 23 45 31 43 44 43 51 49M33 46 36 53',2)+
    path('#845535','M20 38 26 33H38L44 38 38 48 30 51 23 47Z')+
    path('#dc9b5a','M20 38 28 33H37L44 38 33 41Z')+
    line('#ffe6a6','M26 37 31 36 35 36M26 42 31 45 39 41',2)+
    '<g transform="rotate('+(seed%17-8)+' 32 36)">'+sprout+'</g>'
}
function rock(id:string,value:number){
  const [a,b,c,d]=shade(value)
  const crystal=/crystal|obsidian|ilmenite|vanadium|iridium/.test(id)
  const mineral=crystal?path(c,'M9 36 14 19 25 24 32 5 43 13 42 29 54 20 58 31 47 49 28 56 14 48Z')+
    path(a,'M13 20 20 25 27 49 17 38ZM25 23 33 5 36 17 31 48ZM43 31 54 20 47 37 34 50Z')+
    path(b,'M32 50 36 17 43 13 42 29ZM35 51 47 37 58 31 46 47Z')+
    line(edge,'M31 11 28 19M48 28 43 34',2):
    path(d,'M5 35 13 23 20 21 27 11 47 15 57 30 54 45 33 55 16 51Z')+
    path(c,'M5 35 21 30 32 40 33 55 16 51ZM45 29 57 30 49 43 37 47Z')+
    path(b,'M13 23 27 11 33 25 22 32 5 35ZM22 32 33 25 47 15 45 29 32 40Z')+
    path(a,'M13 23 27 11 47 15 32 20ZM5 35 17 24 22 32ZM47 15 57 30 45 29Z')+
    line('#fff9d291','M18 20 27 13 34 14M26 34 32 38 40 32')
  return mineral+(/Ore$/.test(id)?path(b,'M11 40 18 36 26 40 21 49 15 47ZM33 30 38 19 45 21 41 29ZM40 45 46 37 54 36 52 43Z')+
    line(a,'M13 41 18 38 23 40M37 24 41 21M44 43 47 39 52 38',2.5):'')
}
function ingot(value:number){
  const [a,b,c,d]=shade(value)
  return path(d,'M4 39 39 21 60 26 58 39 25 54 5 49Z')+
    path(c,'M23 41 56 24 59 36 25 51Z')+path(b,'M4 46 9 32 22 38 25 51ZM9 32 40 16 55 21 22 38Z')+
    path(a,'M9 32 39 15 54 20 40 20 17 34ZM27 35 53 21 56 25Z')+
    line(edge,'M12 32 22 35 51 21',1.4)+line(d,'M34 38 47 31',2)
}
function logs(value:number){
  const [a,b,c,d]=shade(value)
  return [[0,0],[1,14],[-10,7]].map(([x,y],i)=>'<g transform="translate('+x+' '+y+')">'+
    path(d,'M18 32 48 16Q55 13 59 21Q62 27 56 30L26 45Z')+path(b,'M17 32 47 15Q53 12 57 18L25 36Z')+
    line(a,'M26 31 48 18M34 30 42 26')+disc(23,38,7.5,c)+disc(23,38,6,a)+disc(23,38,3.8,b)+disc(23,38,1.8,a)+
    line(c,'M23 38l'+(i+2)+' 2')+'</g>').join('')
}
function tool(id:string){
  if(id==='build')return path('#559ca1','M6 38 31 24 59 38 33 54Z')+path('#8dd1c9','M6 30 31 16 59 30 33 46Z')+
    path(glass,'M6 22 31 8 59 22 33 38Z')+line(dark,'M20 15 45 29M18 29 45 15',2)
  if(id==='helios')return line('#a4c9d2','M13 52H51M32 49V35M9 24V35L32 45 55 35V24',4)+
    path('#b09158','M7 16 56 13 59 31 9 34Z')+[17,33,49].map(x=>disc(x,24,8,dark)+disc(x,24,6,'#ffd780')+disc(x-1,23,4,'#fffee5')).join('')
  if(id.endsWith('Scanner'))return path('#9cbcc4','M10 40 17 17 38 18 43 48 25 55 11 50Z')+
    path(dark,'M17 21 33 22 36 35 16 35Z')+line(glass,'M17 29 23 29 26 24 30 32 34 29M40 19Q46 20 46 27M42 12Q54 14 54 27M43 5Q60 7 61 27',2.6)+
    [19,27,35].map(x=>disc(x,43,2.4,dark)).join('')
  if(id==='tanker')return path('#89bfcd','M7 24Q14 13 31 14H43Q58 14 58 31Q58 46 43 46H21Q5 46 7 24')+
    path('#4a8caa','M9 32 56 29Q58 45 45 46H23Q10 45 9 32')+line('#e2bc80','M20 16V48M43 15V48',4)+line('#ddf8ff','M25 20H39',3)+
    line('#b9cdd3','M17 49V54M46 49V54',4)
  if(id==='water')return path('#3cb4de','M32 3Q25 17 16 29A19 19 0 1 0 48 29Q38 17 32 3')+line('#d5ffe8','M19 40Q19 47 26 50',4)
  const excavate=id==='excavator',tone=excavate?glass:id==='gun1'?'#ffaa61':id==='gun2'?'#d092ff':'#8eceff'
  return '<g transform="rotate(-32 32 32)">'+path('#6b868f','M5 24H18L27 16H45V20H55V38H23L16 49H8L12 37H5Z')+
    path('#d8e6e7','M7 23H17L24 16H43L39 25H7ZM16 36H44V39H19L13 48H9Z')+
    path(dark,'M12 27H44V35H12ZM28 17H36L32 23H24Z')+
    line(tone,'M19 31H38',4)+line('#e8bf79','M43 22V37',3)+
    (excavate?line(tone,'M47 20 59 15M47 29H62M47 38 59 43',4):
      path(tone,'M48 22H57V36H48Z')+line(edge,'M53 24V30',2))+'</g>'
}
const pictures=new Map<string,string>()
export function kitIcon(id:string){
  if(!pictures.has(id)){
    const color=items[id]?.color
    const body=isRoot(id)?root(id.slice(5)):
      !color||id==='helios'||id.endsWith('Scanner')?tool(id):
      /^(timber|hardwood|exotic)$/.test(id)?logs(color):
      /Ore$|^(stone|basalt|granite|obsidian|crystal|ilmenite|vanadium|iridium)$/.test(id)?rock(id,color):ingot(color)
    pictures.set(id,wrap(body))
  }
  return pictures.get(id)!
}

// Shared oblique projection keeps silhouettes legible as the material changes.
export function partIcon(k:number,material:string,lunar=false){
  const [top,front,side,ink]=shade(items[material].color)
  function box(x:number,y:number,w:number,h:number,depth:number){
    const dy=depth*.52
    return path(front,'M'+x+' '+y+'h'+w+'v'+h+'h-'+w+'Z')+
      path(top,'M'+x+' '+y+'l'+depth+' -'+dy+'h'+w+'l-'+depth+' '+dy+'Z')+
      path(side,'M'+(x+w)+' '+y+'l'+depth+' -'+dy+'v'+h+'l-'+depth+' '+dy+'Z')+
      line(top,'M'+x+' '+y+'h'+w)
  }
  if(k===0||k===2)return wrap((k===0?box(8,42,35,11,14):box(9,29,4,22,4)+box(41,29,4,22,4)+box(53,22,4,22,3))+
    box(5,k===0?36:23,40,7,14)+line(ink,k===0?'M20 36 34 29M33 36 47 29':'M20 23 34 16M33 23 47 16'))
  if(k===3)return wrap(box(16,18,25,32,7)+disc(30,33,10,dark)+disc(30,33,8,'#ffe290')+disc(29,32,5,edge))
  if(k===7)return wrap(Array.from({length:5},(_,i)=>box(6+i*6,47-i*7,21,7+i*7,8)).reverse().join(''))
  if(k===8)return wrap(path(side,'M34 52 53 12V42Z')+path(front,'M6 52 24 12H53L34 52Z')+line(top,'M6 52 24 12H53M10 47H33M16 33H39M21 19H45',2))
  if(k===9)return wrap(box(11,16,5,37,5)+box(43,16,5,37,5)+box(6,46,42,6,10)+line(glass,'M30 36V13M23 20 30 13 37 20',3))
  if(lunar&&k===11)return wrap(box(7,27,42,21,9)+box(34,14,5,11,4)+box(29,11,16,4,4)+box(8,24,40,4,9)+
    disc(21,23,6,'#d58745')+disc(21,23,4,'#ffdf87')+path(ink,'M11 30H30V45H11Z')+
    line('#ffc572','M14 34H27M14 38H27M14 42H27',2)+line(ink,'M34 34H43M34 39H43M34 44H43',2))
  if(lunar&&k===12)return wrap(box(7,24,42,24,9)+box(6,21,44,4,9)+
    path(ink,'M11 28H20V44H11ZM23 28H33V44H23ZM36 28H45V44H36Z')+
    path(top,'M22 26H34V33H22Z')+line(glass,'M25 30H31',2))
  if(k===13)return wrap(box(14,49,28,6,8)+path(side,'M18 48 26 20H36L43 48Z')+
    path(front,'M21 47 29 20H32L30 47Z')+line(glass,'M36 24 39 41',2)+
    box(22,12,16,9,4)+line(glass,'M25 16H35M16 11Q12 16 16 21M45 11Q49 16 45 21',2.5)+line('#f9b866','M31 5V10',3))
  if(k===14)return wrap(path(side,'M3 31 32 14 61 31V37L32 54 3 37Z')+
    path(front,'M3 31 32 48V54L3 37Z')+path(top,'M3 31 32 14 61 31 32 48Z')+
    path(ink,'M8 31 32 17 56 31 32 45Z')+line('#ffd080','M15 28 25 22H39L49 28V34L39 40H25L15 34Z')+
    line(edge,'M28 26V36M36 26V36M28 31H36',2.5)+line(glass,'M7 35 13 39M51 39 57 35',2))
  if(k===11)return wrap(box(11,34,5,19,5)+box(41,34,5,19,5)+box(6,28,43,8,10)+box(16,18,13,7,6)+line(dark,'M23 15V25',3))
  if(k===12)return wrap(box(9,24,34,29,12)+line(ink,'M10 30H43L54 24M13 33 39 50M39 33 13 50',3))
  return wrap(box(10,16,38,37,7)+(k===1?
    line(ink,'M11 28H47M11 40H47M24 17V27M33 29V39M23 41V52',2):
    k===5?line(ink,'M14 20H44V49H14ZM14 20 44 49M44 20 14 49',3):
    path(ink,'M15 21H43V53H15Z')+box(17,24,23,28,2)+
    (k===10?line(ink,'M18 30H39M18 36H39M18 42H39M18 48H39',2):
      k===6?disc(28,35,9,ink)+disc(28,35,6,glass):line(ink,'M28 24V52',2)+line(glass,'M32 36V40',2))))
}
