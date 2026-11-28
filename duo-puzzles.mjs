import { sample } from './rules.mjs?v=5.1';

export const duoPuzzles=[
  {
    ...sample(),name:'双人样题',otherStart:[5,1],end:[3,3],
    route:['D','L','D','L','R','horizontal','D','horizontal','R','D']
  },
  {
    n:6,name:'双人进阶',start:[1,1],otherStart:[5,1],end:[3,3],
    arrows:['LLRLDU','RURLDR','LUUDUR','DULLUL','RRDUUL','DDDDUR'].map(row=>[...row]),
    dots:[[2,1],[2,2],[1,2],[3,5],[2,6],[0,1],[4,6],[1,4],[2,3],[5,4],[1,6],[0,2],
      [0,5],[5,2],[0,4],[6,2],[4,3],[4,1],[6,3],[0,6],[1,3],[6,6],[1,5],[5,3]],
    route:['U','L','D','U','R','horizontal','L','horizontal','D','D','D','D','R','D']
  }
];
