import {validGeology,validDrift} from '../src/geology.js'
import {constants,deflateRawSync,inflateRawSync} from 'node:zlib'
import {lastGrades,recoverActions} from './action-save.mjs'
import {aegisSchema} from './aegis.mjs'
import {industrySchema} from './industry-save.mjs'
import {groundSchema} from './ground-save.mjs'
import {lunarSchema} from './lunar-save.mjs'
import {oasisSchema} from './oasis-save.mjs'
import {CheckpointCaves,packCaves,unpackCaves} from './cave-runs.mjs'
import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto'
import { promisify } from 'node:util'

const derive=promisify(scrypt)
export const token=()=>randomBytes(32).toString('base64url')
export const digest=value=>createHash('sha256').update(value).digest('hex')
export async function pinHash(pin,salt=token()){
  const key=await derive(pin,salt,32,{N:32768,r:8,p:3,maxmem:64*1024*1024})
  return salt+'.'+key.toString('hex')
}
export async function check(value,record){
  const actual=await pinHash(value,record.split('.')[0])
  return actual.length===record.length && timingSafeEqual(Buffer.from(actual),Buffer.from(record))
}

import {validFluids} from '../src/planet-fluids.js'
import {validBelt} from '../src/asteroids.js'
function prepared(world){
  const planets={...world.planets}
  if(!validBelt(world.asteroids))throw Error('Invalid orbital checkpoint')
  for(const [id,p] of Object.entries(planets)){
    if(world.schema>=6&&!validGeology(p.geology))throw Error('Refusing an invalid geology checkpoint')
    if(p.fluids&&!validFluids(p.fluids))throw Error('Refusing to replace a checkpoint with invalid planetary fluids')
    if(p.caves?.length>1024)planets[id]={...p,caves:{runs:packCaves(p.caves)}}
    // Sockets consume an ordered stream of floor revisions. Checkpoints
    // need only the final surface of each cell, just like solo snapshots.
    if(p.ramps?.length)planets[id]={...planets[id],ramps:lastGrades(p.ramps)}
  }
  return {...world,planets,schema:Math.max(world.schema,aegisSchema(world),groundSchema(world),industrySchema(world),lunarSchema(world),oasisSchema(world),...Object.values(planets).map(p=>p.fluids?3:p.gradeVersion?2:1))}
}
const encode=world=>JSON.stringify(prepared(world))

// Keep one JSON document on disk. Walk only the containers of the large
// numeric arrays. Stringify all smaller records, keys and values normally.
// At a million water cells this avoids a second full set of boxed numbers
// and a full-world UTF-8 buffer in the checkpoint worker.
function* checkpointJSON(world){
  const state=prepared(world)
  const containers=new Set([state,state.planets])
  for(const p of Object.values(state.planets)){
    containers.add(p)
    for(const part of [p.caves,p.flood,p.fluids,p.streams])if(part&&!Array.isArray(part))containers.add(part)
  }
  function* pages(value){
    if(value instanceof CheckpointCaves)return yield* value.pages()
    // A shore row contains 15 values. Limit nested arrays separately.
    const size=Array.isArray(value[0])?4096:65536
    for(let i=0;i<value.length;i+=size){
      if(Array.isArray(value)){yield value.slice(i,i+size);continue}
      const n=Math.min(size,value.length-i)
      const page=new Array(n)
      for(let j=0;j<n;j++)page[j]=value[i+j]
      yield page
    }
  }
  function* parts(value){
    if(containers.has(value)){
      yield '{'
      let separator=''
      for(const [key,item] of Object.entries(value)){
        if(item===undefined)continue
        yield separator+JSON.stringify(key)+':'
        yield* parts(item)
        separator=','
      }
      yield '}'
    }else if(value instanceof CheckpointCaves||value instanceof Float64Array||Array.isArray(value)&&value.length>4096){
      yield '['
      let separator=''
      for(const page of pages(value)){
        yield separator
        yield JSON.stringify(page).slice(1,-1)
        separator=','
      }
      yield ']'
    }else yield JSON.stringify(value)
  }
  yield* parts(state)
}

// Z_FULL_FLUSH ends on a byte boundary and resets the dictionary. Only
// the last block carries the end marker so existing inflateRaw readers
// still see the complete document, including checkpoints after a crash.
function* checkpointBlocks(world,hash){
  let pending=''
  for(const part of checkpointJSON(world)){
    pending+=part
    if(pending.length<1024*1024)continue
    hash.update(pending)
    yield deflateRawSync(pending,{level:1,finishFlush:constants.Z_FULL_FLUSH})
    pending=''
  }
  hash.update(pending)
  yield deflateRawSync(pending,{level:1})
}

function decode(saved){
  if(!saved || digest(saved.data)!==saved.checksum) throw Error('Invalid save checksum')
  const state=JSON.parse(saved.data)
  if(!validBelt(state.asteroids))throw Error('Invalid orbital checkpoint')
  if(![1,2,3,4,5,6,7,8,9,10].includes(state.schema)||!state.id||state.planets[0].seed!==2841||!Number.isSafeInteger(state.tick)) throw Error('Unsupported world')
  for(const p of Object.values(state.planets)){
    if(p.fluids!==undefined&&!validFluids(p.fluids))throw Error('Invalid planetary fluids')
    if(p.gradeVersion!==undefined&&p.gradeVersion!==1||p.ramps&&(!Array.isArray(p.ramps)||p.ramps.some(g=>g.length!==6||!g.every(Number.isFinite))))throw Error('Unknown excavation data')
    // Old saves store row arrays. A tagged, non-iterable value also
    // prevents a pre-upgrade server from silently loading empty caves.
    if(p.caves&&!Array.isArray(p.caves))p.caves=unpackCaves(p.caves.runs)
  }
  if(aegisSchema(state)>state.schema)throw Error("Unversioned Aegis")
  if(groundSchema(state)>state.schema)throw Error('Unversioned ground fleet')
  // The pre-release lunar yard used 8 before First Oasis shipped with
  // that number. Validate its entire ledger, preserve the on-disk version
  // for backup and inspection, then promote it in Game on writable startup.
  const industry=industrySchema(state)
  if(industry>state.schema&&!(state.schema===8&&industry===9))throw Error('Unversioned industry')
  if(oasisSchema(state)>state.schema)throw Error('Unversioned First Oasis')
  if(lunarSchema(state)>state.schema)throw Error('Unversioned lunar flight')
  return state
}

export function store(dir,initial){
  const file=join(dir,'family.sqlite')
  if(Boolean(initial)===existsSync(file)) throw Error(initial?'World already exists':'Missing world. Restore the backup or initialise a new directory explicitly.')
  if(initial) mkdirSync(dir,{recursive:true,mode:0o700})
  const db=new DatabaseSync(file)
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=3000')
  if(initial) {
    db.exec(`BEGIN;
      CREATE TABLE world (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL, checksum TEXT NOT NULL);
      CREATE TABLE pilots (id TEXT PRIMARY KEY, pin TEXT NOT NULL);
      CREATE TABLE devices (id TEXT PRIMARY KEY, name TEXT NOT NULL);
      CREATE TABLE meta (admin TEXT NOT NULL);`)
    db.prepare('INSERT INTO meta VALUES (?)').run(initial.admin)
    const data=encode(initial.world)
    db.prepare('INSERT INTO world VALUES (1,?,?)').run(data,digest(data))
    db.exec('COMMIT')
  }
  if(db.prepare('PRAGMA quick_check').get().quick_check!=='ok') throw Error('Invalid database')
  const active=()=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='world_base'").get()
  function transaction(sql,fn){
    db.exec(sql)
    try{
      const result=fn()
      db.exec('COMMIT')
      return result
    }catch(error){db.exec('ROLLBACK');throw error}
  }
  // Write the inactive slot one block at a time. A single UPDATE of the
  // multi-megabyte world would hold SQLite's writer lock across the whole
  // transfer. Only the final pointer switch retires covered actions.
  function stage(world,through,beforeWrite){
    const slot=1-(db.prepare('SELECT slot FROM latest').get()?.slot??0)
    const hash=createHash('sha256')
    const put=db.prepare('INSERT OR REPLACE INTO blocks VALUES (?,?,?)')
    let count=0
    // Group small compressed pieces before taking the writer lock. Bound
    // each transaction and keep FULL durability at every commit.
    let pending=[],bytes=0
    function write(){
      beforeWrite?.()
      put.run(slot,count++,Buffer.concat(pending,bytes))
      pending=[];bytes=0
    }
    const size=1024*1024
    for(const piece of checkpointBlocks(world,hash)){
      for(let i=0;i<piece.length;){
        const n=Math.min(size-bytes,piece.length-i)
        pending.push(piece.subarray(i,i+n))
        i+=n;bytes+=n
        if(bytes===size)write()
      }
    }
    if(bytes)write()
    const checksum=hash.digest('hex')
    beforeWrite?.()
    transaction('BEGIN IMMEDIATE',()=>{
      db.prepare('INSERT OR REPLACE INTO latest VALUES (1,?,?,?)').run(slot,count,checksum)
      db.prepare('DELETE FROM actions WHERE serial<=?').run(through)
    })
  }
  function liveRows(){
    const head=db.prepare('SELECT * FROM latest').get()
    const full=head??db.prepare('SELECT * FROM world_base WHERE id=1').get()
    if(head){
      const rows=db.prepare('SELECT data FROM blocks WHERE slot=? AND part<? ORDER BY part').all(head.slot,head.count)
      if(rows.length!==head.count)throw Error('Incomplete checkpoint')
      head.blocks=rows.map(r=>r.data)
    }
    return [full,db.prepare('SELECT * FROM actions WHERE id=1').get()]
  }
  function read(){
    // Pin both rows to one WAL snapshot, including across a backup or
    // restart. Release the reader before decoding the large water grids.
    const [full,action]=transaction('BEGIN',()=>active()
      ?liveRows()
      :[db.prepare('SELECT * FROM world WHERE id=1').get()])
    if(full?.blocks)full.data=inflateRawSync(Buffer.concat(full.blocks)).toString()
    const base=decode(full)
    const state=action?recoverActions(base,decode(action)):base
    // The action row holds only the tail of the erosion history.
    for(const p of Object.values(state.planets)){
      if((p.geology!==undefined||state.schema>=6)&&(!validGeology(p.geology)||
        p.changes.some(e=>e.drift!==undefined&&!validDrift(e))||
        p.changes.filter(e=>e.drift).length!==p.geology.revision))throw Error('Invalid planet geology')
    }
    return state
  }
  function profileChange(profile){
    if(profile)db.prepare('INSERT INTO pilots VALUES (?,?) ON CONFLICT(id) DO UPDATE SET pin=excluded.pin').run(profile.id,profile.pin)
  }
  return {
    read,admin:db.prepare('SELECT admin FROM meta').get().admin,
    // An older binary must fail closed instead of loading only the base
    // after a crash. A clean shutdown restores the original table layout.
    startPlay(){
      if(!active())db.exec(`BEGIN IMMEDIATE;
        ALTER TABLE world RENAME TO world_base;
        CREATE TABLE blocks (slot INTEGER, part INTEGER, data BLOB NOT NULL, PRIMARY KEY(slot,part)) WITHOUT ROWID;
        CREATE TABLE latest (id INTEGER PRIMARY KEY CHECK(id=1), slot INTEGER NOT NULL, count INTEGER NOT NULL, checksum TEXT NOT NULL);
        CREATE TABLE actions (id INTEGER PRIMARY KEY CHECK(id=1), serial INTEGER NOT NULL, data TEXT NOT NULL, checksum TEXT NOT NULL);
        COMMIT`)
      // Leave the potentially large WAL checkpoint to the bulk writer.
      db.exec('PRAGMA wal_autocheckpoint=0')
      return !!db.prepare('SELECT 1 FROM actions').get()
    },
    endPlay(){
      transaction('BEGIN IMMEDIATE',()=>{
        if(db.prepare('SELECT 1 FROM actions').get())throw Error('Uncheckpointed actions')
        if(db.prepare('SELECT 1 FROM latest').get())throw Error('Unmerged checkpoint')
        db.exec('DROP TABLE blocks; DROP TABLE latest; DROP TABLE actions; ALTER TABLE world_base RENAME TO world')
      })
    },
    action(world,serial,profile){
      const data=encode(world),checksum=digest(data)
      transaction('BEGIN IMMEDIATE',()=>{
        profileChange(profile)
        db.prepare('INSERT OR REPLACE INTO actions VALUES (1,?,?,?)').run(serial,data,checksum)
      })
    },
    periodic(world,through,beforeWrite){
      stage(world,through,beforeWrite)
    },
    save(world,profile,periodic=false){
      const data=encode(world),checksum=digest(data)
      transaction('BEGIN IMMEDIATE',()=>{
        if(active()){
          // No worker is in flight at startup or the final drain.
          db.prepare('UPDATE world_base SET data=?, checksum=? WHERE id=1').run(data,checksum)
          db.exec('DELETE FROM latest; DELETE FROM actions')
        }else{
          if(periodic&&db.prepare("SELECT json_extract(data,'$.tick') AS tick FROM world WHERE id=1").get().tick>=world.tick)return
          db.prepare('UPDATE world SET data=?, checksum=? WHERE id=1').run(data,checksum)
        }
        profileChange(profile)
      })
    },
    validDevice:key=>Boolean(key && db.prepare('SELECT 1 FROM devices WHERE id=?').get(digest(key))),
    devices:()=>db.prepare('SELECT * FROM devices').all(),
    approve(key,label){db.prepare('INSERT INTO devices VALUES (?,?)').run(digest(key),label)},
    revoke(id){db.prepare('DELETE FROM devices WHERE id=?').run(id)},
    pin:id=>db.prepare('SELECT pin FROM pilots WHERE id=?').get(id)?.pin,
    checkpoint({verify=true}={}){
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
      if(verify)return read()
    },
    backup(path){db.prepare('VACUUM INTO ?').run(path)},
    close(){db.close()}
  }
}
