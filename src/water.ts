import {homeSwell} from './swell'
import {channelDepths} from './flow'
import { whitewater } from './whitewater';
import * as T from 'three';
import { waterSurface } from './water-surface';
import { basin, cell, east, south, natural, regional, channel, stride, type Flood } from './flow';
import { TerrainData, planet, type Edits } from './terrain-data';
export function waterways(group: T.Group, material: T.Material, modern: boolean, authoritative=false) {
  let state: Flood = { version: 1, ticks: 0, sources: [], cells: [] },
    worker: Worker | undefined,
    elapsed = 0,
    busy = false,
    dirty = false;
  const surface = waterSurface(group,material);
  // Keep transferred depths in binary form between saves.
  let packet: ReturnType<ReturnType<typeof basin>['packet']> | undefined;
  // Only return a superseded cell array to the worker. The current one
  // must survive a save, worker failure or cave exchange while it runs.
  let spare: Float64Array | undefined;
  function requestPacket(message: object) {
    if (!worker) return;
    if (!spare) return worker.postMessage(message);
    const reuse = spare;
    spare = undefined;
    worker.postMessage({ ...message, reuse }, [reuse.buffer]);
  }
  let dirtyVolume=false
  function flushVolume(){
    if(!dirtyVolume||!local)return
    dirtyVolume=false;packet=local.packet(packet?.cells);rebuild()
  }
  function snapshot():Flood {
    flushVolume()
    if(packet){
      state={...packet,cells:Array.from(packet.cells)};
      if(worker)spare=packet.cells;
      packet=undefined;
    }
    return state;
  }
  let home: TerrainData;
  let local: ReturnType<typeof basin> | undefined;
  let waiting = 0, editRevision = 0;

  // A save can reach disk between the terrain edit and the worker's reply.
  // Reactivate only river contacts. Never seed a pool beyond a dry ridge.
  function reconnect(snapshot: Flood) {
    const sources = new Set(snapshot.sources);
    const known = new Set<number>();
    for (let n = 0; n < snapshot.cells.length; n += 2) known.add(snapshot.cells[n]);
    const cells = snapshot.cells.slice();
    function connect(k: number) {
      if (!known.has(k) && (natural(east(k), south(k))||regional(east(k),south(k)))) sources.add(k);
    }
    for (const [tile, values] of Object.entries(home.edits)) {
      const [cx, cz] = tile.split(',').map(Number);
      if (Math.abs(cx * 128 + 64 - channel(cz * 128 + 64)) > 130&&cz<26) continue;
      for (let n = 0; n < values.length; n++) {
        if (!Number.isFinite(values[n])) continue;
        const x = cx * 128 + (n % 32) * 4,
          z = cz * 128 + Math.floor(n / 32) * 4,
          k = cell(x, z);
        if(Math.abs(x)>9216||Math.abs(z)>8448)continue;
      if (natural(x, z) && !known.has(k)) {
          cells.push(k, Math.max(0, 0.6 - home.raw(x, z)));
          known.add(k);
          sources.delete(k);
        }
        connect(k - 1);
        connect(k + 1);
        connect(k - stride);
        connect(k + stride);
      }
    }
    // Include the outer edge of any simulated channel, even for an old
    // snapshot whose upstream sources were missing.
    for (const k of known) {
      if (!natural(east(k), south(k))) continue;
      sources.delete(k);
      connect(k - 1);
      connect(k + 1);
      connect(k - stride);
      connect(k + stride);
    }
    return { ...snapshot, cells, sources: [...sources] };
  }
  function fallback() {
    worker?.terminate();
    worker = undefined;
    spare = undefined;
    busy = false;
    waiting = 0;
    state = reconnect(snapshot());
    local = basin((x, z) => home.vertex(x / 4, z / 4),undefined,homeSwell);
    local.restore(state);
    rebuild();
  }
  let spills: number[] | Float64Array = [];
  const foam = whitewater(group, modern, (x, z) => {
    const i = Math.floor(x / 4),
      j = Math.floor(z / 4),
      u = x / 4 - i,
      v = z / 4 - j;
    const k = cell(4 * i, 4 * j),
      a = sample(k),
      b = sample(k + 1),
      c = sample(k + stride),
      d = sample(k + stride + 1);
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (b - d) * (1 - v) + (c - d) * (1 - u);
  });
  const samples = new Map<number, number>();
  function sample(k: number) {
    let h = samples.get(k);
    if (h === undefined) {
      h = surface.surfaceHeight(k);
      samples.set(k, h);
    }
    return h;
  }
  function init(data: TerrainData, saved?: Flood, distant=false) {
    if (planet(data.seed)) return;
    worker?.terminate?.();
    worker = undefined;
    spare = undefined;
    dirtyVolume=false;home = data;
    packet=undefined;
    samples.clear();
    surface.init(data,distant);
    local = undefined;
    waiting = 0;
    busy = false;
    elapsed = 0;
    spills = [];
    foam.refresh([], 0, 0);
    last = 0;
    const initial = saved ?? {version:1 as const,ticks:0,sources:[],cells:[]}
    state = authoritative ? initial : reconnect(initial)

    rebuild();
    if (state.sources.length || state.cells.length) start();
  }
  function start() {
    if (authoritative || worker || local) return;
    if (typeof Worker === 'undefined' || !Worker.prototype.terminate) {
      fallback();
      return;
    }
    try {
      const w = (worker = new Worker(new URL('./flow-worker.ts', import.meta.url), { type: 'module' }));
      w.onerror = (e) => {
        if (worker === w) {
          e.preventDefault();
          fallback();
        }
      };
      w.onmessageerror = () => {
        if (worker === w) fallback();
      };
      w.onmessage = ({ data }) => {
        if (worker !== w) return;
        if (data.stepped) {
          busy = false;
          waiting = 0;
        }
        // A step can finish after a shore was cut. Only the packet
        // containing every issued cut can replace the visible surface.
        if(data.revision!==editRevision){spare=data.flood.cells;return}
        if(packet)spare=packet.cells;
        packet = data.flood;
        spills = data.spills ?? [];
        rebuild();
      };
      w.postMessage({ type: 'start', revision:editRevision, seed: home.seed, home: home.home, geology:home.geology, edits: home.edits, flood: state });
    } catch {
      fallback();
    }
  }
  function before(x: number, z: number, r: number) {
    return channelDepths(x,z,r,(i,j)=>home.vertex(i,j))
  }
  function edit(x: number, z: number, r: number, edits: Edits, previous?: number[]) {
    surface.edit(x,z,r);
    dirty = true;
    if (!worker && !local && Math.abs(x - channel(z)) > r * 1.4 + 42 && z+r<3380) return;
    start();
    if (local) {
      local.breach(x, z, r, previous);
      packet = local.packet(packet?.cells);
      spills = [];
      rebuild();
    } else if(worker)requestPacket({ type: 'edit', revision:++editRevision, x, z, r, edits, previous });
  }
  function rebuild() {
    surface.receive((packet??state).cells);
    dirty=true;
  }
  function level(x: number,z: number) {
    return surface.level(cell(x,z));
  }
  let last = 0;
  function step(dt: number, time: number, cx: number, cz: number, sun: number, low: boolean) {
    flushVolume()
    // Never move a large backlog onto the rendering thread on a transient stall.
    if (busy && worker && (waiting += dt) > 12) fallback();
    if (worker || local) {
      elapsed = Math.min(.5, elapsed + dt);
      if (dt>0 && !busy && elapsed >= 0.1) {
        const steps = Math.min(local ? 1 : 3, Math.floor(elapsed * 10));
        elapsed -= steps * 0.1;
        if (local) {
          spills = [];
          for (let i = 0; i < steps; i++) local.step(i === steps - 1 ? spills : undefined,time-(steps-i-1)*.1);
          packet = local.packet(packet?.cells);
          rebuild();
        } else if (worker) {
          busy = true;
          waiting = 0;
          requestPacket({ steps,time });
        }
      }
    }
    if (!group.visible) return
    // Keep presentation moving between solver messages, even while the
    // next foam selection is rate limited. The authoritative clock can
    // stall or catch up without interrupting this short visual transition.
    const now=performance.now()*.001
    surface.draw(cx,cz,authoritative?now:undefined)
    if (dirty && now >= last) {
      dirty = false;
      last = now + (low ? .16 : .085);
      foam.refresh(spills, cx, cz);
    }
    // Spray, rings and sheet landing points follow the drawn waterline.
    if(spills.length)samples.clear();
    foam.animate(authoritative?now:time, sun, low);
  }
  function push(x: number, z: number, yaw: number, amount: number) {
    if (!home || level(x, z) <= home.height(x, z)) return;
    start();
    if (local) local.push(x, z, yaw, amount);
    else worker?.postMessage({ type: 'wake', x, z, yaw, amount });
  }
  return {
    exchange(x:number,z:number,request:number,head?:number){
      if(!request||!home||Math.abs(x)>9216||Math.abs(z)>8448)return request
      // A coupled basin must have one writer. Take over its last committed
      // worker packet before the first finite exchange, then step it locally.
      if(!local){
        if(request>=0&&!surface.hasCell(cell(x,z)))return request
        fallback()
      }
      const amount=local!.exchange(x,z,request,head)
      if(amount)dirtyVolume=true
      return amount
    },
    refresh(x:number,z:number,r:number){
      surface.edit(x,z,r)
      samples.clear()
      dirty=true
    },
    receive(saved:Flood,edges:number[]=[]){
      spills=edges
      if(!home)return
      worker?.terminate()
      worker=undefined;local=undefined;busy=false;packet=undefined;spare=undefined
      state=saved
      rebuild()
    },
    prepareRiver(distant:boolean){if(surface.prepareRiver(distant))dirty=true},
    inlets:surface.inlets,
    spills:()=>spills,
    push,
    step,
    level,
    init,
    edit,
    before,
    snapshot,
    stats:()=>({engine:worker?'worker':local?'local':'idle',cells:(packet??state).cells.length/2,
      ticks:(packet??state).ticks,inflow:(packet??state).inflow??0,outflow:(packet??state).outflow??0,patches:surface.count(),busy}),
    dispose() {
      foam.dispose();
      worker?.terminate();
      worker=undefined;spare=undefined;packet=undefined
      surface.dispose();
    },
  };
}
