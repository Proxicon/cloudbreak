// Flight instruments are in screen coordinates, outside both the planetary
// projection and the adaptive 3D render target. Build the artwork once.
export function rail(side,prefix=''){
  const id=prefix+'spar-'+side
  const arc='M112 -14 L55 73 Q28 116 21 178 L-18 502'
  return `<svg class="spar ${side}" viewBox="0 0 110 500" preserveAspectRatio="none">
    <defs>
      <linearGradient id="${id}" x1="0" y1="0" x2=".7" y2="1">
        <stop stop-color="#3a5565"/><stop offset=".18" stop-color="#a7bec6"/>
        <stop offset=".26" stop-color="#697f90"/><stop offset=".52" stop-color="#354c60"/>
        <stop offset=".82" stop-color="#18283e"/><stop offset="1" stop-color="#7793a6"/>
      </linearGradient>
    </defs>
    <g fill="none">
      <path d="${arc}" stroke="#06121f" stroke-width="44"/>
      <path d="${arc}" stroke="#23394b" stroke-width="38"/>
      <path d="${arc}" stroke="#0c192a" stroke-width="34"/>
      <path d="${arc}" stroke="url(#${id})" stroke-width="22"/>
      <path d="${arc}" transform="translate(10 0)" stroke="#bdd4de" stroke-width="1.7"/>
      <path d="${arc}" transform="translate(14 0)" stroke="#dfb778" stroke-width="2"/>
      <path d="${arc}" transform="translate(-6 0)" stroke="#0f2634" stroke-width="4"/>
      <path d="${arc}" transform="translate(-6 0)" stroke="#7df5e6" stroke-width="1.5" stroke-dasharray="7 4 7 55"/>
    </g>
    <g transform="translate(27 146) rotate(11)">
      <path d="M-20 -15h36l4 5v20l-4 5h-36Z" fill="#14263b" stroke="#516679"/>
      <path d="M-20 -7h32V7h-32Z" fill="#08121e"/>
      <path d="M-18 0H8" stroke="#86ffee" stroke-width="2"/>
      <circle cx="15" r="2" fill="#daa96c"/>
    </g>
  </svg>`
}

export function instrument(side,label,accent,inset='',prefix=''){
  const ticks=Array.from({length:33},(_,j)=>{
    const major=j%4===0
    return `<path d="M0 -39v${major?7:3.2}" transform="rotate(${-128+j*8})"
      stroke="${major?'#ebfaff':'#7b9fae'}" stroke-width="${major?1.8:1}"/>`
  }).join('')
  const id=prefix+'dial-'+side
  const bottom=inset?470:247
  return `<svg class="console ${side}" viewBox="0 0 296 244">
    <defs>
      <linearGradient id="${id}" x1="0" y1=".1" x2=".45" y2="1">
        <stop stop-color="#d2e1e4"/><stop offset=".17" stop-color="#7a8e9b"/>
        <stop offset=".37" stop-color="#28384c"/><stop offset=".62" stop-color="#101b2b"/>
        <stop offset=".87" stop-color="#41556a"/><stop offset="1" stop-color="#849ba5"/>
      </linearGradient>
      <radialGradient id="${id}-glass" cx=".36" cy=".2" r=".8">
        <stop stop-color="#243d50"/><stop offset=".72" stop-color="#091826"/><stop offset="1" stop-color="#030c16"/>
      </radialGradient>
    </defs>
    <g transform="${side==='right'?'translate(296 0) scale(-1 1)':''}">
      <path d="M-2 79L115 118H214L285 181V${bottom}H-2" fill="#101d2b" stroke="#050f1b" stroke-width="7"/>
      <path d="M-2 91L110 129H195L254 181H-2" fill="none" stroke="url(#${id})" stroke-width="11"/>
      <path d="M-2 84L110 122H195" fill="none" stroke="#d5ad69" stroke-width="2"/>
      <path d="M-2 111L87 141" stroke="${accent}" stroke-width="2" stroke-dasharray="8 4"/>
    </g>
    <g transform="translate(${side==='right'?104:192} 77)">
      <path d="M-61 ${bottom-76}V-41L-38 -64H38L61 -41V${bottom-76}" fill="#0a1623" stroke="#020a13" stroke-width="6"/>
      <path d="M-61 147V-41L-38 -64H38L61 -41V171" fill="none" stroke="url(#${id})" stroke-width="4"/>
      <path d="M-32 -59H32" stroke="${accent}" stroke-width="2.4"/>
      ${inset||'<path d="M-46 66H46M-46 73H46M-46 80H46" stroke="#334958" stroke-width="2"/>'}
      <circle r="54" fill="url(#${id})" stroke="#050d17" stroke-width="2"/>
      <circle r="49.5" fill="url(#${id}-glass)" stroke="#152333" stroke-width="3"/>
      <circle r="46" fill="none" stroke="${accent}" stroke-opacity=".23" stroke-width="5"/>
      <path d="M-34.68 27.71A44.4 44.4 0 1 1 34.68 27.71" fill="none" stroke="${accent}" stroke-width="2.7"/>
      ${ticks}
      <text class="scale-name" y="-15" fill="#cadddf" font-size="8.5" letter-spacing=".7" font-weight="600">${label}</text>
      <g class="pointer"><path d="M-2.3 8L-.75 -35H.75L2.3 8Z" fill="${accent}"/>
        <circle r="5" fill="#1b3343" stroke="#cbaf79" stroke-width="1.4"/></g>
      <rect x="-31" y="11" width="62" height="21" rx="4" fill="#020c16" stroke="#354859"/>
      <text class="digits" y="26.5" fill="${accent}" font-size="15" font-weight="700"></text>
      <text class="units" y="41" fill="#c5d9e6" font-size="8">${side==='right'?'M':'M/S'}</text>
      ${[-1,1].flatMap(x=>[-1,1].map(y=>`<g transform="translate(${x*50} ${y*39})"><circle r="3" fill="#526171"/><path d="M-1.5 1l3 -2" stroke="#071521"/></g>`)).join('')}
    </g>
  </svg>`
}

export function kestrelPanel(canvas){
  const glass=document.createElement('div')
  glass.id='kestrel-panel'
  glass.hidden=true
  glass.setAttribute('aria-hidden','true')
  glass.innerHTML=rail('left')+rail('right')+instrument('left','SPEED','#84f6e4')+instrument('right','ALT','#ffd18a')
  canvas.after(glass)
  const dials=Array.from(glass.querySelectorAll('.console'),o=>({
    pointer:o.querySelector('.pointer'),digits:o.querySelector('.digits')
  }))
  function set(i,value,full){
    const n=Math.round(value),d=dials[i]
    if(n===d.last)return
    d.last=n
    d.digits.textContent=String(n)
    d.pointer.setAttribute('transform','rotate('+(-128+256*Math.min(1,Math.abs(n)/full))+')')
  }
  return (visible,speed,alt)=>{
    if(glass.hidden===visible)glass.hidden=!visible
    if(!visible)return
    set(0,speed,700)
    set(1,alt,22000)
  }
}
