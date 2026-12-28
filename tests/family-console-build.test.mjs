import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import {Game,firstWorld} from '../dist-server/index.mjs'

test('the private build ships the console and accepts a pilot command unless switched off',()=>{
  const enabled=process.env.CLOUDBREAK_DEBUG!=='0'&&process.env.VITE_CLOUDBREAK_DEBUG!=='0'
  for(const page of ['index','crew']){
    const html=readFileSync(new URL('../dist/'+page+'.html',import.meta.url),'utf8')
    assert.equal(html.includes('name="cloudbreak-development"'),enabled,page)
  }
  const game=new Game(firstWorld()),pilot=game.create('Sampler','#72e3cc',0)
  game.connect(pilot.id)
  assert.equal(!!game.frame(pilot.id).industry.development,enabled)
  const grant=()=>game.action(pilot.id,{op:'development',seq:1,cmd:'a'.repeat(32),
    rev:game.s.industry.rev,seat:null,planet:0,line:'give ironOre 50'})
  if(enabled)grant()
  else assert.throws(grant,/disabled/)
  assert.equal(pilot.stock.ironOre??0,enabled?50:0)
})
