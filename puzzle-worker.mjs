import { analyzeSolution, newPuzzle } from './rules.mjs?v=4';

self.onmessage=({data:{type,payload}})=>{
  try{
    const result=type==='generate'
      ? newPuzzle(payload.size,undefined,payload.difficulty,payload.count)
      : analyzeSolution(payload.board,payload.limit);
    self.postMessage({result});
  }catch(error){
    self.postMessage({error:error.message});
  }
};
