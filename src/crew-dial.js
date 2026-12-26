// Trusted path data only. Pilot names are rendered as text nodes.
const groups=[
  ['Fleet','#79caff','radio board exit helm land bays load deploy Kudu Springbok Pangolin'],
  ['Weapons','#ffb462','plasma surface depth'],
  ['Field kit','#6df1c3','dig build undo gate'],
  ['Exploration','#c5adff','journal nav beacon mark warp home planet']
]
const paths={
  Kudu:'M3 16H2V7h12l4 5h4v4h-1M2 12h16M10 7v5M8 16h8M3 17a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M16 17a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0',
  Springbok:'M2 11h5l2-6h4l4 6h4M7 11h10l-4 4h-2ZM2 16a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0M15 16a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0',
  Pangolin:'M2 13v-3h8V6h7l5 5v2M11 10h9M6 10V5m-2 0h4M2 17a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M9.5 17a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M17 17a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0',
  radio:'M2 8Q12 -1 22 8M5 11Q12 4 19 11M8 14Q12 10 16 14M11 18a1 1 0 1 0 2 0a1 1 0 1 0 -2 0',
  board:'M2 17l8-8m-7 0h7v7M13 5l5-3 4 15-6-2-3 6',
  exit:'M10 3H4v18h6M9 12h13m-5-5 5 5-5 5',
  helm:'M3 12a9 9 0 1 0 18 0 9 9 0 1 0 -18 0M3 11l7 3 2 7 2-7 7-3M10 11h4',
  land:'M12 2v14M6 10l6 6 6-6M3 17v4h18v-4',
  bays:'M2 7l10-5 10 5v11l-10 5-10-5ZM2 7l10 5 10-5M12 12v11M7 5l10 5v5',
  load:'M3 15v6h18v-6M12 16V3m-6 6 6-6 6 6',
  deploy:'M3 9a9 7 0 0 1 18 0H3l7 7m11-7-7 7M9 16h6v6H9Z',
  plasma:'M3 14l7-7 4 1 4 4-2 4-5-2-4 6-4-1 3-6M15 5l4-3m0 6 4-3m-2 7 2-1',
  surface:'M9 7l-3-5 6 2 6-2-3 5v9l-3 5-3-5ZM8 11h8M3 22h4m10 0h4',
  depth:'M12 2v12m-5-5 5 5 5-5M2 17q2 2 5 0t5 0 5 0 5 0M2 21q2 2 5 0t5 0 5 0 5 0',
  dig:'M3 4l6-2 13 13-6 2L7 8ZM14 11 4 21l-2-2 10-10',
  build:'M2 8l10-5 10 5-10 5ZM2 12l10 5 10-5M2 16l10 5 10-5',
  undo:'M10 4l-7 7 7 7M3 11h11q7 0 7 9',
  gate:'M3 18V4h18v14M8 4v8m8-8v8M2 16q2 2 5 0t5 0 5 0 5 0M2 20q2 2 5 0t5 0 5 0 5 0',
  journal:'M4 3h16v18H4ZM8 3v18m3-13h6m-6 4h4',
  nav:'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M7 17l3-7 7-3-3 7Z',
  beacon:'M6 13a7 7 0 0 1 0-10m12 0a7 7 0 0 1 0 10M12 8l-4 13 4-2 4 2Z',
  mark:'M12 22Q4 14 4 10a8 8 0 0 1 16 0q0 4-8 12ZM9 10h6m-3-3v6',
  warp:'M2 8h19l-5-5M22 16H3l5 5',
  home:'M2 11l10-9 10 9M5 9v12h5v-7h4v7h5V9',
  planet:'M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0M4 12C-9 29 33 4 20 6'
}
const group=key=>groups.find(g=>g[2].split(' ').includes(key))
const icon=key=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round"><path d="'+paths[key]+'"/></svg>'
const el=id=>document.getElementById(id)

export function drawDial(actions,highlight,select){
  const options=el('options'),step=360/actions.length
  options.replaceChildren()
  const stops=[]
  actions.forEach((action,i)=>{
    const b=document.createElement('button'),t=i*step*Math.PI/180
    const [category,tint]=group(action.icon)
    b.style.setProperty('--tint',tint)
    b.type='button';b.title=category+' / '+action.label
    b.innerHTML=icon(action.icon)
    const name=document.createElement('span')
    name.textContent=action.label;b.append(name)
    b.style.left=50+34*Math.sin(t)+'%';b.style.top=50-34*Math.cos(t)+'%'
    b.onpointerenter=()=>highlight(i)
    b.onclick=()=>{highlight(i);select()}
    options.append(b)
    const next=group(actions[(i+1)%actions.length].icon)[1]
    const edge=(i+1)*step,gap=next===tint?.35:2.4
    stops.push(tint+' '+i*step+'deg '+(edge-gap)+'deg','transparent '+(edge-gap)+'deg '+edge+'deg')
  })
  el('ring').style.setProperty('--sectors','conic-gradient(from '+(-step/2)+'deg,'+stops.join(',')+')')
}
export function drawSelection(action){
  const [category,tint]=group(action.icon)
  el('wheel').style.setProperty('--accent',tint)
  el('category').textContent=category
  el('schematic').innerHTML=icon(action.icon)
}
