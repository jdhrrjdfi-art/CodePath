import { readFileSync } from 'node:fs';
import { createExecutionWorker } from '../../server/execution-worker.mjs';
const credential=readFileSync(process.env.CODEPATH_EXECUTION_CREDENTIAL_FILE??'execution-credential','utf8').trim();
const worker=createExecutionWorker({credential,port:Number(process.env.CODEPATH_EXECUTION_PORT??8789)});
worker.listen();console.log('CodePath isolated execution worker listening on loopback');
const stop=()=>{worker.queue.close();worker.server.close();worker.server.closeAllConnections();};
process.once('SIGTERM',stop);process.once('SIGINT',stop);process.once('SIGHUP',stop);
// An SSH-controlled development worker must not survive its controlling pipe.
if(process.env.CODEPATH_EXECUTION_MANAGED!=='1'&&!process.stdin.isTTY){process.stdin.resume();process.stdin.once('end',stop);}
