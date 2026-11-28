import { analyzeSolution, newPuzzle } from './rules.mjs?v=6';
import { analyzeDuo, generateDuoDots } from './duo-rules.mjs?v=6';

const jobs={
  generate:({size,difficulty,count})=>newPuzzle(size,undefined,difficulty,count),
  solve:({board,limit})=>analyzeSolution(board,limit),
  generateDuo:({board,count})=>generateDuoDots(board,count),
  solveDuo:({board,limit})=>analyzeDuo(board,limit)
};

self.onmessage=({data:{type,payload}})=>{
  try{
    self.postMessage({result:jobs[type](payload)});
  }catch(error){
    self.postMessage({error:error.message});
  }
};
