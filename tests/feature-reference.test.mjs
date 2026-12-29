import {test} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync,readdirSync} from 'node:fs'
import {join,dirname,relative,resolve,sep} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url)),docs=join(root,'docs')
const read=file=>readFileSync(file,'utf8')
const links=text=>[...text.matchAll(/\[[^\]\n]*\]\(([^)\s]+)\)/g)].map(match=>match[1])
const anchors=text=>[...text.matchAll(/^#{1,6}\s+(.+)$/gm)].map(match=>
  match[1].trim().toLowerCase().replace(/[^\p{L}\p{N} _-]/gu,'').replaceAll(' ','-'))

test('every gameplay reference can be reached from the index and its local links resolve',()=>{
  const pages=new Set(readdirSync(docs,{recursive:true}).filter(f=>f.endsWith('.md')).map(f=>join(docs,f)))
  const start=join(docs,'README.md')
  assert.ok(links(read(join(root,'README.md'))).includes('docs/README.md'))
  const visited=new Set([start])
  for(const path of visited){
    for(const href of links(read(path))){
      if(/^[a-z]+:|^\/\//i.test(href))continue
      const [to,section]=decodeURIComponent(href).split('#')
      const target=to?resolve(dirname(path),to):path
      const desc=relative(root,path)+' links to '+href
      assert.ok(!relative(root,target).startsWith('..'+sep)&&existsSync(target),desc)
      if(section&&target.endsWith('.md'))assert.ok(anchors(read(target)).includes(section),desc)
      if(pages.has(target))visited.add(target)
    }
  }
  assert.deepEqual([...pages].filter(p=>!visited.has(p)),[])
})
