import {getHeapStatistics} from 'node:v8'

// The main isolate must still fit a cave map resize and a checkpoint.
// Workers, transferred buffers and SQLite also draw on the guest's RAM.
// Check the two limits separately, without reserving a fixed fraction
// of a multi-gigabyte heap for every small cut.
export function excavationMemory(heap=getHeapStatistics(),available=process.availableMemory()){
  const {heap_size_limit:heapLimit,total_available_size:heapAvailable}=heap
  const reserve=Math.min(512*1024*1024,Math.ceil(heapLimit/5))
  const blockedBy=heapAvailable<reserve?'heap':available<reserve?'ram':null
  return {heapLimit,heapAvailable,available,reserve,blockedBy}
}
