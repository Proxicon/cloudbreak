// Original loop sources, synthesized with phase-locked harmonics and filtered noise.
import fs from 'node:fs'
fs.mkdirSync('public/audio',{recursive:true})
let seed=791
const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2147483648-1)
for(const kind of ['quad','crawler','rail','lift','river']){
 const hz=32000,N=hz*4,pcm=Buffer.alloc(44+2*N)
 pcm.write('RIFF');pcm.writeUInt32LE(36+2*N,4);pcm.write('WAVEfmt ',8);pcm.writeUInt32LE(16,16)
 pcm.writeUInt16LE(1,20);pcm.writeUInt16LE(1,22);pcm.writeUInt32LE(hz,24);pcm.writeUInt32LE(hz*2,28)
 pcm.writeUInt16LE(2,32);pcm.writeUInt16LE(16,34);pcm.write('data',36);pcm.writeUInt32LE(2*N,40)
 let lo=0,mid=0
 for(let i=0;i<N;i++){
  const t=i/hz,f=2*Math.PI*t,S=Math.sin,C=Math.cos
  const a=rand();lo=.973*lo+.027*a;mid=.69*mid+.31*a
  const beat=(n,d)=>Math.exp(-(t*n%1)*d)
  const v=kind==='quad'?(.45*S(61*f)+.22*S(122*f+.7*S(7*f))+.16*S(244*f)+mid*.42)*(.4+.57*beat(30.5,4)):
   kind==='crawler'?(.44*S(37*f)+.22*S(74*f)+.12*S(111*f)+lo)*(.74+.24*C(8*f))+(mid+.24*S(343*f))*beat(6,12):
   kind==='rail'?lo*1.8+.13*S(91*f)+(.84*mid+.26*S(254*f)+.12*S(514*f))*(beat(3,23)+.4*beat(6,26)):
   kind==='lift'?lo*1.65+.23*S(69*f+.3*S(3*f))+.09*S(206*f)+.07*S(211*f)+.043*S(615*f)+mid*.23:
   (lo*1.6+.68*mid+.11*a)*(.61+.1*S(.75*f)+.14*C(1.5*f))
  pcm.writeInt16LE(Math.tanh(v)*24000*Math.min(1,i/120,(N-i)/120),44+2*i)
 }
 fs.writeFileSync('public/audio/'+kind+'.wav',pcm)
}
