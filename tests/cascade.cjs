const {chromium}=require('playwright'),fs=require('fs'),assert=require('assert/strict'),folder='planning/phase-5/evidence/',id=process.argv[2]||'new',mode=process.argv[3]||'';
(async()=>{const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});try{
const p=await browser.newPage({viewport:{width:+process.env.WIDTH||1280,height:+process.env.HEIGHT||720}}),wait=t=>p.waitForTimeout(t),qa=(f,a)=>p.evaluate(f,a),shot=async n=>{await wait(650);await p.screenshot({path:folder+id+n+'.jpg'})},key=k=>p.keyboard.press(k),errors=[];
p.on('pageerror',e=>{console.error(e);errors.push(e)});p.on('console',m=>{if(m.type()==='error'){console.log(m.text().slice(0,200));errors.push(m.text())}});
await p.addInitScript(()=>{window.Worker=class extends Worker{constructor(...args){super(...args);this.addEventListener('message',({data})=>{if(data.spills)window.spills=data.spills})}}})
await p.goto('http://localhost:4891/?qa&renderer='+mode);
await p.waitForFunction(()=>window.cloudbreakQA,null,{timeout:60000});await p.click('#play');await wait(800);
await qa(()=>{const q=cloudbreakQA;q.setTime(8);q.jumpTo(690,4,142,-.7,-.16)})
await wait(1500);await shot('sun')
await qa(()=>{const q=cloudbreakQA; q.setTime(14);for(let i=0;i<3;i++)q.damage(738,100,48,20);q.damage(764,100,45,28);q.jumpTo(728,8,131,.55,-.48)})
await shot('rim');assert(await qa(()=>window.spills.some((d,i)=>i%4===2&&d>1)))
await qa(()=>cloudbreakQA.jumpTo(726,5,115,.8,-.35))
await shot('fall')
await qa(()=>cloudbreakQA.jumpTo(730,3,103,1.6,-.21))
await shot('below')
await wait(2000);await shot('after')
assert(await qa(()=>window.spills.length>0))
console.log(await qa(()=>[cloudbreakQA.state().backend,cloudbreakQA.snapshot().world.flood.ticks]))
assert.equal(errors.length,0)
}finally{await browser.close()}})()
