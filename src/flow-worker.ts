import {homeSwell} from './swell'
import { basin } from './flow';
import { TerrainData } from './terrain-data';
let data: TerrainData, revision=0;
const flow = basin((x, z) => data.vertex(x / 4, z / 4),undefined,homeSwell);
function send(stepped: boolean, reuse?: Float64Array, spills: number[] = []) {
  const flood = flow.packet(reuse);
  const edges = new Float64Array(spills);
  self.postMessage({ flood, stepped, revision, spills: edges }, { transfer: [flood.cells.buffer, edges.buffer] });
}
self.onmessage = ({ data: m }) => {
  if(m.revision!==undefined)revision=m.revision
  if (m.type === 'start') {
    data = new TerrainData(m.seed,m.home,m.geology);
    data.edits = m.edits;
    flow.restore(m.flood);
  } else if (m.type === 'wake') {
    flow.push(m.x, m.z, m.yaw, m.amount);
  } else if (m.type === 'edit') {
    Object.assign(data.edits, m.edits);
    flow.breach(m.x, m.z, m.r, m.previous);
    send(false, m.reuse);
  } else {
    const spills: number[] = [];
    for (let n = 0; n < m.steps; n++) flow.step(n === m.steps - 1 ? spills : undefined,m.time===undefined?undefined:m.time-(m.steps-n-1)*.1);
    send(true, m.reuse, spills);
  }
};
