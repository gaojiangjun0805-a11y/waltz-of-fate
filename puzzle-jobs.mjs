export function puzzleJob(type,payload,signal){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./puzzle-worker.mjs?v=6',import.meta.url),{type:'module'});
    function finish(callback,value){
      worker.terminate();
      signal?.removeEventListener('abort',cancel);
      callback(value);
    }
    function cancel(){finish(reject,new DOMException('Puzzle job stopped','AbortError'));}
    signal?.addEventListener('abort',cancel,{once:true});
    if(signal?.aborted){cancel();return;}
    worker.onmessage=({data:{result,error}})=>{
      if(error)finish(reject,new Error(error));
      else finish(resolve,result);
    };
    worker.onerror=event=>finish(reject,new Error(event.message));
    worker.postMessage({type,payload});
  });
}
