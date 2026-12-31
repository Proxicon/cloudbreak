const fs=require('node:fs'),out=process.env.WWQA||'planning/gelatin/evidence'
const reads=name=>JSON.parse(fs.readFileSync(out+'/'+name+'.json'))
const median=values=>values.sort((a,b)=>a-b)[1]
const row=(prefix,scene)=>{
 const tests=[1,2,3].map(i=>reads(prefix+i).results.find(v=>v.scene===scene))
 return [median(tests.map(v=>v.fps)),+median(tests.map(v=>v.p95)).toFixed(1)]
}
const names=reads('original1').results.map(v=>v.scene)
const phase=reads("original1").results[0].pacing.graphics.includes("Gelatin")
const result=['# Valley performance','','Edge on NVIDIA Turing, Balanced, 1528 × 685 CSS pixels, display scale 2.5, adaptive internal resolution. The original uses WebGPUBackend and the new game uses Gelatin WebGPU. Each pair is FPS and 95th percentile frame time in milliseconds. Three-run medians for worker runs and one blocked-worker run.','','| Segment | 8.0 | Gelatin | Local flow | Investigate worker |','| --- | --- | --- | --- | --- |']
for(const name of names){
 const a=row('original',name),b=row('final',name),local=reads('final4').results.find(v=>v.scene===name)
 result.push('| '+[name,a.join(' / '),b.join(' / '),local.fps+' / '+local.p95.toFixed(1),b[0]<a[0]*.9||b[1]>a[1]*1.2?'Yes':'No'].join(' | ')+' |')
}
result.push('','## Internal resolutions by segment','',names.join(', '),'')
for(const prefix of ['original','final'])for(let i=1;i<=(prefix==='final'?4:3);i++){
 const report=reads(prefix+i)
 result.push('- '+prefix+i+'  '+report.results.map(v=>Math.round(1528*v.scale)+'×'+Math.round(685*v.scale)).join(', '))
}
if(phase){
 result[2]=result[2].replace('The original uses WebGPUBackend and the new game uses Gelatin WebGPU.','Both releases use Gelatin WebGPU.')
 result[4]=result[4].replace('8.0 | Gelatin','Previous | Candidate')
}
console.log(result.join('\n'))
fs.writeFileSync(out+'/performance-final.md',result.join('\n')+'\n')
