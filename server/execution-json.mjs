export async function boundedExecutionJson(response){
  if(!response.ok||!response.headers.get('content-type')?.toLowerCase().includes('application/json')){await response.body?.cancel();throw new Error('Execution worker unavailable');}
  if(Number(response.headers.get('content-length'))>524288){await response.body?.cancel();throw new Error('Execution response limit exceeded');}
  const reader=response.body?.getReader();if(!reader)throw new Error('Empty execution response');
  const chunks=[];let bytes=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>524288)throw new Error('Execution response limit exceeded');chunks.push(value);}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
  finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
