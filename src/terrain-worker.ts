import {TerrainData,terrainMesh} from './terrain-data';
let data:TerrainData;
self.onmessage=event=>{
  const m=event.data;
  if(m.type==='init'){data=new TerrainData(m.seed,m.home,m.geology);return;}
  data.edits=m.edits;
  const mesh=terrainMesh(data,m.cx,m.cz,m.step);
  self.postMessage({...mesh,cx:m.cx,cz:m.cz,step:m.step,generation:m.generation}, {transfer:[mesh.positions.buffer,mesh.colors.buffer,mesh.normals.buffer,mesh.indices.buffer]});
};
