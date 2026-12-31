// Tap only this game's output after the limiter. No microphone or system audio.
// Install before navigation. Begin immediately before the gameplay action and
// finish after it resolves. Both family and solo QA clients expose mixer events.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

export async function installIndustryTap(page){
  await page.addInitScript(()=>{
    const connect=AudioNode.prototype.connect
    AudioNode.prototype.connect=function(destination,...args){
      if(this instanceof DynamicsCompressorNode&&destination===this.context.destination){
        const tap=window.industryTap={rate:this.context.sampleRate,record:false,chunks:[],samples:0}
        const node=this.context.createScriptProcessor(2048,2,1)
        node.onaudioprocess=event=>{
          if(!tap.record||tap.samples>=tap.rate*60)return
          const input=event.inputBuffer,left=input.getChannelData(0),right=input.getChannelData(1)
          const chunk=new Float32Array(2*left.length)
          for(let i=0;i<left.length;i++){
            chunk[i*2]=left[i]
            chunk[i*2+1]=right[i]
          }
          tap.chunks.push(chunk)
          tap.samples+=left.length
        }
        // Processor output remains zero. Preserve the game's original audio path.
        connect.call(this,node)
        connect.call(node,destination)
      }
      return connect.call(this,destination,...args)
    }
  })
}

export async function startIndustryTap(page){
  await page.waitForFunction(()=>window.industryTap)
  await page.evaluate(()=>{
    const tap=window.industryTap
    if(tap.record)throw Error('A recording is still in progress')
    tap.chunks=[]
    tap.samples=0
    tap.start=performance.now()
    tap.record=true
  })
}

export async function stopIndustryTap(page,label,expected=[],tail=1250){
  assert.match(label,/^[a-zA-Z0-9_-]+$/)
  const out=process.env.WWQA
  assert(out,'Use a dedicated WWQA evidence folder')
  await page.waitForTimeout(tail)
  const result=await page.evaluate(()=>{
    const tap=window.industryTap
    if(!tap?.record)throw Error('Recording has not started')
    tap.record=false
    const mix=window.crewReport?.().audio??window.cloudbreakQA.audioReport()
    let raw='',peak=0,left=0,right=0
    for(const chunk of tap.chunks){
      const samples=new Int16Array(chunk.length)
      for(let i=0;i<chunk.length;i++){
        const x=chunk[i]
        if(i%2)right+=x*x
        else left+=x*x
        peak=Math.max(peak,Math.abs(x))
        samples[i]=Math.round(32767*Math.max(-1,Math.min(1,x)))
      }
      raw+=String.fromCharCode(...new Uint8Array(samples.buffer))
    }
    tap.chunks=[]
    const events=mix.events.filter(e=>e.time>=tap.start).map(({key,bus,time,delay})=>
      ({key,bus,ms:Math.round(time-tap.start),delay:Math.round(delay)}))
    return {raw:btoa(raw),events,rate:tap.rate,frames:tap.samples,peak,theme:mix.theme,
      world:mix.world,loops:mix.loops,
      left:Math.sqrt(left/tap.samples),right:Math.sqrt(right/tap.samples),
      failed:mix.failed,active:mix.active,levels:mix.levels,volume:mix.volume}
  })
  const {raw,...report}=result
  const pcm=Buffer.from(raw,'base64'),header=Buffer.alloc(44)
  header.write('RIFF');header.writeUInt32LE(pcm.length+36,4);header.write('WAVEfmt ',8)
  header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(2,22)
  header.writeUInt32LE(report.rate,24);header.writeUInt32LE(report.rate*4,28)
  header.writeUInt16LE(4,32);header.writeUInt16LE(16,34)
  header.write('data',36);header.writeUInt32LE(pcm.length,40)
  mkdirSync(out,{recursive:true})
  writeFileSync(join(out,label+'.wav'),Buffer.concat([header,pcm]))
  writeFileSync(join(out,label+'.json'),JSON.stringify(report,null,2))
  assert(report.frames>=report.rate*.1&&report.frames<report.rate*60,label+' empty or truncated capture')
  assert.deepEqual(report.failed,[],label+' had missing sound files')
  assert(report.peak<1,label+' clipped')
  const rms=Math.max(report.left,report.right)
  if(expected.includes('silent'))assert(rms<.0001,label+' should be silent')
  else{
    assert(rms>.0001,label+' had no audible output')
    for(const key of expected)assert(report.events.some(e=>e.key===key),label+' missed '+key)
  }
  return report
}
