import { basin } from './flow';
import { TerrainData } from './terrain-data';
let data: TerrainData;
const flow = basin((x, z) => data.vertex(x / 4, z / 4));
function send(stepped: boolean, spills: number[] = []) {
  const flood = flow.packet();
  const edges = new Float64Array(spills);
  self.postMessage({ flood, stepped, spills: edges }, { transfer: [flood.cells.buffer, edges.buffer] });
}
self.onmessage = ({ data: m }) => {
  if (m.type === 'start') {
    data = new TerrainData(m.seed, m.home);
    data.edits = m.edits;
    flow.restore(m.flood);
  } else if (m.type === 'wake') {
    flow.push(m.x, m.z, m.yaw, m.amount);
  } else if (m.type === 'edit') {
    Object.assign(data.edits, m.edits);
    flow.breach(m.x, m.z, m.r, m.previous);
    send(false);
  } else {
    const spills: number[] = [];
    for (let n = 0; n < m.steps; n++) flow.step(n === m.steps - 1 ? spills : undefined);
    send(true, spills);
  }
};
