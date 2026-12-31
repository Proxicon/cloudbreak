import {rename} from 'node:fs/promises'
import {setTimeout as wait} from 'node:timers/promises'

// A reader can briefly deny replacement on Windows. Keep the complete old
// report in place until the atomic rename succeeds. The heartbeat remains
// asynchronous and persistent failures still stop the status publisher.
export async function replaceStatus(file,move=rename,platform=process.platform){
  for(let delay=10;;delay*=2){
    try{return await move(file+'.tmp',file)}
    catch(e){
      if(platform!=='win32'||delay>80||!['EPERM','EBUSY','EACCES'].includes(e.code))throw e
      await wait(delay)
    }
  }
}
